/**
 * Per-server connection supervisor: owns the MCP client/transport generation
 * for one configured server, keeps the tool catalog in sync (including
 * `notifications/tools/list_changed` re-syncs), and restarts the server with
 * bounded exponential backoff when the connection drops.
 *
 * One outage shares one attempt budget (maxAttempts consecutive failed
 * attempts, delays doubling from initialDelayMs up to maxDelayMs). A
 * connection that stays up past the stability window closes the outage, so a
 * crash-looping server still exhausts the cap instead of restarting forever.
 * Exhaustion marks the server `failed` and stops; the only way back is an
 * explicit start (server toggle / edit / test).
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { OAuthClientProvider } from '@modelcontextprotocol/sdk/client/auth.js';
import type { McpServerEntry, McpServerStatus } from '../protocol.ts';
import { type McpToolCatalogEntry } from './bridge.ts';
/** Defaults shared with the engine. */
export declare const RECONNECT_DEFAULTS: Readonly<{
    enabled: true;
    initialDelayMs: 500;
    maxDelayMs: 30000;
    maxAttempts: 10;
}>;
/** A minimal logger interface (the plugin passes ctx.logger). */
export interface ConnectionLogger {
    warn(message: string): void;
    error(message: string): void;
    info?(message: string): void;
}
/** Options for one ServerConnection. */
export interface ServerConnectionOptions {
    toolCallTimeoutMs: number;
    /** Called whenever status or error changes. */
    onStatusChange?: (status: McpServerStatus, error?: string) => void;
    /** Called after the tool catalog is (re)built — the engine re-registers tools. */
    onCatalogChange?: (catalog: ReadonlyMap<string, McpToolCatalogEntry>) => void;
    logger?: ConnectionLogger;
    /** Reconnect policy overrides (tests). */
    reconnect?: Partial<typeof RECONNECT_DEFAULTS>;
    /**
     * Builds the OAuth provider for the CURRENT entry (undefined when OAuth is
     * not configured). Called on every transport creation so a reconfigure
     * picks up the updated entry immediately.
     */
    authProviderFactory?: () => OAuthClientProvider | undefined;
}
/** Scrub the ambient env for a spawned MCP server process. */
export declare function buildChildEnv(extra: Record<string, string>): Record<string, string>;
/**
 * Build the MCP transport for one server entry. When an OAuth provider is
 * supplied (and the transport supports it), a 401 Bearer challenge triggers
 * the SDK's OAuth flow instead of failing the connection.
 */
export declare function createTransport(entry: McpServerEntry, authProvider?: OAuthClientProvider): import('@modelcontextprotocol/sdk/shared/transport.js').Transport;
/**
 * The connection supervisor for one server. Not disposable by itself — the
 * engine owns lifecycle (start/dispose); test() runs its own one-shot
 * generation.
 */
export declare class ServerConnection {
    readonly serverId: string;
    private entry;
    private toolCallTimeoutMs;
    private readonly onStatusChange;
    private readonly onCatalogChange;
    private readonly logger;
    private readonly reconnect;
    private readonly authProviderFactory;
    private authProvider;
    private status;
    private error;
    private catalog;
    /** The current generation's client; undefined during backoff and after final failure. */
    private client;
    private disposed;
    private reconnectTimer;
    private failedAttempts;
    private connectedAt;
    private generationId;
    /** Serializes catalog builds so two re-syncs never interleave. */
    private syncChain;
    constructor(entry: McpServerEntry, opts: ServerConnectionOptions);
    getStatus(): McpServerStatus;
    getError(): string | undefined;
    getCatalog(): ReadonlyMap<string, McpToolCatalogEntry>;
    getToolCount(): number;
    /** The live client, or undefined while not connected. */
    getClient(): Client | undefined;
    /** The entry snapshot this connection was started from. */
    getEntry(): McpServerEntry;
    /** Replace the underlying entry (edit) and restart from the new config. */
    reconfigure(entry: McpServerEntry): Promise<void>;
    /** Start connecting (idempotent; an active/reconnecting connection is left alone). */
    start(): void;
    /** One-shot probe: connect, list tools, close. Never leaves a live connection. */
    test(): Promise<{
        ok: boolean;
        toolCount?: number;
        latencyMs?: number;
        error?: string;
    }>;
    /** Close the connection and cancel any pending reconnect. */
    dispose(): Promise<void>;
    private label;
    private setStatus;
    private connectGeneration;
    private scheduleReconnect;
    /** Serialize catalog fetches and fire onCatalogChange after each success. */
    private enqueueCatalogSync;
    private disposeGeneration;
}
