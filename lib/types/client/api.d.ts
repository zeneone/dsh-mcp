/**
 * Browser-side API client for the /api/dsh-mcp route family. The only data
 * access path the panel components use — plain fetch, same origin.
 */
import { type McpServerEntry, type McpServerPayload, type McpServerSummary, type OAuthStartResult, type OAuthStatusResult, type TestResult } from '../protocol.ts';
/** Error carrying the route's JSON error message. */
export declare class McpApiError extends Error {
    constructor(message: string);
}
/** The browser half's only data entry point. */
export declare class McpApi {
    listServers(): Promise<McpServerSummary[]>;
    createServer(payload: McpServerPayload): Promise<McpServerSummary>;
    updateServer(id: string, patch: McpServerPayload): Promise<McpServerSummary>;
    deleteServer(id: string): Promise<void>;
    /**
     * Fetch one server's FULL stored entry (transport secrets included) for the
     * edit dialog prefill and the JSON view. Loopback-only route.
     */
    getServerDetail(id: string): Promise<McpServerEntry>;
    testServer(id: string): Promise<TestResult>;
    /** Start a browser OAuth authorization flow for one server. */
    startOAuth(serverId: string): Promise<OAuthStartResult>;
    /** Poll one server's OAuth authorization status. */
    oauthStatus(serverId: string): Promise<OAuthStatusResult>;
    /** Drop one server's OAuth session (client + tokens). */
    resetOAuth(serverId: string): Promise<void>;
    getSessionSelection(session: string): Promise<{
        serverIds: string[] | null;
        defaultServerIds: string[];
    }>;
    setSessionSelection(session: string, serverIds: string[]): Promise<{
        serverIds: string[];
    }>;
    clearSessionSelection(session: string): Promise<{
        serverIds: string[];
    }>;
}
