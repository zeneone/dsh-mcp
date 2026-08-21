/**
 * Engine end-to-end test against a real stdio MCP server: connection,
 * tool discovery, per-session scoped registration, tool call proxying, and
 * one-shot probing.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { McpEngine, McpServerStore } from '../src/index.ts'

const sdkBase = "C:\\Users\\36177\\Desktop\\mcp\\dsh-mcp\\node_modules\\@modelcontextprotocol\\sdk\\dist\\esm"
const toUrl = (p: string) => 'file:///' + p.replace(/\\/g, '/')

let serverFile = ''
let dir = ''
let store: McpServerStore
let engine: McpEngine

/** A stub agent whose scoped ctx captures registrations. */
function fakeAgent(id: string, sink: Array<{ name: string; execute: (a: unknown, e: { signal: AbortSignal }) => Promise<unknown> }>) {
  return {
    id,
    ctx: {
      tools: {
        register: (def: { name: string; execute: (a: unknown, e: { signal: AbortSignal }) => Promise<unknown> }) => {
          sink.push({ name: def.name, execute: def.execute })
          return () => {}
        },
      },
    },
  }
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'dsh-mcp-engine-'))
  serverFile = join(dir, 'echo-server.mjs')
  writeFileSync(serverFile, [
    `import { McpServer } from '${toUrl(join(sdkBase, 'server', 'mcp.js'))}'`,
    `import { StdioServerTransport } from '${toUrl(join(sdkBase, 'server', 'stdio.js'))}'`,
    `import { z } from '${toUrl(join(pkgDirForTest(), 'node_modules', 'zod', 'index.js'))}'`,
    `const server = new McpServer({ name: 'echo-server', version: '1.0.0' })`,
    `server.registerTool('echo', { description: 'echo text back', inputSchema: { text: z.string() } }, async ({ text }) => ({ content: [{ type: 'text', text: 'echo: ' + text }] }))`,
    `server.registerTool('add', { description: 'add numbers', inputSchema: { a: z.number(), b: z.number() } }, async ({ a, b }) => ({ content: [{ type: 'text', text: String(a + b) }] }))`,
    `const transport = new StdioServerTransport()`,
    `await server.connect(transport)`,
  ].join('\n'), 'utf8')

  store = new McpServerStore(join(dir, 'store.json'))
  store.create({
    id: 'echo', name: 'Echo Server',
    transport: { type: 'stdio', command: process.execPath, args: [serverFile], env: {}, cwd: '' },
    toolCallTimeoutMs: 15000,
  })
  engine = new McpEngine(store, { logger: { warn: () => {}, error: () => {}, info: () => {} }, agents: { get: () => undefined }, get: () => undefined } as unknown as Context)
})

function pkgDirForTest(): string {
  return "C:\\Users\\36177\\Desktop\\mcp\\dsh-mcp"
}

afterAll(() => {
  engine.dispose()
  rmSync(dir, { recursive: true, force: true })
})

describe('McpEngine', () => {
  it('connects to the server and discovers its tools', async () => {
    engine.resync()
    const deadline = Date.now() + 20000
    while (Date.now() < deadline) {
      const s = engine.listSummaries()[0]
      if (s?.status === 'connected') break
      await new Promise(r => setTimeout(r, 250))
    }
    const summary = engine.listSummaries()[0]
    expect(summary?.status).toBe('connected')
    expect(summary?.toolCount).toBe(2)
  })

  it('registers the session-selected tools scoped to the agent', async () => {
    const sink: Array<{ name: string; execute: (a: unknown, e: { signal: AbortSignal }) => Promise<unknown> }> = []
    const agent = fakeAgent('session-1', sink) as never
    engine.attachAgent(agent)
    const names = sink.map(d => d.name).sort()
    expect(names).toEqual(['mcp__echo__add', 'mcp__echo__echo'])

    const echo = sink.find(d => d.name === 'mcp__echo__echo')
    const result = await echo!.execute({ text: 'hello' }, { signal: new AbortController().signal }) as { content: Array<{ type: string; text: string }> }
    expect(result.content[0].text).toBe('echo: hello')

    const add = sink.find(d => d.name === 'mcp__echo__add')
    const sum = await add!.execute({ a: 2, b: 3 }, { signal: new AbortController().signal }) as { content: Array<{ type: string; text: string }> }
    expect(sum.content[0].text).toBe('5')
  })

  it('supports explicit empty session selection (connect none)', async () => {
    engine.setSessionSelection('session-1', [])
    expect(engine.sessionServerIds('session-1')).toEqual([])
  })

  it('runs a one-shot connection test', async () => {
    const result = await engine.test('echo')
    expect(result.ok).toBe(true)
    expect(result.toolCount).toBe(2)
    expect(result.latencyMs).toBeGreaterThan(0)
  })
})


