# Personal Planner

在自己的 Mac 上运行的单用户规划工具。用「随想记」保存想法与进展，用事项树拆解项目，用时间线查看计划、截止和跟进。外部 Shell Agent 可以读取同一工作区，并把建议交给你在网页审阅。

「规划」自动列出置顶、已到计划日或截止日、到日待跟进，以及未来 7 天内有计划或截止的事项。点图钉可置顶或取消置顶，点「添加到今天」可直接安排今天的事项。其他事项仍在「全部事项」的树中，随想提醒单独显示。

在「全部事项」的事项树中，未封存的关联记录默认展开，向下滚动即可连续阅读原文。点击「记录 N」可单独收起，点击「详情」可编辑。拖动记录右侧的手柄，或点按手柄选择上移、下移。顺序按事项保存，可撤销或恢复时间顺序。来源记录和已封存记录都有标记。事项详情的「相关记录」还包括子事项的记录。

处理完一条随想后，点击记录右上角的「封存记录」。在「随想记 → 已封存」中可以搜索原文或解除封存。封存期间暂停首页提醒，记录不计入待整理。记录仍与原事项关联。

在「设置 → 外观 → 记录显示」中分别切换「显示记录」和「显示封存」，默认只显示未封存记录。设置同步到所有设备，作用于事项树、事项详情、默认搜索和回顾。「显示记录」也控制随想提醒。

Personal Planner is a self-hosted, single-user workspace for tasks, notes and schedules.

![Personal Planner 规划页](docs/screenshots/desktop-plan.png)

## 在 Mac 上开始使用

安装 Node.js 24 或更新版本。从 Workspace 根目录或独立 Planner 服务包的解压目录运行以下命令。

```sh
npm ci -w apps/planner
npm run build -w apps/planner
npm start -w apps/planner
```

首次启动使用空工作区，打开 [本机工作区](http://127.0.0.1:5173/)。数据保存在 `~/Library/Application Support/Personal Planner/Production/`，更新时继续使用同一数据目录。

需要让手机或其他电脑连接时，按示例创建配置文件。 [Tailscale 配置](docs/OPERATIONS.md#通过-tailscale-运行) · [后台运行、升级和备份恢复](docs/OPERATIONS.md)

「设置」可切换跟随系统、浅色或深色。工作区与本机时区不同时，可直接使用本机时区。

在「设置 → 服务信息」点击「网络测速」，可检查到当前工作区的 HTTP 延迟和近似下载、上传速率。

## 连接 Shell Agent

在能打开工作区的设备上安装与服务端同版本的 CLI。重装会保留已验证的连接设置。

```sh
npm install -g ./apps/planner/release/planner-cli.tgz
```

首次运行 `planner config`，输入浏览器使用的工作区地址。CLI 会检查连通性，按需推荐认证并引导验证。也可以从网页「设置 → Personal Agent」复制带地址的连接命令。

```sh
planner config
planner doctor
```

换密钥时可用 `planner config auth set`，无人值守 Agent 可用环境变量注入凭证。 [CLI 认证和轮换](docs/AGENT_GUIDE.md#认证)

在「设置 → Personal Agent」查看或修改 `AGENTS.md` 与 `MEMORY.md`。外部 Agent 可用 `planner agent read` 读取当前文件，或用 `planner agent init` 将这两份文件复制到工作目录。

更新时使用同一发布版本的服务端和 CLI。 [升级步骤](docs/OPERATIONS.md#发布与回滚)

预发行版使用对应 Release 的固定 tag 下载地址。多台设备上的 Agent 可以向同一待审阅区追加建议，引用待审事项或记录。规划页「待审阅」显示待审对象数，可跨批次选择、编辑和预览。应用所选组后，其余建议留待下次审阅。 [Agent 接入指南](docs/AGENT_GUIDE.md)

[产品规格](design/PRODUCT_SPEC.md) · [参与开发](CONTRIBUTING.md) · [安全](SECURITY.md) · [MIT](LICENSE)
