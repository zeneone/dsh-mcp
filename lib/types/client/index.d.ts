/**
 * Browser-half entry for the dsh-mcp plugin — runs inside the dsh web GUI.
 *
 * Mounts two official slot surfaces instead of DOM surgery:
 *  1. `settings.section` ('mcp') — the MCP management page (server list +
 *     per-session selection) in the SETTINGS sidebar navigation.
 *  2. `conversation.session.header.actions` ('mcp-session-selector') — a
 *     per-session MCP server selector in the session bar, so each session can
 *     pick which added MCP servers it connects to (unselected servers are not
 *     used in that session).
 *
 * Failure policy: registration problems are logged, never thrown — an
 * external plugin must not take the GUI down.
 */
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client';
import { type McpKey } from './locales.ts';
declare module '@deepseek-ai/dsh-client-ui-slots' {
    interface LocaleNamespaceMap {
        /** dsh-mcp surface copy. */
        'dsh-mcp': McpKey;
    }
}
/** Required services (fiber inject waiting — the runtime must be up first). */
export declare const inject: string[];
/** Type-only surface (export discipline: no value exports beyond the plugin contract). */
export type { McpSettingsSectionProps } from './panel/McpSettingsSection.tsx';
export type { McpSessionSelectorProps } from './panel/McpSessionSelector.tsx';
export type { McpPanelProps } from './panel/McpPanel.tsx';
export type { ServersTabProps } from './panel/ServersTab.tsx';
export type { ServerFormDialogProps, ServerDialogState } from './panel/ServerFormDialog.tsx';
export type { SessionTabProps } from './panel/SessionTab.tsx';
export type { McpKey } from './locales.ts';
/**
 * Mount the MCP surfaces.
 * @param ctx - client root context (locale + slots services).
 */
export declare function apply(ctx: ClientContext): void;
