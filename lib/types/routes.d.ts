/**
 * The /api/dsh-mcp route family: server CRUD, connection test, and per-session
 * selection. Every route carries a loopback-only trust fence (plus browser
 * same-origin markers) — these endpoints spawn child processes and make
 * network requests, so LAN-exposed dsh web deployments must not serve them.
 */
import type { WebRoute } from '@deepseek-ai/dsh-host-webserver';
import type { McpEngine } from './engine.ts';
import type { McpServerStore } from './store.ts';
/** Route family dependencies. */
export interface McpRoutesDeps {
    store: McpServerStore;
    engine: McpEngine;
    oauth: import('./oauth.ts').McpOAuthService;
}
/**
 * Build every /api/dsh-mcp route (exact paths).
 * @param deps - store and engine.
 * @returns the route list.
 */
export declare function makeRoutes(deps: McpRoutesDeps): WebRoute[];
