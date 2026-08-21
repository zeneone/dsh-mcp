/**
 * The MCP settings page: rendered inside the settings sidebar navigation as
 * the 'mcp' section. Hosts the same server-management + per-session selection
 * panel the plugin owns; the settings shell provides navigation, visibility,
 * and close.
 */
import type { ReactNode } from 'react';
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots';
import type { McpApi } from '../api.ts';
/** Injected business face: the shared API client. */
export interface McpSettingsInjected {
    api: McpApi;
}
/** Props the settings shell binds. */
export type McpSettingsSectionProps = PropsRuntime<'settings.section'> & McpSettingsInjected;
/** The MCP settings page body. */
export declare function McpSettingsSection(props: McpSettingsSectionProps): ReactNode;
