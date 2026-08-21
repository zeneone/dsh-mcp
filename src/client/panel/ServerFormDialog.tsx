/**
 * Server create/edit dialog.
 *
 * - 表单 (form): field-by-field stdio / Streamable HTTP configuration. On
 *   EDIT the form fetches the server's FULL stored entry first, so the saved
 *   args / env / cwd / headers are prefilled — saving never wipes a value
 *   the user cannot see (the original bug: blank env wiped the API key and
 *   broke the server).
 * - 从 JSON 添加 (create only): paste one server object or an array and
 *   create in bulk.
 * - 查看 JSON (edit only): read-only view of the stored config (secrets
 *   included) with a copy button.
 */
import { useCallback, useEffect, useState } from 'react'
import type { McpApi } from '../api.ts'
import type { McpServerEntry, McpServerPayload, McpServerSummary } from '../../protocol.ts'
import { errorMessage, tt } from './helpers.ts'
import css from './panel.module.css'

/** Dialog invocation state. */
export type ServerDialogState = { mode: 'create' } | { mode: 'edit'; server: McpServerSummary }

/** ServerFormDialog props. */
export interface ServerFormDialogProps {
  api: McpApi
  state: ServerDialogState
  onClose: () => void
  onSaved: () => void
  onError: (message: string) => void
}

/** Input mode: form / create-from-JSON / read-only JSON view. */
type InputMode = 'form' | 'json' | 'view'

/** Parse "KEY=VALUE" lines into a record (invalid lines are dropped). */
function parsePairs(lines: string, separator: RegExp): Record<string, string> {
  const record: Record<string, string> = {}
  for (const raw of lines.split(/\r?\n/)) {
    const line = raw.trim()
    if (line === '') continue
    const index = line.search(separator)
    if (index < 0) continue
    const key = line.slice(0, index).trim()
    const value = line.slice(index + 1).trim()
    if (key === '') continue
    record[key] = value
  }
  return record
}

/** "KEY: VALUE" lines from a header record. */
function headersToLines(record: Record<string, string> | undefined): string {
  if (record === undefined) return ''
  return Object.entries(record).map(([key, value]) => `${key}: ${value}`).join('\n')
}

/** "KEY=VALUE" lines from an env record. */
function envToLines(record: Record<string, string> | undefined): string {
  if (record === undefined) return ''
  return Object.entries(record).map(([key, value]) => `${key}=${value}`).join('\n')
}

