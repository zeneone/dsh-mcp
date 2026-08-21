/**
 * dsh-mcp — host half. Mounts the MCP server manager engine (per-server
 * connections over @modelcontextprotocol/sdk, per-session scoped tool
 * registration), the /api/dsh-mcp route family, the mcp_list agent tool, and
 * a system-prompt announcement. The browser half (./client) renders the
 * server manager and per-session selection panel. Everything rides official
 * NPM SDK packages — no dsh source changes.
 */

import type { Context } from '@deepseek-ai/cordis'
import { installSettingsSection, settingsNamespace } from '@deepseek-ai/dsh-settings'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-system-prompt'
import type {} from '@deepseek-ai/dsh-tools'
import { McpEngine, type AgentLike } from './engine.ts'

/** Public host surfaces (tests and integration). */
export { McpEngine } from './engine.ts'
export { McpServerStore } from './store.ts'
import { makeRoutes } from './routes.ts'
import { McpOAuthService, OAuthCallbackServer, OAuthTokenStore } from './oauth.ts'
import { McpServerStore } from './store.ts'
import { mcpListTool } from './tools.ts'
import { mountOnce } from './mount-once.ts'

/** Stable cordis plugin name. */
export const name = 'mcp'

/** Services required before the MCP surfaces can mount. */
// 'agents' is REQUIRED: the engine resolves live sessions through ctx.agents
// (resync on edit/toggle/session-selection). Cordis refuses service access
// without an inject declaration — the missing entry surfaced as
// "cannot get property 'agents' without inject" inside connection catalog
// syncs (spurious reconnect loops) and session-selection writes (HTTP 400).
export const inject = ['webServer', 'tools', 'systemPrompt', 'agents']

/**
 * Settings namespace of the MCP capability — the section the web settings
 * surface edits. Spelled here rather than imported: the browser half spells
 * the same value and must not depend on a Host package.
 */
export const MCP_SETTINGS_NAMESPACE = settingsNamespace('dsh-mcp')

/** Plugin config, validated by the same-named schemastery schema. */
export interface Config {
  /**
   * When true (default), a system-prompt section announces the MCP plugin to
   * every agent (mcp_list tool + server store). Set false to keep it silent.
   */
  announceToAgent?: boolean
  /**
   * When true (default), enabled MCP servers connect automatically and their
   * tools register in every session (subject to per-session selection). Set
   * false to keep the engine dormant until the GUI toggles a server.
   */
  autoConnect?: boolean
  /** Master switch for the plugin (routes, tools, prompt section). */
  enabled?: boolean
}

export const Config: z<Config> = z.object({
  announceToAgent: z.boolean().default(true),
  autoConnect: z.boolean().default(true),
  enabled: z.boolean().default(true),
})

/** Schema default, re-read for hand-built test contexts. */
const DEFAULT_ANNOUNCE = true
const DEFAULT_AUTOCONNECT = true

/** Order of the announcement section within the tool-guidance band. */
const SECTION_ORDER = 160

/** Model-facing announcement: plugin presence, capabilities, and limits. */
export const MCP_GUIDANCE = '本机已安装 dsh-mcp 插件（MCP 服务器管理）：侧边栏「MCP」入口。能力：服务器列表存 ~/.dsh/dsh-mcp.json（用户可在 GUI 增删改、启用/禁用、测试连接）；每个已启用的服务器通过 MCP 协议连接，其工具以 mcp__<服务器id>__<工具名> 注册到会话（每会话可在 MCP 面板选择连接哪些服务器，默认全部已启用）；mcp_list 列出已配置服务器及运行状态。限制：MCP 服务器会执行真实的外部进程/网络请求，工具输出原样返回、可能含敏感信息；stdio 传输会启动用户配置的命令；配置中的环境变量与 HTTP 头（如 Authorization）以明文存在本机私有文件。用户提到「MCP / mcp服务器 / mcp server」时即指本插件，请据此协作。'

/**
 * Mount the MCP engine, routes, tools, and announcement.
 * @param ctx - host plugin context carrying webServer/tools/systemPrompt.
 * @param config - resolved plugin config (schema defaults applied by the loader).
 */
