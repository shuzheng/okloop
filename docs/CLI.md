# OkLoop v0.10.2 命令行

使用 Node.js 22.13+，推荐使用已验证的 Node.js 24。仓库无需安装第三方运行依赖。

```sh
node bin/okloop.js start
# 也可以先执行 npm link，之后直接运行 okloop start
```

默认以后台进程运行，打开返回的 `loginUrl` 登录。登录链接带有本机凭证，请勿转发、上传日志或截图。页面读取后清除地址栏中的凭证。重新执行 `okloop start` 可取回当前服务的链接。凭证保存在 `~/.okloop/auth.key`（权限 600），重启后仍有效。怀疑泄露时删除该文件再执行 `okloop restart`，旧凭证即失效。

| 命令 | 行为 |
|---|---|
| `okloop init` | 初始化目录、数据库迁移和演示数据，重复运行保留旧数据 |
| `okloop start` | 在当前数据目录启动单实例服务，默认端口 3210 |
| `okloop start --port 0` | 为本次运行自动选择可用端口 |
| `okloop start --foreground` | 前台调试，按 Ctrl+C 退出 |
| `okloop status` | 显示服务状态、地址、PID、启动时间和持久化指标 |
| `okloop stop` / `okloop restart` | 停止或按保存的配置重启当前目录的服务 |
| `okloop daemon-logs` | 最近 30 条服务运行日志，停止后仍可查询 |
| `okloop settings get` | 读取端口、主题和轮播配置 |
| `okloop settings update --json '{"port":3211,"theme":"dark","rotation":true}'` | 保存设置，修改端口后需重启，网页刷新读取显示设置 |

配置路径优先级依次为 `--home DIR`、`OKLOOP_HOME` 和 `~/.okloop`。工作台和 CLI 使用同一目录。每个实例使用独立端口。daemon.log 记录生命周期事件，daemon.json 含私密运行凭证，请勿分享。服务仅绑定 127.0.0.1，建议使用当前用户独享的本地目录。

首次运行在 data.db 中建立 SQLite 业务结构、迁移记录和系统设置。预览模型保存在 workbench_preview 表，旧版预览数据保留。网页在未打开抽屉时约每 2.5 秒检查工作台数据版本。直接打开 `src/web/workbench.html` 使用浏览器独立存储，需保留 `src/web/` 中的脚本、样式和 `src/shared/model.js`。

## 给 AI 的预览资源调用约定

- 先运行 `okloop schema` 获取命令、资源、必填项、字段和动作。所有命令都无交互，成功输出 JSON，失败向 stderr 写 JSON 并以非零状态退出。部分 Node 版本还会输出 SQLite 实验特性提示。
- 用 `list --where '{"enabled":true}' --limit 10 --offset 0` 分页。多个筛选条件按相等且同时匹配处理。返回的 total 是筛选后的总行数。用 `get ID` 获取单条，ID 使用 ULID。
- `create --json JSON` 新建，`update ID --json JSON` 局部更新。也可用 `--stdin` 从标准输入传入 JSON。数组按完整值替换。引用字段传 ID。
- 写操作可加 `--dry-run` 预演和 `--if-revision N` 防止覆盖并发修改。版本冲突后重新读取再决定如何合并。预演产生的 ID 不会保存。删除需要 `delete ID --yes`。引用中的 Skill 和有任务的 Loop 受保护。删除数据源会解除各 Loop 关联、暂停相关定时任务。每个 Loop 要保留至少一个数据源。
- `batch --stdin` 接受 1 至 200 条操作的 JSON 数组，任一失败则整体回滚。包含删除时也需要 `--yes`。对待人工确认任务，仅在用户已授权具体决定时执行 approve 或 reject。
- `status` 返回持久化指标，`snapshot` 返回预览管理库，含命令和路径。不要把密钥写进配置或将完整快照发送给第三方。服务仅监听本机回环地址，页面和业务 API 需要登录凭证。

