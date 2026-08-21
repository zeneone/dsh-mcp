/**
 * OAuth browser authorization end-to-end test: a fake MCP server that
 * answers 401 with a Bearer challenge, a fake RFC 9728/8414 authorization
 * server (discovery + DCR + PKCE + token), the real McpOAuthService flow
 * (browser opener captured), the loopback callback, and a real
 * StreamableHTTPClientTransport connection that auto-attaches the token.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createHash, randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { McpServerStore } from '../src/store.ts'
import { fetchToolCatalog } from '../src/engine/bridge.ts'
import { McpOAuthService, OAuthCallbackServer, OAuthTokenStore, probeResourceMetadataUrl } from '../src/oauth.ts'

/** S256 PKCE challenge (RFC 7636). */
function s256(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url')
}

/** JSON response helper. */
function json(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(payload)
}

/** Read a request body (JSON or form). */
async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks).toString('utf8')
}

const VALID_TOKEN = 'test-access-token'

/**
 * A combined fake MCP server + OAuth authorization server. The MCP endpoint
 * (POST /mcp) demands Bearer auth; everything else serves discovery, DCR,
 * authorization (auto-redirect) and token exchange.
 */
async function startFakeOAuthStack(opts: { prependOnly?: boolean } = {}): Promise<{ server: Server; base: string; close: () => Promise<void> }> {
  const prependOnly = opts.prependOnly === true
  const codes = new Map<string, string>() // code -> codeChallenge
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost')
      const path = url.pathname
      // --- OAuth discovery (RFC 9728) ---
      const isProtectedResource = path === '/.well-known/oauth-protected-resource'
        || path === '/.well-known/oauth-protected-resource/mcp'
        || path === '/mcp/.well-known/oauth-protected-resource'
      if (isProtectedResource && req.method === 'GET') {
        if (prependOnly && path !== '/mcp/.well-known/oauth-protected-resource') {
          json(res, 404, { error: 'not found' })
          return
        }
        json(res, 200, {
          resource: `http://127.0.0.1:${port()}/mcp`,
          authorization_servers: [`http://127.0.0.1:${port()}/oauth/as`],
        })
        return
      }
      // --- Authorization server metadata (RFC 8414) ---
      if ((path.includes('.well-known/oauth-authorization-server') || path.includes('.well-known/openid-configuration')) && req.method === 'GET') {
        json(res, 200, {
          issuer: `http://127.0.0.1:${port()}/oauth/as`,
          authorization_endpoint: `http://127.0.0.1:${port()}/oauth/authorize`,
          registration_endpoint: `http://127.0.0.1:${port()}/oauth/register`,
          token_endpoint: `http://127.0.0.1:${port()}/oauth/token`,
          code_challenge_methods_supported: ['S256'],
          response_types_supported: ['code'],
          token_endpoint_auth_methods_supported: ['none'],
          grant_types_supported: ['authorization_code', 'refresh_token'],
        })
        return
      }
      // --- Dynamic client registration (RFC 7591) ---
      if (path === '/oauth/register' && req.method === 'POST') {
        const raw = await readBody(req)
        const meta = JSON.parse(raw) as { redirect_uris?: string[] }
        json(res, 201, {
          client_id: 'test-client',
          redirect_uris: meta.redirect_uris ?? [],
          token_endpoint_auth_method: 'none',
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
        })
        return
      }
      // --- Authorization endpoint: auto-redirect to the client callback ---
      if (path === '/oauth/authorize' && req.method === 'GET') {
        const challenge = url.searchParams.get('code_challenge')
        const redirectUri = url.searchParams.get('redirect_uri')
        const state = url.searchParams.get('state')
        if (challenge === null || redirectUri === null || state === null) {
          json(res, 400, { error: 'invalid_request' })
          return
        }
        const code = 'code-' + randomBytes(8).toString('hex')
        codes.set(code, challenge)
        const separator = redirectUri.includes('?') ? '&' : '?'
        res.writeHead(302, { location: redirectUri + separator + 'code=' + code + '&state=' + encodeURIComponent(state) })
        res.end()
        return
      }
      // --- Token endpoint (PKCE) ---
      if (path === '/oauth/token' && req.method === 'POST') {
        const params = new URLSearchParams(await readBody(req))
        const grantType = params.get('grant_type') ?? ''
        if (grantType === 'refresh_token') {
          json(res, 200, {
            access_token: VALID_TOKEN,
            token_type: 'Bearer',
            expires_in: 3600,
            refresh_token: 'test-refresh-token',
            scope: '',
          })
          return
        }
        const code = params.get('code') ?? ''
        const challenge = codes.get(code)
        const verifier = params.get('code_verifier') ?? ''
        if (challenge === undefined || s256(verifier) !== challenge) {
          json(res, 400, { error: 'invalid_grant', error_description: 'bad code or verifier' })
          return
        }
        json(res, 200, {
          access_token: VALID_TOKEN,
          token_type: 'Bearer',
          expires_in: 3600,
          refresh_token: 'test-refresh-token',
          scope: '',
        })
        return
      }
      // --- MCP endpoint: GET is not offered (stateless streamable-http) ---
      if (path === '/mcp' && req.method === 'GET') {
        res.writeHead(405, { allow: 'POST, OPTIONS', 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: 'Method not allowed' }))
        return
      }
      if (path === '/mcp' && req.method === 'POST') {
        const auth = req.headers.authorization
        if (auth !== 'Bearer ' + VALID_TOKEN) {
          const prPath = prependOnly ? '/mcp/.well-known/oauth-protected-resource' : '/.well-known/oauth-protected-resource'
          res.writeHead(401, {
            'www-authenticate': `Bearer realm="mcp", resource_metadata="http://127.0.0.1:${port()}${prPath}"`,
            'content-type': 'application/json',
          })
          res.end(JSON.stringify({ error: 'unauthorized' }))
          return
        }
        const raw = await readBody(req)
        const message = JSON.parse(raw) as { id?: unknown; method?: string; params?: unknown }
        if (message.method === 'notifications/initialized') {
          res.writeHead(202)
          res.end()
          return
        }
        let result: unknown
        if (message.method === 'initialize') {
          result = {
            protocolVersion: '2025-06-18',
            capabilities: { tools: {} },
            serverInfo: { name: 'oauth-fake', version: '1.0.0' },
          }
        } else if (message.method === 'tools/list') {
          result = {
            tools: [{ name: 'oauth_ping', description: 'ping', inputSchema: { type: 'object', properties: {} } }],
          }
        } else if (message.method === 'ping') {
          result = {}
        } else {
          result = {}
        }
        json(res, 200, { jsonrpc: '2.0', id: message.id ?? null, result })
        return
      }
      json(res, 404, { error: 'not found' })
    } catch (error) {
      json(res, 500, { error: error instanceof Error ? error.message : String(error) })
    }
  })
  await new Promise<void>(resolvePromise => server.listen(0, '127.0.0.1', resolvePromise))
  const port = (): number => {
    const address = server.address()
    return typeof address === 'object' && address !== null ? address.port : 0
  }
  return {
    server,
    base: `http://127.0.0.1:${port()}`,
    close: () => new Promise<void>(resolvePromise => server.close(() => resolvePromise())),
  }
}

