/**
 * Regression: after authorizing, deleting the server, recreating it with the
 * same id and re-authorizing, the connection must recover. Guards two bugs:
 * 1) stale connections' in-flight auth() overwriting the PKCE verifier
 *    (fixed via the verifier snapshot); 2) the engine not reconnecting once
 *    the fresh token arrives (fixed via onAuthorized -> restartServer).
 */
import { describe, it, expect } from 'vitest'
import { createHash, randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { McpServerStore } from '../src/store.ts'
import { McpEngine } from '../src/engine.ts'
import { McpOAuthService, OAuthCallbackServer, OAuthTokenStore } from '../src/oauth.ts'

function s256(v: string): string { return createHash('sha256').update(v).digest('base64url') }
function json(res: ServerResponse, s: number, b: unknown): void { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(b)) }
async function readBody(req: IncomingMessage): Promise<string> { const c: Buffer[] = []; for await (const x of req) c.push(x as Buffer); return Buffer.concat(c).toString('utf8') }

async function startFake(): Promise<{ server: Server; base: string; close: () => Promise<void> }> {
  const codes = new Map<string, string>()
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost')
      const path = url.pathname
      const p = (): number => { const a = server.address(); return typeof a === 'object' && a !== null ? a.port : 0 }
      if ((path.includes('.well-known/oauth-authorization-server') || path.includes('.well-known/openid-configuration')) && req.method === 'GET') {
        json(res, 200, { issuer: `http://127.0.0.1:${p()}/oauth/as`, authorization_endpoint: `http://127.0.0.1:${p()}/oauth/authorize`, token_endpoint: `http://127.0.0.1:${p()}/oauth/token`, registration_endpoint: `http://127.0.0.1:${p()}/oauth/register`, code_challenge_methods_supported: ['S256'], response_types_supported: ['code'], token_endpoint_auth_methods_supported: ['none'], grant_types_supported: ['authorization_code', 'refresh_token'] })
        return
      }
      const isPr = path === '/.well-known/oauth-protected-resource' || path === '/.well-known/oauth-protected-resource/mcp' || path === '/mcp/.well-known/oauth-protected-resource'
      if (isPr && req.method === 'GET') { json(res, 200, { resource: `http://127.0.0.1:${p()}/mcp`, authorization_servers: [`http://127.0.0.1:${p()}/oauth/as`] }); return }
      if (path === '/oauth/register' && req.method === 'POST') { const m = JSON.parse(await readBody(req)) as { redirect_uris?: string[] }; json(res, 201, { client_id: 'c-' + randomBytes(4).toString('hex'), redirect_uris: m.redirect_uris ?? [], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }); return }
      if (path === '/oauth/authorize' && req.method === 'GET') { const ch = url.searchParams.get('code_challenge'); const ru = url.searchParams.get('redirect_uri'); const st = url.searchParams.get('state'); if (!ch || !ru || !st) { json(res, 400, { error: 'invalid_request' }); return } const code = 'code-' + randomBytes(8).toString('hex'); codes.set(code, ch); res.writeHead(302, { location: ru + (ru.includes('?') ? '&' : '?') + 'code=' + code + '&state=' + encodeURIComponent(st) }); res.end(); return }
      if (path === '/oauth/token' && req.method === 'POST') { const params = new URLSearchParams(await readBody(req)); const gt = params.get('grant_type') ?? ''; if (gt === 'refresh_token') { json(res, 200, { access_token: 'new-access', token_type: 'Bearer', expires_in: 3600, refresh_token: 'new-refresh', scope: '' }); return } const code = params.get('code') ?? ''; const verifier = params.get('code_verifier') ?? ''; const stored = codes.get(code); if (stored === undefined || s256(verifier) !== stored) { json(res, 400, { error: 'invalid_grant' }); return } json(res, 200, { access_token: 'access-1', token_type: 'Bearer', expires_in: 3600, refresh_token: 'refresh-1', scope: '' }); return }
      if (path === '/mcp' && req.method === 'GET') { res.writeHead(405, { allow: 'POST' }); res.end(); return }
      if (path === '/mcp' && req.method === 'POST') {
        const auth = req.headers.authorization
        if (auth !== 'Bearer access-1' && auth !== 'Bearer new-access') { res.writeHead(401, { 'www-authenticate': 'Bearer realm="mcp"', 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'unauthorized' })); return }
        const raw = await readBody(req); const msg = JSON.parse(raw) as { id?: unknown; method?: string }
        if (msg.method === 'notifications/initialized') { res.writeHead(202); res.end(); return }
        let result: unknown
        if (msg.method === 'initialize') result = { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'f', version: '1' } }
        else if (msg.method === 'tools/list') result = { tools: [{ name: 't1', description: 'x', inputSchema: { type: 'object', properties: {} } }] }
        else result = {}
        json(res, 200, { jsonrpc: '2.0', id: msg.id ?? null, result })
        return
      }
      json(res, 404, { error: 'nf' })
    } catch (e) { json(res, 500, { error: e instanceof Error ? e.message : String(e) }) }
  })
  await new Promise<void>(r2 => server.listen(0, '127.0.0.1', r2))
  return { server, base: `http://127.0.0.1:${(server.address() as { port: number }).port}`, close: () => new Promise<void>(r2 => server.close(() => r2())) }
}

