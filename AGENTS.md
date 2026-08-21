# AGENTS.md — dsh-mcp

DSH Web GUI 的 MCP 服务器管理插件：服务器列表管理（增删改/启用禁用/测试）+ 会话级
连接选择 + 每会话作用域工具注册（`mcp__<id>__<tool>`），基于 @modelcontextprotocol/sdk。

## 安全模型（本包最重的纪律）

- 服务器配置存 `~/.dsh/dsh-mcp.json`（原子写入、0600）；stdio 环境变量与 HTTP 头
  （如 Authorization）以**明文**存在该文件——与 dsh-ssh 同一信任模型，别为"脱敏"加密，
  也别把该路径暴露给模型或日志；API 永不返回密钥值（摘要只给 header 键名）。
- stdio 传输以宿主进程权限启动**用户配置的命令**；MCP 工具输出**原样返回**（不脱敏），
  可能把远端数据带回对话记录；调用消耗真实的外部进程/网络资源。
- 所有 `/api/dsh-mcp/*` 路由仅限 loopback；工具名命名空间为服务器 `id`（1-32 位
  `[A-Za-z0-9_-]`），改名不改工具名。
- OAuth（src/oauth.ts）：令牌存 `~/.dsh/dsh-mcp-oauth/<serverId>.json`（0600 明文，与
  配置文件同信任模型）；provider 无状态（每次从 store 读），回调服务器为全局单例回环监听。

## 注册语义（容易踩坑）

- 全局开关 = 服务器 `enabled`；会话级选择 = store 中的 `sessionSelections`（**空数组
  是显式"不连接任何"，与"未设置（默认全部启用）"不同**——测试里有断言）。
- 工具经 `agent.ctx.tools.register` 作用域注册；`agent/created` 时 attach、
  `agent/disposed` 时 detach；服务器增删改/启用切换/选择变更都触发 resync。
- 桥接层构造**原始 ToolDefinition**（MCP inputSchema 已是 JSON Schema），不要用
  `defineTool`（它按属性表编译，会破坏 MCP schema）。
- **类型程序拆分**：宿主代码禁止 import `@deepseek-ai/dsh-agent` 或 `@deepseek-ai/dsh-session`
  根入口（会带入 `ctx.sessions: SessionStore` 增强，与客户端 runtime 的 `ISessions` 冲突，
  skipLibCheck 会静默吞掉全部其它增强）——engine 用结构类型 `AgentLike`。宿主与客户端
  分别用 tsconfig.json / tsconfig.client.json 类型检查；pnpm overrides 把全部
  `@deepseek-ai/dsh-*` 钉在 0.1.0-rc.7（混入 rc.8 副本会把 SlotMap 增强拆到不同模块身份）。

## 提交前检查

```sh
pnpm run typecheck
pnpm test        # 含真实 stdio MCP 服务器的端到端
pnpm run build
```