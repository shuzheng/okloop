# OkLoop 交接文档（给 MacBook Pro 上的 Codex）

> 交接时间：2026-12-14（Asia/Shanghai）
> 用途：把 OkLoop 从 2026-11-16 到 2026-12-14 的交流、调研、已写入和未写入的设计交给本机 Codex。
> 本文件不是设计文档。设计文档仍是 `docs/DESIGN.md`，表结构是 `docs/schema.sql`。
> 本文件不要提交进仓库，除非用户要求。

## 0. 先做这两步

1. 在 MacBook Pro 拉 `design`。交接时这台电脑仍在 `demo`，`origin/design` 已经能看到 `9a2f06d`，但工作区还没有 `docs/`。

```bash
cd ~/git/github/shuzheng/okloop
git fetch origin design
git checkout design
```

2. 对照这三份：
   - `docs/DESIGN.md`：已确认写入的设计。第二节表名仍是旧的 `events`、`tasks`、`cursors`。
   - `docs/schema.sql`：用户要求落地的新表。提交 `9a2f06d`。
   - 本交接文档：交流过程和哪些内容还没写进设计文档。

切换分支时，仓库根目录这份未跟踪的 `OkLoop交接文档.md` 会留在原地。

## 1. 代码和文档在哪

| 位置 | 路径 | 说明 |
| --- | --- | --- |
| GitHub | https://github.com/shuzheng/okloop | `design` 已推到 `9a2f06d` |
| 设计分支 | `design` @ `9a2f06d`（2026-12-10 17:08） | 有 `docs/DESIGN.md` 和 `docs/schema.sql` |
| demo 分支 | `demo` @ `4f831fc`（2026-11-29 13:54） | 可安装的 Hello World 壳 |
| main | `4e54810`（2026-11-16 18:25） | 只有 LICENSE |
| Mac mini | `~/git/github/okloop` | 2026-11-29 22:39 起的默认开发机。交接时在 `design`，干净，已推送 |
| MacBook Pro | `~/git/github/shuzheng/okloop` | 用户现在要用这台继续。交接时在 `demo` |
| 资料库笔记 | 「OkLoop设计文档.md」，本机副本 `/workspace/OkLoop设计文档.md` | 与 Mac mini 的 `docs/DESIGN.md` 一致 |
| 调研笔记 | `/workspace/okloop-oss-research.md`，Mac mini `~/git/github/GrokBot/workspace/okloop-oss-research.md` | 2026-11-18 开源轮子调研 |
| 旧设计副本 | 上述 GrokBot workspace 里的 `OkLoop设计文档.md`、`okloop-DESIGN.md` | 停在 2026-11-29，不要当现行稿 |

`design` 提交（Asia/Shanghai）：

1. `1bd6af4` 2026-11-29 22:41，初版设计文档和 v1 schema。
2. `8fd91c5` 2026-11-29 23:40，CLI、Daemon、本机 API 产品入口。
3. `c919f62` 2026-12-10 15:06，数据管道去掉 Processor。
4. `dff477c` 2026-12-10 15:29，曾把 Loop 拆成生成和执行两个 Loop，并去掉两项集成。
5. `ae6ac17` 2026-12-10 15:35，用户否定双 Loop，恢复为一个 Loop。
6. `8650be6` 2026-12-10 16:10，人工介入和 audit-log。
7. `3d0a0ed` 2026-12-10 16:39，新任务默认状态。
8. `9a2f06d` 2026-12-10 17:08，只改 `docs/schema.sql`，落地新表名。没有改 `DESIGN.md`。

npm：`@shuzheng/okloop@0.1.0` 已于 2026-11-29 公开发布。不要擅自再发版，也不要把 `demo` 合进 `main`。

## 2. 产品是什么

