# Personal Workspace

[Workspace](apps/workspace/README.md) 提供统一首页、项目关联、标签页和分屏。Planner 管理事项、日程与随想，Knowledge 支持 Markdown 笔记、多重归属、Agent 审阅及版本化公开发布。

需要 Node.js 24+。在仓库根目录依次运行 `npm ci`、`npm run build` 和 `npm start`，打开[工作区](http://127.0.0.1:5193)。默认由一个进程运行 Planner 和 Knowledge，共用 `workspace.sqlite`。已有两个私库时，首次启动前按[运维手册](docs/OPERATIONS.md#工作区配置)离线合并。

本地开发在 `npm ci` 后运行 `npm run dev`，无需预先构建。默认从 5194 开始寻找空闲端口，也可用 `npm run dev -- --port 5200` 指定起点。按终端输出的地址访问。每次启动默认复制正式库，开发只写副本。继续上次测试用 `npm run dev -- --reuse`。详见[开发模式](docs/OPERATIONS.md#开发模式)。

单独使用时选择 `npm start -w apps/planner` 或 `npm start -w apps/knowledge`。需要公开阅读时，另行启动只读进程。

[Planner 安装与使用](apps/planner/README.md) · [Knowledge 安装与使用](apps/knowledge/README.md) · [产品规格](design/PRODUCT_SPEC.md) · [运维](docs/OPERATIONS.md)

[MIT 许可证](LICENSE)