| 资源 | 操作及说明 |
| --- | --- |
| sources | 增删改查、enable、disable。pull 需要 path。push 可配置格式，页面展示模拟接入地址 |
| schedules | 增删改查、enable、disable、run。配置固定分钟间隔、关联源、Shell 命令或 Agent 提示词 |
| loops | 增删改查、enable、disable、run。sourceIds 顺序控制数据源展示，pins 最多三项。可配置本机 Agent、提示词、Skill 和分析上限 |
| skills | 增删改查，包括目录、只读文件、进化审批偏好 |
| tasks | 增删改查，approve、reject、retry、run。只能编辑待执行或待确认任务的标题和说明。创建时可选择 pending 或 waiting_hitl |
| events | create、list、get。追加事件会增加该源的采集计数 |
| logs | list、get。按 targetId 或 loopId 查询管理操作记录 |
| metrics | list、get。按 Loop ID 查看持久化采集、分析、积压、完成任务、待确认和经验数量 |

## 预览操作示例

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

## 真实定时任务

登录后点击「定时任务」，或先运行 `okloop start` 再用 `jobs`。服务在后台运行，关掉浏览器不影响调度。旧版 `schedules`、`batch` 和独立 HTML 保留预览行为，不会执行命令。真实任务不接受预览资源的批量写入和版本号参数。

```sh
okloop jobs create --json '{"name":"探活","command":"date","intervalMs":60000}'
okloop jobs update ID --json '{"collectRound":true,"sourceId":"PULL_SOURCE_ID","validation":"json","overlap":"skip"}'
okloop jobs create --json '{"name":"早报","kind":"agent","agentId":"AGENT_ID","prompt":"生成早报","cron":"0 9 * * 1-5"}'
okloop jobs list
okloop jobs get ID
okloop jobs update ID --json '{"timeoutMs":90000,"retries":1,"retryDelayMs":5000}'
okloop jobs run ID
okloop jobs run ID --async
okloop jobs enable ID
okloop jobs disable ID
okloop jobs runs ID
okloop jobs result RUN_ID
okloop jobs cancel RUN_ID
okloop jobs delete ID --yes
```

用 agents list 获取 AGENT_ID。ID 来自任务 data.id，RUN_ID 来自运行记录 id。创建和更新支持 --stdin，创建、更新和删除支持 --dry-run。默认等待一次执行完成，失败或跳过以非零退出，Ctrl+C 请求中断。异步只返回当前记录。runs 显示最近 50 次，result 含起止时间、输出、错误、尝试次数及相关 Agent 记录 ID。时间戳和时长均为毫秒。

| 字段 | 约定 |
|---|---|
| name、enabled | 任务名称必填。默认暂停，手动运行不改变计划。暂停会清除待重试记录，当前进程继续至结束，可另行中断 |
| kind、command | 默认 shell，使用 /bin/sh -c 执行可信命令。程序以当前用户权限运行，建议指定绝对路径 |
| agentId、prompt | kind 为 agent 时必填。每次新建会话，遵守 Agent 并发限制，可能产生费用 |
| cwd、timeoutMs | 绝对目录，留空使用主目录或 Agent 工作目录。任务超时覆盖 Agent 超时，默认 120000，范围 1 至 3600000 |
| cron、intervalMs | 非空 cron 优先，按服务本地时区解析分、时、日、月、周。支持数字、*、列表、范围和步长，周日为 0 或 7。日和周同时指定时满足任一即可。清空 cron 切回固定间隔，默认 60000，最短 1000 |
| retries、retryDelayMs | 仅启用时对失败和超时追加 0 至 10 次尝试，默认 0。延迟默认 5000，最短 1000。编辑配置会取消待重试。中断或跳过不重试 |
| overlap | 默认 skip，记录重叠跳过。parallel 允许并行，调度器同时最多运行 32 个任务 |

