# Personal Workspace

自托管的个人规划与知识库。Planner 管理事项、日程与随想，Knowledge 支持 Markdown 笔记、多重归属、Agent 审阅及版本化公开发布。

需要 Node.js 24+。在根目录运行 `npm ci`，再运行 `npm run build`。在不同终端分别启动应用。已有 Planner 生产进程的宿主机，可先用 `npm run dev -w apps/planner` 试用迁入版。正式切换流程见运维文档。

```sh
npm start -w apps/planner
npm start -w apps/knowledge
npm run public -w apps/knowledge
```

[Planner 安装与使用](apps/planner/README.md) · [Knowledge 安装与使用](apps/knowledge/README.md) · [产品规格](design/PRODUCT_SPEC.md) · [运维](docs/OPERATIONS.md)

Planner 4.0.0 迁自 personal-planner 的提交 `1b263fc831607bb69823f3ba4be2c6b46d7d0ac8`，本仓库有独立 Git 历史。MIT。
