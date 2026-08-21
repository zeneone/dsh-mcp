/**
 * MCP tool bridge: discovers an MCP server's tools and builds DSH ToolRuntime
 * definitions that proxy each call to the server over `tools/call`.
 *
 * Naming contract (shared with @deepseek-ai/dsh-mcp-client): every MCP tool
 * has the stable identity `(serverId, rawName)`; the model-facing public
 * name is `mcp__<serverId>__<rawName>`, normalized to the DeepSeek
 * function-name constraints (at most 64 chars of [A-Za-z0-9_-], with a
 * SHA-256 identity hash appended when normalization is lossy). The raw name
 * is only ever sent on the wire; the public name is never parsed to recover
 * it.
 *
 * Definitions are built as RAW registry definitions (not via defineTool):
 * an MCP tool's `inputSchema` is already a JSON Schema object root, while
 * defineTool compiles a per-property map into one. The registry accepts raw
 * schemas in `parameters` directly — same approach as the official
 * mcp-client bridge.
 */

import { createHash } from 'node:crypto'
import { z } from 'zod'
import type { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { ListToolsResultSchema } from '@modelcontextprotocol/sdk/types.js'
import { assertSupportedJsonSchema } from '@deepseek-ai/dsh-tools'
import type { ToolDefinition, JsonSchemaNode, JsonValue } from '@deepseek-ai/dsh-tools'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'

/** DeepSeek function-name contract: at most 64 characters. */
const MAX_PUBLIC_NAME_LENGTH = 64
/** DeepSeek function-name contract: only [A-Za-z0-9_-] is allowed. */
const INVALID_NAME_CHARS = /[^A-Za-z0-9_-]/g
/** Hex chars of the SHA-256 identity hash appended on lossy normalization. */
const HASH_LENGTH = 12

/** Raw result record: the bridge owns JSON-value validation after transport. */
const RawCallToolResultSchema = z.record(z.string(), z.unknown())

/** One tool catalogued from an MCP server (raw wire facts, no runtime). */
export interface McpToolCatalogEntry {
  rawName: string
  description: string
  /** Raw JSON Schema input schema, passed through to the registry. */
  inputSchema: unknown
  /** Advertised structured output schema, when supported by the bridge. */
  outputSchema?: unknown
  /** Whether this tool requires unsupported task-based execution. */
  taskRequired: boolean
}

/**
 * Derive the model-facing public name for one MCP tool. Deterministic pure
 * function of (serverId, rawName): `mcp__<serverId>__<rawName>` verbatim
 * when it fits the function-name contract, else a hash-suffixed truncation.
 */
export function publicToolName(serverId: string, rawName: string): string {
  const joined = `mcp__${serverId}__${rawName}`
  const normalized = joined.replace(INVALID_NAME_CHARS, '_')
  if (normalized === joined && normalized.length <= MAX_PUBLIC_NAME_LENGTH) return normalized
  const hash = createHash('sha256').update(`${serverId}\0${rawName}`).digest('hex').slice(0, HASH_LENGTH)
  return `${normalized.slice(0, MAX_PUBLIC_NAME_LENGTH - HASH_LENGTH - 1)}_${hash}`
}

/** List without mutating the SDK's per-page output-validator cache. */
export async function listToolsUncached(client: Client, cursor?: string): Promise<{ tools: Array<{ name: string; description?: string; inputSchema?: unknown; outputSchema?: unknown; execution?: { taskSupport?: string } }>; nextCursor?: string }> {
  return client.request({
    method: 'tools/list',
    ...(cursor === undefined ? {} : { params: { cursor } }),
  }, ListToolsResultSchema) as never
}

/**
 * Drain the server's tools/list pagination into a full catalog.
 * @returns the catalog keyed by raw name.
 * @throws on network failure or a duplicate raw name (invalid server list).
 */
export async function fetchToolCatalog(client: Client): Promise<Map<string, McpToolCatalogEntry>> {
  const catalog = new Map<string, McpToolCatalogEntry>()
  let cursor: string | undefined
  do {
    const response = await listToolsUncached(client, cursor)
    for (const tool of response.tools) {
      if (catalog.has(tool.name)) throw new Error(`server listed tool "${tool.name}" more than once — invalid tool list`)
      catalog.set(tool.name, {
        rawName: tool.name,
        description: tool.description ?? '',
        inputSchema: tool.inputSchema ?? {},
        outputSchema: supportedOutputSchema(tool.outputSchema),
        taskRequired: tool.execution?.taskSupport === 'required',
      })
    }
    cursor = response.nextCursor
  } while (cursor !== undefined)
  return catalog
}

/** Keep a supported advertised schema; unsupported MCP vocabulary falls back to JsonValue. */
function supportedOutputSchema(candidate: unknown): unknown {
  if (candidate === undefined) return undefined
  try {
    assertSupportedJsonSchema(candidate)
    return candidate
  } catch {
    return undefined
  }
}

/**
 * Build one raw ToolDefinition proxying `tools/call` for one MCP tool.
 * The executor closes over the RAW MCP tool name and sends an uncached
 * request with abort signal and timeout; `isError` results throw so the
 * ToolRuntime's catch path produces an `isError` result for the model.
 */
export function buildToolDefinition(
  client: Client,
  serverId: string,
  entry: McpToolCatalogEntry,
  toolCallTimeoutMs: number,
): ToolDefinition {
  const publicName = publicToolName(serverId, entry.rawName)
  return {
    name: publicName,
    description: entry.description,
    parameters: entry.inputSchema as ToolDefinition['parameters'],
    output: {
      schema: {
        type: 'object',
        properties: {
          content: { type: 'array', items: {} },
          ...(entry.outputSchema !== undefined ? { structuredContent: entry.outputSchema as JsonSchemaNode } : {}),
        },
        ...(entry.outputSchema === undefined ? { required: ['content'] } : { required: ['content', 'structuredContent'] }),
        additionalProperties: false,
      } as unknown as JsonSchemaNode,
      render: (_args, value: JsonValue) => text(extractText(
        value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as { content?: unknown }).content : undefined,
        entry.rawName,
      )),
    },
    async execute(args, exec) {
      if (entry.taskRequired) throw new Error(`Tool "${entry.rawName}" requires task-based execution, which this bridge does not support`)
      const result = await client.request({
        method: 'tools/call',
        params: {
          name: entry.rawName,
          arguments: typeof args === 'object' && args !== null ? args : {},
        },
      }, RawCallToolResultSchema, {
        signal: exec.signal,
        timeout: toolCallTimeoutMs,
      }) as {
        content?: unknown
        structuredContent?: unknown
        isError?: boolean
        toolResult?: unknown
      }
      if (!Array.isArray(result.content)) {
        const rendered = 'toolResult' in result ? JSON.stringify(result.toolResult) : '(no output)'
        const textValue = typeof rendered === 'string' ? rendered : '(no output)'
        if (result.isError === true) throw new Error(textValue)
        return {
          content: [{ type: 'text', text: textValue }],
          ...(result.structuredContent !== undefined ? { structuredContent: result.structuredContent } : {}),
        }
      }
      const textValue = extractText(result.content, entry.rawName)
      if (result.isError === true) throw new Error(textValue)
      return {
        content: result.content,
        ...(result.structuredContent !== undefined ? { structuredContent: result.structuredContent } : {}),
      }
    },
  }
}