- Slogan：你的个人数字化Loop引擎。
- 站位：执行交给 OkBot，闭环交给 OkLoop。
- OkLoop 是 local-first 的个人工作台和自动化调度引擎，作为 OkBot 的后盾。多源数据进本地 SQLite，再由 Agent Work Loop 把事件变成可执行任务。闭环是采集、分析、执行、自进化。
- 许可证 MIT，版权人张恕征，2026。
- 安装和启动：`npm install -g @shuzheng/okloop`，然后 `okloop start`。daemon 是运行时，并打开本机网页。关掉浏览器不停 daemon，只有 `okloop stop` 才停。
- 数据目录默认 `~/.okloop`，可用 `OKLOOP_HOME` 或 `--home` 改。库文件是该目录下的 `data.db`。
- 本机 API 只听 `127.0.0.1:18760`。除探活外要带令牌。放行自己的本机页面，拒绝外部网站。不绑公网。
- 所有业务 ID 用 ULID。

## 3. 继续做时必须遵守的规则

1. 先讨论。只有用户明确确认的内容才能进设计文档。用户说「写入」「写入设计文档」「更新下设计文档」「去掉」才改文档、提交和推送。
2. 提交的设计文档里不要出现别人作品的名字。可以借鉴思路，正文不要点名第三方产品。OpenTelemetry 是用户自己选定并要求记录的数据格式，所以设计文档里有这个名字。
3. 设计文档维护两处：仓库 `docs/DESIGN.md`，以及资料库笔记「OkLoop设计文档.md」。改一处就要同步另一处，并刷新「最后更新」。
4. 用户说过 `docs/schema.sql` 要跟着设计文档更新，以设计文档为准。后来用户直接定了新表名并说「表结构落地」，所以 schema 先改了，设计文档还没同步。下一步应在用户确认后把设计文档改到与已确认的表名和用法一致，不要把 schema 改回旧表名。
5. 开发机器：2026-11-16 起默认 Mac mini `~/git/github/okloop`。2026-11-29 13:47 曾改到 MacBook Pro `~/git/github/shuzheng/okloop`。同日 22:39 用户说「现在开始，以 macmini 为开发机器」。2026-12-14 用户在 MacBook Pro 上说要拉 `design`。之后以用户当下指定的机器为准。
6. 不要擅自 npm 发布、合并 `demo` 到 `main`、关闭 npm 2FA、粘贴 token。

## 4. 交流和调研时间线

### 4.1 原始设计（2026-11-16）

用户给出「个人工作台架构设计」，并附上定位、口号和「执行交给 OkBot，闭环交给 OkLoop」。

原始内容包括：

- 采集器 ① 到 ⑤ 已完成：企信消息、电脑事件和终端历史、浏览器记录、GitLab 事件、Agent 对话历史。⑥ 到 ⑩ 待做。
- 存储写的是本地 SQLite，WAL、FTS5、可选向量；事件表和任务表；标准入库规范。当时第二节还写了「okloop CLI + OkLoop Skill 接入指引」。
- Loop：定时分析增量生成任务；定时执行并回写；HITL；控制台；日报周报和时间线。原文还有「集成 octo-runtime（多渠道派活）」和「集成 channel-gateway（多渠道通知）」。这两项后来被用户要求去掉。
- 执行任务 Agent：开发小队（基于 Multica）、个人经验沉淀、自进化、生成建议。

同日用户指定仓库：Mac mini `~/git/github/okloop`，远程 https://github.com/shuzheng/okloop。当时只有 MIT License。

### 4.2 存储、对外边界、入库方式（2026-11-17 到 2026-11-18）

