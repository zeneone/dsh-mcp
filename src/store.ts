/**
 * MCP server config store: one JSON file (`~/.dsh/dsh-mcp.json`) holding
 * every MCP server entry plus the per-session connection selections, written
 * atomically (tmp + rename). Transport secrets (stdio env values, HTTP header
 * values such as Authorization) live in this user-owned file in plaintext —
 * the same trust model as dsh-ssh's password store; document it, never log
 * it, and never return it to the browser or the model.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import type { McpOAuthConfig, McpServerEntry, McpServerPayload, McpTransportConfig } from './protocol.ts'

/** File format version. */
const FORMAT_VERSION = 1

/** Store file location: <home>/.dsh/dsh-mcp.json. */
export function storePath(): string {
  return join(homedir(), '.dsh', 'dsh-mcp.json')
}

/** Server id grammar: the same namespace rule the tool-name contract needs. */
const ID_RE = /^[a-zA-Z0-9_-]{1,32}$/

/** Validate a server id for creation/renaming. */
export function validateServerId(id: string): string | undefined {
  if (!ID_RE.test(id)) return 'id must be 1-32 letters, digits, hyphens or underscores'
  return undefined
}

/** Default per-tool-call timeout (ms). */
export const DEFAULT_TOOL_CALL_TIMEOUT_MS = 60_000

/** Validate a transport config; returns a message or undefined. */
export function validateTransport(transport: unknown): string | undefined {
  if (typeof transport !== 'object' || transport === null) return 'transport is required'
  const t = transport as Record<string, unknown>
  if (t.type === 'stdio') {
    if (typeof t.command !== 'string' || t.command.trim() === '') return 'transport.command is required for stdio'
    if (t.args !== undefined && (!Array.isArray(t.args) || t.args.some(x => typeof x !== 'string'))) return 'transport.args must be an array of strings'
    if (t.env !== undefined && (typeof t.env !== 'object' || t.env === null || Array.isArray(t.env))) return 'transport.env must be an object of strings'
    if (t.cwd !== undefined && typeof t.cwd !== 'string') return 'transport.cwd must be a string'
    return undefined
  }
  if (t.type === 'streamable-http' || t.type === 'sse') {
    if (typeof t.url !== 'string' || t.url.trim() === '') return `transport.url is required for ${t.type}`
    try {
      new URL(t.url)
    } catch {
      return 'transport.url must be a valid URL'
    }
    if (t.headers !== undefined && (typeof t.headers !== 'object' || t.headers === null || Array.isArray(t.headers))) return 'transport.headers must be an object of strings'
    return undefined
  }
  return 'transport.type must be stdio, streamable-http or sse'
}

/** Validate an OAuth config; returns a message or undefined. */
export function validateOAuth(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return 'oauth must be an object'
  const oauth = value as Record<string, unknown>
  if (typeof oauth.enabled !== 'boolean') return 'oauth.enabled must be a boolean'
  return undefined
}

/** Normalize an OAuth config payload to its stored shape. */
function normalizeOAuth(value: McpOAuthConfig): McpOAuthConfig {
  return { enabled: value.enabled === true }
}

/** Normalize a transport payload to its stored shape. */
function normalizeTransport(transport: McpTransportConfig): McpTransportConfig {
  if (transport.type === 'stdio') {
    return {
      type: 'stdio',
      command: transport.command.trim(),
      args: [...(transport.args ?? [])],
      env: { ...(transport.env ?? {}) },
      cwd: transport.cwd ?? '',
    }
  }
  return {
    type: transport.type,
    url: transport.url.trim(),
    headers: { ...(transport.headers ?? {}) },
  }
}

interface StoreFile {
  version: number
  servers: McpServerEntry[]
  /** sessionId -> server ids connected in that session (absent = all enabled). */
  sessionSelections: Record<string, string[]>
}

/**
 * The MCP server store. Pure file I/O — no cordis dependency, unit-testable.
 */
export class McpServerStore {
  /** The JSON file path. */
  readonly path: string

  /**
   * @param path - store file path (defaults to the standard location).
   */
  constructor(path?: string) {
    this.path = resolve(path ?? storePath())
  }

  /** Load all entries (empty store when the file is absent). */
  list(): McpServerEntry[] {
    return this.load().servers
  }

