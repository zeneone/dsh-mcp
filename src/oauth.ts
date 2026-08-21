/**
 * MCP OAuth browser authorization (RFC 9728 protected-resource discovery,
 * RFC 8414 authorization-server metadata, RFC 7591 dynamic client
 * registration, RFC 7636 PKCE). Bridges the SDK's OAuthClientProvider
 * contract into this plugin:
 *
 * - A streamable-http / sse transport that answers 401 with a
 *   `WWW-Authenticate: Bearer` challenge makes the SDK transport call
 *   auth(provider) automatically; with a stored token the request is
 *   retried with `Authorization: Bearer <access_token>`.
 * - When the provider holds no usable token, the SDK builds the
 *   authorization URL and calls provider.redirectToAuthorization() - this
 *   implementation opens the system browser.
 * - The user authorizes in the browser, which redirects to a local
 *   loopback callback server (the provider's redirect_uri). The callback
 *   captures the code and exchanges it for tokens via
 *   auth(provider, { authorizationCode }).
 * - Tokens persist per server under ~/.dsh/dsh-mcp-oauth/<serverId>.json
 *   (0600, same trust model as dsh-mcp.json: plaintext on the user's own
 *   machine - refresh tokens ARE stored here).
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { auth, type OAuthClientProvider, type OAuthDiscoveryState } from '@modelcontextprotocol/sdk/client/auth.js'
import type { OAuthClientInformationMixed, OAuthClientMetadata, OAuthTokens } from '@modelcontextprotocol/sdk/shared/auth.js'
import type { McpServerEntry, OAuthFlowStatus, OAuthStartResult, OAuthStatusResult } from './protocol.ts'
import type { McpServerStore } from './store.ts'

/** Minimal logger face (the plugin passes ctx.logger). */
export interface OAuthLogger {
  warn(message: string): void
  error(message: string): void
  info?(message: string): void
}

/** Per-server OAuth session file shape (~/.dsh/dsh-mcp-oauth/<serverId>.json). */
export interface OAuthSessionFile {
  /** Client registered with the authorization server (RFC 7591). */
  clientInformation?: OAuthClientInformationMixed
  /** Access/refresh tokens (the authorization session). */
  tokens?: OAuthTokens
  /** PKCE code verifier for the in-flight authorization. */
  codeVerifier?: string
  /** Cached RFC 9728/8414 discovery state (avoids re-discovery). */
  discoveryState?: OAuthDiscoveryState
  /** The most recent authorization flow's bookkeeping. */
  pendingAuth?: {
    serverUrl: string
    /** RFC 9728 protected-resource metadata URL (probed), kept for the code exchange. */
    resourceMetadataUrl?: string
    /**
     * PKCE verifier snapshot captured when the authorization URL was built.
     * The code exchange MUST use this snapshot: stale connections' in-flight
     * auth() calls (not cancellable through the SDK transport close) overwrite
     * tokenStore.codeVerifier, which would break the verifier/challenge match.
     */
    verifier?: string
    startedAt: number
    status: 'pending' | 'completed' | 'error'
    error?: string
    completedAt?: number
  }
}

/**
 * Preferred loopback port for the shared callback server. A STABLE port
 * keeps the registered client's redirect_uris valid across dsh restarts
 * (a random port would change on every restart, and the authorization
 * server rejects the new redirect_uri against the old registration — the
 * "invalid redirect_uri" failure). Falls back to an OS-assigned port when
 * taken.
 */
export const OAUTH_CALLBACK_PORT = 3085

/** Default OAuth session directory: <home>/.dsh/dsh-mcp-oauth. */
export function oauthStoreDir(): string {
  return join(homedir(), '.dsh', 'dsh-mcp-oauth')
}

/**
 * Per-server OAuth persistence. One JSON file per server, written
 * atomically (tmp + rename) with 0600 permissions. Tokens, client secrets
 * and PKCE verifiers are sensitive but intentionally plaintext - the same
 * trust model the plugin already applies to ~/.dsh/dsh-mcp.json.
 */
