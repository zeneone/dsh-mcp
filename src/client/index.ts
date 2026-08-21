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
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
// Type-only: pulls the LocaleNamespaceMap + SlotMap merge tables.
import type {} from '@deepseek-ai/dsh-client-ui-slots'
// Named type imports load the slot-contract module augmentations
// (settings.section / conversation.session.header.actions) into the program.
import type { SettingsSectionOwnerProps } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { ConvViewOwnerProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { McpApi } from './api.ts'
import { en, zh, type McpKey } from './locales.ts'
import { McpSettingsSection } from './panel/McpSettingsSection.tsx'
import { McpSessionSelector } from './panel/McpSessionSelector.tsx'

/** Locale namespace this plugin owns. */
const NS = 'dsh-mcp'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** dsh-mcp surface copy. */
    'dsh-mcp': McpKey
  }
}

/** Required services (fiber inject waiting — the runtime must be up first). */
export const inject = ['slots', 'locale']

/** Type-only surface (export discipline: no value exports beyond the plugin contract). */
export type { McpSettingsSectionProps } from './panel/McpSettingsSection.tsx'
export type { McpSessionSelectorProps } from './panel/McpSessionSelector.tsx'
export type { McpPanelProps } from './panel/McpPanel.tsx'
export type { ServersTabProps } from './panel/ServersTab.tsx'
export type { ServerFormDialogProps, ServerDialogState } from './panel/ServerFormDialog.tsx'
export type { SessionTabProps } from './panel/SessionTab.tsx'
export type { McpKey } from './locales.ts'

/**
 * Mount the MCP surfaces.
 * @param ctx - client root context (locale + slots services).
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-mcp: dictionaries')

  const api = new McpApi()

  // The MCP management page in the settings sidebar.
  ctx.slots.inject('settings.section', () =>
    ctx.slots.register({
      name: 'settings.section',
      id: 'mcp',
      order: 120,
      label: () => ctx.locale.bind(NS)('entry.label'),
      locale: NS,
      inject: () => ({ api }),
    }, McpSettingsSection))

  // The per-session MCP selector in the session bar.
  ctx.slots.inject('conversation.session.header.actions', () =>
    ctx.slots.register({
      name: 'conversation.session.header.actions',
      id: 'mcp-session-selector',
      order: 60,
      locale: NS,
      inject: () => ({ api }),
    }, McpSessionSelector))
}
