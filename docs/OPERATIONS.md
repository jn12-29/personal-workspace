# Workspace 开发、安装与发行

使用 Node.js 24+。源码开发在仓库根目录运行 `npm ci`。部署时解压 Workspace 服务包，运行 `npm ci --omit=dev -w apps/workspace` 和 `npm start`。私有服务默认使用 5193，开发从 5194 开始选端口。开发页顶栏显示「开发环境」，浏览器标题带「[开发]」。工作区设置和 `workspace doctor --json` 可确认服务模式与版本。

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

构建产物位于 `apps/workspace/release/`。使用与服务版本一致的 [Workspace CLI](../apps/workspace/docs/AGENT_GUIDE.md)。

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

源码部署在根目录完整构建后运行 `npm start`。同一数据目录只运行一个私有服务。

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

Agent 使用工作区根地址。用 `workspace describe --json` 查看两个模块的路径和 schema。服务用户可使用 `workspace --socket "$WORKSPACE_HOME/Data/.agent/ipc" describe` 访问本机接口。

## 公开阅读

单用户试用可运行 `npm run public -w apps/workspace`。生产将阅读端放在独立的低权限账户。两个进程共用 KNOWLEDGE_PUBLIC_DIR，目录中仅存 published.sqlite 及事务期间的 SQLite 日志。管理端配置 KNOWLEDGE_PUBLIC_ORIGIN 为公开 HTTPS Origin。阅读端只需 KNOWLEDGE_PUBLIC_DIR 和 KNOWLEDGE_PUBLIC_PORT（默认 5184）。它以只读模式打开投影，服务只监听回环，由独立 Tunnel 或前端代理提供公网 HTTPS。

将发行包解压到两个账户均可读取的程序目录。私有配置、数据和备份目录由管理账户独占（目录 0700，文件 0600）。在可由两个账户穿过的父目录中创建公开目录，管理账户拥有写权限，阅读账户所属组拥有读及遍历权限。macOS 上使用 `sudo install -d -o PRIVATE_USER -g READER_GROUP -m 2750 PUBLIC_DIR`；投影文件模式为 0640。启动私有服务后，用阅读账户核验投影可读、私有数据库不可读，再启动阅读服务。不要把私有目录映射为静态文件目录。

为阅读域名设置 Cloudflare Cache Rule 为 Bypass，前端代理遵守源站 Cache-Control 和 CDN-Cache-Control 的 no-store。若接管已启用强制缓存的旧域名，先清除该域名既有缓存。发布和撤回以 SQLite 主数据库与投影的联合事务提交，公开搜索、导航、正文和附件同时更新。

## 合并与恢复

已有两个独立私库时先停写。首次启动前指定空的目标工作区和公开目录。以下命令分别用于一次性合并、在线快照、停机恢复。合并拒绝覆盖目标库。恢复只接受统一快照目录。合并和恢复均从显式发布记录重建公开投影。

```sh
npm run combine -w apps/workspace -- /absolute/planner.sqlite /absolute/knowledge.sqlite
npm run backup -w apps/workspace
npm run restore -w apps/workspace -- /absolute/Backups/workspace-SNAPSHOT
```

## 快照如何保留

Workspace 正式服务在启动时和之后每小时检查一次。没有成功记录或距上次成功已满 24 小时时，服务自行创建快照。失败后在下次检查时重试。开发模式不启用定时备份。可在设置页立即备份，或运行 `npm run backup -w apps/workspace`。手动备份成功后重新计算 24 小时。

Workspace 使用 SQLite 在线备份，检查完整性并记录 SHA-256。相同数据库内容只保存一份。内容未变时仍更新 `lastSuccess`。它表示最近成功检查时间，快照的 `manifest.json` 保留创建时间。

以上海时间划分，保留含当前周期的最近 7 个日历日、4 个自然周（周一开始）和 12 个自然月。每个周期取最新有效快照，合并后按内容去重，最新版本始终保留。同一周期内较早的手动快照也可能被淘汰。

`Backups/.retention.json` 记录各时间点对应的快照目录和摘要，可据此做异机复制。单份恢复只需要同一目录下的 `workspace.sqlite` 和 `manifest.json`。如清单指向的文件缺失或校验失败，检查磁盘并从异机找回对应快照，保留原清单。恢复演练使用空的 `WORKSPACE_HOME`、独立的 `KNOWLEDGE_PUBLIC_DIR` 和默认备份路径，不继承生产备份路径。

## 服务升级

升级前完成构建、打包和安装测试。停写后创建快照，在隔离目录试恢复。保留当前程序和配置，切换后用原配置启动服务，检查原地址、两个模块、对应 CLI、Agent 和备份。启用公开阅读时一并核对已发布内容。验收失败时保留回滚材料，先确认上一版能读取当前数据库，再切回。

测试环境使用 `npm run release -- <操作> <服务根目录>`。服务根目录的 `current` 指向 `workspace-版本号` 目录。

- `switch` 解压当前服务包、安装依赖并切换 `current`。重启服务后验收。
- `preview` 预览清理范围。验收通过后执行 `accept`，保留当前版和上一验收版，服务压缩包只保留当前版。
- `revert` 恢复原链接。重启后核对服务地址和数据。

## 版本与 GitHub Releases

使用 `workspace-vX.Y.Z` 标签。同步更新 `apps/workspace/package.json`、`apps/workspace/cli/package.json` 和根锁文件。验收通过并获授权部署后，GitHub Release 附上 `workspace-service-X.Y.Z.tar.gz`、`workspace-cli.tgz` 和 `SHA256SUMS`。仓库可见性、Tunnel、DNS 及生产凭证由部署者管理。
