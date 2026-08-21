/**
 * MCP OAuth browser authorization (RFC 9728 protected-resource discovery,
 * RFC 8414 authorization-server metadata, RFC 7591 dynamic client
 * registration, RFC 7636 PKCE). Bridges the SDK's OAuthClientProvider
 * contract into this plugin:
 *
 * - A streamable-http / sse transport that answers 401 with a
 *   `WWW-Authenticate: Bearer` challenge makes the SDK transport call
 *   auth(provider) automatically; with a stored token the request is
 *   retried with `Authorization: Bearer <access_token>`.
 * - When the provider holds no usable token, the SDK builds the
 *   authorization URL and calls provider.redirectToAuthorization() - this
 *   implementation opens the system browser.
 * - The user authorizes in the browser, which redirects to a local
 *   loopback callback server (the provider's redirect_uri). The callback
 *   captures the code and exchanges it for tokens via
 *   auth(provider, { authorizationCode }).
 * - Tokens persist per server under ~/.dsh/dsh-mcp-oauth/<serverId>.json
 *   (0600, same trust model as dsh-mcp.json: plaintext on the user's own
 *   machine - refresh tokens ARE stored here).
 */
import { type OAuthClientProvider, type OAuthDiscoveryState } from '@modelcontextprotocol/sdk/client/auth.js';
import type { OAuthClientInformationMixed, OAuthClientMetadata, OAuthTokens } from '@modelcontextprotocol/sdk/shared/auth.js';
import type { McpServerEntry, OAuthStartResult, OAuthStatusResult } from './protocol.ts';
import type { McpServerStore } from './store.ts';
/** Minimal logger face (the plugin passes ctx.logger). */
export interface OAuthLogger {
    warn(message: string): void;
    error(message: string): void;
    info?(message: string): void;
}
/** Per-server OAuth session file shape (~/.dsh/dsh-mcp-oauth/<serverId>.json). */
export interface OAuthSessionFile {
    /** Client registered with the authorization server (RFC 7591). */
    clientInformation?: OAuthClientInformationMixed;
    /** Access/refresh tokens (the authorization session). */
    tokens?: OAuthTokens;
    /** PKCE code verifier for the in-flight authorization. */
    codeVerifier?: string;
    /** Cached RFC 9728/8414 discovery state (avoids re-discovery). */
    discoveryState?: OAuthDiscoveryState;
    /** The most recent authorization flow's bookkeeping. */
    pendingAuth?: {
        serverUrl: string;
        /** RFC 9728 protected-resource metadata URL (probed), kept for the code exchange. */
        resourceMetadataUrl?: string;
        /**
         * PKCE verifier snapshot captured when the authorization URL was built.
         * The code exchange MUST use this snapshot: stale connections' in-flight
         * auth() calls (not cancellable through the SDK transport close) overwrite
         * tokenStore.codeVerifier, which would break the verifier/challenge match.
         */
        verifier?: string;
        startedAt: number;
        status: 'pending' | 'completed' | 'error';
        error?: string;
        completedAt?: number;
    };
}
/**
 * Preferred loopback port for the shared callback server. A STABLE port
 * keeps the registered client's redirect_uris valid across dsh restarts
 * (a random port would change on every restart, and the authorization
 * server rejects the new redirect_uri against the old registration — the
 * "invalid redirect_uri" failure). Falls back to an OS-assigned port when
 * taken.
 */
export declare const OAUTH_CALLBACK_PORT = 3085;
/** Default OAuth session directory: <home>/.dsh/dsh-mcp-oauth. */
export declare function oauthStoreDir(): string;
/**
 * Per-server OAuth persistence. One JSON file per server, written
 * atomically (tmp + rename) with 0600 permissions. Tokens, client secrets
 * and PKCE verifiers are sensitive but intentionally plaintext - the same
 * trust model the plugin already applies to ~/.dsh/dsh-mcp.json.
 */
export declare class OAuthTokenStore {
    readonly dir: string;
    constructor(dir?: string);
    pathFor(serverId: string): string;
    /** Load one server's session file (empty object when absent/corrupt). */
    load(serverId: string): OAuthSessionFile;
    /** Persist one server's session file atomically. */
    save(serverId: string, file: OAuthSessionFile): void;
    /** Whether a usable access token exists for a server. */
    hasTokens(serverId: string): boolean;
    /** Drop a server's whole OAuth session (client + tokens + verifier). */
    clear(serverId: string): void;
}
/**
 * Single loopback callback server shared by every server's authorization
 * flow. Listening on 127.0.0.1 with an OS-assigned port keeps the
 * redirect_uri stable across flows (dynamic client registration requires
 * the exact redirect_uri to stay constant). The `state` parameter carries
 * the server id so one listener can route callbacks to their flow.
 */