  /** Find one entry by id. */
  find(id: string): McpServerEntry | undefined {
    return this.list().find(entry => entry.id === id)
  }

  /** Create one entry. Throws on id collision or invalid payload. */
  create(payload: McpServerPayload): McpServerEntry {
    const id = payload.id?.trim()
    if (!id) throw new Error('id is required')
    const idError = validateServerId(id)
    if (idError !== undefined) throw new Error(idError)
    if (typeof payload.name !== 'string' || payload.name.trim() === '') throw new Error('name is required')
    if (payload.transport === undefined) throw new Error('transport is required')
    const transportError = validateTransport(payload.transport)
    if (transportError !== undefined) throw new Error(transportError)
    if (payload.oauth !== undefined) {
      const oauthError = validateOAuth(payload.oauth)
      if (oauthError !== undefined) throw new Error(oauthError)
      if (payload.oauth.enabled && normalizeTransport(payload.transport).type === 'stdio') {
        throw new Error('OAuth is only supported for streamable-http and sse transports')
      }
    }
    const file = this.load()
    if (file.servers.some(entry => entry.id === id)) throw new Error(`server id '${id}' already exists`)
    const now = Date.now()
    const entry: McpServerEntry = {
      id,
      name: payload.name.trim(),
      enabled: payload.enabled ?? true,
      transport: normalizeTransport(payload.transport),
      toolCallTimeoutMs: normalizeTimeout(payload.toolCallTimeoutMs),
      ...(payload.oauth !== undefined ? { oauth: normalizeOAuth(payload.oauth) } : {}),
      createdAt: now,
      updatedAt: now,
    }
    file.servers.push(entry)
    this.save(file)
    return entry
  }

  /**
   * Update the fields present in `patch`; unknown ids throw.
   *
   * IMPORTANT: builds a FRESH entry object and REPLACES the stored one. The
   * live ServerConnections hold the previous entry object by reference — an
   * in-place mutation would silently update those references, making the
   * engine's sameTransport() comparison see "unchanged" and never reconfigure
   * (the original "edit does not update" bug).
   */
  update(id: string, patch: McpServerPayload): McpServerEntry {
    const file = this.load()
    const index = file.servers.findIndex(candidate => candidate.id === id)
    if (index < 0) throw new Error(`server '${id}' not found`)
    const current = file.servers[index]

    let nextId = current.id
    let nextName = current.name
    let nextEnabled = current.enabled
    let nextTransport = current.transport
    let nextOauth = current.oauth
    let nextTimeout = current.toolCallTimeoutMs

    if (patch.name !== undefined) {
      if (typeof patch.name !== 'string' || patch.name.trim() === '') throw new Error('name is required')
      nextName = patch.name.trim()
    }
    if (patch.id !== undefined && patch.id !== id) {
      const candidate = patch.id.trim()
      const idError = validateServerId(candidate)
      if (idError !== undefined) throw new Error(idError)
      if (file.servers.some(entry => entry.id === candidate)) throw new Error(`server id '${candidate}' already exists`)
      nextId = candidate
    }
    if (patch.enabled !== undefined) {
      if (typeof patch.enabled !== 'boolean') throw new Error('enabled must be a boolean')
      nextEnabled = patch.enabled
    }
    if (patch.transport !== undefined) {
      const transportError = validateTransport(patch.transport)
      if (transportError !== undefined) throw new Error(transportError)
      nextTransport = normalizeTransport(patch.transport)
    }
    if (patch.toolCallTimeoutMs !== undefined) nextTimeout = normalizeTimeout(patch.toolCallTimeoutMs)
    if (patch.oauth !== undefined) {
      const oauthError = validateOAuth(patch.oauth)
      if (oauthError !== undefined) throw new Error(oauthError)
      nextOauth = normalizeOAuth(patch.oauth)
    }
    // OAuth only makes sense over HTTP/SSE: reject enabling it on stdio after
    // the merge (transport may have changed in the same patch).
    if (nextOauth !== undefined && nextOauth.enabled && nextTransport.type === 'stdio') {
      throw new Error('OAuth is only supported for streamable-http and sse transports')
    }

    const next: McpServerEntry = {
      id: nextId,
      name: nextName,
      enabled: nextEnabled,
      transport: nextTransport,
      toolCallTimeoutMs: nextTimeout,
      ...(nextOauth !== undefined ? { oauth: nextOauth } : {}),
      createdAt: current.createdAt,
      updatedAt: Date.now(),
    }
    file.servers[index] = next
    this.save(file)
    return next
  }