迁移 004 新增 jobs 和 job_runs。删除任务保留历史。服务每 250 ms 检查到期任务，停机错过多轮时合并为一次，原有固定间隔保持不变。新一轮的执行记录和下一触发时间在启动进程前一并提交。异常中断的尝试标记 interrupted，不自动重放，外部写入是否完成需自行核对。首次迁移 Hermes 时先用独立输出和游标，切换前避免两个调度器同时写同一目录。

## 本机 Agent

先执行 `okloop start`。所有 Agent 操作通过同一数据目录的服务进行。工作台登录凭证可启动本机进程，仅供本人使用。升级后请重启旧服务。检测只检查服务 PATH 中的可执行文件，配置需手工保存。

```sh
okloop agents detect
okloop agents create --json '{"name":"Codex","type":"codex","command":"codex"}'
okloop agents create --json '{"name":"Claude Code","type":"claude","command":"claude"}'
okloop agents list
okloop agents get ID
okloop agents update ID --json '{"timeoutMs":120000,"concurrency":1}'
okloop agents run ID --json '{"prompt":"只回复 OK"}'
okloop agents run ID --async --json '{"prompt":"继续","sessionId":"SESSION_ID"}'
okloop agents runs ID
okloop agents result RUN_ID
okloop agents cancel RUN_ID
okloop agents delete ID --yes
```

用返回的 data.id 替换 ID，运行结果的 id 是 RUN_ID，sessionId 是 OkLoop 会话 ID。新会话省略 sessionId。默认等待结果，失败以非零状态退出，Ctrl+C 请求中断。异步模式立即返回记录，使用 result 查询最终状态。runs 列出最近 50 次。创建、更新、运行支持 --stdin 输入 JSON。创建、更新和删除可用 --dry-run 验证。

| 配置 | 含义 |
|---|---|
| name、command | 必填。填写可执行文件名或绝对路径，参数另填 |
| type | codex、claude、custom，默认 custom |
| args、cwd | 额外参数字符串数组，默认空。工作目录为已存在的绝对路径，默认用户主目录 |
| timeoutMs、concurrency | 1 至 3600000 毫秒，默认 120000。每配置并发 1 至 32，默认 1，超限或会话忙时拒绝调用 |

Codex 使用 exec 的 JSON 事件和只读沙箱参数，Claude Code 使用非交互 JSON 输出并默认关闭工具。两者使用各自已有的登录环境，支持原生会话恢复。恢复失败时可显式传入 `"rebuild":true` 重建，不自动重试。自定义程序从 stdin 读取提示词，stdout 返回文本，续聊使用历史重建。重建选取最近 10 轮成功对话，单条截取末尾 8000 字符，历史合计上限 32000 字符。

测试会以当前用户权限真实运行程序。请仅使用可信命令，避免将密码写入参数。配置和运行历史（含提示词、回复及错误）保存在 data.db 的 agents 和 agent_runs 表，删除配置保留历史。主动中断、超时和正常停服时，macOS 按进程组终止。若服务被强杀，重启后将未完成记录标为 interrupted，需另行检查残留进程。

## 模拟范围

配置、手工事件、管理动作和审批会持久化。旧版 schedules run 只记录模拟运行时间，任务 run 模拟完成，Loop run 模拟推进消费游标并处理一条可执行任务。正式 Receiver、任务执行和个人 Skill 写入由 core 命令管理。

网页的 2× 动画和「运行一轮」在标签页内模拟增量，临时任务、图表和动态不写回数据库。使用 `okloop live` 或 `okloop live --port 3210` 查看服务端最近收到的浏览器预览，含时间戳、各阶段工作量、趋势、数据源、任务、经验和最近 25 条动态。多标签页以最近一次上报为准。浏览器关闭后快照可能过时，服务重启后清空。preview- 前缀标识临时任务，仅用于展示。展示哪些 Loop 属于浏览器视图偏好。

## v0.5.0 数据采集

