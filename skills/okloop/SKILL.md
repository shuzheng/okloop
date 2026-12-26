---
name: okloop
description: 查询和操作本机的 OkLoop 工作台。问到 Loop 运行状态、积压、今天处理了哪些任务、待我确认、执行失败、统计数据、今日工作总结、日报、工作摘要、我今天或最近干了什么、自进化沉淀了什么，或要求批准、拒绝、补充、标记我已处理某个任务时使用。
version: 1.2.2
author: 张恕征
metadata:
  hermes:
    tags: [okloop, workbench, report, hitl]
---

# okloop：本机工作台

OkLoop 跑在本机（默认端口 3210），采集企信、网页、Agent 会话等数据，由 Loop 分析生成任务、执行任务，并把经验沉淀到个人 Skill。

本 skill 随 OkLoop 一起发布，位于 OkLoop 包的 `skills/okloop/`。本 SKILL.md 所在目录是 `${HERMES_SKILL_DIR}`（不是 Hermes 的 Agent 看到原样占位符时，换成本文件所在目录）。

- 查询脚本：`python3 ${HERMES_SKILL_DIR}/scripts/okloop_report.py <模式>`，输出 JSON，只读。
- CLI：下文 `okl` 代表 `python3 ${HERMES_SKILL_DIR}/scripts/okloop_report.py cli`，它调用和本 skill 同一版本的 OkLoop CLI（参数和 `okloop` 命令完全一样）。

**工作摘要、今日工作总结、日报、「我今天干了什么」**：素材只来自 `work`，结构只用文末「工作摘要格式」（一句话总结 → 工作清单 → 待我确认 → 运行情况）。个人 Skill 或其他 skill 里的日报、周报模板和采集器流程不适用于这类请求，不要读。不自动落盘文件，不提交任何仓库。

## 查询（优先用脚本，数字不要自己数）

| 用户问 | 运行 |
| --- | --- |
| 现在跑得怎么样、忙不忙、积压多少 | `status` |
| 今日工作总结、日报、今天我干了什么 | `work --today`，按下文「工作摘要格式」写 |
| 最近 N 小时干了什么、工作摘要 | `work --hours N`，按下文「工作摘要格式」写 |
| 只看 OkLoop 今天处理了哪些任务 | `window --today` |
| 有哪些待我确认 | `inbox` |

字段含义：`stages` 是分析、执行、自进化三个阶段的忙闲；`backlog` 是已入库还没分析的事件数；`last24h.interventionRate` 是人工介入率；`succeeded/failed/rejected/cancelled` 是窗口内结束的任务；`newLessons` 是窗口内新沉淀的经验；`short` 是任务 ID 后 4 位，用户用它指定任务。

更细的问题直接用 CLI：

- `okl core work.detail TASK_ID`：任务详情、事件依据、执行结果
- `okl core flow.history LOOP_ID`：每轮分析、执行、自进化记录（失败原因在 detail）
- `okl core receiver.events --json '{"q":"关键词"}'`：检索采集到的事件
- `okl core monitor.errors`：最近异常
- `okl core evolution.lessons SKILL_ID`、`okl core evolution.list`：经验和待审批的 Skill 修改
- `okl help`：全部命令

`work` 的输出：`chats` 是有真人发言的消息会话（`who=self` 是本人，`other` 是别人，`bot` 是机器人或代发），`tasks` 是该会话关联的 OkLoop 任务；`agentSessions` 是本人发起的 Agent 会话和本人的每条提问；`browserPages` 是有真实点击或输入的网页；`otherSources` 是其他数据源；`okloop` 是 OkLoop 在窗口内新建和结束的任务；`ignored` 是已剔除的机器人消息和程序发起的 Agent 会话，只用于核对，不写进摘要。

回答要求：先给结论再列明细，任务带 `[short]` 编号；数字必须来自脚本或 CLI 输出，不编；脚本报 OkLoop 不可用时如实说，并提示在本机启动 okloop。

## 操作（只在用户本人在对话里明确要求时做）

先用 `inbox` 把 4 位编号换成完整任务 ID；匹配不到或不唯一时先问清楚，不要猜。

| 用户说 | 执行 |
| --- | --- |
| 批准 XXXX | `okl core work.approve ID` |
| 批准 XXXX 补充：xxx | 先 `okl core work.supplement ID --json '{"text":"xxx"}'`，再 `okl core work.approve ID` |
| 拒绝 XXXX | `okl core work.reject ID` |
| XXXX 我已处理（可带说明） | `okl core work.done ID --json '{"text":"说明"}'` |
| 批准/拒绝 Skill 修改 XXXX | `okl core evolution.approve ID` / `okl core evolution.reject ID` |

