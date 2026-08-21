import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots';
import type { SessionListState } from '@deepseek-ai/dsh-client-runtime/client';
import type { McpApi } from '../api.ts';
/** The panel's tab identifiers. */
export type McpTab = 'servers' | 'session';
/** Panel shell props. */
export interface McpPanelProps {
    api: McpApi;
    /** The session-list selector hook (framework standard kit). */
    useSessions: SnapshotSelectorHook<SessionListState>;
}
/** The tabbed MCP panel. */
export declare function McpPanel({ api, useSessions }: McpPanelProps): import("react").JSX.Element;
