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

浏览器测试失败时，在对应应用的 `test-results` 目录找到跟踪文件，用 `npx playwright show-trace <trace.zip 路径>` 查看操作时间线和网络请求。

## 开发模式

在根目录完成 `npm ci` 后运行以下命令之一。网页由 Vite 直接加载源码，支持热更新。修改服务端代码后重新启动。需要测试 CLI 下载时先执行 `npm run pack:cli`。

```sh
npm run dev
npm run dev -- --port 5200
npm run dev -- --port 5200 --reuse
npm run dev -- --port 5200 --copy-from /absolute/path/to/workspace.sqlite
npm run dev -- --copy-from /absolute/Backups/workspace-SNAPSHOT
```

只监听 `127.0.0.1`。起始端口按 `--port`（简写 `-p`）、`WORKSPACE_PORT`、5194 的顺序取值，范围为 1 到 65535。端口被占用时加 1 重试，到 65535 为止。终端显示实际地址和数据目录。正式服务 `npm start` 仍使用固定端口。

开发根目录默认为 `~/Library/Application Support/Personal Workspace/Development`，可用 `WORKSPACE_DEV_HOME` 指定仓库外的绝对路径。每个实际端口各用一个子目录，私库、备份、公开投影和 Agent 套接字都在其中。开发服务忽略正式网络文件和正式存储路径。每次启动默认用 SQLite 在线备份只读复制正式库。已有开发库会先备份再替换。副本包含附件和修订，两个模块均重置工作区标识并重建开发用的公开投影。

默认来源为 `WORKSPACE_HOME` 下的 `Data/workspace.sqlite`。未设置时，macOS 优先读取已安装的 `com.personal-workspace.app` 系统服务配置，其他情况使用默认工作区目录。系统服务账户独占私库时，macOS 请求管理员授权，仅生成临时副本，导入后清理。复制失败时停止启动。

用 `--copy-from` 指定可读的统一私库文件或快照目录。用 `--reuse` 沿用实际端口的开发数据，没有副本时创建空库。这两个选项互斥。

## 工作区配置

默认安装 Workspace 包即可。源码部署在根目录完整构建后运行 `npm start`。仅安装单模块时选用对应服务包和独立配置，表中的 5173 和 5183 仅供单模块使用。计划从单模块扩展时，首次启动前为两种模式设置相同的绝对路径 `WORKSPACE_HOME`，省略单模块存储覆盖项。先停单模块再启动 Workspace，同一数据目录只运行一个私有服务。

`WORKSPACE_HOME` 默认为 `~/Library/Application Support/Personal Workspace`。私库位于 `Data/workspace.sqlite`，快照默认位于 `Backups`，可用 `WORKSPACE_BACKUPS` 指定独立的备份目录。仅使用本机时默认监听 127.0.0.1 的 5193，可用 `WORKSPACE_PORT` 修改。需要私网和反代时将 `WORKSPACE_NETWORK` 设为仓库外 YAML 文件的绝对路径。按实际设备和域名填写。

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

Workspace 正式服务在启动时和之后每小时检查一次。没有成功记录或距上次成功已满 24 小时时，服务自行创建快照。失败后在下次检查时重试。开发模式不启用定时备份。可在设置页立即备份，或运行 `npm run backup -w apps/workspace`。手动备份成功后重新计算 24 小时。

Workspace 使用 SQLite 在线备份，检查完整性并记录 SHA-256。相同数据库内容只保存一份。内容未变时仍更新 `lastSuccess`。它表示最近成功检查时间，快照的 `manifest.json` 保留创建时间。

以上海时间划分，保留含当前周期的最近 7 个日历日、4 个自然周（周一开始）和 12 个自然月。每个周期取最新有效快照，合并后按内容去重，最新版本始终保留。同一周期内较早的手动快照也可能被淘汰。

`Backups/.retention.json` 记录各时间点对应的快照目录和摘要，可据此做异机复制。单份恢复只需要同一目录下的 `workspace.sqlite` 和 `manifest.json`。如清单指向的文件缺失或校验失败，检查磁盘并从异机找回对应快照，保留原清单。恢复演练使用空的 `WORKSPACE_HOME`、独立的 `KNOWLEDGE_PUBLIC_DIR` 和默认备份路径，不继承生产备份路径。

## 服务升级

升级前完成构建、打包和安装测试。停写后创建快照，在隔离目录试恢复。保留当前程序和配置，切换后用原配置启动服务，检查原地址、两个模块、对应 CLI、Agent 和备份。启用公开阅读时一并核对已发布内容。验收失败时保留回滚材料，先确认上一版能读取当前数据库，再切回。

仅在普通用户可写的独立测试环境使用 `npm run release -- <操作> <应用名> <服务根目录>`。服务根目录的 `current` 需指向已安装版本，Workspace 和 Planner 目录名为 `workspace-版本号`，Knowledge 为 `knowledge-版本号`。

- `switch` 解压当前服务包、安装依赖并切换 `current`。重启服务后验收。
- `preview` 预览清理范围。验收通过后执行 `accept`，保留当前版和上一验收版，服务压缩包只保留当前版。
- `revert` 恢复原链接。重启后核对服务地址和数据。

## 版本与 GitHub Releases

三个服务分别使用 workspace-vX.Y.Z、planner-vX.Y.Z 和 knowledge-vX.Y.Z 标签。修改应用 package.json、对应 CLI 的 package.json 和根锁文件，再运行构建与验收。Web 设置页下载当前服务携带的 CLI。各服务均发行 service tar.gz。Planner 和 Knowledge 另附 cli.tgz 和 CLI 的 SHA256SUMS。本地验收通过后，推送正式标签，用对应应用的发行包创建 GitHub Release。仓库可见性、Tunnel、DNS 及生产凭证由部署者管理。
