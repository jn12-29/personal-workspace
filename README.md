# Personal Workspace

[Workspace](apps/workspace/README.md) 提供统一首页、项目关联、标签页和分屏。Planner 管理事项、日程与随想，Knowledge 支持 Markdown 笔记、多重归属、Agent 审阅及版本化公开发布。

需要 Node.js 24+。在根目录运行 `npm ci`，再运行 `npm run build`。在不同终端分别启动应用。

```sh
npm start -w apps/planner
npm start -w apps/knowledge
npm start -w apps/workspace
npm run public -w apps/knowledge
```

打开 [本机工作区](http://127.0.0.1:5193)。公开阅读端仅在需要提供公开内容时启动。

[Planner 安装与使用](apps/planner/README.md) · [Knowledge 安装与使用](apps/knowledge/README.md) · [产品规格](design/PRODUCT_SPEC.md) · [运维](docs/OPERATIONS.md)

[MIT 许可证](LICENSE)