export class OAuthTokenStore {
  readonly dir: string

  constructor(dir?: string) {
    this.dir = resolve(dir ?? oauthStoreDir())
  }

  pathFor(serverId: string): string {
    return join(this.dir, serverId + '.json')
  }

  /** Load one server's session file (empty object when absent/corrupt). */
  load(serverId: string): OAuthSessionFile {
    try {
      const parsed = JSON.parse(readFileSync(this.pathFor(serverId), 'utf8')) as OAuthSessionFile
      return typeof parsed === 'object' && parsed !== null ? parsed : {}
    } catch {
      return {}
    }
  }

  /** Persist one server's session file atomically. */
  save(serverId: string, file: OAuthSessionFile): void {
    const path = this.pathFor(serverId)
    const dir = dirname(path)
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 })
    const tmp = path + '.tmp'
    writeFileSync(tmp, JSON.stringify(file, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 })
    renameSync(tmp, path)
  }

  /** Whether a usable access token exists for a server. */
  hasTokens(serverId: string): boolean {
    return this.load(serverId).tokens?.access_token !== undefined
  }

  /** Drop a server's whole OAuth session (client + tokens + verifier). */
  clear(serverId: string): void {
    try { unlinkSync(this.pathFor(serverId)) } catch { /* absent */ }
  }
}

/**
 * Single loopback callback server shared by every server's authorization
 * flow. Listening on 127.0.0.1 with an OS-assigned port keeps the
 * redirect_uri stable across flows (dynamic client registration requires
 * the exact redirect_uri to stay constant). The `state` parameter carries
 * the server id so one listener can route callbacks to their flow.
 */
export class OAuthCallbackServer {
  private readonly preferredPort: number
  private server: Server | undefined
  private port: number | undefined
  /** serverId -> latest browser callback captured. */
  private readonly callbacks = new Map<string, { code?: string; error?: string; state?: string; ts: number }>()

  /**
   * @param preferredPort - loopback port tried first (defaults to
   * OAUTH_CALLBACK_PORT); falls back to an OS-assigned port when taken.
   */
  constructor(preferredPort: number = OAUTH_CALLBACK_PORT) {
    this.preferredPort = preferredPort
  }

  /** The loopback redirect URL (undefined before the listener is up). */
  get redirectUrl(): string | undefined {
    return this.port === undefined ? undefined : 'http://127.0.0.1:' + this.port + '/callback'
  }

  /** Start the listener once and return the redirect URL. */
  async ensureStarted(): Promise<string> {
    if (this.port !== undefined) return this.redirectUrl as string
    const server = createServer((req, res) => { void this.handle(req, res).catch(() => { try { res.writeHead(500); res.end('internal error') } catch { /* ignore */ } }) })
    // 固定端口优先：端口跨 dsh 重启保持稳定，已注册客户端的 redirect_uris
    // 持续有效（cherry studio 式：注册一次，授权永远匹配）。被占用时回退随机端口。
    this.port = await this.tryListen(server, this.preferredPort)
    if (this.port === undefined) this.port = await this.tryListen(server, 0)
    this.server = server
    server.unref?.()
    return this.redirectUrl as string
  }

  /** Try listening on one port; resolves the bound port or undefined on failure. */
  private tryListen(server: Server, port: number): Promise<number | undefined> {
    return new Promise(resolvePromise => {
      const onError = (): void => {
        server.removeListener('listening', onListening)
        resolvePromise(undefined)
      }
      const onListening = (): void => {
        server.removeListener('error', onError)
        const address = server.address()
        resolvePromise(typeof address === 'object' && address !== null ? address.port : undefined)
      }
      server.once('error', onError)
      server.once('listening', onListening)
      server.listen(port, '127.0.0.1')
    })
  }

  /** The captured callback for one server, without consuming it. */
  peek(serverId: string): { code?: string; error?: string; ts: number } | undefined {
    return this.callbacks.get(serverId)
  }

