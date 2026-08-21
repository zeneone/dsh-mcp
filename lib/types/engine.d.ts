/**
 * The MCP engine facade: reconciles the server store against live
 * connections, and registers each session's selected servers' tools SCOPED to
 * that session's agent (via `agent.ctx.tools.register`), so different
 * sessions see different MCP tool sets.
 *
 * Connection model: one shared ServerConnection per server id (independent of
 * how many sessions use it); only the tool registrations are per-agent.
 * A server with no live session attached is still connected when enabled —
 * the connection is started on first use and kept warm, matching the
 * "enabled servers are available" mental model; sessions pick the subset.
 */
/**
 * Structural agent face the engine needs — deliberately NOT the dsh-agent
 * Agent type: importing '@deepseek-ai/dsh-agent' (or the dsh-session ROOT
 * entry) pulls the host-side ctx.sessions: SessionStore augmentation into the
 * same typecheck program as the client runtime's ctx.sessions: ISessions,
 * a TS2717 conflict that skipLibCheck silences by dropping every other
 * augmentation (settings.section slots, useSessions, ...). The engine only
 * touches agent.id and agent.ctx.tools.register, so a structural type keeps
 * the host program free of the collision.
 */
export interface AgentLike {
    id: string;
    ctx: {
        tools: {
            register(definition: unknown): () => void;
        };
    };
}
/** The host context the engine needs (webServer/tools are registered by the
 * plugin entry; the engine reads agents + logger only). 'agents' is optional
 * by contract: when the plugin did not inject it, agent lookups degrade to
 * undefined instead of throwing inside connection/route paths. */
export interface EngineContext {
    agents?: {
        get(id: string): AgentLike | undefined;
    };
    logger: {
        warn(message: string): void;
        error(message: string): void;
        info?(message: string): void;
    };
}
import type { McpServerSummary, TestResult } from './protocol.ts';
import type { McpServerStore } from './store.ts';
import type { McpOAuthService } from './oauth.ts';
/** The engine. Owns connections and per-session registrations. */
export declare class McpEngine {
    readonly store: McpServerStore;
    private readonly ctx;
    private readonly connections;
    /** sessionId -> serverId -> tool registration disposers. */
    private readonly registrations;
    private disposed;
    /**
     * @param store - the server config store.
     * @param ctx - host context carrying agents/logger.
     */
    private readonly oauth;
    constructor(store: McpServerStore, ctx: EngineContext, oauth?: McpOAuthService);
    /**
     * Reconcile the store against live connections: start newly enabled
     * servers, reconfigure changed transports, dispose disabled/deleted ones.
     */
    resync(): void;
    /**
     * Restart one server's connection (authorization just completed): tear
     * down the old generation (which may have given up reconnecting while
     * unauthenticated) and start a fresh one with the now-valid token.
     */
    restartServer(serverId: string): void;
    /** Summary projection of every configured server (status from the engine). */
    listSummaries(): McpServerSummary[];
    /** One-shot connection probe for one server (no lasting connection). */
    test(id: string): Promise<TestResult>;
    /**
     * Attach a live agent: register the tools of every server selected for its
     * session, scoped to the agent. The selection defaults to all enabled
     * servers when the session has no stored selection.
     */
    attachAgent(agent: AgentLike): void;
    /** Detach a live agent: dispose every scoped registration. */
    detachAgent(agent: AgentLike): void;
    /** Re-judge one session's registrations (selection changed or server set changed). */
    resyncSession(sessionId: string): void;
    /** Re-judge every live session (server enabled/disabled/created/deleted). */
    resyncAllSessions(): void;
    /** Persist a session selection and re-register that session's tools. */
    setSessionSelection(sessionId: string, serverIds: string[]): void;
    /** Clear a session selection (falls back to all enabled servers). */
    clearSessionSelection(sessionId: string): void;
    /** The server ids a session currently connects (stored selection or default). */
    sessionServerIds(sessionId: string): string[];
    /** Start a connection for one entry and wire its callbacks. */
    private startConnection;
    /** The wanted server ids for one session (selection or all enabled). */
    private wantedServers;
    /** Register (or re-register) one server's tools scoped to one session's agent. */
    private registerServerForSession;
    /** Resolve a session id to its live agent (undefined when agents is not
     * injected or the session has no live agent). Never throws. */
    private agentOf;
    /** Close every connection and drop every registration. */
    dispose(): void;
}
