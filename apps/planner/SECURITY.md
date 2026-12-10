# 安全

默认仅允许本机。远程访问使用可信私有网络、真实 TCP 来源白名单、Host 和写请求 Origin 校验。获准打开网页的设备也能读写 Agent API。 [配置与访问控制](docs/OPERATIONS.md#通过-tailscale-运行)

CLI 保存的入口凭证位于用户私有配置文件，并且只发给绑定的 HTTPS Origin。CLI 停止在重定向响应。无交互任务可从受控进程环境注入凭证。 [CLI 认证](docs/AGENT_GUIDE.md#认证)

请私下联系部署者或当前仓库维护者报告安全问题。报告中使用隔离工作区，省略真实地址、业务记录和凭据。