/** One text content block (the only render shape these tools emit). */
function text(value: string): ContentBlock[] {
  return [{ type: 'text', text: value }]
}

/**
 * Extract text from an MCP content array into a single string. Text blocks
 * join with newlines; image/audio/resource blocks become placeholders.
 * Defensive: fields the MCP spec declares required are guarded with fallbacks
 * because this is a network trust boundary.
 */
export function extractText(mcpContent: unknown, toolName: string): string {
  return projectContent(mcpContent, toolName).map(block => block.text).join('\n')
}

/** Project ordered MCP blocks into the core text content vocabulary. */
function projectContent(mcpContent: unknown, toolName: string): Array<{ type: 'text'; text: string }> {
  const projected: Array<{ type: 'text'; text: string }> = []
  const textParts: string[] = []
  const flushText = (): void => {
    if (textParts.length === 0) return
    projected.push({ type: 'text', text: textParts.splice(0).join('\n') })
  }
  if (!Array.isArray(mcpContent)) {
    return [{ type: 'text', text: `(${toolName} returned no model-visible content)` }]
  }
  for (const value of mcpContent) {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      textParts.push('[unsupported MCP content block: expected an object]')
      continue
    }
    const block = value as Record<string, unknown>
    switch (block.type) {
      case 'text':
        if (block.text !== undefined) textParts.push(String(block.text))
        break
      case 'image':
        flushText()
        projected.push({ type: 'text', text: `[image unavailable: ${block.mimeType ?? 'unknown media type'}; raw image data remains available to programmatic callers]` })
        break
      case 'resource_link':
        if (block.name === undefined || block.uri === undefined) textParts.push('[resource link unavailable: the MCP block is missing its name or URI]')
        else textParts.push(`Resource link: ${String(block.name)} (${String(block.uri)})`)
        break
      case 'audio':
        textParts.push(`[audio result unsupported: ${block.mimeType ?? 'unknown media type'}; raw audio data remains available to programmatic callers]`)
        break
      case 'resource':
        textParts.push('[embedded resource unsupported; raw resource data remains available to programmatic callers]')
        break
      default:
        textParts.push(`[unsupported MCP content type: ${String(block.type)}]`)
    }
  }
  flushText()
  return projected.length > 0 ? projected : [{ type: 'text', text: `(${toolName} returned no model-visible content)` }]
}
