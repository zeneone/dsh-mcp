/**
 * The /api/dsh-mcp route family: server CRUD, connection test, and per-session
 * selection. Every route carries a loopback-only trust fence (plus browser
 * same-origin markers) — these endpoints spawn child processes and make
 * network requests, so LAN-exposed dsh web deployments must not serve them.
 */

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { WebRoute } from '@deepseek-ai/dsh-host-webserver'
import { isLoopbackRequest } from './loopback.ts'
import { MCP_API, type McpServerPayload } from './protocol.ts'
import type { McpEngine } from './engine.ts'
import type { McpServerStore } from './store.ts'

/** Cap on JSON request bodies (server entries and selections are small). */
const MAX_JSON_BODY_BYTES = 64 * 1024

/** One JSON response. */
function writeJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'referrer-policy': 'no-referrer' })
  res.end(payload)
}

/** Read a JSON request body (undefined when too large or unparseable). */
async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown> | undefined> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = chunk as Buffer
    size += buffer.length
    if (size > MAX_JSON_BODY_BYTES) return undefined
    chunks.push(buffer)
  }
  try {
    const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    return typeof parsed === 'object' && parsed !== null ? parsed as Record<string, unknown> : undefined
  } catch {
    return undefined
  }
}

/** URL query helper (first value, decoded). */
function queryParam(url: URL, name: string): string | undefined {
  const value = url.searchParams.get(name)
  return value === null ? undefined : value
}

/** Route family dependencies. */
export interface McpRoutesDeps {
  store: McpServerStore
  engine: McpEngine
  oauth: import('./oauth.ts').McpOAuthService
}

/**
 * Build every /api/dsh-mcp route (exact paths).
 * @param deps - store and engine.
 * @returns the route list.
 */