describe('McpEngine reconfigure (edit)', () => {
  it('immediately reconnects with the edited transport and env', async () => {
    // A server that reflects its TEST_MCP_TOKEN env into a tool name: if the
    // env reaches the child, the catalog contains the token value.
    const dir2 = mkdtempSync(join(tmpdir(), 'dsh-mcp-edit-'))
    const serverFile2 = join(dir2, 'env-server.mjs')
    writeFileSync(serverFile2, [
      `import { McpServer } from '${toUrl(join(sdkBase, 'server', 'mcp.js'))}'`,
      `import { StdioServerTransport } from '${toUrl(join(sdkBase, 'server', 'stdio.js'))}'`,
      `import { z } from '${toUrl(join(pkgDirForTest(), 'node_modules', 'zod', 'index.js'))}'`,
      `const token = process.env.TEST_MCP_TOKEN ?? 'none'`,
      `const server = new McpServer({ name: 'env-server', version: '1.0.0' })`,
      `server.registerTool('ping_' + token, { description: 'env-reflecting tool', inputSchema: {} }, async () => ({ content: [{ type: 'text', text: 'pong ' + token }] }))`,
      `const transport = new StdioServerTransport()`,
      `await server.connect(transport)`,
    ].join('\n'), 'utf8')

    const store2 = new McpServerStore(join(dir2, 'store.json'))
    store2.create({
      id: 'env', name: 'Env server',
      transport: { type: 'stdio', command: process.execPath, args: [serverFile2], env: { TEST_MCP_TOKEN: 'alpha' }, cwd: '' },
      toolCallTimeoutMs: 15000,
    })
    const engine2 = new McpEngine(store2, { logger: { warn: () => {}, error: () => {}, info: () => {} }, agents: { get: () => undefined }, get: () => undefined } as unknown as Context)

    // Poll for a SPECIFIC tool name: a plain "status === connected" check is
    // ambiguous across a reconfigure (the old generation's status lingers).
    const waitForTool = async (tool: string): Promise<void> => {
      const deadline = Date.now() + 30000
      while (Date.now() < deadline) {
        const names = engine2.listSummaries()[0]?.toolNames ?? []
        if (names.includes(tool)) return
        await new Promise(r => setTimeout(r, 250))
      }
      throw new Error('never saw tool ' + tool)
    }

    // Initial connect: env alpha reaches the child.
    engine2.resync()
    await waitForTool('ping_alpha')

    // Edit: same id, new env value — the engine must reconnect immediately
    // with the NEW config, not keep the old process.
    store2.update('env', {
      transport: { type: 'stdio', command: process.execPath, args: [serverFile2], env: { TEST_MCP_TOKEN: 'beta' }, cwd: '' },
    })
    engine2.resync()
    await waitForTool('ping_beta')
    const after = engine2.listSummaries()[0]
    expect(after?.status).toBe('connected')
    expect(after?.toolNames).toEqual(['ping_beta'])

    engine2.dispose()
    rmSync(dir2, { recursive: true, force: true })
  })
})

describe('McpEngine without an injected agents service', () => {
  it('still connects, persists selections and never throws (regression: "cannot get property agents without inject")', async () => {
    const dir3 = mkdtempSync(join(tmpdir(), 'dsh-mcp-noagents-'))
    const serverFile3 = join(dir3, 'echo.mjs')
    writeFileSync(serverFile3, [
      `import { McpServer } from '${toUrl(join(sdkBase, 'server', 'mcp.js'))}'`,
      `import { StdioServerTransport } from '${toUrl(join(sdkBase, 'server', 'stdio.js'))}'`,
      `import { z } from '${toUrl(join(pkgDirForTest(), 'node_modules', 'zod', 'index.js'))}'`,
      `const server = new McpServer({ name: 'echo', version: '1.0.0' })`,
      `server.registerTool('ping', { description: 'ping', inputSchema: {} }, async () => ({ content: [{ type: 'text', text: 'pong' }] }))`,
      `const transport = new StdioServerTransport()`,
      `await server.connect(transport)`,
    ].join('\n'), 'utf8')

    const store3 = new McpServerStore(join(dir3, 'store.json'))
    store3.create({
      id: 'echo', name: 'Echo',
      transport: { type: 'stdio', command: process.execPath, args: [serverFile3], env: {}, cwd: '' },
      toolCallTimeoutMs: 15000,
    })
    // NO agents service at all — the pre-inject bug made ctx.agents throw here.
    const engine3 = new McpEngine(store3, { logger: { warn: () => {}, error: () => {}, info: () => {} } } as never)

    // resync / selection writes must not throw.
    expect(() => engine3.resync()).not.toThrow()
    engine3.setSessionSelection('session-1', ['echo'])
    engine3.clearSessionSelection('session-1')
    expect(engine3.sessionServerIds('session-1')).toEqual(['echo'])

    // The connection still works end-to-end.
    const deadline = Date.now() + 20000
    while (Date.now() < deadline) {
      if (engine3.listSummaries()[0]?.status === 'connected') break
      await new Promise(r => setTimeout(r, 250))
    }
    expect(engine3.listSummaries()[0]?.status).toBe('connected')
    expect(engine3.listSummaries()[0]?.toolNames).toEqual(['ping'])

    const testResult = await engine3.test('echo')
    expect(testResult.ok).toBe(true)

    engine3.dispose()
    rmSync(dir3, { recursive: true, force: true })
  })
})

