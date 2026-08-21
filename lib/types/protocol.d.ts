/**
 * Wire contract between the host half (routes.ts) and the browser half
 * (client/api.ts). Pure types only — imported by both halves, bundled into
 * each, no runtime identity to share.
 */
/** Transport flavor for one MCP server connection. */
export type McpTransportType = 'stdio' | 'streamable-http' | 'sse';
/** Child-process stdio transport configuration. */
export interface StdioTransportConfig {
    type: 'stdio';
    /** Executable used to start the MCP server. */
    command: string;
    /** Arguments passed directly, without shell interpolation. */
    args: string[];
    /** Extra env vars merged on top of the scrubbed ambient env. */
    env: Record<string, string>;
    /** Working directory for the child process. */
    cwd: string;
}
/** Streamable HTTP (SSE) transport configuration. */
export interface StreamableHttpTransportConfig {
    type: 'streamable-http';
    /** MCP endpoint URL. */
    url: string;
    /** Additional headers attached to MCP requests (may carry Authorization). */
    headers: Record<string, string>;
}
/** Legacy Server-Sent Events transport (SDK marks it deprecated, but many
 * servers still speak SSE only — the bridge keeps supporting it). */
export interface SseTransportConfig {
    type: 'sse';
    /** The SSE stream endpoint URL (the client POSTs messages to its `/messages`). */
    url: string;
    /** Additional headers attached to the SSE GET and message POSTs. */
    headers: Record<string, string>;
}
/** One server's transport configuration. */
export type McpTransportConfig = StdioTransportConfig | StreamableHttpTransportConfig | SseTransportConfig;
/** OAuth browser authorization configuration for one server. */
export interface McpOAuthConfig {
    /** When true, the SDK OAuth flow authorizes this server via the browser. */
    enabled: boolean;
}
/** One stored MCP server entry (the ~/.dsh/dsh-mcp.json store shape). */
export interface McpServerEntry {
    /**
     * Stable, unique namespace used in model-facing tool names
     * (`mcp__<id>__<tool>`). Letters, digits, hyphens, underscores; max 32.
     */
    id: string;
    /** Human-readable display name. */
    name: string;
    /** Global master switch: disabled servers are never connected. */
    enabled: boolean;
    transport: McpTransportConfig;
    /**
     * OAuth browser authorization (HTTP/SSE transports only). When enabled,
     * a 401 Bearer challenge triggers the SDK OAuth flow and the stored
     * tokens are attached as `Authorization: Bearer <token>`. Tokens live in
     * ~/.dsh/dsh-mcp-oauth/<serverId>.json (never in this file).
     */
    oauth?: McpOAuthConfig;
    /** Per-tool-call timeout in milliseconds (default 60000). */
    toolCallTimeoutMs: number;
    createdAt: number;
    updatedAt: number;
}
/** Server create payload (create: id + transport required). */
export interface McpServerPayload {
    id?: string;
    name?: string;
    enabled?: boolean;
    transport?: McpTransportConfig;
    toolCallTimeoutMs?: number;
    /** OAuth authorization configuration (HTTP/SSE transports only). */
    oauth?: McpOAuthConfig;
}
/** Runtime connection state of one server, tracked by the engine. */
export type McpServerStatus = 'connecting' | 'connected' | 'reconnecting' | 'failed' | 'disconnected';
/**
 * Public (secret-free) projection of an entry plus live runtime status, safe
 * for the browser and agent surfaces. Transport secrets (stdio env values,
 * HTTP header values) are never returned; the summary lists their keys.
 */
export interface McpServerSummary {
    id: string;
    name: string;
    enabled: boolean;
    transportType: McpTransportType;
    /** stdio: command + arg count; http: url + header keys (no values). */
    transportDetail: {
        command?: string;
        argCount?: number;
        url?: string;
        headerKeys: string[];
    };
    toolCallTimeoutMs: number;
    /** Runtime status from the engine ('' when no live engine state). */
    status: McpServerStatus | '';
    /** Number of tools the server currently exposes (0 while not connected). */
    toolCount: number;
    /** Raw tool names the server currently exposes (for the tool list popup). */
    toolNames: string[];
    /** Last connection/listing error message (runtime). */
    error?: string;
    /** OAuth authorization state (present once configured on the entry). */
    oauth?: {
        enabled: boolean;
        authorized: boolean;
    };
    createdAt: number;
    updatedAt: number;
}
/** One-shot connection test outcome. */
export interface TestResult {
    ok: boolean;
    /** Number of tools listed when the connection succeeded. */
    toolCount?: number;
    latencyMs?: number;
    error?: string;
}
/** JSON error body used by every route. */
export interface ApiErrorBody {
    error: string;
}
/** OAuth flow states surfaced to the GUI. */
export type OAuthFlowStatus = 'not-configured' | 'unauthorized' | 'authorized' | 'pending' | 'completed' | 'error';
/** One server's OAuth authorization status (route payload). */
export interface OAuthStatusResult {
    serverId: string;
    configured: boolean;
    authorized: boolean;
    status: OAuthFlowStatus;
    error?: string;
}
/** Result of starting an authorization flow. */
export interface OAuthStartResult {
    status: 'authorized' | 'redirected' | 'error';
    /** The authorization URL to open in the browser (status 'redirected'). */
    authorizationUrl?: string;
    error?: string;
}
/** Route paths the client calls (shared literals). */
export declare const MCP_API_BASE: "/api/dsh-mcp";
export declare const MCP_API: {
    readonly servers: string;
    /** Full entry (including transport secrets) — loopback-only detail fetch for the edit dialog. */
    readonly serversDetail: string;
    readonly test: string;
    readonly sessionSelection: string;
    /** Start a browser OAuth authorization flow for one server. */
    readonly oauthStart: string;
    /** Poll one server's OAuth authorization status. */
    readonly oauthStatus: string;
    /** Drop one server's OAuth session (client + tokens). */
    readonly oauthReset: string;
};
