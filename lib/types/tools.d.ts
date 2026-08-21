/**
 * Agent tools: the model-facing surface of the MCP server manager. The MCP
 * servers' own tools appear in the agent's toolset as
 * `mcp__<serverId>__<rawName>` (registered per session); this tool answers
 * "what MCP servers are configured and what is their state".
 */
import type { McpEngine } from './engine.ts';
/** The server-list tool. */
export declare function mcpListTool(engine: McpEngine): import("@deepseek-ai/dsh-tools").ToolDefinition;
