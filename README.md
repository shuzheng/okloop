# OkLoop

本地工作台和自动化管理 CLI。需要 Node.js 22.13 或更高版本。

在仓库目录运行以下命令即可试用。

```sh
npm start
```

打开输出中的 `loginUrl`，链接仅供本机使用。通过 `node bin/okloop.js stop` 停止服务。

也可执行 `npm pack`，在本机执行 `npm install -g ./shuzheng-okloop-0.10.1.tgz`，之后使用 `okloop start`、`okloop status`、`okloop restart` 和 `okloop stop`。

v0.10.1 的本机监控和演示共用同一套流程图。点击「运行总览」切换模式、打开 Playground 或查看异常记录。通过工作台菜单或 core 命令操作本机数据，独立 HTML 和旧预览资源保留模拟行为。真实命令和 Agent 调用可能修改文件或产生费用。使用 `--home DIR` 或 `OKLOOP_HOME` 隔离演示环境。

- [CLI 命令和数据范围](docs/CLI.md)
- [设计文档](docs/DESIGN.md)
- [开发计划与进度](docs/ROADMAP.md)
- [变更记录](docs/CHANGELOG.md)

执行 `npm test` 验证功能，`npm run test:pack` 验证本地打包、隔离安装和生命周期。浏览器检查可另行安装 playwright-core，并设置 CHROMIUM_PATH 指向本机 Chromium 可执行文件，打包测试将自动追加浏览器验证。

## 在隔离目录试用

```sh
export OKLOOP_HOME="$(mktemp -d)"
node bin/okloop.js start --port 0
```

使用输出中的 loginUrl 登录。先在 Agent 菜单添加本机程序，在个人 Skill 菜单新建测试目录，再添加数据源和 Loop。配置默认不启用调度，可手动触发。内置 Agent 会把所选事件和 Skill 内容交给本机配置的模型，建议先用脱敏样本。工作台可切换本机监控和演示，Playground 使用本地规则或已有决策回放。试用结束后在同一终端运行 `node bin/okloop.js stop`。