- 2026-11-17：用户要求设计文档存成笔记并持续维护。备忘录不便改写，于是落到仓库 `docs/DESIGN.md`。
- 用户问 SQLite 还是 JSONL。结论并写入：主存储是 SQLite。JSONL 只适合采集器原始落盘或导入缓冲。
- 用户先问要不要 CLI，随后说不想做给别人用的 CLI。又说只开放采集器 Skill，别人自己写采集规则，但必须按规范入库；不开放 Loop。
- 用户担心不开放 CLI 别人会不按规范入库，开放 CLI 又会让 Skill 多一个外部依赖。结论：提供极薄入库库，核心是 `ingest(event)`，由库校验并写 SQLite。CLI 不作为采集器作者的入口。后来产品入口又单独定成用户自己的 `okloop` 命令，这和「不给采集器作者强加 CLI」不冲突。
- 用户问入库库是不是 JS。当时建议跟采集器运行环境走，偏向 Python 包。设计文档里仍写 Python 包。后来产品入口做成了 Node 的 `okloop` 命令。这两层不要混成一个决定。
- 用户问从零自研还是基于 DeepSeek Harness 做插件。结论写入设计：不从零自研整套运行时；数据层自研；采集器和 Loop 以插件形式运行。设计文档「运行时」一节现在仍写着 DeepSeek Harness。
- 用户问分析和执行要不要放进采集器 Skill。结论写入：采集器只采集和入库；分析和执行是独立 Skill，由 Loop 按类型派发。
- 2026-11-18：用户要求再生成资料库笔记，并和仓库文档同步维护。
- 同日用户说「现在我们来做第一步，设计数据库」。当时落地 v1：`events`、`tasks`、`cursors`，加 `events_fts`。`events.id`、`tasks.id` 是整数。幂等键 `(source, source_event_id)`。

### 4.3 开源轮子调研（2026-11-18）

用户要求调研有没有能当基础轮子的开源组件。笔记是 `okloop-oss-research.md`。

结论：

- 自研：数据层和 Loop 内核，包括当时的 `events` / `tasks` / `cursors`、`ingest()`、游标、HITL 状态机、按事件类型派发。
- 可引入：入库校验库；标准库 SQLite 加自管 `schema.sql`；FTS5。先不上 ORM。
- 采集器和 Loop 按既定方案跑在插件运行时上。
- 稍后可选、不当主库：本地 SQLite 调试工具、只读浏览、只负责叫醒一轮 Loop 的定时器、可选向量、SQLite 备份。
- 不采用：会夺走存储或调度的外部队列或编排平台。
- 调研里把多渠道派活和多渠道通知列为可选。用户后来要求从设计里去掉这两项集成。

2026-11-26 用户还让研究过一个事件驱动 loop 项目的安装和运行方式。2026-11-29 用户要求列出可借鉴点，并明确：「不要在提交的文档里出现别人作品的名字！！！」

### 4.4 安装体验、demo、npm（2026-11-27 到 2026-11-29）

- 2026-11-25 用户另有一次知识库方法论案例，写在 Mac mini `~/tmp/wiki`。那不是 OkLoop 仓库里的设计文档。
- 2026-11-27：用户希望 `npm install -g @shuzheng/okloop` 一键安装，`okloop start` 启动 daemon，并有 UI。
- 2026-11-29：用户确认 npm 用户名 `shuzheng`，拥有 `@shuzheng`。
- 同日 13:47，用户说在 MacBook Pro 的 `~/git/github/shuzheng/okloop` 开发。
- 同日用户要求先建 `demo` 分支：全局安装 `okloop`，`okloop start` 启动 daemon 和 UI，页面先只显示 Hello World。提交 `4f831fc` 已推到 `origin/demo`。
- 随后发布 `@shuzheng/okloop@0.1.0`。刚发布时 registry 短暂 404，后来可以查到。Mac mini 上验证安装成功后，用户说先删掉本机全局安装，于是卸掉了。npm 上的包没动。
- 用户问原始需求还记不记得，并一度要求把原始需求存成 `PRD.md`，随即说「取消」。没有 `PRD.md`。
- 同日 22:39，用户说「现在开始，以 macmini 为开发机器」，并要求把 Mac mini 上的代码以新分支推到 GitHub。于是 `design` 分支出现，提交 `1bd6af4`。
- 用户说：现在提交的设计文档只是最初文档，之后聊天过程会随时更新。
- 用户说：要先讨论，确认的才能进设计文档。

