# OkLoop

本地工作台和自动化管理 CLI。需要 Node.js 22.13 或更高版本。

在仓库目录运行以下命令即可试用。

```sh
npm start
```

打开输出中的 `loginUrl`，链接仅供本机使用。通过 `node bin/okloop.js stop` 停止服务。

也可执行 `npm pack`，在本机执行 `npm install -g ./shuzheng-okloop-0.4.0.tgz`，之后使用 `okloop start`、`okloop status`、`okloop restart` 和 `okloop stop`。

v0.4.0 可在工作台的 Agent 菜单检测并配置本机 Codex、Claude Code 或自定义程序。测试会真实执行命令，可能产生费用。工作台「定时任务」和 CLI 的 jobs 命令可按计划执行 Shell 或 Agent。任务默认暂停。旧的 schedules 命令仍操作演示数据。文件入库、Loop 和个人 Skill 写入仍为模拟。使用 `--home DIR` 或 `OKLOOP_HOME` 隔离演示环境。

- [CLI 命令和数据范围](docs/CLI.md)
- [设计文档](docs/DESIGN.md)
- [开发计划与进度](docs/ROADMAP.md)
- [变更记录](docs/CHANGELOG.md)

执行 `npm test` 验证功能，`npm run test:pack` 验证本地打包、隔离安装和生命周期。浏览器检查可另行安装 playwright-core，并设置 CHROMIUM_PATH 指向本机 Chromium 可执行文件，打包测试将自动追加浏览器验证。