  /**
   * Wait for the browser callback of one server. Resolves with the code
   * (or the error the provider sent back); rejects on timeout.
   */
  waitForCallback(serverId: string, timeoutMs = 120_000): Promise<{ code: string } | { error: string }> {
    return new Promise((resolvePromise, reject) => {
      const deadline = Date.now() + timeoutMs
      const poll = (): void => {
        const cb = this.callbacks.get(serverId)
        if (cb !== undefined) {
          this.callbacks.delete(serverId)
          if (cb.error !== undefined) resolvePromise({ error: cb.error })
          else if (cb.code !== undefined) resolvePromise({ code: cb.code })
          else reject(new Error('callback arrived without a code'))
          return
        }
        if (Date.now() > deadline) { reject(new Error('timed out waiting for browser authorization')); return }
        const timer = setTimeout(poll, 250)
        timer.unref?.()
      }
      poll()
    })
  }

  async close(): Promise<void> {
    if (this.server === undefined) return
    const server = this.server
    this.server = undefined
    this.port = undefined
    await new Promise<void>(resolvePromise => { server.close(() => resolvePromise()) })
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (url.pathname !== '/callback') {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('not found')
      return
    }
    const state = url.searchParams.get('state') ?? ''
    const serverId = state.split(':')[0]
    const code = url.searchParams.get('code') ?? undefined
    const error = url.searchParams.get('error') ?? undefined
    if (serverId === '') {
      res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('missing state')
      return
    }
    this.callbacks.set(serverId, { code, error, state, ts: Date.now() })
    const title = error !== undefined ? '授权失败' : '授权成功'
    const message = error !== undefined ? error : '已授权，可以关闭此窗口回到 dsh。'
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end('<!doctype html><html lang="zh"><head><meta charset="utf-8"><title>' + title + '</title></head><body style="font-family:system-ui;background:#111;color:#eee;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><div style="text-align:center"><h2>' + title + '</h2><p>' + message + '</p></div></body></html>')
  }
}

/** Open a URL in the system default browser (fire and forget). */
export function openBrowser(url: string): void {
  try {
    if (process.platform === 'win32') {
      // 引号包裹 URL，防止 & 拆分查询串；cmd /c start 需要空标题参数。
      const child = spawn('cmd', ['/c', 'start', '', '"' + url + '"'], { detached: true, stdio: 'ignore' })
      child.unref()
      return
    }
    const child = spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' })
    child.unref()
  } catch {
    // 打开浏览器失败不影响连接流程 - 用户可手动复制 URL。
  }
}

/**
 * Probe the RFC 9728 protected-resource metadata URL for one server.
 *
 * The SDK's own discovery probes the well-known path APPENDED to the server
 * path, then falls back to the origin root. Some gateways (Supabase Edge
 * Functions) only serve the well-known doc PREPENDED to the resource path
 * (`/functions/v1/mcp/.well-known/oauth-protected-resource`), which the SDK
 * never finds without a 401 challenge. So we probe in order:
 *  1. a real 401 challenge (initialize without a token) - the authoritative
 *     WWW-Authenticate resource_metadata the transport would have extracted,
 *  2. the prepended well-known path,
 *  3. the origin-root well-known path.
 */
export async function probeResourceMetadataUrl(serverUrl: string, fetchFn: typeof fetch = fetch, timeoutMs = 8000): Promise<URL | undefined> {
  const resource = new URL(serverUrl)
  // 1) Real 401 challenge: the server tells us the metadata URL itself.
  try {
    const response = await fetchFn(resource, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'dsh-mcp-probe', version: '0.1.0' } } }),
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (response.status === 401) {
      const challenge = response.headers.get('WWW-Authenticate') ?? ''
      const match = /resource_metadata=(?:"([^"]+)"|([^\s,]+))/.exec(challenge)
      const raw = match?.[1] ?? match?.[2]
      if (raw !== undefined) {
        try { return new URL(raw) } catch { /* invalid URL, fall through */ }
      }
    }
  } catch {
    // The server may reject the probe request; continue with well-known probes.
  }
  // 2) Prepended path: <serverUrl>/.well-known/oauth-protected-resource.
  const pathname = resource.pathname.replace(/\/$/, '')
  const candidates = [
    new URL(pathname + '/.well-known/oauth-protected-resource', resource.origin),
    new URL('/.well-known/oauth-protected-resource', resource.origin),
  ]
  for (const candidate of candidates) {
    try {
      const response = await fetchFn(candidate, { headers: { 'mcp-protocol-version': '2025-06-18' }, signal: AbortSignal.timeout(timeoutMs) })
      if (response.ok) {
        await response.body?.cancel()
        return candidate
      }
    } catch { /* try the next candidate */ }
  }
  return undefined
}


