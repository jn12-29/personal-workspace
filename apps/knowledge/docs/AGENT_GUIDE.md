# Agent 接入

安装匹配版本的 knowledge CLI。在首次连接时运行以下命令。

```sh
knowledge config --server http://127.0.0.1:5183
knowledge doctor --json
knowledge agent init ./knowledge-workspace
knowledge overview
knowledge describe --json
```

使用 `knowledge agent read MEMORY.md` 读取偏好。编辑 AGENTS.md 或 MEMORY.md 时先用 `agent read NAME --json` 获取 version，再用 `agent write NAME --file FILE --base-version UUID` 保存。overview.md 根据当前知识树、近期修改、待整理和审阅计数生成。

## 定位与写入

用 `search` 检索标题、正文、路径或属性，用 `context 标题`、`context /目录/标题` 或 `context UUID` 读取原文。同名返回候选列表。读字段及基线后，保存上下文提交修改：

```sh
knowledge context NOTE_UUID --json > context.json
knowledge note patch NOTE_UUID --file patch.json --context context.json
```

patch.json 为 `{"find":"唯一的原文片段","replace":"新内容"}`。导入 Markdown 使用 `knowledge import 标题 --file note.md`，导出使用 `knowledge export NOTE_UUID --out note.md`。上传后引用返回的附件 ID；下载通过 `knowledge attachment download ASSET_UUID --out file.pdf`。

## 跨设备和跨批次审阅

`knowledge changes show --json` 返回共享建议、当前修订和冲突。读取 `context UUID --scope pending` 或 `search 关键词 --scope pending` 可看到候选正文。单条快捷命令加 `--pending` 送审。批量提交时为新笔记生成 UUID，并在其他操作中复用。下列文件中的占位符需替换为实际 UUID。

```json
{"actions":[{"kind":"create","id":"NOTE_UUID","title":"阅读线索","body":"参考资料","parent":null},{"kind":"inbox","id":"NOTE_UUID","value":true}]}
```

```sh
knowledge changes load --file changes.json --context context.json
knowledge changes show --json > review.json
knowledge changes edit SUGGESTION_UUID --file action.json --context review.json
knowledge changes show --json > review.json
knowledge changes accept SUGGESTION_UUID --context review.json
```

返回的 changes 中，id 标识建议，action.id 标识知识，batch 标识批次。接受一个引用候选内容的操作会连同依赖一起处理。使用 reject、reopen 处理拒绝与恢复，withdraw 以批次选取待撤回的内容。前置读取发生变化时重新审核基线。对结果未知的写请求复用 CLI 报告的 retryFile：`knowledge apply --file FILE`。服务端拒绝同一命令 ID 携带不同输入。

## 发布与认证

发布文件包含 id、kind、title 和 members。单篇使用笔记 ID，每个成员写 `{"id":"NOTE_UUID","parent":null,"assets":[]}`，assets 显式列出公开附件。专题先列父再列子，parent 取已选择的真实归属。先 `knowledge publish preview --file FILE --context context.json` 审阅正文及 warnings，再以同一上下文执行 `publish update`。撤回使用发布记录 ID。

CLI 与网页共用私有网络入口。在 HTTPS 网关后使用 `knowledge config auth set cloudflare` 或 bearer、basic、custom。重跑设置即可轮换，验证成功后替换。无人值守配置使用 KNOWLEDGE_AUTH_ORIGIN 和 KNOWLEDGE_AUTH_TYPE，具体凭证变量见 `knowledge config --help`。凭证绑定到 HTTPS Origin，客户端停止于重定向，配置存于用户专属 cli.json。结构化输出用 `--json`，退出码 4 表示冲突。

批次提交中的 create 可省略 id，由服务在送审时分配；同一文件内需要引用新笔记时预先提供 UUID。用 `knowledge changes revise --file FILE --context review.json` 原子修改一批建议。文件包含 batch，以及 edits（每项为 id 和 action）、withdraw（建议 ID 数组）、actions（追加的操作）。依赖被撤回内容的候选同时转入已拒绝状态。
