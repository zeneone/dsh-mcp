/**
 * Session tab: choose which MCP servers the CURRENT session connects to.
 * The current session id rides the framework useSessions hook (re-renders on
 * selection change); the panel reads the host's stored selection and writes
 * changes through the API immediately.
 */
import { useCallback, useEffect, useState } from 'react'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots'
// Pulls the GlobalStandardProps merge (useSessions).
import type {} from '@deepseek-ai/dsh-client-runtime/client'
import type { SessionListState } from '@deepseek-ai/dsh-client-runtime/client'
import type { McpApi } from '../api.ts'
import type { McpServerSummary } from '../../protocol.ts'
import { errorMessage, tt } from './helpers.ts'
import css from './panel.module.css'

/** SessionTab props. */
export interface SessionTabProps {
  api: McpApi
  useSessions: SnapshotSelectorHook<SessionListState>
}

/** Per-session selection state loaded from the host. */
interface SelectionState {
  /** null = no stored selection (default: all enabled). */
  stored: string[] | null
  effective: string[]
}

/** The session connection tab. */
export function SessionTab({ api, useSessions }: SessionTabProps) {
  const list = useSessions(state => state)
  const sessionId = useSessions(state => state.current)
  const [servers, setServers] = useState<McpServerSummary[] | null>(null)
  const [selection, setSelection] = useState<SelectionState | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async (session: string | undefined): Promise<void> => {
    if (session === undefined) {
      setServers(null)
      setSelection(null)
      return
    }
    try {
      const [serverList, stored] = await Promise.all([
        api.listServers(),
        api.getSessionSelection(session),
      ])
      setServers(serverList)
      setSelection({ stored: stored.serverIds, effective: stored.serverIds ?? stored.defaultServerIds })
      setError(null)
    } catch (cause) {
      setError(errorMessage(cause))
    }
  }, [api])

  useEffect(() => {
    void load(sessionId)
  }, [sessionId, load])

  const save = async (ids: string[]): Promise<void> => {
    if (sessionId === undefined) return
    setSaving(true)
    try {
      await api.setSessionSelection(sessionId, ids)
      setSelection({ stored: ids, effective: ids })
      setNotice(tt('session.saved', { count: ids.length }))
    } catch (cause) {
      setError(tt('session.saveFailed', { error: errorMessage(cause) }))
    } finally {
      setSaving(false)
    }
  }

  // Apply immediately on every toggle (no save button): the header selector
  // behaves the same way, and an unselected server is not used in this session.
  const toggleServer = async (id: string): Promise<void> => {
    if (sessionId === undefined) return
    const next = (selection?.effective ?? []).includes(id)
      ? (selection?.effective ?? []).filter(candidate => candidate !== id)
      : [...(selection?.effective ?? []), id]
    setSelection(prev => (prev === null ? prev : { stored: prev.stored, effective: next }))
    await save(next)
  }

  const effectiveIds = selection?.effective ?? []
  const custom = selection !== null && selection.stored !== null
  const enabledServers = servers?.filter(server => server.enabled) ?? []
  const rows = servers === null
    ? []
    : enabledServers.length === servers.length
      ? servers
      : [...enabledServers, ...servers.filter(server => !server.enabled && effectiveIds.includes(server.id))]

  return (
    <div className={css.fillBody}>
      <div className={css.cellMuted}><span className={css.mono}>{tt('session.current', { id: sessionId ?? '(none)' })}</span></div>
      <div className={css.sessionHint}>{tt('session.hint')}</div>

      {error !== null && <div className={css.error}>{error}</div>}
      {notice !== null && <div className={css.notice}>{notice}</div>}

      {servers === null ? (
        <div className={css.empty}>{tt('common.loading')}</div>
      ) : rows.length === 0 ? (
        <div className={css.empty}>{tt('session.empty')}</div>
      ) : (
        <div className={css.sessionList}>
          {rows.map(server => {
            const checked = effectiveIds.includes(server.id)
            const disabled = !server.enabled
            return (
              <label key={server.id} className={css.sessionRow} style={disabled ? { opacity: 0.55 } : undefined}>
                <input
                  type="checkbox"
                  className={css.checkbox}
                  checked={checked}
                  disabled={disabled || saving}
                  onChange={() => { void toggleServer(server.id) }}
                />
                <span className={css.sessionRowInfo}>
                  <span className={css.sessionRowName}>{server.name}</span>
                  <span className={css.sessionRowMeta}>{server.id} · {server.transportType} · {server.toolCount} 个工具</span>
                </span>
              </label>
            )
          })}
        </div>
      )}

      <div className={css.sessionFooter}>
        <span className={css.modeBadge} data-custom={custom ? '' : undefined}>
          {custom ? tt('session.custom') : tt('session.default')}
        </span>
        <button type="button" className={css.ghostButton} disabled={saving || servers === null} onClick={() => { void save(enabledServers.map(server => server.id)) }}>
          {tt('session.all')}
        </button>
        <button type="button" className={css.ghostButton} disabled={saving || servers === null} onClick={() => { void save([]) }}>
          {tt('session.none')}
        </button>
        {saving && <span className={css.spinner} aria-hidden="true" />}
      </div>
    </div>
  )
}
