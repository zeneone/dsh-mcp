/**
 * The MCP engine facade: reconciles the server store against live
 * connections, and registers each session's selected servers' tools SCOPED to
 * that session's agent (via `agent.ctx.tools.register`), so different
 * sessions see different MCP tool sets.
 *
 * Connection model: one shared ServerConnection per server id (independent of
 * how many sessions use it); only the tool registrations are per-agent.
 * A server with no live session attached is still connected when enabled —
 * the connection is started on first use and kept warm, matching the
 * "enabled servers are available" mental model; sessions pick the subset.
 */

import type { Context } from '@deepseek-ai/cordis'

/**
 * Structural agent face the engine needs — deliberately NOT the dsh-agent
 * Agent type: importing '@deepseek-ai/dsh-agent' (or the dsh-session ROOT
 * entry) pulls the host-side ctx.sessions: SessionStore augmentation into the
 * same typecheck program as the client runtime's ctx.sessions: ISessions,
 * a TS2717 conflict that skipLibCheck silences by dropping every other
 * augmentation (settings.section slots, useSessions, ...). The engine only
 * touches agent.id and agent.ctx.tools.register, so a structural type keeps
 * the host program free of the collision.
 */
export interface AgentLike {
  id: string
  ctx: {
    tools: {
      register(definition: unknown): () => void
    }
  }
}

/** The host context the engine needs (webServer/tools are registered by the
 * plugin entry; the engine reads agents + logger only). 'agents' is optional
 * by contract: when the plugin did not inject it, agent lookups degrade to
 * undefined instead of throwing inside connection/route paths. */
export interface EngineContext {
  agents?: {
    get(id: string): AgentLike | undefined
  }
  logger: {
    warn(message: string): void
    error(message: string): void
    info?(message: string): void
  }
}
import type { McpServerEntry, McpServerSummary, McpServerStatus, TestResult } from './protocol.ts'
import type { McpServerStore } from './store.ts'
import { buildToolDefinition, type McpToolCatalogEntry } from './engine/bridge.ts'
import type { McpOAuthService } from './oauth.ts'
import { ServerConnection } from './engine/connection.ts'

/** Secret-free transport detail for a summary. */
function transportDetailOf(entry: McpServerEntry): McpServerSummary['transportDetail'] {
  if (entry.transport.type === 'stdio') {
    return {
      command: entry.transport.command,
      argCount: entry.transport.args.length,
      headerKeys: [],
    }
  }
  // streamable-http and sse share the url + headerKeys detail shape.
  return {
    url: entry.transport.url,
    headerKeys: Object.keys(entry.transport.headers),
  }
}

/** The engine. Owns connections and per-session registrations. */
export class McpEngine {
  readonly store: McpServerStore
  private readonly ctx: EngineContext
  private readonly connections = new Map<string, ServerConnection>()
  /** sessionId -> serverId -> tool registration disposers. */
  private readonly registrations = new Map<string, Map<string, Array<() => void>>>()
  private disposed = false

  /**
   * @param store - the server config store.
   * @param ctx - host context carrying agents/logger.
   */
  private readonly oauth: McpOAuthService | undefined

  constructor(store: McpServerStore, ctx: EngineContext, oauth?: McpOAuthService) {
    this.store = store
    this.ctx = ctx
    this.oauth = oauth
  }

  // ------------------------------------------------------------ reconcile

  /**
   * Reconcile the store against live connections: start newly enabled
   * servers, reconfigure changed transports, dispose disabled/deleted ones.
   */
  resync(): void {
    const entries = this.store.list()
    const live = new Set<string>()
    for (const entry of entries) {
      if (!entry.enabled) continue
      live.add(entry.id)
      const existing = this.connections.get(entry.id)
      if (existing === undefined) {
        this.startConnection(entry)
      } else if (!sameTransport(existing.getEntry(), entry) || existing.getEntry().toolCallTimeoutMs !== entry.toolCallTimeoutMs) {
        existing.reconfigure(entry).catch(error => this.ctx.logger.error(`dsh-mcp(${entry.id}): reconfigure failed: ${String(error)}`))
      }
    }
    for (const [id, connection] of [...this.connections]) {
      if (!live.has(id)) {
        this.connections.delete(id)
        void connection.dispose()
        this.resyncAllSessions()
      }
    }
  }

