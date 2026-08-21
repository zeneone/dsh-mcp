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
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { ToolDefinition } from '@deepseek-ai/dsh-tools';
/** One tool catalogued from an MCP server (raw wire facts, no runtime). */
export interface McpToolCatalogEntry {
    rawName: string;
    description: string;
    /** Raw JSON Schema input schema, passed through to the registry. */
    inputSchema: unknown;
    /** Advertised structured output schema, when supported by the bridge. */
    outputSchema?: unknown;
    /** Whether this tool requires unsupported task-based execution. */
    taskRequired: boolean;
}
/**
 * Derive the model-facing public name for one MCP tool. Deterministic pure
 * function of (serverId, rawName): `mcp__<serverId>__<rawName>` verbatim
 * when it fits the function-name contract, else a hash-suffixed truncation.
 */
export declare function publicToolName(serverId: string, rawName: string): string;
/** List without mutating the SDK's per-page output-validator cache. */
export declare function listToolsUncached(client: Client, cursor?: string): Promise<{
    tools: Array<{
        name: string;
        description?: string;
        inputSchema?: unknown;
        outputSchema?: unknown;
        execution?: {
            taskSupport?: string;
        };
    }>;
    nextCursor?: string;
}>;
/**
 * Drain the server's tools/list pagination into a full catalog.
 * @returns the catalog keyed by raw name.
 * @throws on network failure or a duplicate raw name (invalid server list).
 */
export declare function fetchToolCatalog(client: Client): Promise<Map<string, McpToolCatalogEntry>>;
/**
 * Build one raw ToolDefinition proxying `tools/call` for one MCP tool.
 * The executor closes over the RAW MCP tool name and sends an uncached
 * request with abort signal and timeout; `isError` results throw so the
 * ToolRuntime's catch path produces an `isError` result for the model.
 */
export declare function buildToolDefinition(client: Client, serverId: string, entry: McpToolCatalogEntry, toolCallTimeoutMs: number): ToolDefinition;
/**
 * Extract text from an MCP content array into a single string. Text blocks
 * join with newlines; image/audio/resource blocks become placeholders.
 * Defensive: fields the MCP spec declares required are guarded with fallbacks
 * because this is a network trust boundary.
 */
export declare function extractText(mcpContent: unknown, toolName: string): string;
