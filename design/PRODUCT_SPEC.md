# Personal Workspace 产品规格

Planner 管理行动，Knowledge 管理知识。用户或外部 Agent 通过两个独立的 Web 界面和 CLI 访问各自的数据。跨应用引用使用稳定 URL，跨域整理由 Agent 完成。

每个应用有自己的版本、端口、SQLite、配置、备份、历史和候选区。两者共用私有服务的 Host、Origin、真实 TCP 来源验证及 CLI 的 Origin 绑定认证。Knowledge 的公开阅读进程只读取显式发布的版本。

[Planner 产品规格](../apps/planner/design/PRODUCT_SPEC.md) · [Knowledge 产品规格](../apps/knowledge/design/PRODUCT_SPEC.md)
