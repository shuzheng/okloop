# OkLoop

**Turn everyday work events into AI tasks you can review, trace and approve.**

[简体中文](README.md) · [Quick start](#quick-start) · [CLI reference](docs/CLI.md) · [Architecture](docs/DESIGN.md) · [Roadmap](docs/ROADMAP.md) · [Changelog](docs/CHANGELOG.md)

[![npm](https://img.shields.io/npm/v/@shuzheng/okloop.svg)](https://www.npmjs.com/package/@shuzheng/okloop)
![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22.13.0-43853d)
[![MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

OkLoop is a local-first automation tool with a browser dashboard and a CLI. It reads events from files or HTTP, asks an installed agent such as Codex or Claude Code to analyze new information, and runs tasks under your approval rules. You can save lessons from completed work in a personal Skill directory of your choice.

Imagine a teammate reports a failed build in the morning, adds reproduction steps at noon and confirms a fix in the afternoon. You can configure one Loop to **create, update and cancel** the same task as those messages arrive. Open the task to see the source events, review each decision or require approval before execution.

## Highlights

- **Keep your existing collectors.** Read JSONL files or push JSON, JSONL and OTLP JSON logs over authenticated HTTP. Schedule scripts or agents with cron expressions or fixed intervals.
- **Reuse events across Loops.** Each Loop tracks its own position in the event stream and has its own agents and prompts. Enabled Loops wake when work is available.
- **Review work in progress.** Tasks can pause at creation or during execution. Add context, edit, approve or reject them. If a run is interrupted and its outcome is uncertain, OkLoop asks you to verify it.
- **Learn from work you do yourself.** OkLoop can review conversations across batches without creating tasks. A follow-up from a colleague can corroborate an outcome. Only independent evidence counts toward verification.
- **Keep lessons in files you control.** Inspect proposed changes against supporting evidence before writing them. Protect read-only paths, roll back edits and opt into Git commits or pushes.
- **Use a dashboard or automate with JSON.** Track backlogs, stage activity, task outcomes and trends. Other agents can manage OkLoop through the CLI. Replay events in Playground using local rules or recorded model decisions.

## Quick start

Use **Node.js 22.13.0 or later** with npm. We recommend Node.js 24. SQLite is built in and the dashboard needs no build step. The examples use a macOS or Linux shell.

```sh
npm install -g @shuzheng/okloop
okloop start
```

Open the **`loginUrl`** printed by the command. The server listens on `127.0.0.1:3210` by default and continues running after you close the browser. Run `okloop start` again to retrieve the link. Keep it private because it contains an access token.

> This guide covers the 1.0 series. Check your version with `npm list -g @shuzheng/okloop --depth=0`. If npm still serves an old demo build, [run from source](#run-from-source). The dashboard and linked reference docs are currently in Chinese.

### Explore the demo

On first launch, the dashboard shows a demo if you have no Loops. Click **运行一轮** (run once) to follow an event through collection, analysis, task routing and learning. Open **运行总览** (overview) to switch between the demo and live monitoring or to open Playground. Demo animations make no model calls. Animation speed has no effect on scheduling.

### Ingest one real event

This example starts an isolated instance, reads the same file twice and stops the instance on exit. It requires no agent or API key and leaves your existing dashboard running.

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

The first pull should return `data.added` equal to `1`, the second `0`. The search should return one event. The temporary directory stays available for inspecting the database and cursor.

### Create your first Loop

1. Under **Agent**, detect and save a local CLI you have already signed into. Test it with a short prompt.
2. Under **个人 Skill**, import a directory containing `SKILL.md` or start with an empty directory. Use a test copy while experimenting.
3. Under **数据源** (data sources), select Pull. Enter an absolute directory and a pattern such as `*.jsonl`. Write one JSON object per line, including a final newline. Click **采集** (collect) and check the events.
4. Under **Loop**, choose the source, personal Skill and analysis agent. Keep **全部需审批** (require approval for all tasks) and run analysis manually. Try this prompt.

   > Focus on build failures. Group messages by project and build number. Update the existing task when new details arrive. Cancel unexecuted tasks when the build recovers. Require my approval for every new task.

5. Review the evidence under **任务中心** (task center) and approve a task. Configure an execution agent and run the execution stage manually. Optionally configure an evolution agent and review its proposed changes under **个人 Skill**. Enable the Loop once you are happy with the results.

## Design principles

| Principle | How it works |
| --- | --- |
| Separate collection from processing | The scheduler runs scripts or agents. The receiver turns files or HTTP requests into events. Existing collectors can run independently. |
| Recover from interruptions | SQLite commits each file cursor with its events and each analysis cursor with its task decisions. External actions cannot be rolled back with SQLite, so uncertain outcomes require human review. |
| Distinguish records from lessons | SQLite stores events, tasks and logs. Analysis and execution read your personal Skill. The evolution stage uses the Skill index to propose edits to relevant Markdown files. |
| Grant permissions explicitly | Choose agents and prompts for each stage. Configure execution permissions, approvals, file writes and Git pushes separately. |

## Common commands

| Command | Purpose |
| --- | --- |
| `okloop start --port 0` | Pick a free port when starting a new instance |
| `okloop status` / `okloop stop` / `okloop restart` | Inspect, stop or restart the current instance |
| `okloop schema` | List commands and actions in machine-readable form |
| `okloop agents detect` / `okloop jobs list` | Detect local agents or list live scheduled jobs |
| `okloop core flow.list` / `okloop core work.inbox` | List live Loops or tasks awaiting review |
| `okloop core monitor.overview` | Query local runtime metrics |

Use `agents`, `jobs` and `core` for live automation. Legacy resources such as `sources`, `loops`, `tasks` and `schedules` operate on demo data. See the [CLI reference](docs/CLI.md) for arguments and examples.

## Data and permissions

- The default database is `~/.okloop/data.db`. Isolate instances with `--home DIR` or `OKLOOP_HOME`. Before upgrading, stop the service and back up the entire data directory and your personal Skill.
- Events, prompts, responses and logs may contain sensitive information. Local agents may send context to model providers and incur charges. Only use trusted commands, arguments and working directories.
- Lessons are routed to the relevant Markdown files in the personal Skill. Changes require approval by default. Automatic Git commits and pushes are off by default. When migrating collectors, avoid running two schedulers against the same files and cursors.

## Run from source

Run these commands in the repository root. There are no third-party runtime dependencies.

```sh
npm run dev       # Run in the foreground. Press Ctrl+C to stop.
npm test          # Run automated tests.
npm run test:pack # Pack, install globally in a temporary prefix and test the CLI.
```

To try the global command before release, run `npm install -g "$(npm pack --silent)"` in the repository root, then `okloop start`. This replaces any global installation of the same package.

| Path | Contents |
| --- | --- |
| `bin/`, `src/cli.js` | Executable entry point, argument parsing and JSON output |
| `src/server/` | Local server, SQLite migrations, ingestion, scheduling and the three Loop stages |
| `src/web/`, `src/shared/` | Dashboard markup, styles, interactions and shared data model |
| `test/`, `scripts/`, `docs/` | Tests, acceptance scripts and design documentation |

## Contributing

Open an [issue](https://github.com/shuzheng/okloop/issues) with suggestions or sanitized reproduction steps. Run the tests before opening a pull request. For dashboard or packaging changes, verify global installation too. Keep login links, personal databases and real sessions out of contributions.

## License

[MIT](LICENSE)
