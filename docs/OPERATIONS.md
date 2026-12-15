# Workspace 开发、安装与发行

根目录使用同一份 npm 锁文件。开发依赖用 `npm ci` 安装。需要独立安装时，服务包包含预构建网页和运行代码，在空目录解压后执行 `npm ci --omit=dev -w apps/应用名`。两个 CLI 均为可独立安装的 npm tarball。

| 应用 | 本机生产默认端口 | 开发端口 | 运维 |
| --- | --- | --- | --- |
| Workspace | 5193 | 5194 | [工作区配置](#工作区配置) |
| Planner | 5173 | 5174 | [配置、启动与快照](../apps/planner/docs/OPERATIONS.md) |
| Knowledge 管理端 | 5183 | 5185 | [配置与隔离](../apps/knowledge/docs/OPERATIONS.md) |
| Knowledge 阅读端 | 5184 | 5186 | [独立账户与公开域名](../apps/knowledge/docs/OPERATIONS.md#公开阅读和系统账户) |

在仓库根目录验收：

```sh
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm run pack:service
npm run test:install
npm run check:update
```

各应用可加 `-w apps/planner`、`-w apps/knowledge` 或 `-w apps/workspace` 单独执行。独立安装产物在对应的 apps/应用名/release 下。安装到其他设备时使用匹配服务版本的 CLI。公开阅读进程读发布投影，私有数据库、配置和备份仅归对应管理账户使用。

浏览器测试失败时，Verify 会将失败用例的跟踪文件和错误上下文保留 7 天。下载并解压 `playwright-failures` 后，用 `npx playwright show-trace <trace.zip 路径>` 查看操作时间线和网络请求。

## 工作区配置

默认安装 Workspace 包即可。源码部署在根目录完整构建后运行 `npm start`。仅安装单模块时选用对应服务包和独立配置，表中的 5173 和 5183 仅供单模块使用。计划从单模块扩展时，首次启动前为两种模式设置相同的绝对路径 `WORKSPACE_HOME`，省略单模块存储覆盖项。先停单模块再启动 Workspace，同一数据目录只运行一个私有服务。

`WORKSPACE_HOME` 默认为 `~/Library/Application Support/Personal Workspace`。私库位于 `Data/workspace.sqlite`，快照位于 `Backups`。仅使用本机时默认监听 127.0.0.1 的 5193，可用 `WORKSPACE_PORT` 修改。需要私网和反代时将 `WORKSPACE_NETWORK` 设为仓库外 YAML 文件的绝对路径。按实际设备和域名填写。

```yaml
bind: 100.64.0.1
loopback: true
allowedIps: [100.64.0.1, 100.64.0.2]
hostnames: []
port: 5193
loopbackProxyOrigins: [https://workspace.example.com, https://work.example.net]
```

只用回环监听时，可省略网络文件并用 `WORKSPACE_ORIGINS` 指定逗号分隔的完整 HTTPS 来源。代理须保留 Host，写请求的 Origin 必须匹配本次访问的域名。安装链接跟随访问域名，分享链接使用 `KNOWLEDGE_PUBLIC_ORIGIN`。

Planner CLI 指向工作区根地址，Knowledge CLI 指向同源的 `/knowledge`。本机 Planner Agent 使用 `npm run agent -w apps/workspace -- describe`。

公开阅读端按需用 `npm run public -w apps/workspace` 单独启动。为写入端和阅读端指定相同的 `KNOWLEDGE_PUBLIC_DIR`（默认 `Public`），写入端另设 `KNOWLEDGE_PUBLIC_ORIGIN`。阅读账户只需读取程序和公开目录的 `published.sqlite`，无需访问私库、配置或快照。

### 合并与恢复

已有两个独立私库时先停写。首次启动前指定空的目标工作区和公开目录。以下命令分别用于一次性合并、在线快照、停机恢复。合并拒绝覆盖目标库。恢复只接受统一快照目录。合并和恢复均从显式发布记录重建公开投影。

```sh
npm run combine -w apps/workspace -- /absolute/planner.sqlite /absolute/knowledge.sqlite
npm run backup -w apps/workspace
npm run restore -w apps/workspace -- /absolute/Backups/workspace-SNAPSHOT
```

### 快照如何保留

Workspace 使用 SQLite 在线备份，检查完整性并记录 SHA-256。相同数据库内容只保存一份。手动与定时备份共用规则，内容未变时仍更新 `lastSuccess`。它表示最近成功检查时间，快照的 `manifest.json` 保留创建时间。

以上海时间划分，保留含当前周期的最近 30 个日历日、12 个自然周（周一开始）和 12 个自然月。每个周期取最新有效快照，合并后按内容去重，最新版本始终保留。同一周期内较早的手动快照也可能被淘汰。

`Backups/.retention.json` 记录各时间点对应的快照目录和摘要，交给部署端做异机复制。单份恢复只需要同一目录下的 `workspace.sqlite` 和 `manifest.json`。如清单指向的文件缺失或校验失败，检查磁盘并从异机找回对应快照，保留原清单。恢复演练使用空的 `WORKSPACE_HOME`、独立的 `KNOWLEDGE_PUBLIC_DIR` 和默认备份路径，不继承生产请求、状态或备份路径。

## 服务升级

### Mac mini 生产

统一服务由 system LaunchDaemons 启动。部署和异机恢复见 personal-infrastructure 的 `docs/gateway.md`。安装目录为 `/Library/Xavium/releases/workspace/current`。Node、依赖、脚本及配置由管理员管理。开发目录和个人家目录不参与启动。

1. 停写并核对隔离恢复结果。普通部署用户完成全量构建、打包和安装测试，执行 `npm run stage -- workspace /absolute/stage/program`。暂存位置仅供部署使用。
2. 在 personal-infrastructure 仓库执行 `ops/privileged.sh workspace /absolute/stage/program` 以及 `ops/privileged.sh verify`。使用匹配的 CLI 验收两个模块，检查 Reader、Agent、备份和已发布内容。按运维计划恢复任务。
3. 回退时停写，核对 previous 版本与现有库是否匹配，使用相同发布机制安装。不得覆盖已产生的新数据。

生产使用 `WORKSPACE_HOME` 指向 `/Library/Xavium/state/workspace`。公开目录为 `/Library/Xavium/state/public`。服务经 `WORKSPACE_BACKUP_REQUEST` 请求快照，从 `WORKSPACE_BACKUP_STATUS` 读取结果。独立任务以只读权限访问源库，写入 `WORKSPACE_BACKUPS`。宿主机使用 `workspace-agent describe` 访问 `WORKSPACE_AGENT_SOCKET` 指定的受限 IPC。

### 独立测试环境

`npm run release` 仅管理普通用户可写的独立测试部署。`switch` 准备候选并切换 current，`revert` 恢复原链接，`preview` 和 `accept` 预览与清理版本。使用相同的应用名和根目录参数。测试部署不得指向生产库。

## 版本与 GitHub Releases

三个服务分别使用 workspace-vX.Y.Z、planner-vX.Y.Z 和 knowledge-vX.Y.Z 标签。修改应用 package.json、对应 CLI 的 package.json 和根锁文件，再运行构建与验收。Web 设置页下载当前服务携带的 CLI。各服务均发行 service tar.gz。Planner 和 Knowledge 另附 cli.tgz 和 CLI 的 SHA256SUMS。推送正式标签会在 GitHub Actions 重新验证后发布该应用。仓库可见性、Tunnel、DNS 及生产凭证由部署者管理。
