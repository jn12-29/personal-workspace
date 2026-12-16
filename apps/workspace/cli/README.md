# Workspace CLI

使用 Node.js 24+ 安装工作区设置页提供的 `workspace-cli.tgz`。

```sh
npm install -g ./workspace-cli.tgz
workspace config
workspace doctor --json
workspace describe --json
workspace planner --help
workspace knowledge --help
```

两个模块共用工作区根地址和认证配置。用 `workspace config auth --help` 查看凭证预设与无人值守环境变量。用 `--server URL` 临时切换地址。