服务启动后使用 okloop core 资源.操作 [ID] [--json JSON | --stdin]。删除加 --yes。okloop schema 中的 core 列出操作。正式数据与预览隔离。

```sh
okloop core receiver.create --json '{"name":"agent","root":"/tmp","pattern":"message-*.jsonl","enabled":true}'
okloop core receiver.create --json '{"name":"push","mode":"push","format":"json","enabled":true}'
okloop core receiver.events --json '{"q":"关键词"}'
okloop core receiver.event EVENT_ID
okloop core receiver.eventDelete EVENT_ID --yes
```

POST /api/datasource/otel/ID 携带 Authorization Bearer 凭证。仅新建或 rotate 时返回令牌。格式为 jsonl、json 或 otlp（OTLP JSON 日志）。文件根目录使用绝对路径，match 选 glob 或 regex。单轮每文件最多 16 MiB，JSONL 需换行，非法行记入 intake_errors。按源和事件标识去重，无标识时使用原始 JSON 哈希。轮转后的旧文件需仍能被规则匹配。

## v0.6.0 个人 Skill

okloop core personal.create --json '{"name":"me","root":"/absolute/path"}' 导入已有目录。init 为 true 时初始化空目录。info 查看文件列表和 Git 状态，preview 指定 file，test 指定 file 和 agentId，后者会将该文件内容作为提示词发送给真实模型。readonly 为相对路径数组。approval 默认开启，commit 和 push 默认关闭。

## v0.7.0 Loop 分析

okloop core flow.create --json '{"name":"工作","sourceIds":["SOURCE"],"skillId":"SKILL","analyzeAgent":"AGENT","first":"all"}'。first 可取 now，首次绑定从现在开始。enabled 默认为 false，各阶段 analyze、execute、evolve 分别配置后缀 Agent、Prompt、Trigger、IntervalMs。

触发方式 Trigger：auto（默认，上游产出就绪就运行）、timer（就绪且距上次运行满 IntervalMs 才运行，IntervalMs 默认 3600000，范围 1 分钟至 30 天）、manual（只手动）。后台每 15 秒兜底检查一次启用的 Loop，只做只读查询，就绪时才调用 Agent。分析与执行可并行，各阶段自身串行，共享 Agent 时受并发上限约束。

分析按采集批次消费。一次 Pull 采集或一次 Push 请求是一个批次，采集中的批次不会被读取。有采集轮次时，自动分析要等这一轮定时任务全部结束、数据源拉取完成，并且分析空闲。没有采集轮次任务时，新批次入库后分析空闲即运行，analyzeMaxEvents（默认 200，1 至 1000）仅限制单次输入。按完成顺序取整批，单批超过上限时才拆开，剩余部分下一轮处理。游标按入库顺序推进，不会重复或遗漏。旧字段 batch 和各阶段 WindowMs 已移除，传入会报错。

分析时自动召回相关上下文：同会话（sessionId 等字段）和同发送人的历史事件、关键词命中的历史事件（共最多 24 条），以及未完成任务和与这些事件关联的任务。flow.history 每轮分析记录 input（batches、events、deferred）和 recall（召回的事件及原因、任务 key、检索词）。分析和自进化 Agent 以只读权限运行，可按需读取个人 Skill 目录里的 references。

flow.status ID 返回各阶段 running 和 ready 状态、触发方式、下一轮分析事件数 nextBatch、分析是否在等采集轮次 waitingCollect、可执行和等待重试的任务数、自进化待处理条数和人工纠正数，用于排查“为什么没跑”。flow.round ID 手动运行一轮。阶段异常时自动重试间隔从 5 秒递增至最多 5 分钟。requireApproval 默认 true。flow.analyze ID 手动分析，flow.history ID 查决策，flow.cursors ID 查进度。模型必须返回 decisions 数组，每项含 action、key、content、布尔 confirm、reason 和 eventIds，type 由 Agent 自主命名或匹配已有规则，覆盖本批全部事件。提示词总长上限 65536 字符，放不下时先裁剪历史和任务，再按数据源顺序缩小本批。monitor.overview 的 nextBatch 同上。