/**
 * OAuthClientProvider implementation backed by OAuthTokenStore. Stateless
 * across constructions (every access reads/writes the store), so a fresh
 * provider can be built per connection attempt without losing state.
 */
export class McpOAuthProvider implements OAuthClientProvider {
  readonly serverId: string
  private readonly store: OAuthTokenStore
  private readonly callbacks: OAuthCallbackServer
  /** Captures the authorization URL instead of auto-opening a browser. */
  private readonly onAuthorizationUrl: ((url: string) => void) | undefined
  /** Captures the PKCE verifier for the authorization URL (snapshot for exchange). */
  private readonly onCodeVerifier: ((verifier: string) => void) | undefined

  constructor(serverId: string, store: OAuthTokenStore, callbacks: OAuthCallbackServer, onAuthorizationUrl?: (url: string) => void, onCodeVerifier?: (verifier: string) => void) {
    this.serverId = serverId
    this.store = store
    this.callbacks = callbacks
    this.onAuthorizationUrl = onAuthorizationUrl
    this.onCodeVerifier = onCodeVerifier
  }

  get redirectUrl(): string | URL | undefined {
    return this.callbacks.redirectUrl
  }

  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: 'dsh-mcp',
      redirect_uris: [String(this.callbacks.redirectUrl)],
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    }
  }

  /** state = "<serverId>:<uuid>" so the shared callback listener can route. */
  state(): string {
    return this.serverId + ':' + randomUUID()
  }

  async clientInformation(): Promise<OAuthClientInformationMixed | undefined> {
    return this.store.load(this.serverId).clientInformation
  }

  async saveClientInformation(clientInformation: OAuthClientInformationMixed): Promise<void> {
    const file = this.store.load(this.serverId)
    file.clientInformation = clientInformation
    this.store.save(this.serverId, file)
  }

  async tokens(): Promise<OAuthTokens | undefined> {
    return this.store.load(this.serverId).tokens
  }

  async saveTokens(tokens: OAuthTokens): Promise<void> {
    const file = this.store.load(this.serverId)
    file.tokens = tokens
    this.store.save(this.serverId, file)
  }

  redirectToAuthorization(authorizationUrl: URL): void | Promise<void> {
    // 不自动打开系统浏览器（Windows cmd /c start 在部分环境失败）——把链接交给 GUI，
    // 由用户在外部浏览器完成授权。
    this.onAuthorizationUrl?.(String(authorizationUrl))
  }

  async saveCodeVerifier(codeVerifier: string): Promise<void> {
    const file = this.store.load(this.serverId)
    file.codeVerifier = codeVerifier
    this.store.save(this.serverId, file)
    this.onCodeVerifier?.(codeVerifier)
  }

  async codeVerifier(): Promise<string> {
    const file = this.store.load(this.serverId)
    if (file.codeVerifier === undefined) throw new Error('no PKCE code verifier stored for this server')
    return file.codeVerifier
  }

  async saveDiscoveryState(state: OAuthDiscoveryState): Promise<void> {
    const file = this.store.load(this.serverId)
    file.discoveryState = state
    this.store.save(this.serverId, file)
  }

  async discoveryState(): Promise<OAuthDiscoveryState | undefined> {
    return this.store.load(this.serverId).discoveryState
  }

  async invalidateCredentials(scope: 'all' | 'client' | 'tokens' | 'verifier' | 'discovery'): Promise<void> {
    const file = this.store.load(this.serverId)
    if (scope === 'all') {
      this.store.clear(this.serverId)
      return
    }
    if (scope === 'client') delete file.clientInformation
    if (scope === 'tokens') delete file.tokens
    if (scope === 'verifier') delete file.codeVerifier
    if (scope === 'discovery') delete file.discoveryState
    this.store.save(this.serverId, file)
  }
}

