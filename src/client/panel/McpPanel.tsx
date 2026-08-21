/**
 * The MCP management panel body: a two-tab bar (servers / session) and the
 * active tab's content. Rendered inside the settings 'mcp' section — the
 * settings shell owns the page chrome, navigation, and close.
 */
import { useState } from 'react'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionListState } from '@deepseek-ai/dsh-client-runtime/client'
import type { McpApi } from '../api.ts'
import { tt } from './helpers.ts'
import { ServersTab } from './ServersTab.tsx'
import { SessionTab } from './SessionTab.tsx'
import css from './panel.module.css'

/** The panel's tab identifiers. */
export type McpTab = 'servers' | 'session'

/** Panel shell props. */
export interface McpPanelProps {
  api: McpApi
  /** The session-list selector hook (framework standard kit). */
  useSessions: SnapshotSelectorHook<SessionListState>
}

/** The tab bar definition (labels resolved at render time). */
const TABS: ReadonlyArray<{ id: McpTab; label: () => string }> = [
  { id: 'servers', label: () => tt('tab.servers') },
  { id: 'session', label: () => tt('tab.session') },
]

/** The tabbed MCP panel. */
export function McpPanel({ api, useSessions }: McpPanelProps) {
  const [activeTab, setActiveTab] = useState<McpTab>('servers')

  return (
    <div className={css.panel}>
      <div className={css.tabBar} role="tablist">
        {TABS.map(tab => (
          <button key={tab.id} type="button" role="tab" aria-selected={activeTab === tab.id} data-active={activeTab === tab.id ? '' : undefined} className={css.tab} onClick={() => { setActiveTab(tab.id) }}>
            {tab.label()}
          </button>
        ))}
      </div>
      <div className={css.panelContent}>
        {activeTab === 'servers' && <ServersTab api={api} />}
        {activeTab === 'session' && <SessionTab api={api} useSessions={useSessions} />}
      </div>
    </div>
  )
}
