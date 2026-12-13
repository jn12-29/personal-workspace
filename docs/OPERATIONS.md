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

## 工作区配置

Workspace 只监听 127.0.0.1。默认从 5173 和 5183 转发私有 API，不连接公开阅读端。使用生产包时，在解压目录运行 `npm ci --omit=dev -w apps/workspace` 和 `npm start -w apps/workspace`。服务入口是 `apps/workspace/server/main.ts`。源码构建使用完整仓库。

开发时先启动两个应用的开发实例，再构建工作区并运行：

```sh
WORKSPACE_PORT=5194 PLANNER_PORT=5174 KNOWLEDGE_PORT=5185 npm start -w apps/workspace
```

公网域名必须由 Access 保护，授权范围应同时适用于两个私有应用。Tunnel 保留 Host，转发到 `http://127.0.0.1:5193`。给工作区进程设置 `WORKSPACE_ORIGIN`、`PLANNER_ORIGIN`、`KNOWLEDGE_ORIGIN`，分别填写三个私有入口的 HTTPS 来源。工作区校验 TCP 来源、Host 和写请求 Origin，转发时只传递内容、大小和范围请求头，向对应回环服务发送本机 Origin。CLI 配置继续指向各应用的独立入口。

## 服务升级

升级前创建在线快照，在隔离目录和端口试恢复，检查业务数据、修订及 Agent 查询。停止对应的 launchd 任务，更新服务目录及 CLI，沿用生产配置和数据目录。重新加载服务后，检查本机、Tailnet 和公网入口，运行对应 CLI 的 doctor。回滚时使用与目标版本匹配的快照。

## 版本与 GitHub Releases

三个服务分别使用 workspace-vX.Y.Z、planner-vX.Y.Z 和 knowledge-vX.Y.Z 标签。修改应用 package.json、对应 CLI 的 package.json 和根锁文件，再运行构建与验收。Web 设置页下载当前服务携带的 CLI。各服务均发行 service tar.gz。Planner 和 Knowledge 另附 cli.tgz 和 CLI 的 SHA256SUMS。推送正式标签会在 GitHub Actions 重新验证后发布该应用。仓库可见性、Tunnel、DNS 及生产凭证由部署者管理。