  /** Remove one entry and drop it from every session selection. */
  delete(id: string): void {
    const file = this.load()
    const index = file.servers.findIndex(candidate => candidate.id === id)
    if (index < 0) throw new Error(`server '${id}' not found`)
    file.servers.splice(index, 1)
    for (const key of Object.keys(file.sessionSelections)) {
      const ids = file.sessionSelections[key]
      if (ids.includes(id)) {
        // An empty selection stays stored: it is the explicit "connect no
        // MCP servers" state, distinct from the default (no entry).
        file.sessionSelections[key] = ids.filter(candidate => candidate !== id)
      }
    }
    this.save(file)
  }

  // ------------------------------------------------- session selections

  /**
   * The server ids selected for one session, or undefined when the session
   * follows the default (all enabled servers). A stored empty array is the
   * explicit "connect no servers" choice.
   */
  getSelection(sessionId: string): string[] | undefined {
    const file = this.load()
    const ids = file.sessionSelections[sessionId]
    return ids === undefined ? undefined : [...ids]
  }

  /**
   * Set the server ids for one session. Unknown ids are dropped (a server may
   * have been deleted); an empty array means "connect no MCP servers".
   */
  setSelection(sessionId: string, serverIds: string[]): void {
    if (typeof sessionId !== 'string' || sessionId === '') throw new Error('session is required')
    if (!Array.isArray(serverIds) || serverIds.some(x => typeof x !== 'string')) throw new Error('serverIds must be an array of strings')
    const file = this.load()
    const known = new Set(file.servers.map(entry => entry.id))
    const ids = [...new Set(serverIds)].filter(id => known.has(id))
    // Store the selection verbatim — including [] ("connect no servers") —
    // so an explicit empty choice never falls back to the default.
    file.sessionSelections[sessionId] = ids
    this.save(file)
  }

  /** Clear a session's selection; the session falls back to all enabled servers. */
  clearSelection(sessionId: string): void {
    const file = this.load()
    if (file.sessionSelections[sessionId] !== undefined) {
      delete file.sessionSelections[sessionId]
      this.save(file)
    }
  }

  // ------------------------------------------------------------- internals

  private cache: { mtimeMs: number; size: number; file: StoreFile } | undefined

  private load(): StoreFile {
    let stats: { mtimeMs: number; size: number }
    try {
      stats = statSync(this.path)
    } catch {
      this.cache = undefined
      return { version: FORMAT_VERSION, servers: [], sessionSelections: {} }
    }
    if (this.cache !== undefined && this.cache.mtimeMs === stats.mtimeMs && this.cache.size === stats.size) {
      return this.cache.file
    }
    try {
      const parsed = JSON.parse(readFileSync(this.path, 'utf8')) as StoreFile
      if (typeof parsed !== 'object' || parsed === null || !Array.isArray(parsed.servers)) {
        throw new Error('store file shape invalid')
      }
      this.cache = { mtimeMs: stats.mtimeMs, size: stats.size, file: parsed }
      return parsed
    } catch {
      // A corrupt store must not brick the plugin — rename it aside for manual
      // recovery and start from an empty list.
      this.cache = undefined
      try {
        renameSync(this.path, `${this.path}.corrupt-${Date.now()}`)
      } catch { /* best effort */ }
      return { version: FORMAT_VERSION, servers: [], sessionSelections: {} }
    }
  }

  private save(file: StoreFile): void {
    const dir = dirname(this.path)
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 })
    const tmp = this.path + '.tmp'
    // Secrets live in this file: keep it readable by the owner only. The tmp
    // file carries the 0600 mode through the rename.
    writeFileSync(tmp, JSON.stringify(file, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 })
    renameSync(tmp, this.path)
    this.cache = undefined
  }
}

/** Clamp/normalize a tool-call timeout to a positive integer. */
function normalizeTimeout(value: number | undefined): number {
  if (value === undefined) return DEFAULT_TOOL_CALL_TIMEOUT_MS
  if (!Number.isFinite(value) || value <= 0) throw new Error('toolCallTimeoutMs must be a positive number')
  return Math.round(value)
}