describe('McpEngine over SSE transport', () => {
  it('connects to a legacy SSE server, discovers tools and calls them', async () => {
    const net = await import('node:net')
    const port = await new Promise<number>((resolve, reject) => {
      const probe = net.createServer()
      probe.once('error', reject)
      probe.listen(0, '127.0.0.1', () => {
        const address = probe.address() as { port: number }
        probe.close(() => resolve(address.port))
      })
    })

    const dir4 = mkdtempSync(join(tmpdir(), 'dsh-mcp-sse-'))
    const { spawn } = await import('node:child_process')
    const serverFile4 = join(dir4, 'sse-server.mjs')
    const serverLines = [
      `import http from 'node:http'`,
      `import { McpServer } from '${toUrl(join(sdkBase, 'server', 'mcp.js'))}'`,
      `import { SSEServerTransport } from '${toUrl(join(sdkBase, 'server', 'sse.js'))}'`,
      `import { z } from '${toUrl(join(pkgDirForTest(), 'node_modules', 'zod', 'index.js'))}'`,
      `const port = Number(process.argv[2])`,
      `const server = new McpServer({ name: 'sse-server', version: '1.0.0' })`,
      `server.registerTool('sse_ping', { description: 'sse ping', inputSchema: { text: z.string() } }, async ({ text }) => ({ content: [{ type: 'text', text: 'sse pong ' + text }] }))`,
      `const transports = new Map()`,
      `const httpServer = http.createServer(async (req, res) => {`,
      `  const url = new URL(req.url ?? '/', 'http://localhost')`,
      `  if (url.pathname === '/sse') {`,
      `    const transport = new SSEServerTransport('/messages', res)`,
      `    transports.set(transport.sessionId, transport)`,
      `    res.on('close', () => { transports.delete(transport.sessionId) })`,
      `    await server.connect(transport)`,
      `  } else if (url.pathname === '/messages') {`,
      `    const sessionId = url.searchParams.get('sessionId')`,
      `    const transport = transports.get(sessionId)`,
      `    if (transport) await transport.handlePostMessage(req, res)`,
      `    else { res.writeHead(400).end('unknown session') }`,
      `  } else { res.writeHead(404).end() }`,
      `})`,
      `await new Promise((resolve) => httpServer.listen(port, '127.0.0.1', resolve))`,
      `console.error('[server] listening ' + port)`,
    ]
    writeFileSync(serverFile4, serverLines.join('\n'), 'utf8')

    // Start the in-test SSE server child and wait until it listens.
    const sseChild = spawn(process.execPath, [serverFile4, String(port)], { stdio: ['ignore', 'pipe', 'pipe'] })
    let sseErr = ''
    sseChild.stderr.on('data', (d: Buffer) => { sseErr += d.toString() })
    const listenDeadline = Date.now() + 10000
    while (Date.now() < listenDeadline && !sseErr.includes('listening')) {
      await new Promise(r => setTimeout(r, 100))
    }
    expect(sseErr).toContain('listening')

    const store4 = new McpServerStore(join(dir4, 'store.json'))
    store4.create({
      id: 'sse', name: 'SSE server',
      transport: { type: 'sse', url: `http://127.0.0.1:${port}/sse`, headers: {} },
      toolCallTimeoutMs: 15000,
    })
    const sink: Array<{ name: string; execute: (a: unknown, e: { signal: AbortSignal }) => Promise<unknown> }> = []
    const agent4 = { id: 'session-sse', ctx: { tools: { register: (def: { name: string; execute: (a: unknown, e: { signal: AbortSignal }) => Promise<unknown> }) => { sink.push({ name: def.name, execute: def.execute }); return () => {} } } } }
    const fakeAgents4 = new Map<string, typeof agent4>([['session-sse', agent4]])
    const engine4 = new McpEngine(store4, { logger: { warn: () => {}, error: () => {}, info: () => {} }, agents: { get: (id: string) => fakeAgents4.get(id) }, get: () => undefined } as never)
    ;(engine4 as unknown as { attachAgent(a: unknown): void }).attachAgent(agent4 as never)

    engine4.resync()
    const deadline = Date.now() + 20000
    while (Date.now() < deadline) {
      if (engine4.listSummaries()[0]?.status === 'connected') break
      await new Promise(r => setTimeout(r, 250))
    }
    const summary = engine4.listSummaries()[0]
    expect(summary?.status).toBe('connected')
    expect(summary?.toolNames).toEqual(['sse_ping'])

    const ping = sink.find(d => d.name === 'mcp__sse__sse_ping')
    expect(ping).toBeDefined()
    const result = await ping!.execute({ text: 'hello' }, { signal: new AbortController().signal }) as { content: Array<{ type: string; text: string }> }
    expect(result.content[0].text).toBe('sse pong hello')

    engine4.dispose()
    sseChild.kill()
    rmSync(dir4, { recursive: true, force: true })
  })
})
