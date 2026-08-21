/**
 * Per-server connection supervisor: owns the MCP client/transport generation
 * for one configured server, keeps the tool catalog in sync (including
 * `notifications/tools/list_changed` re-syncs), and restarts the server with
 * bounded exponential backoff when the connection drops.
 *
 * One outage shares one attempt budget (maxAttempts consecutive failed
 * attempts, delays doubling from initialDelayMs up to maxDelayMs). A
 * connection that stays up past the stability window closes the outage, so a
 * crash-looping server still exhausts the cap instead of restarting forever.
 * Exhaustion marks the server `failed` and stops; the only way back is an
 * explicit start (server toggle / edit / test).
 */

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { ToolListChangedNotificationSchema } from '@modelcontextprotocol/sdk/types.js'
import type { OAuthClientProvider } from '@modelcontextprotocol/sdk/client/auth.js'
import type { McpServerEntry, McpServerStatus } from '../protocol.ts'
import { fetchToolCatalog, type McpToolCatalogEntry } from './bridge.ts'

/** Defaults shared with the engine. */
export const RECONNECT_DEFAULTS = Object.freeze({
  enabled: true,
  initialDelayMs: 500,
  maxDelayMs: 30_000,
  maxAttempts: 10,
})

const GENERATION_CLOSE_TIMEOUT_MS = 5_000

/** How long a generation close may take before teardown proceeds anyway. */
const CLOSE_RACE_TIMEOUT_MS = 5_000

/** A minimal logger interface (the plugin passes ctx.logger). */
export interface ConnectionLogger {
  warn(message: string): void
  error(message: string): void
  info?(message: string): void
}

/** Options for one ServerConnection. */
export interface ServerConnectionOptions {
  toolCallTimeoutMs: number
  /** Called whenever status or error changes. */
  onStatusChange?: (status: McpServerStatus, error?: string) => void
  /** Called after the tool catalog is (re)built — the engine re-registers tools. */
  onCatalogChange?: (catalog: ReadonlyMap<string, McpToolCatalogEntry>) => void
  logger?: ConnectionLogger
  /** Reconnect policy overrides (tests). */
  reconnect?: Partial<typeof RECONNECT_DEFAULTS>
  /**
   * Builds the OAuth provider for the CURRENT entry (undefined when OAuth is
   * not configured). Called on every transport creation so a reconfigure
   * picks up the updated entry immediately.
   */
  authProviderFactory?: () => OAuthClientProvider | undefined
}

/** Scrub the ambient env for a spawned MCP server process. */
export function buildChildEnv(extra: Record<string, string>): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) continue
    if (key.toUpperCase().startsWith('DSH_')) continue
    if (SENSITIVE_ENV_PATTERN.test(key)) continue
    env[key] = value
  }
  return { ...env, ...extra }
}

/** Credential-shaped environment variable names (same scrub as dsh-subprocess). */
const SENSITIVE_ENV_PATTERN = /(^|_)(KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|API_KEY|AUTH)(_|$)/i

/**
 * Build the MCP transport for one server entry. When an OAuth provider is
 * supplied (and the transport supports it), a 401 Bearer challenge triggers
 * the SDK's OAuth flow instead of failing the connection.
 */
export function createTransport(entry: McpServerEntry, authProvider?: OAuthClientProvider): import('@modelcontextprotocol/sdk/shared/transport.js').Transport {
  const transport = entry.transport
  if (transport.type === 'stdio') {
    return new StdioClientTransport({
      command: transport.command,
      args: transport.args,
      env: buildChildEnv(transport.env),
      cwd: transport.cwd === '' ? undefined : transport.cwd,
    })
  }
  if (transport.type === 'sse') {
    // Legacy SSE: the client opens the GET stream and POSTs messages to the
    // endpoint the server announces. requestInit headers are attached to BOTH
    // the SSE GET and the POSTs (the SDK's custom fetch merges _commonHeaders).
    return new SSEClientTransport(new URL(transport.url), {
      requestInit: { headers: transport.headers },
      ...(authProvider !== undefined ? { authProvider } : {}),
    })
  }
  return new StreamableHTTPClientTransport(new URL(transport.url), {
    requestInit: { headers: transport.headers },
    ...(authProvider !== undefined ? { authProvider } : {}),
  })
}