async function until(p: () => Promise<boolean> | boolean, ms = 8000, label = 'cond'): Promise<void> {
  const dl = Date.now() + ms
  for (;;) { if (await p()) return; if (Date.now() > dl) throw new Error('timeout: ' + label); await new Promise(r2 => setTimeout(r2, 100)) }
}

describe('OAuth delete-recreate reauthorization', () => {
  it('reconnects after delete, recreate and re-authorization', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dsh-mcp-rd-'))
    const stack = await startFake()
    const store = new McpServerStore(join(dir, 'store.json'))
    const tokenStore = new OAuthTokenStore(join(dir, 'oauth'))
    const callbacks = new OAuthCallbackServer()
    const oauth = new McpOAuthService({ store, tokenStore, callbacks, logger: { warn: (m) => () => {}, error: (m) => () => {}, info: (m) => () => {} } })
    oauth.onAuthorized = (id) => { engine.restartServer(id) }
    const engine = new McpEngine(store, { logger: { warn: () => {}, error: () => {}, info: () => {} } } as unknown as Context, oauth)
    const make = (): void => {
      store.create({ id: 'srv', name: 'S', transport: { type: 'streamable-http', url: stack.base + '/mcp', headers: {} }, toolCallTimeoutMs: 15000, oauth: { enabled: true } })
    }
    // 1) 首次创建 + 授权 + 连接
    make()
    engine.resync()
    const start1 = await oauth.start('srv')
    await fetch(start1.authorizationUrl!)
    await until(async () => (await oauth.status('srv')).authorized, 8000, 'auth1')
    await until(() => engine.listSummaries()[0]?.status === 'connected', 10000, 'conn1')
  

    // 2) 删除
    store.delete('srv')
    engine.resync()
    await oauth.reset('srv')
  

    // 3) 重建同名
    make()
    engine.resync()
    // 等连接进入重连/失败
    await new Promise(r2 => setTimeout(r2, 1500))
    const st3 = engine.listSummaries()[0]?.status
    console.log('3) 重建后状态:', st3, 'error:', engine.listSummaries()[0]?.error ?? '(none)')

    // 4) 再次授权
    const start2 = await oauth.start('srv')
  
    await fetch(start2.authorizationUrl!)
    await until(async () => (await oauth.status('srv')).authorized, 8000, 'auth2')
  
  

    // 5) 观察连接是否恢复
    await new Promise(r2 => setTimeout(r2, 3000))
    const st5 = engine.listSummaries()[0]?.status
    console.log('5) 授权后 3s 连接状态:', st5, 'error:', engine.listSummaries()[0]?.error ?? '(none)')
    await until(() => engine.listSummaries()[0]?.status === 'connected', 10000, 'conn2')
  
    expect(tokenStore.hasTokens('srv')).toBe(true)
    expect(engine.listSummaries()[0].status).toBe('connected')

    engine.dispose()
    await oauth.dispose()
    await stack.close()
    rmSync(dir, { recursive: true, force: true })
  }, 60000)
})