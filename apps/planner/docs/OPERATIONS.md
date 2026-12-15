# 部署与数据维护

统一安装见[工作区配置](../../../docs/OPERATIONS.md#工作区配置)。下文仅适用于单模块部署。

从 [首次安装](../README.md#在-mac-上开始使用) 完成生产构建。

## 默认本机实例

首次运行时，如果默认位置没有 `production.yaml`，服务仅监听 `127.0.0.1:5173`。工作区位于 `~/Library/Application Support/Personal Planner/Production/`，快照位于同一上级目录的 `Production Backups/`。已有 YAML 决定服务设置。显式指定的配置不可读时，服务报告错误并退出。

## 通过 Tailscale 运行

在宿主 Mac 的 apps/planner 目录运行以下命令。已有配置会保留。 [生产配置示例](../config/production.example.yaml)

```sh
planner_config="$HOME/Library/Application Support/Personal Planner/Production/production.yaml"
mkdir -p "$(dirname "$planner_config")"
cp -n config/production.example.yaml "$planner_config"
chmod 600 "$planner_config"
```

编辑配置，将示例 IP 和 `yourname` 换成自己的值。

```yaml
server:
  bind: "100.64.0.10"
  port: 5173
  allowedIps:
    - "100.64.0.20"
  loopback: true

storage:
  dataDir: "/Users/yourname/Library/Application Support/Personal Planner/Production"
  backupDir: "/Users/yourname/Library/Application Support/Personal Planner/Production Backups"
```

- `bind` 填宿主 Mac 的 Tailscale IPv4，用 `tailscale ip -4` 查看。`allowedIps` 逐条填写允许连接的设备 IP，用 `tailscale status` 查看。使用 MagicDNS 时，在 `server.hostnames` 加入浏览器实际使用的域名。 [Tailscale CLI](https://tailscale.com/docs/reference/tailscale-cli)
- 如果已在本机使用，`storage.dataDir` 填现有 `workspace.sqlite` 所在目录。上面的路径对应默认本机工作区。数据、备份和可选的 `storage.syncDir` 使用仓库外互相独立的绝对目录，数据目录使用本地磁盘。

停止正在运行的实例后，检查配置并启动。若配置保存在其他位置，给两个命令都加上 `-- /absolute/path/to/production.yaml`。

```sh
npm run doctor
npm start
```

从白名单设备打开 `http://TAILSCALE_IP:PORT/`。Tailnet Grants 由所有者授权，只开放所需设备和端口。已有宽泛 Grants 也计入有效访问范围。服务绑定所配置的 Tailscale IPv4，校验 TCP 对端、Host 和写请求 Origin。使用直接连接，保持 Funnel 关闭。 [Tailscale Grants](https://tailscale.com/docs/features/access-control/grants/grants-explained)

在生产 YAML 启用 `server.loopback: true` 后，宿主机可通过 `http://127.0.0.1:PORT/` 或 `http://localhost:PORT/` 打开同一生产工作区。回环入口始终使用本机 HTTP，仍验证 Host 和写请求 Origin。若宿主机也要访问原 Tailscale 地址，将宿主机的 Tailscale IPv4 精确加入 `server.allowedIps`。

把真实配置、证书和私钥、数据库、备份、导出文件与访问日志保存在仓库外。仓库示例使用占位值，界面截图使用演示或隔离测试数据。

### HTTPS 和离线

HTTP Tailnet 使用 IndexedDB 保留确认前的修改。页面打开后，断网时仍可记录和修改加载过的事项。重连会核对修订版本并同步。浏览器清理或私密模式可能移除本机草稿。

CLI 使用相同的生产地址。 [Personal Agent 接入](AGENT_GUIDE.md)

启用 HTTPS 时，在 Tailscale 配置 MagicDNS 和 HTTPS Certificates，再填写 YAML 的 `server.tls.certFile`、`server.tls.keyFile` 及对应 Host。Tailscale 证书的机器域名会出现在公开的 Certificate Transparency 日志中。由部署所有者确认后再签发。浏览器使用 `https://MAGICDNS_NAME:PORT/`，证书由 Node 直接提供。HTTPS 下可安装网页外壳。在外壳已缓存的情况下，冷启动离线可捕获草稿，已同步的业务记录仍由服务器提供。 [Tailscale HTTPS 证书](https://tailscale.com/docs/how-to/set-up-https-certificates)

已安装 LaunchDaemon 时，用 `deploy/macos/renew-certificate.sh MAGICDNS_NAME /absolute/cert.pem /absolute/key.pem` 续签并重载。证书与私钥放在同一本地目录，服务用户拥有读取权限。

## 通过反向代理运行

由反向代理完成访问认证，将请求转发到 `http://127.0.0.1:PORT`，并保留浏览器发送的 Host。把浏览器使用的完整 HTTPS 来源填入生产 YAML 的 `server.loopbackProxyOrigins` 列表，例如 `[https://planner.example.com]`。绑定 Tailscale 地址时同时启用 `server.loopback: true`。重启后该来源只在回环入口生效，写请求的 Origin 必须与配置一致。

## macOS 后台运行

Mac mini 使用[统一生产发布](../../../docs/OPERATIONS.md#服务升级)。仅单独安装 Planner 时生成独立系统任务，参数依次为专用非交互账户、受保护 Node、发行根目录、配置和输出 plist。

```sh
node deploy/macos/launchd.mjs _planner /absolute/bin/node /absolute/current /absolute/config.yaml /absolute/output.plist
```

模板只生成文件。管理员检查路径与权限后安装到 system 域。运行用户仅读取程序和配置，使用独立的可写数据目录。单模块在启动和运行期间检查是否已超过 24 小时未备份。

## 备份、恢复和回滚

### 创建与导出

设置页可以立即备份，并显示最后一次验证通过的快照及复制状态。也可以从宿主机执行以下命令。

```sh
npm run backup
npm run --silent export -- json > personal-planner.json
npm run --silent export -- markdown > personal-planner.md
```

[SQLite 在线备份](https://www.sqlite.org/backup.html)通过完整性检查后按 SHA-256 去重。每个目录包含 `workspace.sqlite` 和 `manifest.json`。默认使用 [Workspace 的上海日历保留策略](../../../docs/OPERATIONS.md#快照如何保留)，独立部署可通过 `storage.retention` 调整窗口。配置 `syncDir` 时另行复制快照目录，界面显示本地复制结果。Workspace 的网盘任务由基础设施独立调度。

### 完整恢复

1. 停止服务。
2. 选择一个含 manifest 的快照目录，或一份由本应用导出的完整 JSON。
3. 在宿主机用部署用户运行恢复命令。若使用自定义 YAML，将它作为最后一个参数。
4. 启动服务后检查事项数量、历史、重复规则、记录关联、待审批次、选择和人工编辑。

```sh
npm run restore -- "/absolute/path/to/planner-snapshot-directory"
npm start
```

恢复会验证格式和校验值，先生成恢复前快照，保留原 SQLite 文件，再原子替换。恢复后工作区代际会变化，旧设备草稿进入确认流程。SQLite 快照和 4.0 生成的完整 JSON 均保留审批记录、操作历史及有效期内的撤销数据。旧 JSON 只恢复文件实际包含的历史。恢复不可命令撤销。

### 发布与回滚

1. 让已打开的页面完成同步，创建备份并记录快照路径。保留可运行的旧代码、构建和 Node 版本。
2. 用隔离数据验证目标版本的安装、测试及生产构建。需要升级 schema 时，服务会在迁移前再生成快照。
3. 按[服务升级](../../../docs/OPERATIONS.md#服务升级)切换并在验收后清理旧版本。切换后用当前版本的生产配置启动服务，并同步安装同一发布版本的 CLI。检查原本机和 Tailnet 地址、工作区及版本。浏览器刷新原地址可继续使用同一来源下的本机草稿。
4. 推送部署所用提交，核对该提交的 GitHub Verify，通过后发布同版本 GitHub Release 并验证 CLI 下载。

CLI 和服务端的 Agent API 一起更新。升级前保存可恢复的快照，验证数据库迁移后再切换。JSON 导入使用当前导出格式，数据恢复以已验证的 SQLite 快照为准。

需要回滚时，停止新实例，先备份新版本已产生的数据。用新版本工具恢复切换前的快照，并保留快照原来的 schema，再启动原发布目录的应用。可留存新版本的 JSON 导出或快照，供后续核对升级后新增的数据。

```sh
npm run restore -- --preserve-schema "/absolute/path/to/pre-upgrade-snapshot"
```

### 排查

- 浏览器无法连接时，先在宿主机打开回环入口并检查 `launchctl print` 与服务日志。远程地址还需检查 Tailscale 连接和客户端源 IP。
- 运行 `node -v` 确认版本为 24 或更高。若 `planner` 不在 PATH，用 `npm prefix -g` 确认全局安装位置并打开包含全局命令目录的 shell。
- 在运行 Agent 的设备上执行 `planner doctor`。它只读检查当前地址、服务版本、认证与工作区。域名解析失败时核对地址和 DNS，HTTPS 校验失败时检查证书与域名，出现登录跳转或 401/403 时运行 `planner config`，核对最终地址、网关凭证和访问策略。 [CLI 认证](AGENT_GUIDE.md#认证)

## GitHub Release

改动交付前运行 `npm run check:update`。脚本只读检查版本、远端分支和 Verify、本机 CLI、生产服务与最近快照，以及 Tag 和 Release 附件。GitHub 检查使用 `gh`。部署检查对照 launchd 启动时间和源码修改时间，并比对生产入口实际提供的网页资源。使用 `-- --config PATH` 可指定自定义生产配置。

脚本按最近版本 Tag 以来的改动提示需核对的文档。用 `npm run check:update -- --base REF` 可指定比较基线。交付时核对说明中的命令和行为，并以本轮实际测试结果为准。正式部署默认包含同版本 GitHub Release，沿用仓库现有可见性。

### 版本管理

维护者按 SemVer 标识发布内容。修复用 patch，新增功能用 minor，破坏性变更用 major。预发行使用 `X.Y.Z-rc.N`。开发、测试和文档针对当前版本。 [长期开发原则](../AGENTS.md#长期开发原则)

服务端、网页与 CLI 使用同一应用版本。在 Workspace 根目录更新 apps/planner/package.json、apps/planner/cli/package.json 和根锁文件。正式标签为 planner-vX.Y.Z。运行 `planner doctor` 可核对安装版本。

### 构建与发布

在准备发布的 commit 上运行 CI 的同一套检查。打包保留同一份候选制品，再在空安装前缀校验并安装。

```sh
npm run pack:cli
(cd release && shasum -a 256 -c SHA256SUMS)
npm install -g --prefix /absolute/path/to/empty-prefix ./release/planner-cli.tgz
/absolute/path/to/empty-prefix/bin/planner --version
```

发布说明包含 commit、最低 Node 版本、接口与配置变更、安装和恢复步骤。服务设置页提供本实例的 CLI 下载。正式部署验收后发布对应版本标签。[Workspace 发行流程](../../../docs/OPERATIONS.md#版本与-github-releases)