import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js'

/**
 * The connection supervisor for one server. Not disposable by itself — the
 * engine owns lifecycle (start/dispose); test() runs its own one-shot
 * generation.
 */
export class ServerConnection {
  readonly serverId: string
  private entry: McpServerEntry
  private toolCallTimeoutMs: number
  private readonly onStatusChange: ServerConnectionOptions['onStatusChange']
  private readonly onCatalogChange: ServerConnectionOptions['onCatalogChange']
  private readonly logger: ConnectionLogger | undefined
  private readonly reconnect: { enabled: boolean; initialDelayMs: number; maxDelayMs: number; maxAttempts: number }
  private readonly authProviderFactory: ServerConnectionOptions['authProviderFactory']
  private authProvider: OAuthClientProvider | undefined
  private status: McpServerStatus = 'disconnected'
  private error: string | undefined
  private catalog = new Map<string, McpToolCatalogEntry>()
  /** The current generation's client; undefined during backoff and after final failure. */
  private client: Client | undefined
  private disposed = false
  private reconnectTimer: NodeJS.Timeout | undefined
  private failedAttempts = 0
  private connectedAt: number | undefined
  private generationId = 0
  /** Serializes catalog builds so two re-syncs never interleave. */
  private syncChain: Promise<void> = Promise.resolve()

  constructor(entry: McpServerEntry, opts: ServerConnectionOptions) {
    this.serverId = entry.id
    this.entry = entry
    this.toolCallTimeoutMs = opts.toolCallTimeoutMs
    this.onStatusChange = opts.onStatusChange
    this.onCatalogChange = opts.onCatalogChange
    this.logger = opts.logger
    this.reconnect = { ...RECONNECT_DEFAULTS, ...opts.reconnect }
    this.authProviderFactory = opts.authProviderFactory
    this.authProvider = opts.authProviderFactory?.()
  }

  getStatus(): McpServerStatus { return this.status }
  getError(): string | undefined { return this.error }
  getCatalog(): ReadonlyMap<string, McpToolCatalogEntry> { return this.catalog }
  getToolCount(): number { return this.catalog.size }
  /** The live client, or undefined while not connected. */
  getClient(): Client | undefined { return this.client }
  /** The entry snapshot this connection was started from. */
  getEntry(): McpServerEntry { return this.entry }

