# OkLoop

**把每天散落的工作记录，变成有依据、能审批、可追踪的 AI 任务。**

[English](README_en.md) · [快速入门](#快速入门) · [接入真实数据](docs/SETUP.md) · [CLI 手册](docs/CLI.md) · [设计文档](docs/DESIGN.md) · [开发计划](docs/ROADMAP.md) · [更新日志](docs/CHANGELOG.md)

[![npm](https://img.shields.io/npm/v/@shuzheng/okloop.svg)](https://www.npmjs.com/package/@shuzheng/okloop)
![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22.13.0-43853d)
[![MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

OkLoop 是一个运行在本机的 AI 自动化工作台，提供浏览器界面和命令行。它从文件或 HTTP 接收工作事件，调用你已安装的 Codex、Claude Code 或自定义 CLI 分析增量数据，按审批规则执行任务，并把经过验证的经验写入你指定的个人 Skill 目录。

例如，上午有人报告构建失败，中午补充了复现步骤，下午又通知问题已解决。你可以让同一个 Loop 根据三条消息依次**创建、更新、取消**同一条待办。任务保留原始事件依据，你可以查看每次决策，也可以要求在执行前由你确认。

## 项目亮点

- **接入已有工具**。沿用已有采集脚本和 JSONL 文件，也可以通过带认证的 HTTP 接口推送 JSON、JSONL 或 OTLP JSON 日志。定时任务支持 Cron 和固定间隔。
- **一个来源，多种用途**。同一批事件可以交给多个 Loop。每个 Loop 有独立的消费进度、提示词和 Agent，启用后按积压自动运行。
- **人可以随时介入**。任务能在创建时或执行途中暂停等待确认。你可以补充上下文、修改、批准或拒绝。意外中断后，结果不确定的任务会等待人工核对。
- **从你亲自完成的工作中学习**。你在聊天里直接解决了问题，即使没有生成任务，也能按会话复盘。Agent 自主归纳任务类别与经验主题。[查看验证示例](docs/OPERATIONS_GUIDE.md#手动解决问题后如何验证学习效果)
- **经验留在自己的文件里**。从多条依据中提取候选经验，查看文件差异，再决定是否写入。支持只读路径、回滚和可选的 Git 提交与推送。
- **看得见，也能用脚本管理**。工作台展示积压、阶段状态、任务输出与趋势。CLI 返回 JSON，其他 Agent 可无头管理。Playground 可用本地规则或已有模型决策回放同一批事件。

## 快速入门

需要 **Node.js 22.13.0 或更高版本**，推荐 Node.js 24。只需 npm，无需另装数据库或构建前端。以下命令以 macOS 或 Linux 的终端为例。

```sh
npm install -g @shuzheng/okloop
okloop start
```

打开启动结果中的 **`loginUrl`**。服务默认监听 `127.0.0.1:3210`，关闭浏览器后仍在后台运行。再次执行 `okloop start` 可以取回登录链接。链接包含本机访问凭证，请勿分享。

> 本文介绍 1.0 系列功能。可以用 `npm list -g @shuzheng/okloop --depth=0` 查看已安装版本。如果 npm 上仍是旧演示版，请使用下方的[源码运行方式](#从源码运行)。

### 先看演示

首次打开且还没有配置 Loop 时，工作台显示演示流程。点击「运行一轮」观察采集、分析、任务分发和经验沉淀。点击「运行总览」切换演示和本机监控，或打开 Playground。演示动画不调用模型，动画倍速也不会改变后台运行逻辑。

### 用一条事件验证真实采集

下面的例子只需要 Node.js 和已安装的 OkLoop。它在临时目录中启动独立实例，手动读取同一个文件两次，最后停止该实例。已有工作台不受影响。

```sh
(
  set -e
  export OKLOOP_HOME="$(mktemp -d)"
  okloop start --port 0
  trap 'okloop stop' EXIT
  printf '%s\n' '{"id":"build-42","text":"Build failed in CI"}' > "$OKLOOP_HOME/events.jsonl"
  source_id=$(okloop core receiver.create --json "{\"name\":\"CI\",\"root\":\"$OKLOOP_HOME\",\"pattern\":\"events.jsonl\"}" |
    node -pe 'JSON.parse(require("node:fs").readFileSync(0,"utf8")).data.id')
  okloop core receiver.pull "$source_id"
  okloop core receiver.pull "$source_id"
  okloop core receiver.events --json '{"q":"Build"}'
)
```

第一次拉取的 `data.added` 应为 `1`，第二次为 `0`。搜索结果中应只有一条事件。示例保留临时目录，便于检查数据库和游标。

### 创建第一个 Loop

1. 在「Agent」中检测并保存已登录的本机 CLI，先用简短提示词测试调用。
2. 在「个人 Skill」中导入包含 `SKILL.md` 的目录，也可以选择空目录新建。建议先用测试副本。
3. 在「数据源」中选择 Pull，填写绝对目录和文件匹配规则，例如 `*.jsonl`。每行写一个 JSON 对象并以换行符结束。点击「采集」核对事件。
4. 在「Loop」中选择数据源、个人 Skill 和分析 Agent，先保留「全部需审批」，手动运行分析。可以从这条提示词开始。

   > 只关注构建失败。按项目和构建编号合并重复消息，补充信息时更新原任务。收到恢复通知时取消未执行的任务。所有新任务都需要我确认。

5. 在「任务中心」查看依据并审批。配置执行 Agent 后手动运行执行阶段。按需配置进化 Agent，在「个人 Skill」中审核文件差异。确认结果符合预期后，再开启 Loop 自动处理积压。

## 设计理念

| 原则 | 在 OkLoop 中如何实现 |
| --- | --- |
| 采集与处理解耦 | Scheduler 负责按时运行脚本或 Agent。Receiver 负责把文件或推送转换成事件。已有采集器可以独立运行。 |
| 失败后能继续 | 文件游标与事件同事务提交，分析游标与任务决策同事务提交。外部动作无法随数据库回滚，执行结果不明确时需要人核对。 |
| 短期记录与长期经验分开 | 原始事件、任务和日志保存在 SQLite。分析和执行读取个人 Skill，进化阶段按技能库索引选择对应的 Markdown 原文并提出变更。 |
| 权限由使用者决定 | 三个阶段可单独选择 Agent 和提示词。执行权限、人工审批、文件写入与 Git 推送分别配置。 |

## 常用命令

| 命令 | 用途 |
| --- | --- |
| `okloop start --port 0` | 启动新实例时自动选择空闲端口 |
| `okloop status` / `okloop stop` / `okloop restart` | 查看、停止或重启当前实例 |
| `okloop schema` | 查看机器可读的命令和操作清单 |
| `okloop agents detect` / `okloop jobs list` | 检测本机 Agent、列出真实定时任务 |
| `okloop core flow.list` / `okloop core work.inbox` | 查看真实 Loop 和待确认任务 |
| `okloop core monitor.overview` | 查询本机运行指标 |

自动化脚本请使用 `agents`、`jobs` 和 `core`。旧版 `sources`、`loops`、`tasks`、`schedules` 等资源操作演示数据。完整参数和示例见 [CLI 手册](docs/CLI.md)。

## 数据与权限

- 默认数据库为 `~/.okloop/data.db`。可用 `--home DIR` 或 `OKLOOP_HOME` 隔离实例。升级前先停止服务并备份整个数据目录及个人 Skill。
- 事件、提示词、回复和运行日志可能包含敏感内容。本机 Agent 可能将所选上下文发送给其模型服务商并产生费用。只配置可信的命令、参数和工作目录。
- 经验按个人 Skill 的目录结构归入对应的 Markdown 文件。默认需要审批，Git 自动提交和推送默认关闭。已有采集任务迁移时，避免两个调度器同时写入相同文件和游标。

## 从源码运行

在仓库根目录执行以下命令。项目没有第三方运行时依赖。

```sh
npm run dev       # 前台运行，Ctrl+C 停止
npm test          # 自动化测试
npm run test:pack    # 打包并在隔离目录全局安装、验证 CLI
npm run test:release # v1.0 发布验收：回归、soak、备份恢复与卸载
```

需要在发布前体验全局命令时，可在仓库根目录执行 `npm install -g "$(npm pack --silent)"`，再运行 `okloop start`。这会更新本机同名的全局安装。

| 目录 | 内容 |
| --- | --- |
| `bin/`、`src/cli.js` | 可执行入口、命令解析和 JSON 输出 |
| `src/server/` | 本机服务、SQLite 迁移、采集、调度和 Loop 三阶段 |
| `src/web/`、`src/shared/` | 工作台页面、样式、交互和前后端共享模型 |
| `test/`、`scripts/`、`docs/` | 测试、验收脚本和设计文档 |

## 参与贡献

欢迎通过 [Issues](https://github.com/shuzheng/okloop/issues) 提交建议或脱敏后的复现步骤。提交 PR 前请运行测试，涉及打包或工作台的修改请同时验证全局安装。请勿提交登录链接、个人数据库或真实会话。

## 许可证

[MIT](LICENSE)
