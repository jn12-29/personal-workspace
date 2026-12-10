# Personal Workspace

以 [Workspace 规格](design/PRODUCT_SPEC.md) 和各应用的产品规格为验收依据。README 面向使用者，规格描述当前行为。接口、帮助、文档、测试随实现一起更新。代码、标识符和注释使用英文，界面和产品文档使用简体中文。

- Node.js 24+，在根目录运行 `npm ci`。用 `npm run <script> -w apps/planner` 或 `-w apps/knowledge` 操作单个应用。
- 两个服务独立运行。各自的 web、server、cli 及领域类型由应用维护。共同的访问控制、SQLite 事务及客户端传输放在 packages。
- 使用各应用 CLI 的离线帮助和 overview 发现入口。Agent 修改数据前查看正式内容和已有候选，依据授权直接执行或增量送审。参见 [Planner](apps/planner/AGENTS.md) 和 [Knowledge](apps/knowledge/AGENTS.md)。
- 只维护当前接口。升级必须保留业务数据、修订及可恢复快照。生产配置、凭证、数据库、附件和备份保存于仓库外。使用隔离数据开发和测试。正式切换前备份并试恢复，切换后验证原地址。
- 交付前运行 typecheck、lint、test、build 和 check:update。界面修改运行 test:e2e，并用真实浏览器检查桌面、手机布局和交互。访问开发或隔离试用地址。
- 正式部署时同步版本、CLI 和对应 GitHub Release。仓库可见性变更单独授权。

在隔离数据上用 Computer Use 查看界面。若专用浏览器不可用，尝试 Edge 原生窗口。浏览器端到端测试使用真实 Chromium 的桌面与移动视口，检查截图、键盘及触屏交互。
