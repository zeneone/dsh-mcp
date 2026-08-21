/**
 * Agent tools: the model-facing surface of the MCP server manager. The MCP
 * servers' own tools appear in the agent's toolset as
 * `mcp__<serverId>__<rawName>` (registered per session); this tool answers
 * "what MCP servers are configured and what is their state".
 */

import { defineTool } from '@deepseek-ai/dsh-tools'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import type { McpEngine } from './engine.ts'
import type { McpServerSummary } from './protocol.ts'

/** One text content block (the only render shape these tools emit). */
function text(value: string): ContentBlock[] {
  return [{ type: 'text', text: value }]
}

/** Server table render. */
function renderServers(servers: Array<{ id: string; name: string; enabled: boolean; transportType: string; status: string; toolCount: number; error?: string }>): string {
  if (servers.length === 0) return 'no MCP servers configured — add them in the GUI (MCP panel)'
  const rows = servers.map(server => [
    server.id,
    server.name,
    server.enabled ? 'enabled' : 'disabled',
    server.transportType,
    server.status === '' ? '-' : server.status,
    String(server.toolCount),
    server.error ?? '',
  ].join(' | '))
  return ['id | name | enabled | transport | status | tools | error', '--- | --- | --- | --- | --- | --- | ---', ...rows].join('\n')
}

/** The server-list tool. */
export function mcpListTool(engine: McpEngine) {
  return defineTool({
    name: 'mcp_list',
    description: 'List configured MCP servers (id, name, enabled, transport, runtime status, tool count). ' +
      'Use mcp__<serverId>__<toolName> tools to call the servers\' own tools; the enabled servers a session connects to are governed by the GUI MCP panel selection. ' +
      'Triggers: MCP servers, mcp, configured servers, which tools are available.',
    parameters: {},
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          servers: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                id: { type: 'string', required: true },
                name: { type: 'string', required: true },
                enabled: { type: 'boolean', required: true },
                transportType: { type: 'string', enum: ['stdio', 'streamable-http', 'sse'], required: true },
                status: { type: 'string', required: true },
                toolCount: { type: 'integer', required: true },
                error: { type: 'string' },
              },
            },
          },
        },
      },
      render: (_args, value: { servers: Array<{ id: string; name: string; enabled: boolean; transportType: string; status: string; toolCount: number; error?: string }> }) => text(renderServers(value.servers)),
    },
    async execute() {
      // 只返回 output.schema 声明的字段（schema additionalProperties: false）：
      // 完整 summary 含 transportDetail/oauth 等 GUI 专用字段，混入会触发运行时校验失败。
      return {
        servers: engine.listSummaries().map(summary => ({
          id: summary.id,
          name: summary.name,
          enabled: summary.enabled,
          transportType: summary.transportType,
          status: summary.status,
          toolCount: summary.toolCount,
          ...(summary.error !== undefined ? { error: summary.error } : {}),
        })),
      }
    },
  })
}