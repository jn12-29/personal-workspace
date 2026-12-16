# Personal Workspace

[Workspace](apps/workspace/README.md) 提供统一首页、项目关联、标签页和分屏。Planner 管理事项、日程与随想，Knowledge 支持 Markdown 笔记、多重归属、Agent 审阅及版本化公开发布。

需要 Node.js 24+。在仓库根目录依次运行 `npm ci`、`npm run build` 和 `npm start`，打开[工作区](http://127.0.0.1:5193)。规划与知识库共用一个私有服务和 `workspace.sqlite`。已有两个私库时，首次启动前按[运维手册](docs/OPERATIONS.md#工作区配置)离线合并。

本地开发在 `npm ci` 后运行 `npm run dev`，无需预先构建。默认从 5194 开始寻找空闲端口，也可用 `npm run dev -- --port 5200` 指定起点。按终端输出的地址访问。每次启动默认复制正式库，开发只写副本。继续上次测试用 `npm run dev -- --reuse`。详见[开发模式](docs/OPERATIONS.md#开发模式)。

从「工作区设置 → 应用与连接」下载 CLI。运行 `npm install -g ./workspace-cli.tgz`、`workspace config` 和 `workspace doctor`。两个模块共用连接配置，分别使用 `workspace planner` 和 `workspace knowledge`。开发环境在顶栏和浏览器标题中标明，设置页可查看当前环境、版本和地址。

[Agent 接入](apps/workspace/docs/AGENT_GUIDE.md) · [公开阅读](docs/OPERATIONS.md#公开阅读)

[规划](apps/planner/README.md) · [知识库](apps/knowledge/README.md) · [产品规格](design/PRODUCT_SPEC.md) · [运维](docs/OPERATIONS.md)

[MIT 许可证](LICENSE)
