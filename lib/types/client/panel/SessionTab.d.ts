import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots';
import type { SessionListState } from '@deepseek-ai/dsh-client-runtime/client';
import type { McpApi } from '../api.ts';
/** SessionTab props. */
export interface SessionTabProps {
    api: McpApi;
    useSessions: SnapshotSelectorHook<SessionListState>;
}
/** The session connection tab. */
export declare function SessionTab({ api, useSessions }: SessionTabProps): import("react").JSX.Element;
