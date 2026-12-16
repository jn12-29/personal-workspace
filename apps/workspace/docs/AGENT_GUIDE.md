# Workspace Agent 接入

从「工作区设置 → 应用与连接」下载与服务同版本的 CLI。Node.js 24+ 环境中执行以下命令。将示例地址替换为当前工作区根地址。开发和生产使用不同的地址，写入前查看 `mode`。

```sh
npm install -g ./workspace-cli.tgz
workspace config --server http://127.0.0.1:5193
workspace doctor --json
workspace describe --json
workspace planner overview
workspace knowledge overview
```

一套配置同时用于规划和知识库。配置位于用户配置目录的 `personal-workspace/cli.json`。升级后首次使用需重新连接。可用 `--server URL` 临时指定工作区，服务用户也可用 `--socket PATH` 访问数据目录下的 `.agent/ipc`。

`GET /api/agent/describe` 返回 Personal Workspace 的版本、环境、`modules.planner` 和 `modules.knowledge`。业务路径分别以 `/api/agent/planner/` 和 `/api/agent/knowledge/` 开头。可在各自的 `schemas` 中查看命令结构。两个模块分别维护 epoch、修订、草稿、撤销历史和 Agent 文件。初始化 Agent 时使用不同的目录。

## 认证

无需凭证的入口只需验证地址。HTTPS 网关能识别时，`workspace config` 会给出默认预设。缺少明确认证信号时，按入口管理员提供的方式选择。Cloudflare Access 使用具有 Service Auth 权限的服务令牌，CLI 会隐藏 Client ID 和 Client Secret 的输入。 [Cloudflare 服务令牌](https://developers.cloudflare.com/cloudflare-one/access-controls/service-credentials/service-tokens/)

```sh
workspace config --server https://workspace.example.com
workspace config auth show
workspace doctor
```

轮换凭证时重跑相应的 `workspace config auth set cloudflare`、`workspace config auth set bearer`、`workspace config auth set basic` 或 `workspace config auth set custom`。自定义预设接收一个请求头 JSON 对象。新凭证验证成功后才替换本地配置。如果网关允许新旧凭证并存，先验证并切换客户端，再注销旧凭证。

认证只发送到绑定的 HTTPS Origin，主机名或端口变化就需要相应的认证。CLI 会停止在重定向响应。`workspace config auth show` 和 `workspace doctor` 显示认证状态，`workspace config show` 查看已保存的配置。三者均不显示凭证。

远程服务器和无人值守 Agent 通过任务运行器注入 `WORKSPACE_AUTH_TYPE`、`WORKSPACE_AUTH_ORIGIN` 及预设所需的变量。没有保存地址时，CLI 直接使用 `WORKSPACE_AUTH_ORIGIN`。运行 `workspace doctor --json` 验证后即可执行业务命令。环境凭证只在绑定地址生效，优先于本地配置，且不会写入文件。 用 `workspace config auth --help` 查看变量表。

`workspace config auth clear` 清除本地保存的认证并保留工作区地址。清理无人值守任务时，从运行器移除环境凭证。停用或泄露的凭证应从签发网关撤销。

## 规划

```sh
workspace planner --help
workspace planner agent init ./planner-workspace
```

`workspace planner agent init` 将工作区的 `AGENTS.md` 和 `MEMORY.md` 复制到指定目录。已有本地文件会保留。网页「设置 → Personal Agent」可查看和编辑服务端文件。用 `workspace planner agent read AGENTS.md` 或 `workspace planner agent read MEMORY.md` 获取当前内容。

`MEMORY.md` 保存已确认的长期偏好、项目别名和写作约定。获得授权后，用 `workspace planner agent write MEMORY.md --file PATH` 保存。基于已有内容编辑时，先用 `workspace planner agent read MEMORY.md --json` 取得 `version`，提交时传 `--base-version VERSION`。本地文件可通过同一写命令上传。

`workspace planner overview` 按需读取当前安排与查询线索。需要原文时可用 `workspace planner search "标题关键词" --json` 找到对象，再查看详情。

`--server` 或 `WORKSPACE_SERVER` 可临时指定地址。`workspace doctor --json` 适合脚本检查连接。它会报告认证状态和工作区信息，帮助定位地址、DNS、TLS、重定向或访问策略问题。

### 查找与直接操作

```sh
workspace planner list plan --json
workspace planner list inbox --json
workspace planner search '样本 + 校验' --type all --json
workspace planner context PROJECT_UUID --limit 20 --json
workspace planner record show RECORD_UUID --json
workspace planner record list --scope home --json
workspace planner capture '新的观察，稍后整理'
workspace planner capture '下次回顾时核对这段记录' --remind-on-home
workspace planner record add '完成对照组复核' --link '科研 / 项目名称'
workspace planner item add '核对原始读数' --parent PROJECT_UUID --planned 2027-01-04 --due 2027-01-06
```

`workspace planner list plan --json` 调用 `GET /api/agent/planner/workspace?scope=plan`，按规划页顺序分页返回事项和工作区日期 `today`。置顶优先，随后是已到截止日、待跟进、已到计划日和未来 7 天的计划或截止。同一事项只返回一次。用 `workspace planner list active` 查询全部活跃事项。

创建或移动事项时，`attention` 可设为 `pinned`（置顶）、`none`（取消置顶或移出待整理）或 `inbox`（待整理）。有日期的事项和子项默认不置顶，无日期的根事项默认待整理。用 `update` 的 `plannedDate`、`dueDate` 调整日期。仅待整理列表支持 `order: "attention"`，事项树使用 `order: "tree"`。

`workspace planner record list --scope all --item UUID --direct` 只列直接关联的记录，省略 `--direct` 可查看整个分支。

用 `workspace planner record archive UUID` 封存，`workspace planner record unarchive UUID` 解除封存。封存保留关联和整理状态，暂停首页提醒。默认列表只显示未封存记录，`record list --scope archived` 和 `search 关键词 --scope history` 查封存记录，`record list --scope all` 同时列出两者。送审用 `recordUpdate` 的 `archived` 布尔字段。

首页提醒默认关闭，独立于整理状态。可用 `recordUpdate` 将 `remindOnHome` 写入 `fields`。

请先搜索已有对象，保留原始观察，依据实际内容决定是否需要事项、归属和日期。只有获得直接写入授权时才使用写命令。多项直接操作可以用 `workspace planner preview --file batch.json` 检查后调用 `workspace planner apply --file batch.json`，沿用同一命令 ID 重试。成功后回报实际改动和 `undoId`。详情见 `workspace planner apply --help`。

### 共享待审阅区

先用 `workspace planner overview` 阅读正式安排和独立的「待审阅建议」章节。用相同关键词分别搜索正式内容和建议。待审 Item 只代表拟议安排，待审 Record 的正文也需要确认后才能作为已记录的事实。

```sh
workspace planner search '访谈' --json
workspace planner search '访谈' --scope pending --json
workspace planner item ITEM_UUID --scope pending --json
workspace planner record show RECORD_UUID --scope pending --json
workspace planner changes show --json
workspace planner changes list --json > observed.json
```

待审搜索结果每行对应一个操作。`id` 是内容 ID，`confirmed` 是正式对象（新增时为空），`proposed` 是建议，`edits` 和 `effective` 显示人工编辑和最终操作。查看某对象的所有待审操作时传其 ID。新建对象跨设备、跨批次和审批后均使用同一 ID。

要补充子事项、关联记录或注明待审来源，可以直接在新意图的 `parent`、`item`、`record` 或 `refs` 中写 `{"id":"UUID"}`。附上读到该建议时的上下文。服务会解析创建依赖并在审批时绑定来源修订。修改已有建议时直接提交字段，无需取回和重写批次文件。

```sh
printf '%s\n' '{"fields":{"dueDate":"2027-02-01"}}' |
  workspace planner changes edit ITEM_UUID --context observed.json --file -
workspace planner changes withdraw CONTENT_UUID --context observed.json
workspace planner changes show BATCH_UUID --json
workspace planner changes load new.json --replace BATCH_UUID --context observed.json
workspace planner changes discard BATCH_UUID --context observed.json
```

这些写命令分别使用读取时的上下文。再次修改前重新读取。一个对象有多个待审操作时，在 edit 的 JSON 中提供 `group` 和从零开始的 `action`，withdraw 使用 `--group` 和 `--action`。服务拒绝冲掉人工编辑、移除仍被引用的前置内容或使用过期修订。批次替换一次生效。编辑或撤回后遇到网络中断，重新读取目标即可核对结果。

### 送审变更

1. 如果会引用已有对象，先用 `workspace planner list --limit 1 --json > snapshot.json` 保存读工作区时的修订。也可直接使用 `workspace planner context UUID --json` 的输出。读相关内容后，把拟改动作写成 UTF-8 JSON。

   ```json
   {
     "actions": [
       { "kind": "create", "title": "阅读研究笔记", "as": "阅读" },
       { "kind": "recordCreate", "body": "先看方法部分。", "links": [{ "item": "$阅读" }] },
       { "kind": "move", "item": "论文 / 补对照实验", "attention": "pinned" }
     ]
   }
   ```

   用唯一标题、完整路径或记录首行标题引用已有对象。重名时，按返回的候选细化路径或使用 `{"id":"UUID"}`。若工作区已更新，重新读取并核对意图。

2. 获得授权后，直接送审。Planner 会解析意图、填好内部字段，再返回审阅链接。只创建新对象时可省略 `--context`。可以用 `workspace planner changes load -` 从标准输入送审。每次载入追加一个批次，其他设备可以继续补充。

   ```sh
   workspace planner changes load intent.json --context snapshot.json
   ```

   如果连接中断，CLI 会给出重试文件。用 `workspace planner changes load --file PATH` 重发同一次送审。定期任务可在意图顶层加 `"key": "weekly-review-2026-12-07"`。同一工作区中，重复送审相同意图会返回原审阅，即使原批次已应用。改动意图后使用新的 key。

3. 打开返回的 `url` 指向的页面，或从网页「规划」进入「待审阅」。勾选要应用的变更组，点字段直接改值，也可保留当前值或恢复原建议。草稿自动保存。未选组在审批后继续留待审阅。涉及时程时可展开「时间线预览」，对比当前与拟应用安排。编辑后可直接点「应用所选变更」。产生冲突时面板会显示依据和当前值。
4. 成功后可在结果页撤销整批，或进入「历史 → Agent 活动」查看实际应用范围并撤销。`workspace planner undo UNDO_UUID` 提供相同操作。

用 `groups` 代替顶层 `actions` 可拆成独立勾选的变更组。给前置组写 `"as": "prepare"`，后续组用 `"dependsOn": ["prepare"]` 声明依赖，Planner 会按依赖顺序执行。引用先创建的对象时用 `$别名`，Planner 会补齐组依赖。同一字段的连续修改按动作顺序执行。创建事项时可在同一动作设置计划日和截止日。送审使用服务通用的 2 MB JSON 请求体上限。

需要注明依据时，用 `refs` 引用已有对象，例如 `{"record":"试验观察"}`。顶层依据适用于所有组，组内依据只适用于该组。用 `workspace describe --json` 查看完整 schema。

CLI 也可审阅并应用已获授权的明确选择，预览会包含网页草稿的最终编辑值。

```sh
workspace planner changes preview --select GROUP_UUID --json > preview.json
workspace planner changes apply --file preview.json --json
```

查看预览的 `changes` 和 `required`。例如，只指定待审子事项时，`required` 会列出创建父项目的前置组。两者均获授权后，再使用预览文件应用。`identity.selected` 包含两组，直接提交遗漏前置组的选择会被拒绝。若只批准父项目，单独预览并应用父项目即可，子事项继续待审。网页也会勾选并显示必要前置组，取消前置组会同时取消依赖它的组。

预览身份同时携带草稿修订、工作区修订与命令 ID。遇到草稿、来源或业务冲突，重新读取并核对后再执行。若连接中断，用同一份 `preview.json` 重试。

### 周回顾

`workspace planner review --from YYYY-MM-DD --to YYYY-MM-DD --full --json` 一次读出指定期间的完整原文、实际结束事项和当前安排。省略 `--item` 可纳入未关联项目的记录。

## 知识库

```sh
workspace knowledge --help
workspace knowledge agent init ./knowledge-workspace
```

使用 `workspace knowledge agent read MEMORY.md` 读取偏好。编辑 AGENTS.md 或 MEMORY.md 时先用 `agent read NAME --json` 获取 version，再用 `agent write NAME --file FILE --base-version UUID` 保存。overview.md 根据当前知识树、近期修改、待整理和审阅计数生成。

### 定位与写入

用 `search` 检索标题、正文、路径或属性，用 `context 标题`、`context /目录/标题` 或 `context UUID` 读取原文。同名返回候选列表。读字段及基线后，保存上下文提交修改：

```sh
workspace knowledge context NOTE_UUID --json > context.json
workspace knowledge note patch NOTE_UUID --file patch.json --context context.json
```

patch.json 为 `{"find":"唯一的原文片段","replace":"新内容"}`。导入 Markdown 使用 `workspace knowledge import 标题 --file note.md`，导出使用 `workspace knowledge export NOTE_UUID --out note.md`。上传后引用返回的附件 ID；下载通过 `workspace knowledge attachment download ASSET_UUID --out file.pdf`。

### 跨设备和跨批次审阅

`workspace knowledge changes show --json` 返回共享建议、当前修订和冲突。读取 `context UUID --scope pending` 或 `search 关键词 --scope pending` 可看到候选正文。单条快捷命令加 `--pending` 送审。批量提交时为新笔记生成 UUID，并在其他操作中复用。下列文件中的占位符需替换为实际 UUID。

```json
{"actions":[{"kind":"create","id":"NOTE_UUID","title":"阅读线索","body":"参考资料","parent":null},{"kind":"inbox","id":"NOTE_UUID","value":true}]}
```

```sh
workspace knowledge changes load --file changes.json --context context.json
workspace knowledge changes show --json > review.json
workspace knowledge changes edit SUGGESTION_UUID --file action.json --context review.json
workspace knowledge changes show --json > review.json
workspace knowledge changes accept SUGGESTION_UUID --context review.json
```

返回的 changes 中，id 标识建议，action.id 标识知识，batch 标识批次。接受一个引用候选内容的操作会连同依赖一起处理。使用 reject、reopen 处理拒绝与恢复，withdraw 以批次选取待撤回的内容。前置读取发生变化时重新审核基线。对结果未知的写请求复用 CLI 报告的 retryFile：`workspace knowledge apply --file FILE`。服务端拒绝同一命令 ID 携带不同输入。

### 发布与认证

发布文件包含 id、kind、title 和 members。单篇使用笔记 ID，每个成员写 `{"id":"NOTE_UUID","parent":null,"assets":[]}`，assets 显式列出公开附件。专题先列父再列子，parent 取已选择的真实归属。先 `workspace knowledge publish preview --file FILE --context context.json` 审阅正文及 warnings，再以同一上下文执行 `publish update`。撤回使用发布记录 ID。

CLI 与网页共用私有网络入口。在 HTTPS 网关后使用 `workspace config auth set cloudflare` 或 bearer、basic、custom。重跑设置即可轮换，验证成功后替换。无人值守配置使用 WORKSPACE_AUTH_ORIGIN 和 WORKSPACE_AUTH_TYPE，具体凭证变量见 `workspace config --help`。凭证绑定到 HTTPS Origin，客户端停止于重定向，配置存于用户专属 cli.json。结构化输出用 `--json`，退出码 4 表示冲突。

批次提交中的 create 可省略 id，由服务在送审时分配；同一文件内需要引用新笔记时预先提供 UUID。用 `workspace knowledge changes revise --file FILE --context review.json` 原子修改一批建议。文件包含 batch，以及 edits（每项为 id 和 action）、withdraw（建议 ID 数组）、actions（追加的操作）。依赖被撤回内容的候选同时转入已拒绝状态。