### 4.5 产品入口第 1 到 5 条（2026-11-29 晚上）

对照可借鉴的安装方式后，整理出 5 条。用户要求以后按简短、先说下一步的方式回复。

用户决定：

1. 产品拆成 CLI、Daemon、UI。写入。提交 `8fd91c5`。
2. 数据放在 `~/.okloop`，`okloop init` 可重复且不覆盖，目录可用 `OKLOOP_HOME` 或 `--home` 改。写入。
3. 本机 API 只听 `127.0.0.1:18760`，要令牌，探活除外。写入。
4. 采集 Skill 只调用 `ingest(event)` 交给 daemon。用户先说待讨论。随后问了 skill开发 现有采集 skill。用户纠正不是 4 个，是 5 个。skill开发 回报：5 个都只采集和落盘，stdout 加按日 JSONL，不写数据库；两台机器各有一份，互不同步。名称是 `fs-message-collector-qixin`、`fs-message-collector-computer`、`fs-message-collector-gitlab`、`fs-message-collector-agent`、`fs-message-collector-browser`。建议保留它们的 JSONL 当原始档案，由 OkLoop 做信封层。之后问第 4 条写不写，用户选了「先不写」。
5. 审批和任务走同一套本机页面和 API；重启后排队的继续，当时正在跑的标为失败。用户说待讨论。后来没有确认写入，处于搁下。

### 4.6 完整工作台和管道（2026-12-03 到 2026-12-10）

- 2026-12-03：用户想做完整个人工作台，支持 receivers、processors、exporters。问要不要写入时，用户选「先讨论细节」。
- 用户说 receivers 没疑问，会扩展采集和实时事件；processors 和 exporters 的边界没想清楚，还需要 AI 分析出真正待办并完成。
- 曾建议 Processor 出任务、Exporter 执行。用户随后说这套概念不太好，想再加 loops，由 AI 处理数据并执行。
- 于是改成四层：Receiver 收，Processor 只做确定规则处理，Loop 由 AI 思考并执行，Exporter 外送。用户对「四层流程按 Receiver → Processor → Loop → Exporter」选了「这样定」。当时还没写入。
- 2026-12-10：用户要有准入认证，并问放哪一步。后来确认放在 Receiver 入口。
- 用户问是否基于 OpenTelemetry 格式，并用 collector 做运行时更简单。用户选定「只当数据格式」，不用 collector 做运行时。
- 用户问已有 5 路采集分别属于哪种数据。当时的判断是 5 路都算 Logs，不是 Metrics，也不是 Traces。这条只在聊天里，没有写入设计文档。
- 用户说「写入设计文档」。写入时仍包含 Processor。
- 随后用户说：「设计里去掉 Processor步骤。因为这些工作要在客户端用户生成数据时就优化好，从okloop职责里去掉。」提交 `c919f62`。顺序改为 Receiver 收 → Loop 思考并执行 → 需要外送时再交给 Exporter。

### 4.7 去掉两项集成，双 Loop 写入后又撤销（2026-12-10）

用户说更新设计文档，去掉：

1. 集成 octo-runtime（多渠道派活）
2. 集成 channel-gateway（多渠道通知）

同时要求 Loop 分成任务生成 loop 和任务执行 loop。这被写入 `dff477c`。

随后用户说：「另外，Loop阶段分双loop 那段去掉，说的不合理。」提交 `ae6ac17`，恢复为一个 Loop。

之后用户描述的「一个 Loop 里的两个步骤」不是把双 Loop 加回来。

### 4.8 数据格式必填字段（2026-12-10，未写入）

用户问：数据格式已经是 OpenTelemetry，原来约定的必填字段还合适吗？

当时文档仍写必填 `source`、`source_event_id`、`title`、`occurred_at`、`raw_json`。

当时的建议，用户没有确认，也没有写入：