  /** Replace the underlying entry (edit) and restart from the new config. */
  async reconfigure(entry: McpServerEntry): Promise<void> {
    this.entry = entry
    this.toolCallTimeoutMs = entry.toolCallTimeoutMs
    // A pending backoff timer from an earlier outage must not fire after the
    // reconfig: it would start a stale-generation attempt against the new
    // entry and confuse the status transitions.
    if (this.reconnectTimer !== undefined) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = undefined
    }
    await this.disposeGeneration()
    this.failedAttempts = 0
    this.connectedAt = undefined
    // 重新按新 entry 构建 OAuth provider（oauth 开关/url 可能已变）。
    this.authProvider = this.authProviderFactory?.()
    void this.connectGeneration()
  }

  /** Start connecting (idempotent; an active/reconnecting connection is left alone). */
  start(): void {
    if (this.disposed) return
    if (this.status === 'connecting' || this.status === 'connected' || this.status === 'reconnecting') return
    this.failedAttempts = 0
    this.connectedAt = undefined
    void this.connectGeneration()
  }

  /** One-shot probe: connect, list tools, close. Never leaves a live connection. */
  async test(): Promise<{ ok: boolean; toolCount?: number; latencyMs?: number; error?: string }> {
    const started = Date.now()
    const generation = new Client({ name: 'dsh-mcp', version: '0.2.0' }, { capabilities: {} })
    try {
      await generation.connect(createTransport(this.entry, this.authProvider))
      const catalog = await fetchToolCatalog(generation)
      await generation.close()
      return { ok: true, toolCount: catalog.size, latencyMs: Date.now() - started }
    } catch (error) {
      try { await generation.close() } catch { /* already closed */ }
      return { ok: false, latencyMs: Date.now() - started, error: error instanceof Error ? error.message : String(error) }
    }
  }

  /** Close the connection and cancel any pending reconnect. */
  async dispose(): Promise<void> {
    this.disposed = true
    if (this.reconnectTimer !== undefined) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = undefined
    }
    await this.disposeGeneration()
    this.setStatus('disconnected')
  }

  // ------------------------------------------------------------- internal

  private label(): string {
    return `dsh-mcp(${this.serverId})`
  }

  private setStatus(status: McpServerStatus, error?: string): void {
    if (this.status === status && this.error === error) return
    this.status = status
    this.error = error
    this.onStatusChange?.(status, error)
  }

  private async connectGeneration(): Promise<void> {
    const generationId = ++this.generationId
    const generation = new Client({ name: 'dsh-mcp', version: '0.2.0' }, { capabilities: {} })
    this.client = generation
    this.setStatus(this.connectedAt === undefined ? 'connecting' : 'reconnecting')

    // Generation liveness: only the newest generation may publish state.
    const isCurrent = (): boolean => !this.disposed && this.client === generation && generationId === this.generationId

    generation.onclose = () => {
      if (!isCurrent()) return
      this.client = undefined
      this.scheduleReconnect()
    }
    generation.setNotificationHandler(ToolListChangedNotificationSchema, () => {
      if (!isCurrent()) return
      this.logger?.info?.(this.label() + ': tool list changed, re-syncing')
      this.enqueueCatalogSync(generation)
    })

    try {
      await generation.connect(createTransport(this.entry, this.authProvider))
      if (!isCurrent()) {
        try { await generation.close() } catch { /* stale */ }
        return
      }
      await this.enqueueCatalogSync(generation)
      if (!isCurrent()) {
        try { await generation.close() } catch { /* stale */ }
        return
      }
      this.connectedAt = Date.now()
      this.failedAttempts = 0
      this.setStatus('connected')
    } catch (error) {
      if (!isCurrent()) return
      this.client = undefined
      this.logger?.warn(`${this.label()}: connection attempt failed: ${error instanceof Error ? error.message : String(error)}`)
      try { await generation.close() } catch { /* closed already */ }
      this.scheduleReconnect(error instanceof Error ? error.message : String(error))
    }
  }

  private scheduleReconnect(error?: string): void {
    if (this.disposed) return
    const policy = this.reconnect
    if (this.connectedAt !== undefined && Date.now() - this.connectedAt >= policy.maxDelayMs) this.failedAttempts = 0
    this.connectedAt = undefined
    this.failedAttempts += 1
    if (this.failedAttempts > policy.maxAttempts) {
      this.setStatus('failed', error ?? 'connection failed and reconnect gave up')
      this.logger?.error(`${this.label()}: giving up after ${policy.maxAttempts} consecutive failed reconnect attempts — tools stay registered but calls fail until the server is restarted`)
      return
    }
    const delayMs = Math.min(policy.maxDelayMs, policy.initialDelayMs * 2 ** (this.failedAttempts - 1))
    this.setStatus('reconnecting', error)
    this.logger?.warn(`${this.label()}: reconnecting in ${delayMs}ms (attempt ${this.failedAttempts}/${policy.maxAttempts})`)
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined
      void this.connectGeneration()
    }, delayMs)
    this.reconnectTimer.unref?.()
  }

  /** Serialize catalog fetches and fire onCatalogChange after each success. */
  private enqueueCatalogSync(generation: Client): Promise<void> {
    const run = this.syncChain.then(async () => {
      if (this.disposed || this.client !== generation) return
      const next = await fetchToolCatalog(generation)
      if (this.disposed || this.client !== generation) return
      this.catalog = next
      this.onCatalogChange?.(this.catalog)
    })
    this.syncChain = run.catch(() => {})
    return run
  }

  private async disposeGeneration(): Promise<void> {
    const generation = this.client
    this.client = undefined
    this.generationId += 1
    if (generation === undefined) return
    try {
      // close() can wedge (e.g. a stdio child that ignores stdin EOF), which
      // would hang reconfigure() before it ever starts the new generation.
      // Race it against a hard timeout so an edit always reconnects promptly.
      await Promise.race([
        generation.close(),
        new Promise(resolve => {
          const timer = setTimeout(() => resolve(undefined), CLOSE_RACE_TIMEOUT_MS)
          timer.unref?.()
        }),
      ])
    } catch {
      // The generation may already be closed; ignore.
    }
  }
}