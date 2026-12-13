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

Workspace 默认只监听回环地址，从 Planner 和 Knowledge 的回环入口转发私有 API，不连接公开阅读端。使用生产包时，在解压目录运行 `npm ci --omit=dev -w apps/workspace` 和 `npm start -w apps/workspace`。服务入口是 `apps/workspace/server/main.ts`。源码构建使用完整仓库。

开发时先启动两个应用的开发实例，再构建工作区并运行：

```sh
WORKSPACE_PORT=5194 PLANNER_PORT=5174 KNOWLEDGE_PORT=5185 npm start -w apps/workspace
```

### 统一网络配置

三个私有服务共用仓库外的网络文件。首次安装时，在根目录运行以下命令。输出文件不会覆盖现有配置。

```sh
export WORKSPACE_NETWORK="$HOME/Library/Application Support/Personal Workspace/network.yaml"
mkdir -p "$(dirname "$WORKSPACE_NETWORK")"
node scripts/init-network.mjs "$WORKSPACE_NETWORK" /absolute/network-input.yaml
```

省略输入文件时仅配置本机回环。需要 Tailnet 时，在输入文件中填入本机的 Tailscale IPv4 和获准设备的精确地址。若要从宿主机检查自己的 Tailnet 地址，也要把它加入白名单。下面的地址和域名仅为示例。

```yaml
loopbackAddress: 127.0.0.1
bind: 100.64.0.1
allowedIps: [100.64.0.1, 100.64.0.2]
hostnames: []
ports:
  planner: 5173
  knowledge: 5183
  workspace: 5193
origins:
  planner: https://planner.example.com
  knowledge: https://knowledge.example.com
  workspace: https://workspace.example.com
```

- `loopbackAddress` 可指定本机已配置的 IPv4 回环地址。省略 `bind` 时只监听回环。配置 Tailnet 后同时监听两个地址，两个入口按接收连接的网卡地址分别校验客户端、Host 和写请求 Origin。
- 已指定的端口保持不变。删去需要自动分配的端口项，初始化命令会在回环与 Tailnet 上从默认值向上查找空闲端口，并将结果保存到输出文件。重启直接使用已保存的值。端口冲突时修改配置，并同步 CLI、Tunnel 和访问链接。
- 在 Planner 和 Knowledge 各自的 production.yaml 中以 `networkFile: /absolute/network.yaml` 替换整个 `server` 段，保留各自的存储及 Agent 配置。在 Workspace 的启动环境和检查命令中设置 `WORKSPACE_NETWORK` 指向同一文件。修改后重启三个私有服务。独立实例仍可单独配置 `server`，包括直接 TLS。
- 没有公网入口时省略 `origins`。公网域名必须由 Access 保护，工作区授权范围应同时适用于两个私有应用。Tunnel 保留 Host 并转发到各自的回环端口。Workspace 只向对应回环服务传递内容、大小和范围请求头，并设置本机 Origin。CLI 继续使用各应用的独立入口。公开阅读端单独配置。

## 服务升级

升级前创建在线快照，在隔离目录和端口试恢复，检查业务数据、修订及 Agent 查询。停止对应的 launchd 任务，更新服务目录及 CLI，沿用生产配置和数据目录。重新加载服务后，检查本机、Tailnet 和公网入口，运行对应 CLI 的 doctor。回滚时使用与目标版本匹配的快照。

## 版本与 GitHub Releases

三个服务分别使用 workspace-vX.Y.Z、planner-vX.Y.Z 和 knowledge-vX.Y.Z 标签。修改应用 package.json、对应 CLI 的 package.json 和根锁文件，再运行构建与验收。Web 设置页下载当前服务携带的 CLI。各服务均发行 service tar.gz。Planner 和 Knowledge 另附 cli.tgz 和 CLI 的 SHA256SUMS。推送正式标签会在 GitHub Actions 重新验证后发布该应用。仓库可见性、Tunnel、DNS 及生产凭证由部署者管理。