- 时间保留，对应 Timestamp，没有源时间时用 ObservedTimestamp。
- `source` 放在 Resource attributes。
- `source_event_id` 放在 Attributes，继续做幂等。
- `title` 和 `raw_json` 不再作为线上必填。
- `event_type` 可对应 EventName，可选。

### 4.9 任务状态、执行记录、人工介入（2026-12-10）

用户给出状态机：`pending` → `running` → `succeeded` / `failed`；需要人工时进入 `waiting_hitl`，审批通过变为 `approved`（下轮继续），拒绝为 `rejected`；也可 `cancelled`。每一轮拉取 `pending` + `approved`。`running` 是中间态。`succeeded` / `failed` / `rejected` / `cancelled` 是最终态。每个任务执行都要生成执行记录，一个任务可以有多条。

「每轮拉 pending + approved」是用户陈述的规则。设计文档的状态机句子包含这些状态名，但没有单独写成「每一轮拉取 pending+approved」这一句。schema 的任务状态 CHECK 包含全部这些状态。

用户随后说：

1. 对最终态任务点重新执行，状态变成 `pending`。此前曾建议回到 `approved`，以用户这句为准。
2. 新增 audit-log。人工对系统配置的增删改，以及人工对 `waiting_hitl` 点 `approved` / `rejected` / `cancelled`，或者重新执行，都要保留 audit-log。

用户说把这套人工介入和 audit-log 写入设计文档，并问「默认要等待确认的新任务」是什么意思。已写入，提交 `8650be6`。

用户一度写成：需要人工确认的新任务默认 `approved`，执行中不确定也进入 `approved`。接着更正：「这里我说错了，是需要人工确认时，进入waiting_hitl状态」。用户说「写入」。提交 `3d0a0ed`。

已写入的默认状态：

- 需要自动执行的新任务，默认 `pending`。
- 需要人工确认的新任务，进入 `waiting_hitl`。
- 自动执行的任务中途遇到不确定，进入 `waiting_hitl`，并更新任务内容。人工确认后变为 `approved`，下轮继续。
- `approved` 只表示 `waiting_hitl` 被人工点了通过。

设计文档第六节仍留着旧句：「新任务默认先写入任务表，等待确认；用户指定为自动的类型才直接执行。」它没有改成状态名。和第二节可以相容，但用词没对齐。改它仍要用户确认。

### 4.10 工作台用法（2026-12-10 16:45）

用户描述使用方法，当时没有说写入设计文档：

先 `npm install -g @shuzheng/okloop`，再 `okloop start`，进入工作台。

1. 数据采集（Receiver）
   - 先创建数据源，每个数据源有 ID。
   - 支持 pull 和 push。
   - pull 配置定时增量拉取的数据文件路径，支持正则。
   - push 接口是 `/api/datasource/otel/<ID>`，需要请求认证。
   - 数据落到 SQLite 的源数据表。用户当时写的是 `~/.okloop/data.db` 和 `events`。
   - pull 要有游标，避免重复和遗漏。
2. Loop
   - 创建 Loop，每个 Loop 有 ID。
   - 每个 Loop 可以选择任意数据源。
   - 配置该 Loop 的两个步骤：定时拉取数据源数据的频率和条数；定时消费上一步生成的待执行任务的频率。
   - Loop 提示词用于 AI 分析增量数据，并写明哪些新任务需要人工确认（新任务直接进入 `waiting_hitl`），以及哪些情况在执行中进入人工确认（从 `running` 进入 `waiting_hitl`）。
   - 第 1 步：定时从源数据表拉增量，记录游标，按提示词分析并生成任务，写入任务表。
   - 第 2 步：定时拉取 `pending` + `approved`，依次执行，更新任务状态，并写执行记录。用户当时把执行记录表叫 `task_logs`。
3. 自进化：todo，预留。
4. 系统中所有 ID 都用 ULID。

当时指出三处对齐：库路径不要写死 `~/.okloop`；现有 id 是整数；数据源、Loop、执行记录还没有表。并问这套使用方法要不要写进设计文档。用户没有直接回答「写入」，而是补充了下面三条。

