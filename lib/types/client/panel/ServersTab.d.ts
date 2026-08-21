import type { McpApi } from '../api.ts';
/** Servers tab props. */
export interface ServersTabProps {
    api: McpApi;
}
/** The servers table plus its toolbar and dialogs. */
export declare function ServersTab({ api }: ServersTabProps): import("react").JSX.Element;
