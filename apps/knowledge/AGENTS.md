# Workspace 知识库

以 [产品规格](design/PRODUCT_SPEC.md) 为行为依据。server 实现 SQLite 权威状态、发布投影和 HTTP 边界，shared 定义领域命令，web 与 reader 是两个独立的 Vite 入口。使用 Workspace CLI 访问私有服务。

- 使用 `workspace knowledge --help`、`workspace describe` 和 [Agent 指南](../workspace/docs/AGENT_GUIDE.md) 发现实际命令。Agent 在授权范围内编辑正式或待审内容。用户偏好写入该知识库的 MEMORY.md。
- 增加领域写操作时，在共享 schema、领域 reducer、直接与候选操作、历史撤销、CLI、审阅界面中保持相同语义。先在 SQLite 事务中预演，再使用同一命令提交。
- 发布数据只能来自明确选择的正式修订和附件。公开路由不得打开私有 SQLite 或挂载私有目录。测试使用隔离配置和进程。
- 使用根目录 npm workspaces。开发、测试、备份、发布步骤见 [运维](../../docs/OPERATIONS.md)。开新浏览器会话时遵循根目录 AGENTS.md 的真实浏览器验收约定。
