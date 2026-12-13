# Workspace 开发、安装与发行

根目录使用同一份 npm 锁文件。开发依赖用 `npm ci` 安装。需要独立安装时，服务包包含对应应用的构建结果、CLI、源码和运行脚本，在空目录解压后执行 `npm ci --omit=dev -w apps/应用名`。两个 CLI 均为可独立安装的 npm tarball。

| 应用 | 本机生产默认端口 | 开发端口 | 运维 |
| --- | --- | --- | --- |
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

各应用均可加 `-w apps/planner` 或 `-w apps/knowledge` 单独执行。独立安装产物在对应的 apps/应用名/release 下。安装到其他设备时使用匹配服务版本的 CLI。公开阅读进程读发布投影，私有数据库、配置和备份仅归对应管理账户使用。

## 服务升级

升级前创建在线快照，在隔离目录和端口试恢复，检查业务数据、修订及 Agent 查询。停止对应的 launchd 任务，更新服务目录及 CLI，沿用生产配置和数据目录。重新加载服务后，检查本机、Tailnet 和公网入口，运行对应 CLI 的 doctor。回滚时使用与目标版本匹配的快照。

## 版本与 GitHub Releases

两个应用分别使用 planner-vX.Y.Z 和 knowledge-vX.Y.Z 标签。修改应用 package.json、其 cli/package.json 和根锁文件，再运行构建与验收。Web 设置页下载当前服务携带的 CLI。每个 Release 携带 service tar.gz、cli.tgz 和 CLI 的 SHA256SUMS。推送正式标签会在 GitHub Actions 重新验证后发布该应用。仓库可见性、Tunnel、DNS 及生产凭证由部署者管理。
