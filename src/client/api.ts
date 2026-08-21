/**
 * Browser-side API client for the /api/dsh-mcp route family. The only data
 * access path the panel components use — plain fetch, same origin.
 */

import {
  MCP_API,
  type McpServerEntry,
  type McpServerPayload,
  type McpServerSummary,
  type OAuthStartResult,
  type OAuthStatusResult,
  type TestResult,
} from '../protocol.ts'

/** Error carrying the route's JSON error message. */
export class McpApiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'McpApiError'
  }
}

/** Parse a JSON response or throw an McpApiError. */
async function readJson<T>(response: Response): Promise<T> {
  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new McpApiError(`HTTP ${response.status}: invalid JSON response`)
  }
  if (!response.ok) {
    const message = typeof body === 'object' && body !== null && typeof (body as { error?: unknown }).error === 'string'
      ? (body as { error: string }).error
      : `HTTP ${response.status}`
    throw new McpApiError(message)
  }
  return body as T
}

/** Query-string helper. */
function query(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, value)
  }
  const text = search.toString()
  return text === '' ? '' : '?' + text
}

/** The browser half's only data entry point. */
export class McpApi {
  // ------------------------------------------------------------ servers
  async listServers(): Promise<McpServerSummary[]> {
    const response = await fetch(MCP_API.servers)
    const body = await readJson<{ servers: McpServerSummary[] }>(response)
    return body.servers
  }

  async createServer(payload: McpServerPayload): Promise<McpServerSummary> {
    const response = await fetch(MCP_API.servers, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const body = await readJson<{ server: McpServerSummary }>(response)
    return body.server
  }

  async updateServer(id: string, patch: McpServerPayload): Promise<McpServerSummary> {
    const response = await fetch(MCP_API.servers + query({ id }), {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(patch),
    })
    const body = await readJson<{ server: McpServerSummary }>(response)
    return body.server
  }

  async deleteServer(id: string): Promise<void> {
    const response = await fetch(MCP_API.servers + query({ id }), { method: 'DELETE' })
    await readJson<{ ok: boolean }>(response)
  }

  /**
   * Fetch one server's FULL stored entry (transport secrets included) for the
   * edit dialog prefill and the JSON view. Loopback-only route.
   */
  async getServerDetail(id: string): Promise<McpServerEntry> {
    const response = await fetch(MCP_API.serversDetail + query({ id }))
    const body = await readJson<{ server: McpServerEntry }>(response)
    return body.server
  }

  async testServer(id: string): Promise<TestResult> {
    const response = await fetch(MCP_API.test, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id }),
    })
    const body = await readJson<{ result: TestResult }>(response)
    return body.result
  }

  // ------------------------------------------------------------- oauth
  /** Start a browser OAuth authorization flow for one server. */
  async startOAuth(serverId: string): Promise<OAuthStartResult> {
    const response = await fetch(MCP_API.oauthStart, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ serverId }),
    })
    const body = await readJson<{ result: OAuthStartResult }>(response)
    return body.result
  }

  /** Poll one server's OAuth authorization status. */
  async oauthStatus(serverId: string): Promise<OAuthStatusResult> {
    const response = await fetch(MCP_API.oauthStatus + query({ serverId }))
    const body = await readJson<{ result: OAuthStatusResult }>(response)
    return body.result
  }

  /** Drop one server's OAuth session (client + tokens). */
  async resetOAuth(serverId: string): Promise<void> {
    const response = await fetch(MCP_API.oauthReset, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ serverId }),
    })
    await readJson<{ ok: boolean }>(response)
  }

  // ------------------------------------------------------ session selection
  async getSessionSelection(session: string): Promise<{ serverIds: string[] | null; defaultServerIds: string[] }> {
    const response = await fetch(MCP_API.sessionSelection + query({ session }))
    const body = await readJson<{ serverIds: string[] | null; defaultServerIds: string[] }>(response)
    return body
  }

  async setSessionSelection(session: string, serverIds: string[]): Promise<{ serverIds: string[] }> {
    const response = await fetch(MCP_API.sessionSelection, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ session, serverIds }),
    })
    const body = await readJson<{ serverIds: string[] }>(response)
    return body
  }

  async clearSessionSelection(session: string): Promise<{ serverIds: string[] }> {
    const response = await fetch(MCP_API.sessionSelection + query({ session }), { method: 'DELETE' })
    const body = await readJson<{ serverIds: string[] }>(response)
    return body
  }
}