/** Poll a predicate until true or timeout. */
async function until(predicate: () => Promise<boolean> | boolean, timeoutMs = 8000, label = 'condition'): Promise<void> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    if (await predicate()) return
    if (Date.now() > deadline) throw new Error('timed out waiting for ' + label)
    await new Promise(resolvePromise => setTimeout(resolvePromise, 100))
  }
}

describe('OAuth browser authorization', () => {
  let dir = ''
  let stack: { server: Server; base: string; close: () => Promise<void> }
  let store: McpServerStore
  let tokenStore: OAuthTokenStore
  let callbacks: OAuthCallbackServer
  let oauth: McpOAuthService

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'dsh-mcp-oauth-'))
    stack = await startFakeOAuthStack()
    store = new McpServerStore(join(dir, 'store.json'))
    store.create({
      id: 'oauth-srv',
      name: 'OAuth Fake',
      transport: { type: 'streamable-http', url: stack.base + '/mcp', headers: {} },
      toolCallTimeoutMs: 15000,
      oauth: { enabled: true },
    })
    tokenStore = new OAuthTokenStore(join(dir, 'oauth'))
    callbacks = new OAuthCallbackServer()
    oauth = new McpOAuthService({
      store,
      tokenStore,
      callbacks,
      logger: { warn: () => {}, error: () => {}, info: () => {} },
    })
  })

  afterAll(async () => {
    await oauth.dispose()
    await stack.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('refuses OAuth on stdio transports at the store level', () => {
    expect(() =>
      store.create({
        id: 'bad-stdio',
        name: 'x',
        transport: { type: 'stdio', command: 'echo', args: [], env: {}, cwd: '' },
        oauth: { enabled: true },
      }),
    ).toThrow(/only supported for streamable-http and sse/)
  })

  it('keeps a stable loopback redirect URL across flows', async () => {
    const first = await callbacks.ensureStarted()
    const second = await callbacks.ensureStarted()
    expect(first).toBe(second)
    expect(first).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/callback$/)
  })

  it('keeps the callback URL stable across a callback-server restart', async () => {
    // 同一实例（独立首选端口，避免与运行中 dsh 的 3085 冲突）：关闭后重新启动
    // 应回收固定端口，URL 不变（dsh 重启后客户端注册仍有效）。
    const cb = new OAuthCallbackServer(3185)
    const first = await cb.ensureStarted()
    await cb.close()
    const second = await cb.ensureStarted()
    expect(second).toBe(first)
    await cb.close()
  })

  it('runs the full authorization flow and persists tokens', async () => {
    // 1) start: discovery + DCR + PKCE challenge, browser opened, REDIRECT.
    const start = await oauth.start('oauth-srv')
    expect(start.status).toBe('redirected')
    expect(start.authorizationUrl).toBeDefined()
    const authUrl = new URL(start.authorizationUrl!)
    expect(authUrl.searchParams.get('response_type')).toBe('code')
    expect(authUrl.searchParams.get('code_challenge_method')).toBe('S256')
    expect(authUrl.searchParams.get('code_challenge')).not.toBeNull()
    expect(authUrl.searchParams.get('redirect_uri')).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/callback$/)
    expect(authUrl.searchParams.get('state')).toMatch(/^oauth-srv:/)

    // 2) Simulate the user's browser: follow the authorization URL; the
    //    server auto-redirects to the loopback callback with a code.
    await fetch(start.authorizationUrl!)

    // 3) The background completion exchanges the code; poll until authorized.
    await until(async () => (await oauth.status('oauth-srv')).authorized, 8000, 'oauth authorized')
    const status = await oauth.status('oauth-srv')
    expect(status.status).toBe('authorized')
    expect(tokenStore.hasTokens('oauth-srv')).toBe(true)
    expect(tokenStore.load('oauth-srv').clientInformation?.client_id).toBe('test-client')
  })

  it('connects with the stored token attached automatically', { timeout: 20000 }, async () => {
    const entry = store.find('oauth-srv')!
    const provider = oauth.providerFor(entry)!
    expect(provider).toBeDefined()
    const transport = new StreamableHTTPClientTransport(new URL(stack.base + '/mcp'), { authProvider: provider })
    const client = new Client({ name: 'dsh-mcp-test', version: '0.1.0' }, { capabilities: {} })
    await client.connect(transport)
    const catalog = await fetchToolCatalog(client)
    expect([...catalog.keys()]).toEqual(['oauth_ping'])
    await client.close()
  })

  it('start() is idempotent once authorized', async () => {
    const result = await oauth.start('oauth-srv')
    expect(result.status).toBe('authorized')
  })

  it('reset() drops the session and status returns to unauthorized', async () => {
    await oauth.reset('oauth-srv')
    expect(tokenStore.hasTokens('oauth-srv')).toBe(false)
    const status = await oauth.status('oauth-srv')
    expect(status.authorized).toBe(false)
    expect(status.status).toBe('unauthorized')
  })

  it('probe finds the PREPENDED well-known URL that SDK path discovery misses', async () => {
    const stack2 = await startFakeOAuthStack({ prependOnly: true })
    try {
      const url = await probeResourceMetadataUrl(stack2.base + '/mcp')
      expect(url?.toString()).toBe(stack2.base + '/mcp/.well-known/oauth-protected-resource')
    } finally {
      await stack2.close()
    }
  })

  it('authorizes a prepend-only server (Supabase gateway layout) via the 401 challenge probe', async () => {
    const stack2 = await startFakeOAuthStack({ prependOnly: true })
    const dir2 = mkdtempSync(join(tmpdir(), 'dsh-mcp-oauth-pre-'))
    const store2 = new McpServerStore(join(dir2, 'store.json'))
    store2.create({
      id: 'prepend-srv',
      name: 'Prepend Only',
      transport: { type: 'streamable-http', url: stack2.base + '/mcp', headers: {} },
      toolCallTimeoutMs: 15000,
      oauth: { enabled: true },
    })
    const callbacks2 = new OAuthCallbackServer()
    const oauth2 = new McpOAuthService({
      store: store2,
      tokenStore: new OAuthTokenStore(join(dir2, 'oauth')),
      callbacks: callbacks2,
      logger: { warn: () => {}, error: () => {}, info: () => {} },
    })
    try {
      const start = await oauth2.start('prepend-srv')
      expect(start.status).toBe('redirected')
      expect(start.authorizationUrl).toBeDefined()
      await fetch(start.authorizationUrl!)
      await until(async () => (await oauth2.status('prepend-srv')).authorized, 8000, 'prepend oauth authorized')
      expect(oauth2.authorized('prepend-srv')).toBe(true)
      // 用 token 真实连接。
      const provider2 = oauth2.providerFor(store2.find('prepend-srv')!)!
      const transport2 = new StreamableHTTPClientTransport(new URL(stack2.base + '/mcp'), { authProvider: provider2 })
      const client2 = new Client({ name: 'dsh-mcp-test', version: '0.1.0' }, { capabilities: {} })
      await client2.connect(transport2)
      const catalog2 = await fetchToolCatalog(client2)
      expect([...catalog2.keys()]).toEqual(['oauth_ping'])
      await client2.close()
    } finally {
      await oauth2.dispose()
      await stack2.close()
      rmSync(dir2, { recursive: true, force: true })
    }
  })

  it('start() rejects stdio transports with a clear error', async () => {
    store.create({ id: 'stdio-srv', name: 'x', transport: { type: 'stdio', command: 'echo', args: [], env: {}, cwd: '' } })
    const result = await oauth.start('stdio-srv')
    expect(result.status).toBe('error')
    expect(result.error).toContain('stdio')
  })

  it('auto-enables OAuth when authorizing an HTTP server that never enabled it', async () => {
    store.create({ id: 'auto-srv', name: 'Auto', transport: { type: 'streamable-http', url: stack.base + '/mcp', headers: {} }, toolCallTimeoutMs: 15000 })
    expect(store.find('auto-srv')?.oauth).toBeUndefined()
    const start = await oauth.start('auto-srv')
    expect(start.status).toBe('redirected')
    expect(start.authorizationUrl).toBeDefined()
    // 自动启用已持久化到配置。
    expect(store.find('auto-srv')?.oauth?.enabled).toBe(true)
    // 完成授权并验证可用。
    await fetch(start.authorizationUrl!)
    await until(async () => (await oauth.status('auto-srv')).authorized, 8000, 'auto oauth authorized')
    expect(oauth.authorized('auto-srv')).toBe(true)
  })

  it('re-registers when the stored client is bound to a stale callback URL', async () => {
    const dir3 = mkdtempSync(join(tmpdir(), 'dsh-mcp-oauth-stale-'))
    const store3 = new McpServerStore(join(dir3, 'store.json'))
    store3.create({
      id: 'stale-srv',
      name: 'Stale',
      transport: { type: 'streamable-http', url: stack.base + '/mcp', headers: {} },
      toolCallTimeoutMs: 15000,
      oauth: { enabled: true },
    })
    const ts3 = new OAuthTokenStore(join(dir3, 'oauth'))
    // 伪造旧注册：redirect_uris 指向不存在的旧端口（随机端口时代留下的）。
    ts3.save('stale-srv', {
      clientInformation: { client_id: 'stale-client', redirect_uris: ['http://127.0.0.1:1/callback'] },
      tokens: { access_token: 'stale-token', token_type: 'Bearer' },
    })
    expect(ts3.hasTokens('stale-srv')).toBe(true)
    const callbacks3 = new OAuthCallbackServer()
    const oauth3 = new McpOAuthService({
      store: store3,
      tokenStore: ts3,
      callbacks: callbacks3,
      logger: { warn: () => {}, error: () => {}, info: () => {} },
    })
    try {
      const start = await oauth3.start('stale-srv')
      expect(start.status).toBe('redirected')
      // 旧注册已被清除并重新注册（新 client_id、新 redirect_uri、无旧 token）。
      const file = ts3.load('stale-srv')
      expect(file.clientInformation?.client_id).not.toBe('stale-client')
      expect(file.tokens).toBeUndefined()
      expect(start.authorizationUrl).toBeDefined()
      const u = new URL(start.authorizationUrl!)
      expect(u.searchParams.get('redirect_uri')).toBe(callbacks3.redirectUrl)
      // 完整走完授权。
      await fetch(start.authorizationUrl!)
      await until(async () => (await oauth3.status('stale-srv')).authorized, 8000, 'stale re-auth')
      expect(oauth3.authorized('stale-srv')).toBe(true)
    } finally {
      await oauth3.dispose()
      rmSync(dir3, { recursive: true, force: true })
    }
  })

  it('token store persists and clears per server', () => {
    const ts = new OAuthTokenStore(join(dir, 'oauth2'))
    ts.save('a', { tokens: { access_token: 'x', token_type: 'Bearer' } })
    ts.save('b', { tokens: { access_token: 'y', token_type: 'Bearer' } })
    expect(ts.hasTokens('a')).toBe(true)
    expect(ts.hasTokens('b')).toBe(true)
    ts.clear('a')
    expect(ts.hasTokens('a')).toBe(false)
    expect(ts.hasTokens('b')).toBe(true)
  })
})