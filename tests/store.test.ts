/**
 * McpServerStore unit tests: CRUD, validation, session selections.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { McpServerStore, validateServerId, validateTransport } from '../src/store.ts'
import type { McpServerPayload } from '../src/protocol.ts'

const dirs: string[] = []
function store(): McpServerStore {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-mcp-test-'))
  dirs.push(dir)
  return new McpServerStore(join(dir, 'store.json'))
}

const stdioPayload: McpServerPayload = { transport: { type: 'stdio', command: 'npx', args: ['-y', 'x'], env: { K: 'v' }, cwd: '' } }
const httpPayload: McpServerPayload = { transport: { type: 'streamable-http', url: 'http://127.0.0.1:3001/mcp', headers: { Authorization: 'Bearer x' } } }

afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })

describe('McpServerStore', () => {
  it('creates, finds, updates and deletes entries', () => {
    const s = store()
    const created = s.create({ id: 'fs', name: '文件系统', ...stdioPayload })
    expect(created.id).toBe('fs')
    expect(created.enabled).toBe(true)
    expect(s.find('fs')?.name).toBe('文件系统')
    expect(s.find('fs')?.transport.type).toBe('stdio')

    s.update('fs', { enabled: false, name: 'FS v2' })
    expect(s.find('fs')?.enabled).toBe(false)
    expect(s.find('fs')?.name).toBe('FS v2')

    s.delete('fs')
    expect(s.find('fs')).toBeUndefined()
  })

  it('rejects duplicate ids and invalid ids', () => {
    const s = store()
    s.create({ id: 'dup', name: 'A', ...stdioPayload })
    expect(() => s.create({ id: 'dup', name: 'B', ...stdioPayload })).toThrow(/already exists/)
    expect(() => s.create({ id: 'bad id!', name: 'B', ...stdioPayload })).toThrow(/1-32/)
    expect(() => s.create({ id: 'ok_id-1', name: 'B', ...stdioPayload })).not.toThrow()
  })

  it('validates transport configs', () => {
    expect(validateTransport({ type: 'stdio', command: '', args: [], env: {}, cwd: '' })).toMatch(/command/)
    expect(validateTransport({ type: 'stdio', command: 'node', args: 'x', env: {}, cwd: '' })).toMatch(/args/)
    expect(validateTransport({ type: 'streamable-http', url: 'not-a-url', headers: {} })).toMatch(/URL/)
    expect(validateTransport({ type: 'streamable-http', url: 'https://x/mcp', headers: 'x' })).toMatch(/headers/)
    expect(validateTransport({ type: 'sse', url: 'https://x/sse', headers: {} })).toBeUndefined()
    expect(validateTransport({ type: 'sse', url: 'nope', headers: {} })).toMatch(/URL/)
    expect(validateTransport({ type: 'sse', url: 'https://x/sse', headers: 'x' })).toMatch(/headers/)
    expect(validateTransport({ type: 'bogus' })).toMatch(/type/)
    expect(validateTransport(undefined)).toMatch(/required/)
  })

  it('round-trips sse transport through create/update', () => {
    const s = store()
    s.create({ id: 'sse', name: 'SSE', transport: { type: 'sse', url: 'https://example.com/sse', headers: { Authorization: 'Bearer x' } } })
    expect(s.find('sse')?.transport.type).toBe('sse')
    expect(s.find('sse')?.transport).toEqual({ type: 'sse', url: 'https://example.com/sse', headers: { Authorization: 'Bearer x' } })
  })

  it('validates server ids', () => {
    expect(validateServerId('my-server_1')).toBeUndefined()
    expect(validateServerId('a b')).toBeDefined()
    expect(validateServerId('')).toBeDefined()
    expect(validateServerId('x'.repeat(33))).toBeDefined()
  })

  it('stores session selections including the explicit empty choice', () => {
    const s = store()
    s.create({ id: 'a', name: 'A', ...stdioPayload })
    s.create({ id: 'b', name: 'B', ...stdioPayload })

    expect(s.getSelection('s1')).toBeUndefined() // default
    s.setSelection('s1', ['a', 'unknown'])
    expect(s.getSelection('s1')).toEqual(['a']) // unknown filtered
    s.setSelection('s2', [])
    expect(s.getSelection('s2')).toEqual([]) // explicit "none"
    s.clearSelection('s1')
    expect(s.getSelection('s1')).toBeUndefined()
  })

  it('removes deleted servers from selections but keeps the empty state', () => {
    const s = store()
    s.create({ id: 'a', name: 'A', ...stdioPayload })
    s.create({ id: 'b', name: 'B', ...stdioPayload })
    s.setSelection('s1', ['a'])
    s.delete('a')
    expect(s.getSelection('s1')).toEqual([]) // still an explicit selection
  })

  it('update returns a fresh object and never mutates a previously returned entry (aliasing regression)', () => {
    const s = store()
    s.create({ id: 'a', name: 'A', ...stdioPayload })
    const first = s.find('a')
    const firstTransport = first!.transport
    s.update('a', { enabled: false })
    // The previously returned object must be unchanged (connections hold it).
    expect(first!.enabled).toBe(true)
    // And the transport object must not be mutated by later updates.
    s.update('a', { transport: { type: 'stdio', command: 'node2', args: [], env: {}, cwd: '' } })
    expect(firstTransport).toEqual(stdioPayload.transport)
    expect(first!.transport).toEqual(stdioPayload.transport)
    expect(s.find('a')?.transport).not.toBe(firstTransport)
  })

})