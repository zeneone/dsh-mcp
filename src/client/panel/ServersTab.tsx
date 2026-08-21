/**
 * Servers tab: the server table with enable toggles, add/edit/delete, one-shot
 * connection test, and a tool-list popup on the tool count.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { McpApi } from '../api.ts'
import type { McpServerSummary, TestResult } from '../../protocol.ts'
import { errorMessage, tt } from './helpers.ts'
import { ServerFormDialog, type ServerDialogState } from './ServerFormDialog.tsx'
import { OAuthAuthorizeDialog, type OAuthAuthorizeState } from './OAuthAuthorizeDialog.tsx'
import css from './panel.module.css'

/** Servers tab props. */
export interface ServersTabProps {
  api: McpApi
}

/** One row's test result. */
interface RowTest {
  running: boolean
  result?: TestResult
}

/** The executable only: the first whitespace-delimited token of a stdio command. */
function firstToken(command: string | undefined): string {
  if (command === undefined || command === '') return '-'
  return command.trim().split(/\s+/)[0] ?? '-'
}

/** The servers table plus its toolbar and dialogs. */
export function ServersTab({ api }: ServersTabProps) {
  const [servers, setServers] = useState<McpServerSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<ServerDialogState | null>(null)
  const [tests, setTests] = useState<Record<string, RowTest>>({})
  /** Server id whose tool list popup is open. */
  const [toolsOpen, setToolsOpen] = useState<string | null>(null)
  /** Server id currently running an OAuth authorization flow. */
  const [authorizing, setAuthorizing] = useState<string | null>(null)
  /** Open OAuth authorization panel. */
  const [oauthDialog, setOauthDialog] = useState<OAuthAuthorizeState | null>(null)
  const seqRef = useRef(0)

  const load = useCallback(async (): Promise<void> => {
    const seq = ++seqRef.current
    try {
      const list = await api.listServers()
      if (seq !== seqRef.current) return
      setServers(list)
      setError(null)
    } catch (cause) {
      if (seq !== seqRef.current) return
      setError(errorMessage(cause))
    }
  }, [api])

  useEffect(() => { void load() }, [load])

  // Close the tool popup on outside click.
  useEffect(() => {
    if (toolsOpen === null) return
    const onDown = (event: MouseEvent): void => {
      const target = event.target as HTMLElement | null
      if (target !== null && target.closest('[data-mcp-toolpop]') === null) setToolsOpen(null)
    }
    document.addEventListener('mousedown', onDown)
    return () => { document.removeEventListener('mousedown', onDown) }
  }, [toolsOpen])

  const toggle = async (server: McpServerSummary): Promise<void> => {
    try {
      await api.updateServer(server.id, { enabled: !server.enabled })
      void load()
    } catch (cause) {
      setError(tt('servers.toggleFailed', { error: errorMessage(cause) }))
    }
  }

  const runTest = async (id: string): Promise<void> => {
    setTests(prev => ({ ...prev, [id]: { running: true } }))
    try {
      const result = await api.testServer(id)
      setTests(prev => ({ ...prev, [id]: { running: false, result } }))
    } catch (cause) {
      setTests(prev => ({ ...prev, [id]: { running: false, result: { ok: false, error: errorMessage(cause) } } }))
    }
  }

  const authorize = async (server: McpServerSummary): Promise<void> => {
    setAuthorizing(server.id)
    try {
      // 已授权（可能 token 已失效）时先清除，重新走授权流程。
      if (server.oauth?.authorized === true) {
        await api.resetOAuth(server.id)
      }
      const start = await api.startOAuth(server.id)
      if (start.status === 'error') {
        setError(tt('servers.oauth.error', { error: start.error ?? '' }))
        setAuthorizing(null)
        return
      }
      if (start.status === 'authorized') {
        void load()
        setAuthorizing(null)
        return
      }
      // 授权 URL 交给面板：用户在外部浏览器打开（或复制），面板轮询完成。
      setOauthDialog({ serverId: server.id, name: server.name, url: start.authorizationUrl ?? '' })
      setAuthorizing(null)
    } catch (cause) {
      setAuthorizing(null)
      setError(tt('servers.oauth.error', { error: errorMessage(cause) }))
    }
  }

  const remove = async (server: McpServerSummary): Promise<void> => {
    if (!window.confirm(tt('servers.deleteConfirm', { name: server.name, id: server.id }))) return
    try {
      await api.deleteServer(server.id)
      void load()
    } catch (cause) {
      setError(errorMessage(cause))
    }
  }

  return (
    <div className={css.fillBody}>
      <div className={css.toolbar}>
        <button type="button" className={css.ghostButton} onClick={() => { setDialog({ mode: 'create' }) }}>
          + {tt('servers.add')}
        </button>
        <button type="button" className={css.ghostButton} onClick={() => { void load() }}>{tt('servers.refresh')}</button>
      </div>

      {error !== null && <div className={css.error}>{error}</div>}

      {servers === null ? (
        <div className={css.empty}>{tt('common.loading')}</div>
      ) : servers.length === 0 ? (
        <div className={css.empty}>{tt('servers.empty')}</div>
      ) : (
        <table className={css.table}>
          <thead>
            <tr>
              <th>{tt('servers.col.id')}</th>
              <th>{tt('servers.col.name')}</th>
              <th>{tt('servers.col.transport')}</th>
              <th>{tt('servers.col.status')}</th>
              <th>{tt('servers.col.tools')}</th>
              <th>{tt('servers.col.enabled')}</th>
              <th>{tt('servers.col.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {servers.map(server => {
              const test = tests[server.id]
              return (
                <tr key={server.id}>
                  <td className={css.mono}>{server.id}</td>
                  <td>{server.name}</td>
                  <td>
                    <span className={css.badge} data-kind={server.transportType}>
                      {server.transportType === 'stdio'
                        ? tt('servers.stdio')
                        : server.transportType === 'sse'
                          ? tt('servers.sse')
                          : tt('servers.http')}
                    </span>
                    <span className={css.cellMuted} title={server.transportType === 'stdio' ? server.transportDetail.command : server.transportDetail.url}>
                      {' '}
                      {server.transportType === 'stdio'
                        ? firstToken(server.transportDetail.command)
                        : server.transportDetail.url}
                    </span>
                  </td>
                  <td>
                    <span className={css.badge} data-status={server.status}>
                      {server.status === '' ? tt('servers.status.disconnected') : tt(`servers.status.${server.status}` as never)}
                    </span>
                    {server.error !== undefined && <div className={css.cellMuted} title={server.error}>{server.error.slice(0, 60)}</div>}
                    {server.oauth !== undefined && server.oauth.enabled && (
                      <div className={css.oauthBadgeRow}>
                        <span className={css.badge} data-oauth={server.oauth.authorized ? 'ok' : 'need'}>
                          {server.oauth.authorized ? tt('servers.oauth.authorized') : tt('servers.oauth.need')}
                        </span>
                      </div>
                    )}
                  </td>
                  <td>
                    <span className={css.toolCell} data-mcp-toolpop>
                      <button
                        type="button"
                        className={css.toolCountButton}
                        disabled={server.toolNames.length === 0}
                        title={server.toolNames.length > 0 ? tt('servers.tools.hint') : tt('servers.tools.empty')}
                        onClick={() => { setToolsOpen(prev => (prev === server.id ? null : server.id)) }}
                      >
                        {server.toolNames.length}
                      </button>
                      {toolsOpen === server.id && (
                        <div className={css.toolPopover}>
                          <div className={css.toolPopoverTitle}>
                            {server.id} · {server.toolNames.length} 个工具
                          </div>
                          {server.toolNames.length === 0 ? (
                            <div className={css.empty}>{tt('servers.tools.empty')}</div>
                          ) : (
                            <ul className={css.toolList}>
                              {server.toolNames.map(name => (
                                <li key={name} className={css.mono} title={name}>{name}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className={css.switch}
                      data-on={server.enabled ? '' : undefined}
                      aria-label={server.enabled ? tt('servers.enabled.on') : tt('servers.enabled.off')}
                      onClick={() => { void toggle(server) }}
                    />
                  </td>
                  <td>
                    <div className={css.actions}>
                      <button type="button" className={css.linkButton} disabled={test?.running === true} onClick={() => { void runTest(server.id) }}>
                        {test?.running === true ? tt('servers.testing') : tt('servers.test')}
                      </button>
                      {test?.running === true && <span className={css.spinner} aria-hidden="true" />}
                      {test?.running === false && test.result !== undefined && (
                        <span className={css.inlineTest} data-status={test.result.ok ? 'ok' : 'fail'}>
                          {test.result.ok
                            ? tt('servers.testingOk', { count: test.result.toolCount ?? 0, latency: test.result.latencyMs ?? 0 })
                            : tt('servers.testingFail', { error: test.result.error ?? '' })}
                        </span>
                      )}
                      {server.transportType !== 'stdio' && (
                        <button
                          type="button"
                          className={css.linkButton}
                          data-oauth
                          disabled={authorizing === server.id}
                          title={server.oauth?.authorized === true ? tt('servers.oauth.reauthorizeHint') : tt('servers.oauth.startHint')}
                          onClick={() => { void authorize(server) }}
                        >
                          {authorizing === server.id ? tt('servers.oauth.authorizing') : server.oauth?.authorized === true ? tt('servers.oauth.reauthorize') : tt('servers.oauth.authorize')}
                        </button>
                      )}
                      <button type="button" className={css.linkButton} onClick={() => { setDialog({ mode: 'edit', server }) }}>{tt('servers.edit')}</button>
                      <button type="button" className={css.linkButton} data-danger onClick={() => { void remove(server) }}>{tt('servers.delete')}</button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}

      {oauthDialog !== null && (
        <OAuthAuthorizeDialog
          api={api}
          state={oauthDialog}
          onClose={() => { setOauthDialog(null) }}
          onDone={() => {
            setOauthDialog(null)
            void load()
          }}
        />
      )}
      {dialog !== null && (
        <ServerFormDialog
          api={api}
          state={dialog}
          onClose={() => { setDialog(null) }}
          onSaved={() => {
            setDialog(null)
            void load()
          }}
          onError={message => { setError(message) }}
        />
      )}
    </div>
  )
}