export const apply = mountOnce('dsh-mcp', applyImpl)

function applyImpl(ctx: Context, config?: Config): void {
  // The live source the surfaces read: the settings section once the web
  // settings surface is served, the composition entry otherwise.
  let current: () => Config = () => config ?? {}
  const resolve = (): Config => {
    const value = current()
    return {
      announceToAgent: value.announceToAgent ?? DEFAULT_ANNOUNCE,
      autoConnect: value.autoConnect ?? DEFAULT_AUTOCONNECT,
      enabled: value.enabled ?? true,
    }
  }

  const store = new McpServerStore()
  // OAuth: per-server token store + one shared loopback callback server.
  const oauthTokenStore = new OAuthTokenStore()
  const oauthCallbacks = new OAuthCallbackServer()
  const oauth = new McpOAuthService({ store, tokenStore: oauthTokenStore, callbacks: oauthCallbacks, logger: ctx.logger })
  const engine = new McpEngine(store, ctx, oauth)
  // 授权完成后重启该服务器连接：新令牌立即生效（未授权时连接不跑 SDK 自动授权流）。
  oauth.onAuthorized = (serverId) => { engine.restartServer(serverId) }
  ctx.effect(() => () => { engine.dispose() }, 'dsh-mcp: engine')
  ctx.effect(() => () => { void oauth.dispose() }, 'dsh-mcp: oauth')

  // The /api/dsh-mcp route family.
  const routes = makeRoutes({ store, engine, oauth })
  let disposeRoutes: (() => void) | undefined

  // Agent tool + its prompt section.
  const tool = mcpListTool(engine)
  let disposeTool: (() => void) | undefined

  // System-prompt announcement.
  let disposeSection: (() => void) | undefined

  // Session lifecycle: attach scoped tools when an agent is created,
  // detach on disposal.
  const attach = (agent: AgentLike): void => {
    if (!resolve().enabled) return
    engine.attachAgent(agent)
  }
  const detach = (agent: AgentLike): void => {
    engine.detachAgent(agent)
  }
  const onAgentCreated = (payload: { agent: AgentLike }): void => { attach(payload.agent) }
  const onAgentDisposed = (payload: { agent: AgentLike }): void => { detach(payload.agent) }
  let disposeHooks: (() => void) | undefined

  // Register (or drop) every surface to match the current source. Each group
  // is kept under one disposer: re-registering first tears the old one down
  // so duplicate-name registrations never throw.
  const sync = (): void => {
    if (disposeSection !== undefined) { disposeSection(); disposeSection = undefined }
    if (disposeRoutes !== undefined) { disposeRoutes(); disposeRoutes = undefined }
    if (disposeTool !== undefined) { disposeTool(); disposeTool = undefined }
    if (disposeHooks !== undefined) { disposeHooks(); disposeHooks = undefined }
    if (!resolve().enabled) return
    if (resolve().announceToAgent) {
      disposeSection = ctx.systemPrompt.section({
        name: 'plugin:dsh-mcp',
        order: SECTION_ORDER,
        text: MCP_GUIDANCE,
      })
    }
    disposeRoutes = ctx.effect(
      () => {
        const disposers = routes.map(route => ctx.webServer.register(route))
        return () => { for (const dispose of disposers) dispose() }
      },
      'dsh-mcp: routes',
    )
    disposeTool = ctx.effect(() => ctx.tools.register(tool), 'dsh-mcp: tools')
    disposeHooks = ctx.effect(
      () => {
        const created = ctx.on('agent/created', onAgentCreated)
        const disposed = ctx.on('agent/disposed', onAgentDisposed)
        return () => {
          created()
          disposed()
        }
      },
      'dsh-mcp: session hooks',
    )
    // Connect enabled servers and attach existing live sessions.
    if (resolve().autoConnect) engine.resync()
  }

  installSettingsSection(ctx, MCP_SETTINGS_NAMESPACE, Config, config ?? {}, {
    setSource: (source) => {
      current = source
      sync()
    },
    onChange: sync,
  })

  // Initial registration from the composition entry (covers deployments with
  // no settings service, whose installSettingsSection never fires its hooks).
  sync()
}