export interface McpOAuthServiceDeps {
  store: McpServerStore
  tokenStore: OAuthTokenStore
  callbacks: OAuthCallbackServer
  logger?: OAuthLogger
}

/**
 * OAuthClientProvider wrapper with a FIXED codeVerifier (the snapshot taken
 * when the authorization URL was built). The code exchange reads the
 * verifier through this wrapper, so stale connections' in-flight auth()
 * calls overwriting tokenStore.codeVerifier cannot break the exchange.
 */
class FixedVerifierProvider implements OAuthClientProvider {
  constructor(private readonly inner: OAuthClientProvider, private readonly verifier: string) {}
  get redirectUrl(): string | URL | undefined { return this.inner.redirectUrl }
  get clientMetadata(): OAuthClientMetadata { return this.inner.clientMetadata }
  state(): string | Promise<string> { return this.inner.state!() }
  clientInformation(): OAuthClientInformationMixed | undefined | Promise<OAuthClientInformationMixed | undefined> { return this.inner.clientInformation() }
  saveClientInformation(info: OAuthClientInformationMixed): void | Promise<void> { return this.inner.saveClientInformation?.(info) }
  tokens(): OAuthTokens | undefined | Promise<OAuthTokens | undefined> { return this.inner.tokens() }
  saveTokens(tokens: OAuthTokens): void | Promise<void> { return this.inner.saveTokens(tokens) }
  redirectToAuthorization(url: URL): void | Promise<void> { return this.inner.redirectToAuthorization(url) }
  saveCodeVerifier(v: string): void | Promise<void> { return this.inner.saveCodeVerifier(v) }
  codeVerifier(): string | Promise<string> { return this.verifier }
  saveDiscoveryState(state: OAuthDiscoveryState): void | Promise<void> { return this.inner.saveDiscoveryState?.(state) }
  discoveryState(): OAuthDiscoveryState | undefined | Promise<OAuthDiscoveryState | undefined> { return this.inner.discoveryState?.() }
  invalidateCredentials(scope: 'all' | 'client' | 'tokens' | 'verifier' | 'discovery'): void | Promise<void> { return this.inner.invalidateCredentials?.(scope) }
}

/**
 * OAuth orchestration for the plugin: starts authorization flows (which
 * open the browser and exchange the returned code in the background),
 * reports status, resets sessions, and hands out providers for transports.
 */
export class McpOAuthService {
  /**
   * Invoked after an authorization flow completes (tokens persisted). The
   * engine uses it to restart the server connection so the fresh token
   * takes effect immediately.
   */
  onAuthorized?: (serverId: string) => void
  private readonly store: McpServerStore
  private readonly tokenStore: OAuthTokenStore
  private readonly callbacks: OAuthCallbackServer
  private readonly logger: OAuthLogger | undefined
  /** serverId -> authorization URL captured from the last flow (for the GUI panel). */
  private readonly pendingUrls = new Map<string, string>()
  /** serverId -> in-flight background completion promise. */
  private readonly flows = new Map<string, Promise<void>>()

  constructor(deps: McpOAuthServiceDeps) {
    this.store = deps.store
    this.tokenStore = deps.tokenStore
    this.callbacks = deps.callbacks
    this.logger = deps.logger
  }

  /** Provider for one entry, or undefined when OAuth is off / not applicable. */
  providerFor(entry: McpServerEntry): McpOAuthProvider | undefined {
    if (entry.oauth?.enabled !== true) return undefined
    if (entry.transport.type === 'stdio') return undefined
    return new McpOAuthProvider(entry.id, this.tokenStore, this.callbacks, (url) => { this.pendingUrls.set(entry.id, url) })
  }