  /**
   * Restart one server's connection (authorization just completed): tear
   * down the old generation (which may have given up reconnecting while
   * unauthenticated) and start a fresh one with the now-valid token.
   */
  restartServer(serverId: string): void {
    const entry = this.store.find(serverId)
    if (entry === undefined || !entry.enabled) return
    const existing = this.connections.get(serverId)
    if (existing !== undefined) {
      this.connections.delete(serverId)
      void existing.dispose()
    }
    this.startConnection(entry)
  }

  /** Summary projection of every configured server (status from the engine). */
  listSummaries(): McpServerSummary[] {
    return this.store.list().map(entry => {
      const connection = this.connections.get(entry.id)
      const status: McpServerStatus | '' = connection?.getStatus() ?? ''
      const toolCount = connection?.getToolCount() ?? 0
      const toolNames = connection === undefined ? [] : [...connection.getCatalog().keys()].sort()
      const error = connection?.getError()
      return {
        id: entry.id,
        name: entry.name,
        enabled: entry.enabled,
        transportType: entry.transport.type,
        transportDetail: transportDetailOf(entry),
        toolCallTimeoutMs: entry.toolCallTimeoutMs,
        status,
        toolCount,
        toolNames,
        ...(error !== undefined && error !== '' ? { error } : {}),
        ...(entry.oauth !== undefined
          ? {
              oauth: {
                enabled: entry.oauth.enabled === true && entry.transport.type !== 'stdio',
                authorized: this.oauth?.authorized(entry.id) ?? false,
              },
            }
          : {}),
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
      }
    })
  }

  /** One-shot connection probe for one server (no lasting connection). */
  async test(id: string): Promise<TestResult> {
    const entry = this.store.find(id)
    if (entry === undefined) return { ok: false, error: `server '${id}' not found` }
    const existing = this.connections.get(id)
    if (existing !== undefined) return existing.test()
    const probe = new ServerConnection(entry, {
      toolCallTimeoutMs: entry.toolCallTimeoutMs,
      logger: this.ctx.logger,
      authProviderFactory: () => {
        // 无有效令牌时不配置 provider：SDK 收到 401 会自行启动授权流并覆盖
        // PKCE verifier/clientInformation，与用户显式授权流程竞争导致 exchange 失败。
        // 未授权时连接直接失败（GUI 显示「需授权」），授权完成后经 restartServer 重连。
        if (this.oauth === undefined || !this.oauth.authorized(entry.id)) return undefined
        return this.oauth.providerFor(this.store.find(entry.id) ?? entry)
      },
    })
    return probe.test()
  }

  // ------------------------------------------------- session-scoped tools

  /**
   * Attach a live agent: register the tools of every server selected for its
   * session, scoped to the agent. The selection defaults to all enabled
   * servers when the session has no stored selection.
   */
  attachAgent(agent: AgentLike): void {
    const agentId = agent.id
    if (this.registrations.has(agentId)) return
    const wanted = this.wantedServers(agentId)
    this.registrations.set(agentId, new Map())
    for (const serverId of wanted) this.registerServerForSession(agentId, serverId, agent)
  }

  /** Detach a live agent: dispose every scoped registration. */
  detachAgent(agent: AgentLike): void {
    const agentId = agent.id
    const perServer = this.registrations.get(agentId)
    if (perServer === undefined) return
    for (const disposers of perServer.values()) {
      for (const dispose of disposers) dispose()
    }
    this.registrations.delete(agentId)
  }

  /** Re-judge one session's registrations (selection changed or server set changed). */
  resyncSession(sessionId: string): void {
    const agent = this.agentOf(sessionId)
    if (agent === undefined) return
    this.detachAgent(agent)
    this.attachAgent(agent)
  }

  /** Re-judge every live session (server enabled/disabled/created/deleted). */
  resyncAllSessions(): void {
    const sessionIds = [...this.registrations.keys()]
    for (const sessionId of sessionIds) {
      const agent = this.agentOf(sessionId)
      if (agent === undefined) {
        // The agent is gone; drop the stale registrations.
        this.detachAgent({ id: sessionId, ctx: { tools: { register: () => () => {} } } } as AgentLike)
        continue
      }
      this.resyncSession(sessionId)
    }
  }

  /** Persist a session selection and re-register that session's tools. */
  setSessionSelection(sessionId: string, serverIds: string[]): void {
    this.store.setSelection(sessionId, serverIds)
    this.resyncSession(sessionId)
  }

  /** Clear a session selection (falls back to all enabled servers). */
  clearSessionSelection(sessionId: string): void {
    this.store.clearSelection(sessionId)
    this.resyncSession(sessionId)
  }

