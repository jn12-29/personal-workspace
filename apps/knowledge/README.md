# Personal Knowledge

自托管的 Markdown 知识库。同一篇笔记可以出现在多个目录中。外部 Agent 可以提交可审阅的建议。读者通过独立网站访问已发布版本。

在侧栏打开「设置」，可复制当前地址的 CLI 连接命令、编辑 Agent 文件、查看概览和快捷键。独立页面的主题保存在本机浏览器，内嵌页面使用工作区主题。

## 启动

在 Workspace 根目录或 Knowledge 服务安装包解压目录运行：

```sh
npm ci -w apps/knowledge
npm run build -w apps/knowledge
npm start -w apps/knowledge
```

在另一个终端运行 `npm run public -w apps/knowledge`。管理端默认位于 [本机知识库](http://127.0.0.1:5183/)，阅读端位于 [公开阅读预览](http://127.0.0.1:5184/)。正式公网部署使用独立系统账户和域名。开发试用可分别运行 `npm run dev -w apps/knowledge`、`npm run public:dev -w apps/knowledge`，对应端口为 5185、5186。

## 录入与发布

PDF 打开后可连续滚动阅读和直接选择文字。拖动标签调整阅读顺序，或聚焦标签后按 Alt 加左右方向键。点击「新建笔记」，输入标题，选择归属后即可直接输入正文。再次打开有本机草稿的笔记，点击「继续编辑草稿」。Cmd/Ctrl+S 保存。编辑时可以粘贴图片或添加附件。「属性关系与历史」支持添加另一个归属、移动、添加标签、编辑关系和恢复版本。保存或上传时会暂时锁定编辑器，失败后可继续编辑。Cmd/Ctrl+K 定位搜索框，按 Enter 打开首条结果，Esc 清空搜索。

在笔记页点击右上角的「…」可复制标题和 Markdown 正文，也可将笔记移入回收站。

点击「… → 发布」，选择单篇或专题，逐项勾选公开附件。「预览发布」显示读者将看到的正文和隐藏的引用。确认后可打开或复制公开地址。私有编辑完成后再次预览并更新发布。专题目录只包含已选节点。

## 安装 CLI

从「设置 → Personal Agent」下载本实例的 CLI，也可在构建后的源码目录安装。

```sh
npm install -g ./apps/knowledge/release/knowledge-cli.tgz
knowledge config --server http://127.0.0.1:5183
knowledge doctor
knowledge capture "阅读记录" --file reading.md
knowledge overview
```

[产品规格](design/PRODUCT_SPEC.md) · [Agent 接入](docs/AGENT_GUIDE.md) · [安装、升级、备份和恢复](docs/OPERATIONS.md) · [验收](docs/ACCEPTANCE.md)
