# OkLoop 工作台管理预览

使用 Node.js 22.13+，推荐使用已验证的 Node.js 24。仓库无需安装第三方运行依赖。

```sh
node bin/okloop.js start
# 也可以先执行 npm link，之后直接运行 okloop start
```

服务在前台运行，打开输出中的 http://127.0.0.1:3210 。用 Ctrl+C 退出服务。通过 `--port` 指定其他端口。网页在未打开抽屉时约每 2.5 秒检查配置版本。直接打开 docs/workbench.html 使用浏览器独立存储，需保留同目录下的 model.js 和 management.js。

管理命令可在浏览器和服务都关闭时使用。首次使用会自动在 `~/.okloop/data.db` 创建独立的 `workbench_preview` 表并填入演示数据。通过 `OKLOOP_HOME` 选择独立目录。工作台和 CLI 要用同一目录。当前采用单行 JSON 与 SQLite 事务保存预览模型，未迁移设计稿中的业务表。数据规模较大时不宜用作事件仓库。

## 给 AI 的调用约定

- 先运行 `okloop schema` 获取命令、资源、必填项、字段和动作。所有命令都无交互，成功输出 JSON，失败向 stderr 写 JSON 并以非零状态退出。部分 Node 版本还会输出 SQLite 实验特性提示。
- 用 `list --where '{"enabled":true}' --limit 10 --offset 0` 分页。多个筛选条件按相等且同时匹配处理。返回的 total 是筛选后的总行数。用 `get ID` 获取单条，ID 使用 ULID。
- `create --json JSON` 新建，`update ID --json JSON` 局部更新。也可用 `--stdin` 从标准输入传入 JSON。数组按完整值替换。引用字段传 ID。
- 写操作可加 `--dry-run` 预演和 `--if-revision N` 防止覆盖并发修改。版本冲突后重新读取再决定如何合并。预演产生的 ID 不会保存。删除需要 `delete ID --yes`。引用中的 Skill 和有任务的 Loop 受保护。删除数据源会解除各 Loop 关联、暂停相关定时任务。每个 Loop 要保留至少一个数据源。
- `batch --stdin` 接受 1 至 200 条操作的 JSON 数组，任一失败则整体回滚。包含删除时也需要 `--yes`。对待人工确认任务，仅在用户已授权具体决定时执行 approve 或 reject。
- `status` 返回持久化指标，`snapshot` 返回整个管理库，含命令和路径。不要把密钥写进配置或将完整快照发送给第三方。服务仅监听本机回环地址，同机其他进程可读取配置。

| 资源 | 操作及说明 |
| --- | --- |
| sources | 增删改查、enable、disable。pull 需要 path。push 可配置格式，页面展示模拟接入地址 |
| schedules | 增删改查、enable、disable、run。配置固定分钟间隔、关联源、Shell 命令或 Agent 提示词 |
| loops | 增删改查、enable、disable、run。sourceIds 顺序控制数据源展示，pins 最多三项。可配置本机 Agent、提示词、Skill、分析上限和三个阶段的周期 |
| skills | 增删改查，包括目录、只读文件、进化审批偏好 |
| tasks | 增删改查，approve、reject、retry、run。只能编辑待执行或待确认任务的标题和说明。创建时可选择 pending 或 waiting_hitl |
| events | create、list、get。追加事件会增加该源的采集计数 |
| logs | list、get。按 targetId 或 loopId 查询管理操作记录 |
| metrics | list、get。按 Loop ID 查看持久化采集、分析、积压、完成任务、待确认和经验数量 |

## 操作示例

```sh
okloop schema
okloop loops list
okloop tasks list --where '{"status":"waiting_hitl"}' --limit 5
okloop sources create --json '{"name":"研发消息","path":"~/logs/*.jsonl","icon":"chat"}'
okloop schedules create --json '{"name":"每日报告","kind":"agent","agent":"codex","command":"汇总今日工作","minutes":1440}'
okloop skills create --json '{"name":"工作经验","path":"~/skills/work","approval":true}'
okloop batch --dry-run --stdin <<'JSON'
[{"resource":"sources","action":"create","data":{"name":"测试推送","mode":"push","format":"otlp"}}]
JSON
```

在后续命令里，将变量替换为查询到的真实 ID。使用批处理中的 `attach` 字段可以在创建源时同步关联指定 Loop。编辑源时 `attach` 是完整关联列表，省略则保持原关联。

```sh
okloop loops update "$LOOP_ID" --json "{\"sourceIds\":[\"$SOURCE_ID\"],\"pins\":[],\"skillId\":\"$SKILL_ID\"}" --dry-run
okloop events create --json "{\"sourceId\":\"$SOURCE_ID\",\"name\":\"新的评审意见\"}"
okloop tasks approve "$TASK_ID"
okloop logs list --where "{\"targetId\":\"$TASK_ID\"}"
```

## 模拟范围

配置、手工事件、管理动作和审批会持久化。定时任务 run 只记录模拟运行时间，任务 run 模拟完成，Loop run 模拟推进消费游标并处理一条可执行任务。此版本没有后台调度器、文件采集器、Push 接收端或真实 Agent 运行器，也不会写入个人 Skill 目录。

网页的 2× 动画和「运行一轮」在标签页内模拟增量，临时任务、图表和动态不写回数据库。使用 `okloop live` 或 `okloop live --port 3210` 查看服务端最近收到的浏览器预览，含时间戳、各阶段工作量、趋势、数据源、任务、经验和最近 25 条动态。多标签页以最近一次上报为准。浏览器关闭后快照可能过时，服务重启后清空。preview- 前缀标识临时任务，仅用于展示。主题、缩放和展示哪些 Loop 属于浏览器视图偏好。
