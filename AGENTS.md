# Personal Workspace

以 [Workspace 规格](design/PRODUCT_SPEC.md) 和各应用的产品规格为验收依据。README 面向使用者，规格描述当前行为。接口、帮助、文档、测试随实现一起更新。代码、标识符和注释使用英文，界面和产品文档使用简体中文。

- Node.js 24+，在根目录运行 `npm ci`。用 `npm run <script> -w apps/planner` 或 `-w apps/knowledge` 测试单个模块。
- Workspace 是唯一私有服务，管理统一数据库、Agent API、CLI 和安装包。规划与知识库各自维护界面、领域类型及业务操作。公开阅读端仅读取发布投影。
- 使用 `workspace --help` 查看命令，运行 `workspace planner overview` 或 `workspace knowledge overview` 了解模块内容。Agent 修改数据前查看正式内容和已有候选，依据授权直接执行或增量送审。参见 [Planner](apps/planner/AGENTS.md) 和 [Knowledge](apps/knowledge/AGENTS.md)。
- 只维护当前接口。升级必须保留业务数据、修订及可恢复快照。生产配置、凭证、数据库、附件和备份保存于仓库外。自动化测试使用隔离样例。正式切换前备份并试恢复，切换后验证原地址。
- 日常开发用根目录 `npm run dev`，默认从正式库复制真实数据，在独立副本中开发和验收。禁止直接连接正式库开发。只有明确要求保留开发改动时才用 `--reuse`。
- 按模块测试行为，组合输入用可复现的随机测试，关键边界用固定用例。类型和 schema 已保证的约束不重复测试。
- 交付前运行 typecheck、lint、test、build 和 check:update。界面修改运行 test:e2e，并用真实浏览器检查桌面、手机布局和交互。访问开发或隔离试用地址。
- 自动管理本地 Git 工作区。
- 正式部署时同步版本、CLI 和对应 GitHub Release。仓库可见性变更单独授权。
- 按[服务升级](docs/OPERATIONS.md#服务升级)管理版本。`npm run release` 仅用于独立测试。独立测试部署验收通过后执行 `accept`，只留当前版和上一验收版，本地服务压缩包只留当前版。验收失败时保留回滚材料。版本清理不涉及业务数据、快照和 GitHub Releases。

在隔离数据上用 Computer Use 查看界面。若专用浏览器不可用，尝试 Edge 原生窗口。浏览器端到端测试使用真实 Chromium 的桌面与移动视口，检查截图、键盘及触屏交互。