### 4.11 目录、schema 权威、表名（2026-12-10 16:52 到 17:08）

用户说：

1. `~/.okloop` 是默认目录，可以用参数修改。
2. `docs/schema.sql` 要跟着设计文档更新，以设计文档为准。
3. 需要建表的由助手设计。pull 的文件路径是在平台上让人工填写的。

随后给出一版表设计供确认，并再次询问要不要写进设计文档并同步 schema。用户没有回答那句询问，而是直接定表名并要求落地：

> 表名分别是：datasources、loops、loop_datasources、loops_events、loops_tasks、loops_task_logs、audit_log。
> 其中cursors要分2个表：loop_datasource_cursors、loop_event_cursors
> push 的认证凭证存到每个datasource配置里
> 表结构落地

于是只更新了 `docs/schema.sql`，提交并推送 `9a2f06d`。`DESIGN.md` 没改。

用户点名的是表名、游标拆分、凭证存放位置。下面这些列是落地时补上的设计，用户没有逐列确认：

- `datasources.pull_interval_ms`
- `datasources.config_json` 用来放 push 凭证
- `loops` 的 `analyze_interval_ms`、`analyze_batch_size`、`execute_interval_ms`
- `loop_datasource_cursors` 按实际文件记 `byte_offset`
- `loop_event_cursors` 记 `last_event_id` 和 `last_ingested_at`
- `loops_task_logs` 的状态集合
- `audit_log` 的 `action`、`target_type`、`target_id`、`detail_json`
- 全文索引改为 `loops_events_fts`，绑定整数 rowid，因为 ULID 是文本

如果继续改 schema，这些列可以讨论，不要当成用户逐字定过的字段。

### 4.12 文档位置和拉取（2026-12-14）

- 用户问文档写在哪台电脑哪个目录。答复：现行文档在 Mac mini `~/git/github/okloop/docs/`，`design` 分支。MacBook Pro 当时没有 `docs/`。
- 用户说推送到 GitHub，自己用 MacBook Pro 拉。当时 `design` 已经是 `9a2f06d`，没有未推送提交，所以没有再推。给出的命令是 `git fetch origin design` 和 `git checkout design`。
- 用户要求把所有交流和调研过程写成交接文档，交给 MacBook Pro 上的 Codex。就是本文件。

## 5. 现在各份内容分别处于什么状态

### 5.1 已写入 DESIGN.md

- 定位、口号、和 OkBot 的关系。
- SQLite 主存储，WAL、FTS5，向量可选。JSONL 不当主库。
- 对外只开放采集器 Skill 的入库规范。Loop、游标、任务、HITL 不对外开放。
- 入库库 `ingest(event)`。
- 运行时：数据层自研；采集器和 Loop 以插件形式运行。
- Skill 拆分：采集与分析执行分开。
- 采集器清单。
- 产品入口三层，默认目录，本机 API 边界。
- 管道三层，无 Processor。OpenTelemetry 只当数据格式。准入认证在 Receiver 入口。
- 任务状态机和人工介入，含新任务默认状态。
- audit-log 的记录范围。文档里仍写连字符名称。

### 5.2 已写入 schema.sql，设计文档未同步

`docs/schema.sql` @ `9a2f06d`：

| 表 | 用途 |
| --- | --- |
| `datasources` | 数据源。`mode` 为 pull 或 push。`pull_path` 由人在平台填写，支持正则。push 凭证放在该数据源配置 `config_json` |
| `loops` | 一个 Loop。提示词，第 1 步频率和条数，第 2 步频率 |
| `loop_datasources` | 一个 Loop 可选多个数据源 |
| `loops_events` | 源数据，由原 `events` 改名。ULID。有 `datasource_id` |
| `loops_tasks` | 任务，由原 `tasks` 改名。ULID。有 `loop_id`。状态 CHECK 不变 |
| `loops_task_logs` | 执行记录。每次真正开跑一条 |
| `loop_datasource_cursors` | Receiver 的 pull 游标，按数据源和实际文件 |
| `loop_event_cursors` | Loop 第 1 步分析游标，按 Loop 和数据源 |
| `audit_log` | 人工操作。对应文档里的 audit-log |