/** The add/edit dialog. */
export function ServerFormDialog({ api, state, onClose, onSaved, onError }: ServerFormDialogProps) {
  const editing = state.mode === 'edit' ? state.server : undefined
  const [inputMode, setInputMode] = useState<InputMode>('form')
  // The full stored entry for edit prefill + JSON view.
  const [detail, setDetail] = useState<McpServerEntry | null>(null)
  const [detailError, setDetailError] = useState<string | null>(null)

  const [id, setId] = useState(editing?.id ?? '')
  const [name, setName] = useState(editing?.name ?? '')
  const [transportType, setTransportType] = useState<'stdio' | 'streamable-http' | 'sse'>(editing?.transportType ?? 'stdio')
  const [command, setCommand] = useState(editing?.transportDetail.command ?? '')
  const [argsText, setArgsText] = useState('')
  const [envText, setEnvText] = useState('')
  const [cwd, setCwd] = useState('')
  const [url, setUrl] = useState(editing?.transportDetail.url ?? '')
  const [headersText, setHeadersText] = useState('')
  const [timeout, setTimeoutMs] = useState(editing?.toolCallTimeoutMs ?? 60000)
  const [oauthEnabled, setOauthEnabled] = useState(false)
  const [jsonText, setJsonText] = useState('')
  const [saving, setSaving] = useState(false)
  const [copied, setCopied] = useState(false)

  // Edit: fetch the FULL stored entry so args/env/cwd/headers prefill from the
  // saved values (never blank — the original data-loss bug) and the JSON view
  // shows the real config.
  const loadDetail = useCallback(async (): Promise<void> => {
    if (editing === undefined) return
    try {
      const entry = await api.getServerDetail(editing.id)
      setDetail(entry)
      setDetailError(null)
      setCommand(entry.transport.type === 'stdio' ? entry.transport.command : command)
      if (entry.transport.type === 'stdio') {
        setArgsText(entry.transport.args.join('\n'))
        setEnvText(envToLines(entry.transport.env))
        setCwd(entry.transport.cwd)
      } else {
        setUrl(entry.transport.url)
        setHeadersText(headersToLines(entry.transport.headers))
      }
      setOauthEnabled(entry.oauth?.enabled ?? false)
    } catch (cause) {
      setDetailError(errorMessage(cause))
    }
  }, [editing, api])

  useEffect(() => {
    if (state.mode === 'edit') void loadDetail()
  }, [state.mode, loadDetail])

  /** Normalize a parsed JSON item into a create payload (or throw). */
  const normalizeJsonItem = (item: unknown, index: number): McpServerPayload => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new Error(`第 ${index + 1} 项不是对象`)
    }
    const record = item as Record<string, unknown>
    const payload: McpServerPayload = {}
    if (record.id !== undefined) payload.id = String(record.id)
    if (record.name !== undefined) payload.name = String(record.name)
    if (record.enabled !== undefined) payload.enabled = Boolean(record.enabled)
    if (record.toolCallTimeoutMs !== undefined) payload.toolCallTimeoutMs = Number(record.toolCallTimeoutMs)
    payload.transport = record.transport as McpServerPayload['transport']
    return payload
  }

  const saveFromForm = async (): Promise<void> => {
    if (id.trim() === '' || name.trim() === '') {
      onError(tt('form.required'))
      return
    }
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(id.trim())) {
      onError(tt('form.idInvalid'))
      return
    }
    const payload: McpServerPayload = {
      name: name.trim(),
      toolCallTimeoutMs: Number(timeout) || 60000,
    }
    if (transportType === 'stdio') {
      if (command.trim() === '') {
        onError(tt('form.required'))
        return
      }
      payload.transport = {
        type: 'stdio',
        command: command.trim(),
        args: argsText.split(/\r?\n/).map(line => line.trim()).filter(line => line !== ''),
        env: parsePairs(envText, /=/),
        cwd: cwd.trim(),
      }
    } else {
      if (url.trim() === '') {
        onError(tt('form.required'))
        return
      }
      let parsed: URL
      try {
        parsed = new URL(url.trim())
      } catch {
        onError(tt('form.urlInvalid'))
        return
      }
      // streamable-http and sse share the url + headers shape; keep the
      // SELECTED type (the old code hardcoded 'streamable-http' here, so an
      // SSE selection silently saved as HTTP).
      payload.transport = {
        type: transportType,
        url: parsed.toString(),
        headers: parsePairs(headersText, /:/),
      }
      payload.oauth = { enabled: oauthEnabled }
    }
    if (state.mode === 'create') {
      await api.createServer({ ...payload, id: id.trim() })
    } else {
      await api.updateServer(editing!.id, payload)
    }
  }

  const saveFromJson = async (): Promise<void> => {
    let parsed: unknown
    try {
      parsed = JSON.parse(jsonText)
    } catch (cause) {
      onError(tt('form.json.invalid', { error: errorMessage(cause) }))
      return
    }
    const items = Array.isArray(parsed) ? parsed : [parsed]
    if (items.length === 0) {
      onError(tt('form.json.empty'))
      return
    }
    for (const [index, item] of items.entries()) {
      let payload: McpServerPayload
      try {
        payload = normalizeJsonItem(item, index)
      } catch (cause) {
        onError(tt('form.json.itemError', { error: errorMessage(cause) }))
        return
      }
      await api.createServer(payload)
    }
  }

  const save = async (): Promise<void> => {
    setSaving(true)
    try {
      if (inputMode === 'json') await saveFromJson()
      else await saveFromForm()
      onSaved()
    } catch (error) {
      onError(errorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  const copyJson = async (): Promise<void> => {
    if (detail === null) return
    try {
      await navigator.clipboard.writeText(JSON.stringify(detail, null, 2))
      setCopied(true)
      setTimeout(() => { setCopied(false) }, 1500)
    } catch {
      onError(tt('form.json.copyFailed'))
    }
  }

  const jsonView = detail === null
    ? (detailError ?? tt('common.loading'))
    : JSON.stringify(detail, null, 2)

  return (
    <div className={css.overlay}>
      <div className={css.dialog} role="dialog" aria-modal="true">
        <h3 className={css.dialogTitle}>
          {state.mode === 'create' ? tt('form.title.create') : tt('form.title.edit', { id: editing!.id })}
        </h3>

        <div className={css.modeSwitch}>
          <button
            type="button"
            className={css.modeButton}
            data-active={inputMode === 'form' ? '' : undefined}
            onClick={() => { setInputMode('form') }}
          >
            {tt('form.mode.form')}
          </button>
          {state.mode === 'create' ? (
            <button
              type="button"
              className={css.modeButton}
              data-active={inputMode === 'json' ? '' : undefined}
              onClick={() => { setInputMode('json') }}
            >
              {tt('form.mode.json')}
            </button>
          ) : (
            <button
              type="button"
              className={css.modeButton}
              data-active={inputMode === 'view' ? '' : undefined}
              onClick={() => { setInputMode('view') }}
            >
              {tt('form.mode.viewJson')}
            </button>
          )}
        </div>

        {inputMode === 'json' ? (
          <div className={css.field}>
            <label className={css.fieldLabel}>{tt('form.json.label')}</label>
            <textarea
              className={css.textarea}
              rows={12}
              value={jsonText}
              placeholder={tt('form.json.placeholder')}
              onChange={event => { setJsonText(event.target.value) }}
            />
            <span className={css.fieldHint}>{tt('form.json.hint')}</span>
          </div>
        ) : inputMode === 'view' ? (
          <div className={css.field}>
            <div className={css.fieldLabelRow}>
              <label className={css.fieldLabel}>{tt('form.json.viewLabel')}</label>
              <button type="button" className={css.linkButton} disabled={detail === null} onClick={() => { void copyJson() }}>
                {copied ? tt('form.json.copied') : tt('form.json.copy')}
              </button>
            </div>
            <textarea className={css.textarea} rows={14} readOnly value={jsonView} />
            <span className={css.fieldHint}>{tt('form.json.viewHint')}</span>
          </div>
        ) : (
          <>
            <div className={css.field}>
              <label className={css.fieldLabel}>{tt('form.id')}</label>
              <input
                className={css.input}
                value={id}
                disabled={editing !== undefined}
                placeholder="filesystem"
                onChange={event => { setId(event.target.value) }}
              />
              <span className={css.fieldHint}>{tt('form.idHint')}</span>
            </div>

            <div className={css.field}>
              <label className={css.fieldLabel}>{tt('form.name')}</label>
              <input
                className={css.input}
                value={name}
                placeholder="本地文件系统"
                onChange={event => { setName(event.target.value) }}
              />
              <span className={css.fieldHint}>{tt('form.nameHint')}</span>
            </div>

            <div className={css.field}>
              <label className={css.fieldLabel}>{tt('form.transport')}</label>
              <select
                className={css.select}
                value={transportType}
                onChange={event => { setTransportType(event.target.value as 'stdio' | 'streamable-http' | 'sse') }}
              >
                <option value="stdio">{tt('form.transport.stdio')}</option>
                <option value="streamable-http">{tt('form.transport.http')}</option>
                <option value="sse">{tt('form.transport.sse')}</option>
              </select>
            </div>

            {transportType === 'stdio' ? (
              <>
                <div className={css.field}>
                  <label className={css.fieldLabel}>{tt('form.command')}</label>
                  <input
                    className={css.input}
                    value={command}
                    placeholder="npx -y @modelcontextprotocol/server-filesystem"
                    onChange={event => { setCommand(event.target.value) }}
                  />
                  <span className={css.fieldHint}>{tt('form.commandHint')}</span>
                </div>
                <div className={css.field}>
                  <label className={css.fieldLabel}>{tt('form.args')}</label>
                  <textarea
                    className={css.textarea}
                    value={argsText}
                    placeholder={'--allowed-dir\n~/Documents'}
                    onChange={event => { setArgsText(event.target.value) }}
                  />
                </div>
                <div className={css.field}>
                  <label className={css.fieldLabel}>{tt('form.env')}</label>
                  <textarea
                    className={css.textarea}
                    value={envText}
                    placeholder={'AMAP_MAPS_API_KEY=xxx'}
                    onChange={event => { setEnvText(event.target.value) }}
                  />
                </div>
                <div className={css.field}>
                  <label className={css.fieldLabel}>{tt('form.cwd')}</label>
                  <input
                    className={css.input}
                    value={cwd}
                    placeholder="~/"
                    onChange={event => { setCwd(event.target.value) }}
                  />
                  <span className={css.fieldHint}>{tt('form.cwdHint')}</span>
                </div>
              </>
            ) : (
              <>
                <div className={css.field}>
                  <label className={css.fieldLabel}>{tt('form.url')}</label>
                  <input
                    className={css.input}
                    value={url}
                    placeholder="http://127.0.0.1:3001/mcp"
                    onChange={event => { setUrl(event.target.value) }}
                  />
                  <span className={css.fieldHint}>{tt('form.urlHint')}</span>
                </div>
                <div className={css.field}>
                  <label className={css.fieldLabel}>{tt('form.headers')}</label>
                  <textarea
                    className={css.textarea}
                    value={headersText}
                    placeholder={'Authorization: Bearer xxx'}
                    onChange={event => { setHeadersText(event.target.value) }}
                  />
                  <span className={css.fieldHint}>{tt('form.headersHint')}</span>
                </div>
                <div className={css.field}>
                  <div className={css.fieldLabelRow}>
                    <label className={css.fieldLabel}>{tt('form.oauth.enabled')}</label>
                    <button
                      type="button"
                      className={css.switch}
                      data-on={oauthEnabled ? '' : undefined}
                      aria-label={oauthEnabled ? tt('form.oauth.on') : tt('form.oauth.off')}
                      onClick={() => { setOauthEnabled(prev => !prev) }}
                    />
                  </div>
                  <span className={css.fieldHint}>{tt('form.oauth.hint')}</span>
                </div>
              </>
            )}

            <div className={css.field}>
              <label className={css.fieldLabel}>{tt('form.timeout')}</label>
              <input
                className={css.input}
                type="number"
                min={1000}
                step={1000}
                value={timeout}
                onChange={event => { setTimeoutMs(Number(event.target.value)) }}
              />
              <span className={css.fieldHint}>{tt('form.timeoutHint')}</span>
            </div>
          </>
        )}

        <div className={css.dialogActions}>
          <button type="button" className={css.ghostButton} onClick={onClose}>{tt('form.cancel')}</button>
          {inputMode !== 'view' && (
            <button type="button" className={css.ghostButton} disabled={saving} onClick={() => { void save() }}>
              {tt('form.save')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}