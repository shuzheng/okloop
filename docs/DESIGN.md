# OkLoop 运行架构

2026-12-16 · [开发与验收计划](ROADMAP.md) · [历史方案](DESIGN-legacy.md)

## v0.2.0 基础

本地优先，Node.js 22.13+，CommonJS，使用 node:sqlite 与 node:test。`bin/okloop.js` 是可执行入口，`src/cli.js` 负责命令参数和 JSON 输出，`src/server/` 负责存储、服务与进程管理。原生工作台位于 `src/web/`，前后端共用 `src/shared/model.js`。npm 包直接分发源码，测试使用临时目录隔离。开发改动按版本台账验收，命令失败返回非零退出码，测试禁止写真实用户库。时间戳使用 UTC，界面用本地时间。

同一数据目录共用一个后台服务。目录优先级依次为 --home、OKLOOP_HOME、~/.okloop。仅监听 IPv4 回环地址。预览命令直接访问本地文件，正式 agents、jobs 和 core 命令经认证访问服务，浏览器使用带凭证的本机 API。运行日志不记录凭证、提示词或请求体。

工作台保留按 Loop 排列的数据流、四角趋势图、深浅主题和移动端纵向布局。管理入口覆盖数据源、定时任务、Loop、任务中心、个人 Skill 和系统设置。待办跨 Loop 汇总。2× 只影响演示。预览数据单独保存，禁止把模拟数据当成可执行调度配置。

## v0.10.0 模块边界

- Agent 适配器调用本机 Codex、Claude Code 或自定义 CLI，统一输入、会话恢复、超时、取消和日志。按进程参数传值，避免把用户提示词拼进 Shell。
- Scheduler 负责按计划调用 Shell 或 Agent 运行采集器。Receiver 独立拉取 JSONL 文件或接收认证推送。迁移 Hermes 时可以先沿用其采集和落盘。
- 多个 Loop 共享源事件，各自维护消费游标。分析阶段读取个人 Skill，根据提示词生成任务。执行阶段使用同一 Skill，按序处理待执行和已批准任务。新任务和执行中的任务都能进入 waiting_hitl。自进化阶段结合执行记录和反馈，在用户配置的个人 Skill 目录内生成候选变更，遵守只读规则与审批配置。

## 数据契约

[数据库结构](schema.sql) 随 src/server/migrations 逐版升级。主要业务 ID 为 ULID。events 以数据源和上游 ID 去重，内部消费顺序使用 SQLite rowid，避免同一毫秒的随机 ULID 排序问题。事件保持追加写入，不能单独重排 rowid。文件游标以实际路径、文件标识、偏移和边界指纹跟踪。任务与原始依据通过 task_events 关联。

每个 Loop 使用独立的 loop_event_cursors 和 evolution_offsets。分析决策同游标一次提交。外部执行开始前持久化 running 和 task_logs，结果不确定时需要人工核对。进化候选保存在 lessons，文件提案和版本快照保存在 patches。进化写入仅限 references/okloop.md，使用旧内容比对与同目录重命名。跨数据库、进程、Git 和文件系统的操作无法保证单事务，异常退出后应核查未完成记录。

工作台的本机监控从 monitor.overview 读取正式数据，演示动画使用 workbench_preview。Playground 在进程内使用独立临时对象比较规则或给定输出，没有 Agent、文件和调用外部服务的接口。