export declare class OAuthCallbackServer {
    private readonly preferredPort;
    private server;
    private port;
    /** serverId -> latest browser callback captured. */
    private readonly callbacks;
    /**
     * @param preferredPort - loopback port tried first (defaults to
     * OAUTH_CALLBACK_PORT); falls back to an OS-assigned port when taken.
     */
    constructor(preferredPort?: number);
    /** The loopback redirect URL (undefined before the listener is up). */
    get redirectUrl(): string | undefined;
    /** Start the listener once and return the redirect URL. */
    ensureStarted(): Promise<string>;
    /** Try listening on one port; resolves the bound port or undefined on failure. */
    private tryListen;
    /** The captured callback for one server, without consuming it. */
    peek(serverId: string): {
        code?: string;
        error?: string;
        ts: number;
    } | undefined;
    /**
     * Wait for the browser callback of one server. Resolves with the code
     * (or the error the provider sent back); rejects on timeout.
     */
    waitForCallback(serverId: string, timeoutMs?: number): Promise<{
        code: string;
    } | {
        error: string;
    }>;
    close(): Promise<void>;
    private handle;
}
/** Open a URL in the system default browser (fire and forget). */
export declare function openBrowser(url: string): void;
/**
 * Probe the RFC 9728 protected-resource metadata URL for one server.
 *
 * The SDK's own discovery probes the well-known path APPENDED to the server
 * path, then falls back to the origin root. Some gateways (Supabase Edge
 * Functions) only serve the well-known doc PREPENDED to the resource path
 * (`/functions/v1/mcp/.well-known/oauth-protected-resource`), which the SDK
 * never finds without a 401 challenge. So we probe in order:
 *  1. a real 401 challenge (initialize without a token) - the authoritative
 *     WWW-Authenticate resource_metadata the transport would have extracted,
 *  2. the prepended well-known path,
 *  3. the origin-root well-known path.
 */
export declare function probeResourceMetadataUrl(serverUrl: string, fetchFn?: typeof fetch, timeoutMs?: number): Promise<URL | undefined>;
/**
 * OAuthClientProvider implementation backed by OAuthTokenStore. Stateless
 * across constructions (every access reads/writes the store), so a fresh
 * provider can be built per connection attempt without losing state.
 */
export declare class McpOAuthProvider implements OAuthClientProvider {
    readonly serverId: string;
    private readonly store;
    private readonly callbacks;
    /** Captures the authorization URL instead of auto-opening a browser. */
    private readonly onAuthorizationUrl;
    /** Captures the PKCE verifier for the authorization URL (snapshot for exchange). */
    private readonly onCodeVerifier;
    constructor(serverId: string, store: OAuthTokenStore, callbacks: OAuthCallbackServer, onAuthorizationUrl?: (url: string) => void, onCodeVerifier?: (verifier: string) => void);
    get redirectUrl(): string | URL | undefined;
    get clientMetadata(): OAuthClientMetadata;
    /** state = "<serverId>:<uuid>" so the shared callback listener can route. */
    state(): string;
    clientInformation(): Promise<OAuthClientInformationMixed | undefined>;
    saveClientInformation(clientInformation: OAuthClientInformationMixed): Promise<void>;
    tokens(): Promise<OAuthTokens | undefined>;
    saveTokens(tokens: OAuthTokens): Promise<void>;
    redirectToAuthorization(authorizationUrl: URL): void | Promise<void>;
    saveCodeVerifier(codeVerifier: string): Promise<void>;
    codeVerifier(): Promise<string>;
    saveDiscoveryState(state: OAuthDiscoveryState): Promise<void>;
    discoveryState(): Promise<OAuthDiscoveryState | undefined>;
    invalidateCredentials(scope: 'all' | 'client' | 'tokens' | 'verifier' | 'discovery'): Promise<void>;
}
export interface McpOAuthServiceDeps {
    store: McpServerStore;
    tokenStore: OAuthTokenStore;
    callbacks: OAuthCallbackServer;
    logger?: OAuthLogger;
}
/**
 * OAuth orchestration for the plugin: starts authorization flows (which
 * open the browser and exchange the returned code in the background),
 * reports status, resets sessions, and hands out providers for transports.
 */
export declare class McpOAuthService {
    /**
     * Invoked after an authorization flow completes (tokens persisted). The
     * engine uses it to restart the server connection so the fresh token
     * takes effect immediately.
     */
    onAuthorized?: (serverId: string) => void;
    private readonly store;
    private readonly tokenStore;
    private readonly callbacks;
    private readonly logger;
    /** serverId -> authorization URL captured from the last flow (for the GUI panel). */
    private readonly pendingUrls;
    /** serverId -> in-flight background completion promise. */
    private readonly flows;
    constructor(deps: McpOAuthServiceDeps);
    /** Provider for one entry, or undefined when OAuth is off / not applicable. */
    providerFor(entry: McpServerEntry): McpOAuthProvider | undefined;
    /** Whether a server holds a usable access token. */
    authorized(serverId: string): boolean;
    /**
     * Start (or resume) the authorization flow for one server. Opens the
     * system browser when user interaction is required; the code exchange
     * continues in the background and status() reports the outcome.
     */
    start(serverId: string): Promise<OAuthStartResult>;
    /** Current authorization status of one server (for the GUI badge). */
    status(serverId: string): Promise<OAuthStatusResult>;
    /** Drop one server's OAuth session (client + tokens + pending flow). */
    reset(serverId: string): Promise<void>;
    dispose(): Promise<void>;
    private completeAfterCallback;
    private mark;
}
