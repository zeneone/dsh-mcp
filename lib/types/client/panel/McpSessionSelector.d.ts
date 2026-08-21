/**
 * Per-session MCP selector in the session bar (conversation header actions).
 * Shows the MCP servers added in the plugin; the user checks which ones THIS
 * session connects to. Unselected servers are not used in this session (their
 * tools are not registered for this session's agent). Changes apply
 * immediately through the host API.
 */
import { type ReactNode } from 'react';
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots';
import type { McpApi } from '../api.ts';
/** Injected business face: the shared API client. */
export interface McpSessionInjected {
    api: McpApi;
}
/** Props the session header binds. */
export type McpSessionSelectorProps = PropsRuntime<'conversation.session.header.actions'> & McpSessionInjected;
/** The session-bar MCP selector. */
export declare function McpSessionSelector(props: McpSessionSelectorProps): ReactNode;