不必枚举任务。Agent 从任务目标和个人 Skill 中选择处理方式，自动生成的类别存为 `auto:类别名`，不会因为同名获得工具权限。flow.update 在有阶段运行时不再报错：校验通过后返回 pendingApply=true，当前阶段结束后自动生效，期间不启动新阶段，手动运行会拒绝。flow.status 和 flow.list 也带 pendingApply。任务规则推荐用 taskRules 传 Markdown 表格原文，列为 规则、什么时候用、人工确认（始终确认/由分析判断/无需确认）、权限（无/只读/可写）、允许工具、执行 Agent（名称）、执行说明，表格外文字为补充说明。保存时解析成 taskTypes，key 由规则名生成（rule_ 加哈希），格式错误会报行号。示例：okloop core flow.update ID --json '{"taskRules":"| 规则 | 什么时候用 | 人工确认 | 权限 |\n|---|---|---|---|\n| 问题排查 | 查日志定位问题 | 无需确认 | 只读 |"}'。也可直接传 taskTypes 数组，此时会反向生成 taskRules。taskTypes 是数组，每项：key（小写字母开头，如 multica_issue）、name、description（什么时候用，给分析看）、prompt（执行规则）、agentId（留空用 executeAgent）、confirm（always 始终确认；agent 由分析判断；never 无需确认）、access（none 无工具，默认；read 只读；write 可执行外部操作）、allowedTools（write 时允许的 Claude Code 工具，如 ["Bash(multica *)"]；留空则不限工具）。未填 confirm 时按 always。配置了类型后，分析选不出类型的任务一律进入 waiting_hitl。requireApproval 为 true 时所有新任务仍需确认。示例：okloop core flow.update ID --json '{"taskTypes":[{"key":"multica_issue","name":"创建 Multica issue","description":"群里有人提需求或报 bug","prompt":"先查重再创建","access":"write","allowedTools":["Bash(multica *)"],"confirm":"always"}]}'。

## v0.8.0 任务执行

flow.execute ID 按队列执行可执行任务：已批准优先，再按创建顺序，每轮最多 10 个，串行执行。每个任务按类型选择 Agent、执行规则和权限，自动分类的任务默认由 executeAgent 只读处理。执行 Agent 收到任务、事件依据、第几次尝试和幂等键 idempotencyKey（okloop-任务 ID），外部操作前应用它查重。执行器明确返回 failed 时，按 executeRetries（默认 2，0 至 5）自动重试，间隔 1、4、16 分钟递增，用完后保持 failed。进程异常导致结果不确定时不自动重试，转为待核对。默认只允许自动检测到的内置命令且无额外参数。trustExecutor 显式允许受信自定义执行程序，程序以当前用户身份运行。work.list [LOOP_ID]、work.inbox、work.detail TASK_ID 查阅任务，任务含 task_type、attempts 和 retry_at。work.done TASK_ID --json '{"text":"已在企信回复：我看下"}' 用于人已经做过的任务：待确认、待执行、已批准或失败的任务直接记为 succeeded，不调用 Agent。text 可选，写成结果「人工已处理：text」并追加到 feedback，同时写一条执行记录（agent_run_id 为空）和审计 manual_done。自进化把它当作人工处理的样本，计入人工纠正，会触发进化。运行中的任务要先取消。work.retype TASK_ID --json '{"type":"rule_xxx"}' 把待确认、待执行、已批准或失败的任务改归到另一条规则，权限和执行说明随规则变化，写审计 retype。work.inbox 每项带 typeName 和所在 Loop 的规则列表 types（key、name、access、confirm）。work.approve、reject、cancel、edit、supplement、retry、rerun 均以 work. 开头并传 TASK_ID，修改和补充用 text，retry 和 rerun 会清零尝试次数。结果不确定时需先核对并在批准时传 verified=true。执行器返回 status（succeeded、failed、waiting_hitl）和 result 字符串。work.audit 查看干预记录。

