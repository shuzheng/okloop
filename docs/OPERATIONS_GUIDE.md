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
2. 选择个人 Skill、分析 Agent，设置首次范围和每批条数。
3. 按需选择执行和进化 Agent。留空的阶段不会运行。
4. 填写提示词，明确哪些任务需要人工确认。
5. 勾选“启动运行”并保存，或在 Loop 列表中打开开关。

启用后自动处理积压。升级前已启用的 Loop 也会使用此规则，即使之前某个阶段的周期为 0，只要配置了 Agent 就能自动运行。需要手动控制时，请关闭 Loop 开关。

流程为：

```text
源文件 → 事件入库 → 分析 → 任务分配 → 执行 → 任务日志 → Skill 进化
```

执行阶段优先处理 `approved`，再处理 `pending`。`waiting_hitl` 任务需要先批准。进化阶段根据新增事件、分析结果、执行记录和人工反馈提炼经验，写入仍受个人 Skill 的审批设置控制。

## 5. 验证真实数据链路

```bash
okloop status
sqlite3 ~/.okloop/data.db ".tables"
sqlite3 ~/.okloop/data.db "select count(*) from events;"
```

工作台中检查数据源“已采集”和“待分析”数量、Loop 分析节点、任务中心、`waiting_hitl` 任务和执行日志。

## 6. 常见问题

### 数据源有新文件但 Loop 不运行

确认采集文件已入库，Loop 已启用并绑定该数据源。查看阶段历史中的错误和增量游标。没有积压时不会调用 Agent。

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
