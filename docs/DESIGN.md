# OkLoop 设计文档

> Slogan：你的个人数字化Loop引擎。
> 本文档是 OkLoop 的设计源，由 OkLoop 持续维护。仓库路径：`docs/DESIGN.md`；资料库笔记与本文同步更新。
> 最后更新：2026-12-10（Asia/Shanghai）

仓库：[shuzheng/okloop](https://github.com/shuzheng/okloop)
本机路径：Mac mini `~/git/github/okloop`

## 定位

OkLoop 是一个 Local-first（本地优先）的个人工作台与自动化调度引擎。它作为 okbot（个人助手前端）的坚实后盾，负责接收并处理来自各类终端与碎片化灵感的海量多源数据。

通过统一的 Schema 设计将散乱的信息流聚合于本地 SQLite（基于 WAL 与 FTS5 全文检索），并利用 Agent Work Loop 机制，将原始事件转化为可执行任务。在这里，数据不再是孤岛：通过实体关联、HITL（人在回路）审批以及 Multi-agent 协同，OkLoop 不仅帮你沉淀个人经验，更在每日的自动化循环中完成“采集-分析-执行-自进化”的完美闭环。

执行交给 OkBot，闭环交给 OkLoop。

## 已确认的架构决策

### 存储

- 主存储是本地 SQLite：开启 WAL、FTS5，向量扩展可选。
- JSONL 不当主库。它只适合作为采集器的原始落盘或外部导入缓冲，再 ETL 进 SQLite。
- 任务状态、游标、关联查询和全文检索都在 SQLite 中完成，以保证一致性和可检索性。

### 对外边界

- 对别人只开放采集器 Skill：自行编写采集规则和采集逻辑，但必须按统一规范入库。
- 对外产品入口是 `okloop` 命令：`npm install -g @shuzheng/okloop` 只把该命令放到 PATH。详见「五、产品入口与本地运行时」。
- Loop、消化游标、任务生成、HITL 审批和派发均不对外开放，留在 OkLoop 内部。

### 入库库

- 提供 Python 包（如 `okloop`）中的极薄入库库，核心 API 为 `ingest(event)`。
- 库负责校验字段、写入 SQLite，并拒绝不合规数据。采集器 Skill 只调用该函数，不直接写表。
- Skill 的外部依赖是这个库，不是命令行工具。
- 面向使用者的 CLI 是独立的产品入口，不是入库库的调试包装。详见「五、产品入口与本地运行时」。

### 运行时

- 不从零自研运行时。
- 数据层自研：SQLite、入库规范、`ingest()`、游标、任务表、Loop 调度。
- 采集器与 Loop 以 DeepSeek Harness 插件形式运行；库仍然直接写本地 SQLite。

### Skill 拆分

- 采集器 Skill 只负责如何采集、按规范入库；最多附带事件类型、优先级等元数据，不包含分析和执行逻辑。
- 分析与执行做成独立 Skill，由 Loop 按增量事件类型加载并派发。
- 多个采集来源可以共用同一种分析/执行 Skill。

## 一、采集器 (Skills)

- [x] ① 企信消息 (沟通)
- [x] ② 电脑事件 + 终端历史
- [x] ③ 浏览器记录 (标题 网址 时间 操作)
- [x] ④ GitLab 事件 (过滤非 Master)
- [x] ⑤ Agent 对话历史
- [ ] ⑥ TAPD / 告警工单 / 巡检工单 / Bug / 会议 / 审批 / 回执 / 公众号 / 提醒
- [ ] ⑦ Todo + 提醒事项 + 日历 + 备忘 + OKR + 打卡 + 过程追踪 + App通知
- [ ] ⑧ 知识库: 转载 + 文件(夹) + 其他文件平台(飞书...) + 剪贴板 + RSS + 收藏夹(网页)
- [ ] ⑨ 邮件 / 短信 / 其他IM (微信, 钉钉...)
- [ ] ⑩ 随手记 (口头聊, 灵感)

### 备注说明

- 每个采集器脚本化筛选数据，按规范入库。有每种事件的执行方案，各数据优先级，关联关系等。执行方案落在独立的分析/执行 Skill 中，不写在采集器内。
- 数据分析方法 (何时 ETL)：包括交付流程、定时脚本入库。可指定由 DeepSeek Harness 执行。

## 二、存储 (SQLite) 与入库规范

DDL 见 `docs/schema.sql`。v1 核心表：`events`、`tasks`、`cursors`，另加 `events_fts` 做全文检索，以及记录人工操作的 `audit-log`。实体关联、向量检索留到后续版本。

### 约定

- 开启 WAL、外键，时间一律存 UTC 毫秒。
- `ingest(event)` 只写 `events`（含校验、去重、FTS 同步）。`tasks` 与 Loop 游标由内部维护，采集器不能写。
- 必填：`source`、`source_event_id`、`title`、`occurred_at`、`raw_json`。`event_type` 缺省等于 `source`；`content`、`url`、`priority` 可选。
- 幂等键是 `(source, source_event_id)`：同一条再 ingest 则更新而不是重复插入。

### events

采集器入库的唯一位置。`source` 标识采集器，`event_type` 供 Loop 按类型加载分析/执行 Skill。

### tasks

Loop 从增量事件生成任务。一条事件可以对应多条任务。`event_id` 在事件被删除时置空，保留任务历史。

状态机：`pending` → `running` → `succeeded` / `failed`；需要人工时进入 `waiting_hitl`，审批通过变为 `approved`（下轮继续），拒绝为 `rejected`。也可 `cancelled`。审批与后续执行都用同一个任务 `id`。`trace_id` 贯穿派发与回写。

人工介入：

- 最终态是 `succeeded`、`failed`、`rejected`、`cancelled`。对最终态的任务点了重新执行，任务状态变成 `pending`。
- 人工对 `waiting_hitl` 任务可以点 `approved`、`rejected` 或 `cancelled`。`approved` 只表示 `waiting_hitl` 被人工点了通过。
- 需要自动执行的新任务，默认状态是 `pending`。
- 需要人工确认的新任务，进入 `waiting_hitl`。
- 自动执行的任务在中途遇到不确定时，进入 `waiting_hitl`，并更新任务内容。人工确认后变为 `approved`，下轮继续执行。

### cursors

记录进度。`kind=loop` 是消化游标（按 `event_type` 记录最后处理的事件）；`kind=ingest` 可选，供采集器保存自己的采集进度。主键形如 `loop:gitlab.merge_request`。

### audit-log

记录人工操作。

- 人工对系统配置的增、删、改。
- 人工对 `waiting_hitl` 任务点了 `approved`、`rejected`、`cancelled`。
- 人工对最终态任务点了重新执行。

## 三、Agent Work (Loop Skill)

1. 定时分析增量数据生成任务
2. 定时执行任务 (按类型派发)并回写任务表
3. 需要 HITL 时：发通知、更新任务待办状态 (有审批结果更新为已审批，下轮继续，审批时有任务ID对应)
4. 控制台 (可视化 + 人工操作)
5. 生成日报 / 周报 / 工作流水时间线回放

### 核心逻辑

按增量数据类型加载对应的分析/执行 Skill 进行操作、记录数据消化进度游标、不干具体工作。

## 四、执行任务 Agent(s)

1. 开发小队 (基于 Multica)
2. 个人经验沉淀
3. 自进化
4. 生成建议

## 五、产品入口与本地运行时

OkLoop 分为三层：CLI、Daemon、UI。

- 用户通过 `npm install -g @shuzheng/okloop` 安装。这条命令只把 `okloop` 放到 PATH，并不单独充当运行时。
- Daemon 才是实际运行时。`okloop start` 拉起 daemon，并打开本机网页；关闭浏览器不会停止 daemon，只有 `okloop stop` 才会停止。
- 数据目录默认是 `~/.okloop`，可用环境变量 `OKLOOP_HOME` 或 `--home` 指向其他位置。
- `okloop init` 负责初始化数据目录，可重复执行，且不得覆盖已有数据。
- 本机 API 只监听 `127.0.0.1:18760`，不绑定到公网地址。除探活（health / liveness）接口外，请求必须携带令牌。
- 允许 daemon 自己提供的本机网页访问该 API；拒绝其他网站。若需要从其他设备访问，只能由用户自行建立隧道，而不是把端口暴露到公网。

## 六、数据管道

数据按三层流动。

1. Receiver：只收数据，包括各类数据采集和实时事件通知。不分析、不执行。
2. Loop：由 AI 处理数据。按增量读取收到的数据，判断是否该做、生成待办，并在允许时执行。新任务默认先写入任务表，等待确认；用户指定为自动的类型才直接执行。
3. Exporter：把结果送出本系统，例如通知、同步到其他工具、导出文件。只在本机完成的执行走 Loop；需要交到外部系统时才走 Exporter。

去重、过滤、补字段、归档这类处理，在客户端用户生成数据时完成，不属于 OkLoop 的职责。

顺序是：Receiver 收 → Loop 思考并执行 → 需要外送时再交给 Exporter。

### 数据格式

- 数据格式采用 OpenTelemetry，只把它当数据格式，不用它的 Collector 做运行时。
- 运行时仍是本机 Daemon。主存储仍是本地 SQLite。

### 准入认证

- 准入认证放在 Receiver 入口。
- 来源未通过校验的数据不入库，后续 Loop、Exporter 都接触不到它。