## v0.9.0 自进化

数据源用 `okloop core receiver.update SOURCE_ID --json '{"ownerId":"本人发送者ID"}'` 声明身份。仅当事件 senderId（缺失时使用 authorId）匹配且无机器人角色和代发标记时作为本人发言。其他人和身份未明的内容只提供背景。

`okloop core flow.update LOOP_ID --json '{"evolveMaxWaitMs":86400000,"evolveApproval":true}'` 设置最长等待和审批。Loop 或 Skill 任意一处开启审批即需确认，系统也会检查提示词中的常见强制审批表述。请以开关明确约束。flow.status 的 evolve.approval 显示实际审批要求。flow.history 的 input 和 taskIds 显示本轮数据量与关联任务。


flow.evolve LOOP_ID 消费上次检查点之后的事件、分析、执行和反馈。自动运行条件（任一满足）：有人工纠正（拒绝、修改、补充、取消）；待处理的分析和执行结果累计达到 evolveMinItems（默认 10）；工作事件达到 evolveMinEvents（默认 10）；最早一条待处理事件或结果已超过 evolveMaxWaitMs（默认 24 小时）。evolveIntervalMs 只负责定时模式的运行间隔。手动运行不受条件限制。Agent 返回 lessons 数组，每项包含 topic、body、personal（个人偏好标 true）、evidence（本人事件、人工操作或已成功或失败的执行记录 ID 数组）。同一任务只算一次，未关联任务的本人事件按会话去重，无会话时按批次去重。个人偏好不能用执行结果作证。同主题同内容至少两个独立依据才生成变更。evolution.lessons SKILL_ID、evolution.list SKILL_ID、evolution.detail PATCH_ID、evolution.approve PATCH_ID、evolution.reject PATCH_ID、evolution.rollback PATCH_ID 和 evolution.forget LESSON_ID。每条经验用 file 指定 references 下的 Markdown 原文，heading 可选，须为唯一的小节标题。归属不明时留作候选。有索引的技能库仅写已有文件。每个目标独立生成补丁，patches 返回全部 ID，patch 为首个 ID。脱敏采用模式匹配，默认人工审批。Git 自动提交限定该文件，启用 push 会推送当前分支，请使用独立仓库。冲突拒绝覆盖。若状态停留 writing，先核对文件与变更详情。

### 无任务的工作复盘

```sh
okloop core flow.update LOOP_ID --json '{"evolveTrigger":"auto","evolveMinEvents":10,"evolveMinItems":10,"evolveMaxWaitMs":86400000}'
okloop core flow.status LOOP_ID
okloop core flow.evolve LOOP_ID
okloop core flow.history LOOP_ID
okloop core evolution.lessons SKILL_ID
okloop core evolution.list SKILL_ID
```

第三条命令会调用真实 Agent，推进进化游标，可能产生费用与变更。仅检查就绪情况时只执行第二条。自动运行需要启用 Loop 并配置进化 Agent。状态中的 `evolve.events` 是待复盘事件数，`items` 是待复盘的分析与执行记录数。不要把两者相加作为独立验证次数。

进化输入的 `threads[].previous` 为历史片段，`current` 引用本轮事件。模型可将对方明确反馈的 ID 放入 `outcomeIds`，将本人回复放入 `evidence`。历史记录的 `detail.conversations` 是传入的会话组数，`detail.outcomeLinks` 保存关联的本人回复与结果事件 ID。用 `okloop core receiver.event EVENT_ID` 核对原文。关联本身不证明问题已解决。

