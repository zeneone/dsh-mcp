/**
 * Loopback trust fence (generated copy of the dsh-web-ui shared host helper):
 * socket address, Host header, and browser same-origin markers. Every
 * /api/dsh-mcp route runs through this fence — the endpoints start external
 * processes and make network requests, so LAN-exposed dsh web deployments
 * must not serve them.
 */
import type { IncomingMessage } from 'node:http';
/** Request-level trust fence: loopback socket + loopback Host + same-origin markers. */
export declare function isLoopbackRequest(request: IncomingMessage): boolean;