  /** Whether a server holds a usable access token. */
  authorized(serverId: string): boolean {
    return this.tokenStore.hasTokens(serverId)
  }

  /**
   * Start (or resume) the authorization flow for one server. Opens the
   * system browser when user interaction is required; the code exchange
   * continues in the background and status() reports the outcome.
   */
  async start(serverId: string): Promise<OAuthStartResult> {
    let entry = this.store.find(serverId)
    if (entry === undefined) return { status: 'error', error: 'server not found: ' + serverId }
    // OAuth 只在 HTTP/SSE 传输上有意义；stdio 直接给出明确错误。
    if (entry.transport.type === 'stdio') {
      return { status: 'error', error: 'OAuth 仅支持 HTTP / SSE 传输（当前为 stdio），请先改用 HTTP 或 SSE' }
    }
    const serverUrl = entry.transport.url
    // 点击「授权」即表达意图：若 OAuth 尚未启用，自动启用并保存（幂等），
    // 省去先在编辑表单里手动打开开关的步骤。
    if (entry.oauth?.enabled !== true) {
      try {
        this.store.update(serverId, { oauth: { enabled: true } })
        entry = this.store.find(serverId) ?? entry
      } catch (error) {
        return { status: 'error', error: 'failed to enable OAuth: ' + (error instanceof Error ? error.message : String(error)) }
      }
    }
    // 显式构造 provider：除授权 URL 外还捕获 PKCE verifier 快照（供 exchange 使用）。
    let capturedVerifier: string | undefined
    const provider = new McpOAuthProvider(
      entry.id,
      this.tokenStore,
      this.callbacks,
      (url) => { this.pendingUrls.set(entry.id, url) },
      (verifier) => { capturedVerifier = verifier },
    )

    // 回调服务器（固定端口优先）。必须先于一切 URL 使用。
    await this.callbacks.ensureStarted()

    // 已注册客户端绑定的是旧回调 URL（例如随机端口时代注册、dsh 重启后端口
    // 变化）→ 授权服务器会对新 redirect_uri 报 invalid redirect_uri。检测到
    // 不一致就把旧注册连同令牌一起清掉，重新走发现 + 注册（cherry studio 式：
    // 注册一次，之后端口稳定、授权直接通过）。
    const session = this.tokenStore.load(serverId)
    const currentRedirect = this.callbacks.redirectUrl
    if (session.clientInformation !== undefined && currentRedirect !== undefined) {
      const registered = session.clientInformation as { redirect_uris?: string[] }
      if (registered.redirect_uris !== undefined && !registered.redirect_uris.includes(currentRedirect)) {
        this.tokenStore.clear(serverId)
        this.logger?.info?.('dsh-mcp(' + serverId + '): callback URL changed, dropping stale OAuth registration')
      }
    }
    if (this.tokenStore.hasTokens(serverId)) return { status: 'authorized' }

    // 探测 RFC 9728 元数据 URL（SDK 路径发现对 prepend 部署不可用，如 Supabase 网关）。
    const resourceMetadataUrl = await probeResourceMetadataUrl(serverUrl)
    const file = this.tokenStore.load(serverId)
    file.pendingAuth = { serverUrl, ...(resourceMetadataUrl !== undefined ? { resourceMetadataUrl: resourceMetadataUrl.toString() } : {}), startedAt: Date.now(), status: 'pending' }
    this.tokenStore.save(serverId, file)

    // 后台等待浏览器回调并完成 code 交换。
    const flow = this.completeAfterCallback(serverId, serverUrl)
    this.flows.set(serverId, flow)
    flow.catch(() => {}).finally(() => { this.flows.delete(serverId) })

    try {
      const result = await auth(provider, { serverUrl, ...(resourceMetadataUrl !== undefined ? { resourceMetadataUrl } : {}) })
      if (result === 'AUTHORIZED') {
        this.mark(serverId, 'completed', undefined)
        this.onAuthorized?.(serverId)
        return { status: 'authorized' }
      }
      // 授权 URL 交给 GUI 展示（用户自行在外部浏览器打开）。
      const authorizationUrl = this.pendingUrls.get(serverId)
      this.pendingUrls.delete(serverId)
      // verifier 快照：exchange 用它，免疫陈旧连接的 auth() 覆盖 tokenStore.codeVerifier。
      if (capturedVerifier !== undefined) {
        const snapshot = this.tokenStore.load(serverId)
        if (snapshot.pendingAuth !== undefined) snapshot.pendingAuth.verifier = capturedVerifier
        this.tokenStore.save(serverId, snapshot)
      }
      return {
        status: 'redirected',
        ...(authorizationUrl !== undefined ? { authorizationUrl } : {}),
      }
    } catch (error) {
      this.mark(serverId, 'error', error instanceof Error ? error.message : String(error))
      return { status: 'error', error: error instanceof Error ? error.message : String(error) }
    }
  }

