import type { McpApi } from '../api.ts';
/** Dialog state. */
export interface OAuthAuthorizeState {
    serverId: string;
    name: string;
    url: string;
}
/** OAuthAuthorizeDialog props. */
export interface OAuthAuthorizeDialogProps {
    api: McpApi;
    state: OAuthAuthorizeState;
    /** Called when authorization completed successfully. */
    onDone: () => void;
    onClose: () => void;
}
/** The zcode-style authorization dialog. */
export declare function OAuthAuthorizeDialog({ api, state, onDone, onClose }: OAuthAuthorizeDialogProps): import("react").JSX.Element;