  /** The server ids a session currently connects (stored selection or default). */
  sessionServerIds(sessionId: string): string[] {
    const selected = this.store.getSelection(sessionId)
    if (selected !== undefined) return selected
    return this.store.list().filter(entry => entry.enabled).map(entry => entry.id)
  }

  // ------------------------------------------------------------- internal

  /** Start a connection for one entry and wire its callbacks. */
  private startConnection(entry: McpServerEntry): void {
    const connection = new ServerConnection(entry, {
      toolCallTimeoutMs: entry.toolCallTimeoutMs,
      logger: this.ctx.logger,
      authProviderFactory: () => this.oauth?.providerFor(this.store.find(entry.id) ?? entry),
      onStatusChange: () => {
        // Status changes are runtime-only; nothing to re-register.
      },
      onCatalogChange: (catalog) => {
        // The catalog changed (initial discovery or a re-sync) — register this
        // server's tools for every live session that WANTS it. The wanted set,
        // not the existing registration map: a session attached while the
        // server was still connecting has no registrations yet, and checking
        // perServer.has(id) there would skip it forever.
        for (const sessionId of [...this.registrations.keys()]) {
          if (this.wantedServers(sessionId).includes(entry.id)) {
            const agent = this.agentOf(sessionId)
            if (agent !== undefined) this.registerServerForSession(sessionId, entry.id, agent)
          }
        }
      },
    })
    this.connections.set(entry.id, connection)
    connection.start()
  }

  /** The wanted server ids for one session (selection or all enabled). */
  private wantedServers(sessionId: string): string[] {
    return this.sessionServerIds(sessionId).filter(id => this.store.find(id)?.enabled === true)
  }

  /** Register (or re-register) one server's tools scoped to one session's agent. */
  private registerServerForSession(sessionId: string, serverId: string, agent: AgentLike): void {
    const perServer = this.registrations.get(sessionId)
    if (perServer === undefined) return
    // Tear down the previous generation first.
    const previous = perServer.get(serverId)
    if (previous !== undefined) {
      for (const dispose of previous) dispose()
      perServer.delete(serverId)
    }
    const connection = this.connections.get(serverId)
    if (connection === undefined) return
    const client = connection.getClient()
    if (client === undefined) return // still connecting; the catalog callback re-attaches
    const entry = connection.getEntry()
    const timeout = entry.toolCallTimeoutMs
    const disposers: Array<() => void> = []
    try {
      for (const catalogEntry of connection.getCatalog().values()) {
        const definition = buildToolDefinition(client, serverId, catalogEntry, timeout)
        disposers.push(agent.ctx.tools.register(definition))
      }
      perServer.set(serverId, disposers)
    } catch (error) {
      for (const dispose of disposers) dispose()
      this.ctx.logger.error(`dsh-mcp(${serverId}): scoped registration for session ${sessionId} failed: ${String(error)}`)
    }
  }

  /** Resolve a session id to its live agent (undefined when agents is not
   * injected or the session has no live agent). Never throws. */
  private agentOf(sessionId: string): AgentLike | undefined {
    return this.ctx.agents?.get(sessionId)
  }

  /** Close every connection and drop every registration. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const [sessionId, perServer] of this.registrations) {
      for (const disposers of perServer.values()) {
        for (const dispose of disposers) dispose()
      }
    }
    this.registrations.clear()
    for (const connection of this.connections.values()) {
      void connection.dispose()
    }
    this.connections.clear()
  }
}

/** Whether two entries describe the same transport + timeout (no reconnect needed). */
function sameTransport(a: McpServerEntry, b: McpServerEntry): boolean {
  if (a.toolCallTimeoutMs !== b.toolCallTimeoutMs) return false
  const ta = a.transport
  const tb = b.transport
  if (ta.type !== tb.type) return false
  if (ta.type === 'stdio' && tb.type === 'stdio') {
    return ta.command === tb.command
      && sameArray(ta.args, tb.args)
      && sameRecord(ta.env, tb.env)
      && ta.cwd === tb.cwd
  }
  if (ta.type === 'streamable-http' && tb.type === 'streamable-http') {
    return ta.url === tb.url && sameRecord(ta.headers, tb.headers)
  }
  if (ta.type === 'sse' && tb.type === 'sse') {
    return ta.url === tb.url && sameRecord(ta.headers, tb.headers)
  }
  return false
}

function sameArray(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index])
}

function sameRecord(a: Record<string, string>, b: Record<string, string>): boolean {
  const aKeys = Object.keys(a)
  const bKeys = Object.keys(b)
  return aKeys.length === bKeys.length && aKeys.every(key => a[key] === b[key])
}