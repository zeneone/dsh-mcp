import type { McpApi } from '../api.ts';
import type { McpServerSummary } from '../../protocol.ts';
/** Dialog invocation state. */
export type ServerDialogState = {
    mode: 'create';
} | {
    mode: 'edit';
    server: McpServerSummary;
};
/** ServerFormDialog props. */
export interface ServerFormDialogProps {
    api: McpApi;
    state: ServerDialogState;
    onClose: () => void;
    onSaved: () => void;
    onError: (message: string) => void;
}
/** The add/edit dialog. */
export declare function ServerFormDialog({ api, state, onClose, onSaved, onError }: ServerFormDialogProps): import("react").JSX.Element;
