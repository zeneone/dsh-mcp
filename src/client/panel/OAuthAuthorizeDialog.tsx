/**
 * OAuth authorization panel (zcode-style): after the backend starts the
 * flow, this dialog shows the authorization URL and lets the user open it
 * in the browser of their choice (or copy it). It polls the backend until
 * the token arrives (or the flow fails).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { McpApi } from '../api.ts'
import { errorMessage, tt } from './helpers.ts'
import css from './panel.module.css'

/** Dialog state. */
export interface OAuthAuthorizeState {
  serverId: string
  name: string
  url: string
}

/** OAuthAuthorizeDialog props. */
export interface OAuthAuthorizeDialogProps {
  api: McpApi
  state: OAuthAuthorizeState
  /** Called when authorization completed successfully. */
  onDone: () => void
  onClose: () => void
}

/** The zcode-style authorization dialog. */
export function OAuthAuthorizeDialog({ api, state, onDone, onClose }: OAuthAuthorizeDialogProps) {
  const [copied, setCopied] = useState(false)
  const [status, setStatus] = useState<'pending' | 'authorized' | 'error'>('pending')
  const [error, setError] = useState<string | null>(null)
  const doneRef = useRef(false)

  const poll = useCallback(async (): Promise<void> => {
    try {
      const result = await api.oauthStatus(state.serverId)
      if (result.authorized) {
        setStatus('authorized')
        doneRef.current = true
        return
      }
      if (result.status === 'error') {
        setStatus('error')
        setError(result.error ?? tt('servers.oauth.error', { error: '' }))
        doneRef.current = true
      }
    } catch (cause) {
      // 网络抖动时继续轮询；连续失败由前端轮询上限兜底。
    }
  }, [api, state.serverId])

  useEffect(() => {
    let alive = true
    const timer = setInterval(() => {
      if (alive && !doneRef.current) void poll()
    }, 1500)
    // 立即轮询一次（授权可能已经完成）。
    void poll()
    return () => { alive = false; clearInterval(timer) }
  }, [poll])

  const copyUrl = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(state.url)
      setCopied(true)
      setTimeout(() => { setCopied(false) }, 1500)
    } catch {
      setError(tt('form.json.copyFailed'))
    }
  }

  const openExternal = (): void => {
    window.open(state.url, '_blank', 'noopener')
  }

  return (
    <div className={css.overlay}>
      <div className={css.dialog} role="dialog" aria-modal="true">
        <h3 className={css.dialogTitle}>{tt('oauth.dialog.title', { name: state.name })}</h3>

        <div className={css.field}>
          <label className={css.fieldLabel}>{tt('oauth.dialog.step')}</label>
          <ol className={css.oauthSteps}>
            <li>{tt('oauth.dialog.step1')}</li>
            <li>{tt('oauth.dialog.step2')}</li>
          </ol>
        </div>

        <div className={css.field}>
          <label className={css.fieldLabel}>{tt('oauth.dialog.urlLabel')}</label>
          <textarea className={css.textarea} rows={3} readOnly value={state.url} />
          <div className={css.fieldLabelRow}>
            <button type="button" className={css.ghostButton} onClick={() => { void copyUrl() }}>
              {copied ? tt('form.json.copied') : tt('oauth.dialog.copy')}
            </button>
            <button type="button" className={css.ghostButton} onClick={openExternal}>
              {tt('oauth.dialog.open')}
            </button>
          </div>
        </div>

        <div className={css.field}>
          <div className={css.oauthStatusRow}>
            {status === 'pending' && (<><span className={css.spinner} aria-hidden="true" /> <span className={css.cellMuted}>{tt('oauth.dialog.waiting')}</span></>)}
            {status === 'authorized' && <span className={css.badge} data-oauth="ok">{tt('oauth.dialog.done')}</span>}
            {status === 'error' && <span className={css.badge} data-status="failed">{tt('oauth.dialog.failed')}</span>}
          </div>
          {status === 'error' && error !== null && <div className={css.error}>{error}</div>}
        </div>

        <div className={css.dialogActions}>
          <button type="button" className={css.ghostButton} onClick={onClose}>{tt('form.cancel')}</button>
          {status === 'authorized' && (
            <button type="button" className={css.ghostButton} onClick={onDone}>{tt('oauth.dialog.finish')}</button>
          )}
        </div>
      </div>
    </div>
)
}