只把事件当本人工作记录、不据此单独建任务时，使用 `okloop core receiver.update SOURCE_ID --json '{"recordOnly":true}'`。默认关闭。分析若只引用这类事件，服务端会丢掉创建任务的决定并推进游标。任务还引用了其他数据源的事件时，这些记录仍可作为背景。
只对确认为自己专用的非聊天操作日志使用 `okloop core receiver.update SOURCE_ID --json '{"personalActivity":true}'`。默认关闭。开启后，符合条件的无发送者操作可支持方法经验，不用于证明个人偏好。禁止对多人共用或混合来源启用。

## v0.10.0 Playground 与运行监控

okloop core monitor.overview 查询 SQLite 正式运行指标，monitor.errors 查最近 100 条异常。24 个小时桶按入库、建单、执行完成和提案创建时间计算。执行成功率为 task_logs 中成功数除以成功与失败之和。介入率为有人工审计操作的去重任务数除以所有任务数。agent_runs 的耗时取有样本的已结束记录均值，Token 只加总返回用量的调用，Claude 含缓存创建及读取。无样本时返回 null。预览 live 命令仍只用于演示。

```sh
okloop core monitor.compare --json '{"ids":["EVENT_ID"],"a":{"prompt":"包含「项目」 人工确认"},"b":{"prompt":"排除「已处理」 沉淀「先核对进度」"}}'
```

Playground 只读历史文本（每条前 2000 字），使用独立内存对象，不调用 Agent 或工具。规则模拟只识别上述包含、排除、人工确认、需审批、沉淀语法，默认全部创建。提供 a.decisions 和 b.decisions 数组可对比两份已有模型决策。模拟执行只记录预期动作，经验差异为文本预览。

Claude Code 可写执行加载操作护栏。普通批准不解除风险拦截。核对 work.detail 中的 risk.operation 后，可对该任务的同一条操作授权一次，五分钟内有效。

分析会续用该 Loop 上一次成功的分析会话，连续 20 轮后新开会话。flow.history 的 sessionId 是本轮分析会话。任务的最近执行结果在下一轮分析的 outcomes 里。

## 工作成效与事项

```sh
okloop report today
okloop report yesterday --loop LOOP_ID
okloop report weekly
okloop report timeline LOOP_ID --from 1798190000000 --to 1798276400000
okloop report effects LOOP_ID --json '{"period":"weekly"}'
okloop report review LOOP_ID --json '{"metric":"precision","sample":"TASK_ID","value":1}'
okloop report replay LOOP_ID --json '{"samples":[{"id":"EVENT_ID","expected":true}],"variants":{"hermes":[true],"okloop":[false]}}'
okloop report ask LOOP_ID --json '{"period":"today","question":"今天做了哪些工作？"}'
okloop report rounds
okloop core receiver.update SOURCE_ID --json '{"role":"record"}'
okloop core items.list LOOP_ID
okloop core items.detail ITEM_ID
okloop core items.update ITEM_ID --json '{"state":"done"}'
okloop core flow.versions LOOP_ID
okloop core flow.restore LOOP_ID --json '{"version":"VERSION_ID"}'
okloop core work.authorize TASK_ID --json '{"requestId":"REQUEST_ID"}'
okloop mcp
```

时间段使用毫秒时间戳，含起点、不含终点。summary、timeline 返回同一份结构化数据，含该时间段内变更的任务、当前全部待确认、阶段记录、事项历史和各源事件数。ask 调用分析 Agent，可能产生费用。mcp 提供 stdio 只读工具，不开放审批、执行或写入。

review 可用 detection、missing、duplicate、precision、recall、autonomy、accuracy。比例指标用 1 表示符合，计数指标用 1 表示发生，0 表示相反。同一 Loop、指标、样本编号重复提交会覆盖，按最后标注时间计。replay 按样本顺序比较已有的布尔预测，不运行外部命令。

定时任务默认不加入采集轮次。validation 支持 auto（识别显式错误）、json（还要求完整 ok=true）、archive（还校验本轮声明写入的归档存在且非空）及 exit（仅退出码）。绑定的数据源暂停时该采集任务跳过自动调度。