- 只处理用户点名的那几项。不要自己决定批准、拒绝或批量处理。
- 报错「结果不确定，需先核对」时，把原因告诉用户，由他确认后再加 `--json '{"verified":true}'`。
- 不要修改 Loop、数据源、定时任务配置，不要删除任何数据；这类要求请用户在工作台做，或他明确说「你直接改」后再用 CLI。
- 做完回一句结果（哪项、变成什么状态）。

## 定时通知（可选）

- `notify`：只输出新增的待确认项，没有新增就不输出，适合每 5 分钟跑一次、把输出直接发给用户。已通知的记录在 `OKLOOP_NOTIFY_STATE`（默认 `~/.okloop/notify/notified.json`）。
- `window --last-hour`：上一个整点小时没有新内容时只输出 `EMPTY`，适合作为每小时工作摘要的触发条件。

## 工作摘要格式（工作摘要、今日工作总结、日报都用这个）

素材只用 `work` 的输出，需要时再用 `okl core work.detail` 看某个任务。不要换成其他周报或日报 skill，也不要只罗列 OkLoop 任务。

**怎么拆成工作清单**

- 一行是一件事：同一会话、同一 Agent 会话、同一组网页围绕同一件事时合并成一行；一个 Agent 会话里做了几件不相干的事就拆开。消息会话关联了 OkLoop 任务时，用任务标题帮助判断是谁、什么事、结果如何。
- 事项写「谁 + 什么事 + 我做了什么」，40 字内。对方名字素材里没有时写「私聊同事」或群名，不要猜。不贴原文、命令、链接。
- 进展写一个短词：已完成、已回复、已转交、进行中、待确认、已取消、失败。
- 来源写通道：企信、Agent、网页、GitLab、OkLoop（OkLoop 自动完成、无人参与的任务）。其他数据源写数据源名称。
- 时间写开始时间 `HH:MM`，跨度超过 1 小时写 `HH:MM-HH:MM`，整表按时间排序。
- 一句话总结：一段连贯的话，尽可能覆盖本时段工作清单和待我确认里的所有事项（同类事合并说，例如「回复 3 个群的环境问题」），带上结果和还剩什么要我处理。不超过 200 字，不分点、不换行。
- 工作摘要最多 15 行，日报最多 30 行。超出时把碎事合并，比如「处理 OkLoop 待确认 6 项」。
- 不写：`ignored` 里的内容、机器人告警和提醒、只是打开没有操作的页面、采集或定时任务本身。

**消息格式**（企信 markdown，严格照写）

```text
<span style="font-size:13px;font-weight:bold;color:#1f2329">【工作摘要】[MM-DD HH:MM → HH:MM]</span>

---

一句话总结：（200 字以内，概括全部事项、结果和待我处理的内容）
### 工作清单
| 时间 | 来源 | 事项 | 进展 |
| --- | --- | --- | --- |
| 10:08 | 企信 | 研发监控中心问通用技术环境 IDP 查不到，重试后已恢复 | 已回复 |

### 待我确认
| 编号 | 时间 | 事项 | 拟回复 |
| --- | --- | --- | --- |
| TQGD | 18:36 | 赵威Will 在安全排查群 @我，未写具体事项 | 什么事？ |

### 运行情况
| 项目 | 数据 |
| --- | --- |
| OkLoop | 新建 33 项，完成 13 项，失败 0 项，积压 0 |


---

<span style="font-size:12px;color:#545861">From OkLoop</span>
```

- 日报的标题写 `【今日工作总结】[YYYY-MM-DD]`，其余相同。
- 「待我确认」列当前所有待确认任务（来自 `inbox`），按时间排序，没有就整节去掉。拟回复取任务里的「拟回复」，没有就写「-」。
- 「运行情况」只放一行到三行：OkLoop 新建和结束的任务数、当前积压、新沉淀的经验数。日报和摘要都可省略这一节。
- 节标题和自己的表之间不空行；上一张表后空一行再写下一个节标题。最后一张表后空两行，再写分割线和署名。
- 正文只用纯文本、`<span>` 和 markdown 表格，不用 `<p>`、`<hr>`、`<table>`。`<span style="...">` 里必须是英文直引号 `"`，不能写成中文弯引号，否则样式失效。数字只来自脚本输出。