export function makeRoutes(deps: McpRoutesDeps): WebRoute[] {
  const { store, engine, oauth } = deps

  const guard = (req: IncomingMessage, res: ServerResponse): boolean => {
    if (!isLoopbackRequest(req)) {
      writeJson(res, 403, { error: 'forbidden: loopback-only' })
      return false
    }
    return true
  }

  return [
    // ------------------------------------------------------------ servers
    {
      kind: 'exact',
      path: MCP_API.servers,
      handler: async (req, res) => {
        if (!guard(req, res)) return
        const method = req.method ?? 'GET'
        if (method === 'GET') {
          writeJson(res, 200, { servers: engine.listSummaries() })
          return
        }
        if (method === 'POST') {
          const body = await readJsonBody(req)
          if (body === undefined) {
            writeJson(res, 400, { error: 'invalid JSON body' })
            return
          }
          try {
            const entry = store.create(body as unknown as McpServerPayload)
            engine.resync()
            writeJson(res, 201, { server: engine.listSummaries().find(summary => summary.id === entry.id) ?? { id: entry.id } })
          } catch (error) {
            writeJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
          }
          return
        }
        if (method !== 'PATCH' && method !== 'DELETE') {
          writeJson(res, 405, { error: `method not allowed: ${method}` })
          return
        }
        const id = queryParam(new URL(req.url ?? '/', 'http://localhost'), 'id')
        if (id === undefined || id === '') {
          writeJson(res, 400, { error: 'id query parameter is required' })
          return
        }
        if (method === 'PATCH') {
          const body = await readJsonBody(req)
          if (body === undefined) {
            writeJson(res, 400, { error: 'invalid JSON body' })
            return
          }
          try {
            store.update(id, body as unknown as McpServerPayload)
            engine.resync()
            writeJson(res, 200, { server: engine.listSummaries().find(summary => summary.id === id) ?? { id } })
          } catch (error) {
            writeJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
          }
          return
        }
        try {
          store.delete(id)
          engine.resync()
          // 删除服务器时一并清除其 OAuth 令牌：否则重新添加同名服务器会残留
          // 旧「已授权」状态（token 文件还在），授权按钮不显示且旧 token 已失效。
          await oauth.reset(id)
          writeJson(res, 200, { ok: true })
        } catch (error) {
          writeJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
        }
      },
    },
    // ------------------------------------------------- detail (edit prefill)
    {
      kind: 'exact',
      path: MCP_API.serversDetail,
      handler: async (req, res) => {
        if (!guard(req, res)) return
        if (req.method !== 'GET') {
          writeJson(res, 405, { error: `method not allowed: ${req.method}` })
          return
        }
        const id = queryParam(new URL(req.url ?? '/', 'http://localhost'), 'id')
        if (id === undefined || id === '') {
          writeJson(res, 400, { error: 'id query parameter is required' })
          return
        }
        const entry = store.find(id)
        if (entry === undefined) {
          writeJson(res, 404, { error: `server '${id}' not found` })
          return
        }
        // Full entry INCLUDING transport secrets (stdio env values, HTTP header
        // values) — loopback-only, the user's own machine, needed for the edit
        // dialog to prefill (and to show the stored JSON).
        writeJson(res, 200, { server: entry })
      },
    },
    // --------------------------------------------------------------- test
    {
      kind: 'exact',
      path: MCP_API.test,
      handler: async (req, res) => {
        if (!guard(req, res)) return
        if (req.method !== 'POST') {
          writeJson(res, 405, { error: `method not allowed: ${req.method}` })
          return
        }
        const body = await readJsonBody(req)
        if (body === undefined || typeof body.id !== 'string' || body.id === '') {
          writeJson(res, 400, { error: 'id is required' })
          return
        }
        const result = await engine.test(body.id)
        writeJson(res, 200, { result })
      },
    },
    // -------------------------------------------------- session selection
    {
      kind: 'exact',
      path: MCP_API.sessionSelection,
      handler: async (req, res) => {
        if (!guard(req, res)) return
        const method = req.method ?? 'GET'
        const url = new URL(req.url ?? '/', 'http://localhost')
        if (method === 'GET') {
          const session = queryParam(url, 'session')
          if (session === undefined || session === '') {
            writeJson(res, 400, { error: 'session query parameter is required' })
            return
          }
          const selected = store.getSelection(session)
          writeJson(res, 200, {
            session,
            serverIds: selected ?? null,
            defaultServerIds: engine.sessionServerIds(session),
          })
          return
        }
        if (method === 'PUT') {
          const body = await readJsonBody(req)
          if (body === undefined || typeof body.session !== 'string' || body.session === '') {
            writeJson(res, 400, { error: 'session is required' })
            return
          }
          if (!Array.isArray(body.serverIds) || body.serverIds.some(x => typeof x !== 'string')) {
            writeJson(res, 400, { error: 'serverIds must be an array of strings' })
            return
          }
          try {
            engine.setSessionSelection(body.session, body.serverIds as string[])
          } catch (error) {
            // Persist the selection even when no live agent could be
            // re-registered — the next attach picks it up.
            writeJson(res, 200, {
              session: body.session,
              serverIds: engine.sessionServerIds(body.session),
              stored: store.getSelection(body.session) ?? null,
              warning: error instanceof Error ? error.message : String(error),
            })
            return
          }
          writeJson(res, 200, {
            session: body.session,
            serverIds: engine.sessionServerIds(body.session),
            stored: store.getSelection(body.session) ?? null,
          })
          return
        }
        if (method === 'DELETE') {
          const session = queryParam(url, 'session')
          if (session === undefined || session === '') {
            writeJson(res, 400, { error: 'session query parameter is required' })
            return
          }
          try {
            engine.clearSessionSelection(session)
          } catch (error) {
            writeJson(res, 200, { ok: true, serverIds: engine.sessionServerIds(session), warning: error instanceof Error ? error.message : String(error) })
            return
          }
          writeJson(res, 200, { ok: true, serverIds: engine.sessionServerIds(session) })
          return
        }
        writeJson(res, 405, { error: `method not allowed: ${method}` })
      },
    },
    // ------------------------------------------------------ oauth flows
    {
      kind: 'exact',
      path: MCP_API.oauthStart,
      handler: async (req, res) => {
        if (!guard(req, res)) return
        if (req.method !== 'POST') {
          writeJson(res, 405, { error: `method not allowed: ${req.method}` })
          return
        }
        const body = await readJsonBody(req)
        if (body === undefined || typeof body.serverId !== 'string' || body.serverId === '') {
          writeJson(res, 400, { error: 'serverId is required' })
          return
        }
        const result = await oauth.start(body.serverId)
        writeJson(res, 200, { result })
      },
    },
    {
      kind: 'exact',
      path: MCP_API.oauthStatus,
      handler: async (req, res) => {
        if (!guard(req, res)) return
        if (req.method !== 'GET') {
          writeJson(res, 405, { error: `method not allowed: ${req.method}` })
          return
        }
        const serverId = queryParam(new URL(req.url ?? '/', 'http://localhost'), 'serverId')
        if (serverId === undefined || serverId === '') {
          writeJson(res, 400, { error: 'serverId query parameter is required' })
          return
        }
        const result = await oauth.status(serverId)
        writeJson(res, 200, { result })
      },
    },
    {
      kind: 'exact',
      path: MCP_API.oauthReset,
      handler: async (req, res) => {
        if (!guard(req, res)) return
        if (req.method !== 'POST') {
          writeJson(res, 405, { error: `method not allowed: ${req.method}` })
          return
        }
        const body = await readJsonBody(req)
        if (body === undefined || typeof body.serverId !== 'string' || body.serverId === '') {
          writeJson(res, 400, { error: 'serverId is required' })
          return
        }
        try {
          await oauth.reset(body.serverId)
        } catch (error) {
          writeJson(res, 200, { ok: true, warning: error instanceof Error ? error.message : String(error) })
          return
        }
        writeJson(res, 200, { ok: true })
      },
    },
  ]
}