# OkLoop 完整操作指南

本文是 OkLoop 本机使用、实际数据接入和日常排障的操作手册。文档中的路径以 macOS 为例，`~` 表示当前用户目录。

## 1. 安装与启动

```bash
npm install -g @shuzheng/okloop
okloop start
okloop status
```

`okloop start` 会启动本机服务并返回工作台地址和登录地址。首次使用请使用命令输出的 `loginUrl` 登录。

源码开发环境：

```bash
cd ~/git/github/okloop
npm install
npm run dev
node bin/okloop.js status
```

源码环境和 npm 全局安装环境使用同一个 `~/.okloop` 数据目录，测试时不要让两个版本同时运行。

## 2. 本机 Agent 与个人 Skill

进入工作台“管理 → Agent”。OkLoop 会自动发现本机可用的 Claude Code、Codex 等 Agent CLI。保存后点击“测试”，也可以在终端确认：

```bash
which claude && claude --version
which codex && codex --version
```

进入“管理 → 个人 Skill”，填写 Skill 根目录，例如：

```text
~/git/gitlab/shuzheng-skill
```

建议目录包含 `SKILL.md`、`references/` 和 `scripts/`。分析、执行和进化阶段都会读取当前 Skill，进化阶段会把批准后的经验写回配置的输出路径。

## 3. 配置 OkLoop 数据源

进入“管理 → 数据源 → 创建数据源”：

1. 名称填写数据源名称，例如“工作消息”。
2. 类型选择 JSONL 文件。
3. 路径填写数据文件所在目录的绝对路径。
4. 文件匹配填写实际文件模式，例如 `events-*.jsonl`。
5. 选择图标并保存。
6. 点击“测试采集”，确认有新增事件和文件游标。

数据源使用增量游标。不要在采集过程中移动归档目录或修改已有 JSONL 行。

## 4. 创建并启动 Loop

进入“管理 → Loop → 创建 Loop”：

1. 选择数据源。
2. 配置分析间隔和每轮条数。
3. 配置执行间隔。
4. 选择 Agent 和个人 Skill。
5. 填写提示词，明确哪些任务需要人工确认。
6. 配置进化间隔和批准规则。
7. 保存后点击“启动运行”。

流程为：

```text
源文件 → 事件入库 → 分析 → 任务分配 → 执行 → 任务日志 → Skill 进化
```

新任务通常先进入 `pending` 或 `waiting_hitl`。只有 `approved` 的任务才会被执行阶段认领。

## 5. 验证真实数据链路

```bash
okloop status
sqlite3 ~/.okloop/data.db ".tables"
sqlite3 ~/.okloop/data.db "select count(*) from events;"
```

工作台中检查数据源“已采集”和“待分析”数量、Loop 分析节点、任务中心、`waiting_hitl` 任务和执行日志。

## 6. 常见问题

### 数据源有新文件但 Loop 不运行

数据源采集和 Loop 分析是两个独立调度器。确认 Loop 是“运行中”，且分析间隔和批大小都大于 0。

### 页面显示演示数据

使用 `okloop start` 返回的 `loginUrl` 登录，再切换到“本机监控”。演示数据不会写入 `~/.okloop/data.db`。

### Agent 测试失败

在启动 OkLoop 的同一个用户和 shell 环境中检查 CLI 的 PATH、版本和权限。

### 需要重新从现在开始

先停用 Loop，备份 `~/.okloop/data.db`，再通过工作台或 CLI 的游标管理功能重置指定 Loop 的游标，不要直接删除全库。

## 7. SQLite 只读检查

```bash
sqlite3 ~/.okloop/data.db ".tables"
sqlite3 -header -column ~/.okloop/data.db "select * from loops;"
sqlite3 -header -column ~/.okloop/data.db "select * from events order by rowid desc limit 20;"
```

长期运行环境建议只读查询，状态变更优先使用 OkLoop 工作台或 CLI。

## 8. 发布前检查

```bash
npm test
npm pack --dry-run
npm run test:release
npm view @shuzheng/okloop version
```

发布前确认 README、英文文档、CLI 帮助、登录流程和全新用户的全局安装流程。大库清理后如需回收磁盘，可在停止服务后对 `~/.okloop/data.db` 执行 `VACUUM`。
