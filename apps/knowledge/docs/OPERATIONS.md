# Knowledge 安装与运维

与 Workspace 一起部署时，按[统一网络配置](../../../docs/OPERATIONS.md#统一网络配置)使用 `networkFile` 共享地址、端口和白名单。下文的 `server` 配置适用于独立部署。

## 文件与服务

在根目录运行 `npm run build -w apps/knowledge` 和 `npm run pack:service -w apps/knowledge`，安装包位于 apps/knowledge/release。解压 knowledge-service-VERSION.tar.gz，在解压目录运行 `npm ci --omit=dev -w apps/knowledge` 后即可启动预构建的服务。CLI 可在其他设备上单独安装 knowledge-cli.tgz。开发构建使用完整的 npm ci。下文以 apps/knowledge 为工作目录。

私有服务读取仓库外的 production.yaml。无配置时绑定 127.0.0.1:5183，保存于 `~/Library/Application Support/Personal Knowledge/Production`。KNOWLEDGE_HOME 可指定独立的配置根目录。数据、备份、公开目录必须分开。复制 [示例](../config/production.example.yaml) 后填写绝对路径。通过 `npm start -- /absolute/production.yaml` 指定私有配置。

通过 Tailscale 开放时，server.bind 填宿主 Tailnet IPv4，allowedIps 填获准设备的精确 Tailnet IP，hostnames 填 MagicDNS 名称。直接 TLS 使用 server.tls.certFile、keyFile。需要同机 Tunnel 时启用 server.loopback；在 server.loopbackProxyOrigin 配置完整的私有 HTTPS 来源。Cloudflare Access 在管理域名要求设备登录或 Service Auth，Tunnel 保留 Host 并转发到本机回环入口。未认证的公共域名只转发到阅读端口。

## 公开阅读和系统账户

单用户试用可运行 `npm run public`。生产将阅读端放在独立的低权限账户。两个进程共用 KNOWLEDGE_PUBLIC_DIR，目录中仅存 published.sqlite 及事务期间的 SQLite 日志。管理端配置 KNOWLEDGE_PUBLIC_ORIGIN 为公开 HTTPS Origin。阅读端只需 KNOWLEDGE_PUBLIC_DIR 和 KNOWLEDGE_PUBLIC_PORT（默认 5184）。它以只读模式打开投影，服务只监听回环，由独立 Tunnel 或前端代理提供公网 HTTPS。

将发行包解压到两个账户均可读取的程序目录。私有配置、数据和备份目录由管理账户独占（目录 0700，文件 0600）。在可由两个账户穿过的父目录中创建公开目录，管理账户拥有写权限，阅读账户所属组拥有读及遍历权限。macOS 上使用 `sudo install -d -o PRIVATE_USER -g READER_GROUP -m 2750 PUBLIC_DIR`；投影文件模式为 0640。启动私有服务后，用阅读账户核验投影可读、私有数据库不可读，再启动阅读服务。不要把私有目录映射为静态文件目录。

为阅读域名设置 Cloudflare Cache Rule 为 Bypass，前端代理遵守源站 Cache-Control 和 CDN-Cache-Control 的 no-store。若接管已启用强制缓存的旧域名，先清除该域名既有缓存。发布和撤回以 SQLite 主数据库与投影的联合事务提交，公开搜索、导航、正文和附件同时更新。

## macOS launchd

将 current 指向已解压并安装依赖的服务包根目录。三个 LaunchDaemon 共用此入口。指定长期有效的 Node 可执行文件路径，例如 Homebrew 的 bin/node。替换账户、路径和域名后，以管理员身份安装生成的 plist。

```sh
ln -s /absolute/knowledge-release /absolute/knowledge/current
node deploy/macos/launchd.mjs --current /absolute/knowledge/current \
  --node "$(command -v node)" --config /absolute/production.yaml \
  --private-user KNOWLEDGE_USER --reader-user READER_USER \
  --public-dir /absolute/published --public-origin https://notes.example.com \
  --out /absolute/plists
sudo install -o root -g wheel -m 0644 /absolute/plists/*.plist /Library/LaunchDaemons/
sudo launchctl bootstrap system /Library/LaunchDaemons/com.personal-knowledge.app.plist
sudo launchctl bootstrap system /Library/LaunchDaemons/com.personal-knowledge.reader.plist
sudo launchctl bootstrap system /Library/LaunchDaemons/com.personal-knowledge.backup.plist
```

升级时先备份、试恢复并确认备份任务空闲。将同一目录下的临时符号链接指向新服务包，再用 macOS 的 `mv -fh` 将临时链接原子替换为 `current`。依次重启管理端和阅读端并核对版本及原地址。备份任务下次运行时使用新版本。回滚时将链接切回原目录，再重启两个服务。

备份任务每天 03:15 创建快照。使用 `launchctl print system/com.personal-knowledge.app` 检查状态。配置或证书变更后用 `sudo launchctl kickstart -k system/com.personal-knowledge.app` 重启。

## 备份、升级和恢复

```sh
npm run backup -- /absolute/production.yaml
npm run restore -- /absolute/snapshot.sqlite /absolute/isolated-restore.yaml
```

在线备份通过 SQLite backup API 读取一致快照，检查完整性后移入备份目录。快照含原始附件字节、正式与候选内容、修订、操作日志、Agent 文档及发布源版本。根据容量保留备份并将快照复制到独立介质。配置、证书、外部网关凭证由部署者单独保管。

试恢复时为恢复环境设置独立 KNOWLEDGE_PUBLIC_DIR、数据目录和端口。正式恢复前停止管理服务，恢复同一目录时程序先备份原数据库。恢复在事务内导入业务表并重建全文索引和公开投影，更换 epoch 后旧客户端需重新读取上下文。用 `knowledge doctor`、`context`、附件下载、公开文章 URL 和专题目录验证。

升级时先在线备份和试恢复，停服务，更换程序目录和匹配版本的 CLI，按原配置启动两个服务，复核私有和公开地址。手工重建搜索索引需停管理服务后运行 `node server/main.ts reindex /absolute/production.yaml`。发布使用独立的 knowledge-vVERSION 标签及 GitHub Release。构建、安装与验收见 [Workspace 运维](../../../docs/OPERATIONS.md)。

日常在管理界面「发布管理」查看所有公开版本和待同步修改，也可直接撤回仍公开的旧版本。
