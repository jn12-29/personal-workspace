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

## Planner 正式切换

1. 在原 Planner 创建在线快照。另用隔离配置、端口与数据目录试恢复，启动迁入版，检查原有内容、Agent 查询和修订。
2. 停止旧 launchd 任务。沿用原生产 YAML、数据库目录、TLS、端口和 Tunnel 来源，把程序入口改为新发行目录的 apps/planner/server/cli.js，重新加载原服务标签。
3. 检查原本机、Tailnet 和公网入口，用安装包中的 planner 执行 doctor。原代码仓库可供回退。若一次升级包含数据库迁移，回退时使用与原程序匹配的切换前快照。
4. 核验生产、备份和 Verify 后按应用建立 Release。发布基础设施由仓库所有者配置远端和权限。

## 版本与 GitHub Releases

两个应用分别使用 planner-vX.Y.Z 和 knowledge-vX.Y.Z 标签。修改应用 package.json、其 cli/package.json 和根锁文件，再运行构建与验收。Web 设置页下载当前服务携带的 CLI。每个 Release 携带 service tar.gz、cli.tgz 和 CLI 的 SHA256SUMS。推送正式标签会在 GitHub Actions 重新验证后发布该应用。仓库可见性、Tunnel、DNS 及生产凭证由部署者管理。