另有 `schema_migrations` 和 `loops_events_fts`。

`DESIGN.md` 第二节仍写：v1 核心表是 `events`、`tasks`、`cursors`，另加 `events_fts` 和 `audit-log`。

### 5.3 已讨论，尚未写入设计文档

- 工作台用法全文：创建数据源、pull/push、一个 Loop 的两个步骤、Loop 提示词、自进化预留、ULID。
- 执行记录：用户要求每次执行都写，后来表名定为 `loops_task_logs`。schema 已有，设计文档没有单独一节。
- 每轮拉取 `pending` + `approved`：用户说过，设计文档没有单独成句。
- OpenTelemetry 必填字段对照：建议过，未确认。
- 5 路采集都算 Logs：聊天判断，未确认写入。
- 第 4 条采集器只 ingest、JSONL 原始档案和信封层：用户选了先不写。

### 5.4 已否定、取消或搁下

- Processor 层：用户要求去掉。
- 双 Loop：写入后用户否定并撤回。
- 设计中的多渠道派活、多渠道通知集成：用户要求去掉。
- `PRD.md`：用户要求后又取消。
- 第 5 条重启策略：搁下。
- 自进化：预留，不建表。
- 实体关联、向量检索：后续版本。

### 5.5 实现现状

- `demo` 只有可安装命令、daemon 和 Hello World 页面，不是完整工作台。
- `design` 目前是设计文档和 schema，没有按新表实现 Receiver、Loop、HITL 和页面。

## 6. 任务状态机

```
pending → running → succeeded / failed
              ↓
        waiting_hitl → approved → 下轮继续执行
              ↓
          rejected / cancelled
```

1. 第 2 步只拉 `pending` 和 `approved`。
2. `waiting_hitl` 是等待人工确认，不是 `approved`。
3. `approved` 只表示人工对 `waiting_hitl` 点了通过。
4. 最终态是 `succeeded`、`failed`、`rejected`、`cancelled`。对这些任务点重新执行，变为 `pending`。
5. 自动执行的新任务默认 `pending`。需要人工确认的新任务进入 `waiting_hitl`。
6. 执行中不确定时，从 `running` 进入 `waiting_hitl`，并更新任务内容。
7. 每次真正开跑写一条 `loops_task_logs`。

## 7. 建议的下一步

这些都还要用户确认，不要自行改设计文档或开始实现，除非用户明确要求。

1. 把 `DESIGN.md` 第二节的旧表名，以及工作台用法，在用户确认后写入，并同步资料库笔记。
2. 决定第六节「新任务默认先写入任务表，等待确认」要不要改成第二节的状态名。
3. OpenTelemetry 必填字段对照仍未确认。
4. 第 4 条、第 5 条仍分别是先不写和搁下。
5. 按新 schema 实现工作台之前，先确认字段和页面。不要合并 `demo`，不要发 npm。

## 8. 快速对照

| 问题 | 答案 |
| --- | --- |
| 设计源 | 仓库 `docs/DESIGN.md` 和资料库「OkLoop设计文档.md」 |
| 表名以谁为准 | 用户 2026-12-10 指定并已落地的 `docs/schema.sql`。设计文档第二节还没改 |
| 设计文档和 schema 的关系 | 用户说过 schema 跟着设计文档，以设计文档为准。当前是 schema 先落地 |
| 一个还是两个 Loop | 一个 Loop，里面两个步骤 |
| 待确认状态 | `waiting_hitl` |
| 重新执行后 | `pending` |
| 默认数据目录 | `~/.okloop`，可用参数改 |
| 第三方作品名写进设计文档 | 不要。用户点名的数据格式除外 |
| 未确认就改设计文档 | 不要 |
