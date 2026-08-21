/**
 * Per-session MCP selector in the session bar (conversation header actions).
 * Shows the MCP servers added in the plugin; the user checks which ones THIS
 * session connects to. Unselected servers are not used in this session (their
 * tools are not registered for this session's agent). Changes apply
 * immediately through the host API.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
// Named imports load the SessionStandardProps merge (sessionId) and the
// header-actions slot contract.
import type { SessionId } from '@deepseek-ai/dsh-client-runtime/client'
import type { ConvViewOwnerProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { McpApi } from '../api.ts'
import type { McpServerSummary } from '../../protocol.ts'
import { errorMessage, tt } from './helpers.ts'
import css from './panel.module.css'

/** Injected business face: the shared API client. */
export interface McpSessionInjected {
  api: McpApi
}

/** Props the session header binds. */
export type McpSessionSelectorProps =
  PropsRuntime<'conversation.session.header.actions'>
  & McpSessionInjected

/** The session-bar MCP selector. */
export function McpSessionSelector(props: McpSessionSelectorProps): ReactNode {
  const { sessionId, api } = props
  const [open, setOpen] = useState(false)
  const [servers, setServers] = useState<McpServerSummary[] | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** Popover horizontal alignment: 'left' = left edge under the button (expand right), 'right' = right edge under the button (expand left). */
  const [popAlign, setPopAlign] = useState<'left' | 'right'>('left')
  const rootRef = useRef<HTMLDivElement | null>(null)

  const load = useCallback(async (): Promise<void> => {
    if (sessionId === undefined) return
    try {
      const [serverList, stored] = await Promise.all([
        api.listServers(),
        api.getSessionSelection(sessionId),
      ])
      setServers(serverList)
      setSelected(stored.serverIds ?? stored.defaultServerIds)
      setError(null)
    } catch (cause) {
      setError(errorMessage(cause))
    }
  }, [api, sessionId])

  useEffect(() => { void load() }, [load])

  // 自适应 popover 方向：按钮靠近窗口左缘（短会话名使 header 内容整体靠左）时
  // 向右展开，右侧空间不足时向左展开——保证面板永远完整可见、不被裁剪。
  useEffect(() => {
    if (!open) return
    const measure = (): void => {
      const button = rootRef.current?.querySelector('button')
      if (button === null || button === undefined) return
      const rect = button.getBoundingClientRect()
      const viewport = window.innerWidth
      const POPOVER_WIDTH = 320
      const spaceRight = viewport - rect.left
      const spaceLeft = rect.right
      // 右侧空间充足（或比左侧更充足）→ 左对齐向右展开；否则右对齐向左展开。
      setPopAlign(spaceRight >= POPOVER_WIDTH || spaceRight >= spaceLeft ? 'left' : 'right')
    }
    measure()
    window.addEventListener('resize', measure)
    return () => { window.removeEventListener('resize', measure) }
  }, [open])

  // Close when clicking outside the popover.
  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent): void => {
      if (rootRef.current !== null && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => { document.removeEventListener('mousedown', onDown) }
  }, [open])

  const apply = async (ids: string[]): Promise<void> => {
    if (sessionId === undefined) return
    setSelected(ids)
    setLoading(true)
    try {
      await api.setSessionSelection(sessionId, ids)
      setError(null)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setLoading(false)
    }
  }

  const toggle = (id: string): void => {
    const next = selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id]
    void apply(next)
  }

  const rows = servers ?? []
  const enabledRows = rows.filter(server => server.enabled)
  const disabledRows = rows.filter(server => !server.enabled)

  return (
    <div className={css.sessionSelector} ref={rootRef}>
      <button
        type="button"
        className={css.sessionSelectorButton}
        data-open={open ? '' : undefined}
        title={tt('entry.tooltip')}
        onClick={() => {
          const next = !open
          setOpen(next)
          if (next) void load()
        }}
      >
        <span className={css.sessionSelectorIcon} aria-hidden="true">⇄</span>
        <span>{tt('entry.label')}</span>
        <span className={css.sessionSelectorCount}>{selected.length}</span>
      </button>
      {open && (
        <div
          className={css.sessionSelectorPopover}
          style={popAlign === 'left' ? { left: 0, right: 'auto' } : { right: 0, left: 'auto' }}
        >
          <div className={css.sessionSelectorTitle}>
            <span className={css.mono}>{tt('session.current', { id: sessionId ?? '(none)' })}</span>
          </div>
          {error !== null && <div className={css.error}>{error}</div>}
          {rows.length === 0 ? (
            <div className={css.empty}>{tt('session.empty')}</div>
          ) : (
            <div className={css.sessionList}>
              {[...enabledRows, ...disabledRows].map(server => {
                const checked = selected.includes(server.id)
                const disabled = !server.enabled
                return (
                  <label key={server.id} className={css.sessionRow} style={disabled ? { opacity: 0.55 } : undefined}>
                    <input
                      type="checkbox"
                      className={css.checkbox}
                      checked={checked}
                      disabled={disabled || loading}
                      onChange={() => { toggle(server.id) }}
                    />
                    <span className={css.sessionRowInfo}>
                      <span className={css.sessionRowName}>{server.name}</span>
                      <span className={css.sessionRowMeta}>
                        {server.id} · {server.status === 'connected' ? tt('servers.status.connected') : server.status}
                        {server.toolCount > 0 ? ` · ${server.toolCount} 个工具` : ''}
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>
          )}
          <div className={css.sessionSelectorActions}>
            <button type="button" className={css.ghostButton} disabled={loading} onClick={() => { void apply(enabledRows.map(server => server.id)) }}>
              {tt('session.all')}
            </button>
            <button type="button" className={css.ghostButton} disabled={loading} onClick={() => { void apply([]) }}>
              {tt('session.none')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}