/**
 * MCP server config store: one JSON file (`~/.dsh/dsh-mcp.json`) holding
 * every MCP server entry plus the per-session connection selections, written
 * atomically (tmp + rename). Transport secrets (stdio env values, HTTP header
 * values such as Authorization) live in this user-owned file in plaintext —
 * the same trust model as dsh-ssh's password store; document it, never log
 * it, and never return it to the browser or the model.
 */
import type { McpServerEntry, McpServerPayload } from './protocol.ts';
/** Store file location: <home>/.dsh/dsh-mcp.json. */
export declare function storePath(): string;
/** Validate a server id for creation/renaming. */
export declare function validateServerId(id: string): string | undefined;
/** Default per-tool-call timeout (ms). */
export declare const DEFAULT_TOOL_CALL_TIMEOUT_MS = 60000;
/** Validate a transport config; returns a message or undefined. */
export declare function validateTransport(transport: unknown): string | undefined;
/** Validate an OAuth config; returns a message or undefined. */
export declare function validateOAuth(value: unknown): string | undefined;
/**
 * The MCP server store. Pure file I/O — no cordis dependency, unit-testable.
 */
export declare class McpServerStore {
    /** The JSON file path. */
    readonly path: string;
    /**
     * @param path - store file path (defaults to the standard location).
     */
    constructor(path?: string);
    /** Load all entries (empty store when the file is absent). */
    list(): McpServerEntry[];
    /** Find one entry by id. */
    find(id: string): McpServerEntry | undefined;
    /** Create one entry. Throws on id collision or invalid payload. */
    create(payload: McpServerPayload): McpServerEntry;
    /**
     * Update the fields present in `patch`; unknown ids throw.
     *
     * IMPORTANT: builds a FRESH entry object and REPLACES the stored one. The
     * live ServerConnections hold the previous entry object by reference — an
     * in-place mutation would silently update those references, making the
     * engine's sameTransport() comparison see "unchanged" and never reconfigure
     * (the original "edit does not update" bug).
     */
    update(id: string, patch: McpServerPayload): McpServerEntry;
    /** Remove one entry and drop it from every session selection. */
    delete(id: string): void;
    /**
     * The server ids selected for one session, or undefined when the session
     * follows the default (all enabled servers). A stored empty array is the
     * explicit "connect no servers" choice.
     */
    getSelection(sessionId: string): string[] | undefined;
    /**
     * Set the server ids for one session. Unknown ids are dropped (a server may
     * have been deleted); an empty array means "connect no MCP servers".
     */
    setSelection(sessionId: string, serverIds: string[]): void;
    /** Clear a session's selection; the session falls back to all enabled servers. */
    clearSelection(sessionId: string): void;
    private cache;
    private load;
    private save;
}