  /** Current authorization status of one server (for the GUI badge). */
  async status(serverId: string): Promise<OAuthStatusResult> {
    const entry = this.store.find(serverId)
    const configured = entry?.oauth?.enabled === true && entry.transport.type !== 'stdio'
    const file = this.tokenStore.load(serverId)
    const authorized = file.tokens?.access_token !== undefined
    const pending = file.pendingAuth
    let status: OAuthFlowStatus
    if (authorized) status = 'authorized'
    else if (pending?.status === 'error') status = 'error'
    else if (pending?.status === 'pending') status = 'pending'
    else status = 'unauthorized'
    return {
      serverId,
      configured,
      authorized,
      status,
      ...(status === 'error' && pending?.error !== undefined ? { error: pending.error } : {}),
    }
  }

  /** Drop one server's OAuth session (client + tokens + pending flow). */
  async reset(serverId: string): Promise<void> {
    this.tokenStore.clear(serverId)
  }

  async dispose(): Promise<void> {
    await this.callbacks.close()
  }

  // ------------------------------------------------------------- internal

  private async completeAfterCallback(serverId: string, serverUrl: string): Promise<void> {
    try {
      const callback = await this.callbacks.waitForCallback(serverId)
      const entry = this.store.find(serverId)
      if (entry === undefined) throw new Error('server deleted during authorization')
      const provider = this.providerFor(entry)
      if (provider === undefined) throw new Error('OAuth is no longer enabled for this server')
      if ('error' in callback) throw new Error('authorization rejected by provider: ' + callback.error)
      const pending = this.tokenStore.load(serverId).pendingAuth
      const resourceMetadataUrl = pending?.resourceMetadataUrl
      // 用授权开始时的 verifier 快照（陈旧连接的 auth() 会覆盖 tokenStore.codeVerifier）。
      const effective = pending?.verifier !== undefined ? new FixedVerifierProvider(provider, pending.verifier) : provider
      await auth(effective, {
        serverUrl,
        authorizationCode: callback.code,
        ...(resourceMetadataUrl !== undefined ? { resourceMetadataUrl: new URL(resourceMetadataUrl) } : {}),
      })
      this.mark(serverId, 'completed', undefined)
      this.logger?.info?.('dsh-mcp(' + serverId + '): OAuth authorization completed')
      // 新令牌已持久化：通知引擎重启连接，让新令牌立即生效。
      this.onAuthorized?.(serverId)
    } catch (error) {
      this.mark(serverId, 'error', error instanceof Error ? error.message : String(error))
      this.logger?.warn?.('dsh-mcp(' + serverId + '): OAuth completion failed: ' + (error instanceof Error ? error.message : String(error)))
    }
  }

  private mark(serverId: string, status: 'completed' | 'error', error: string | undefined): void {
    const file = this.tokenStore.load(serverId)
    const base = file.pendingAuth ?? { serverUrl: '', startedAt: Date.now() }
    file.pendingAuth = {
      ...base,
      status,
      ...(error !== undefined ? { error } : {}),
      completedAt: Date.now(),
    }
    this.tokenStore.save(serverId, file)
  }
}