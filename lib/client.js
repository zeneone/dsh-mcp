window.__ModuleLoader__.load({
	id: "dsh-mcp",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let react_jsx_runtime = require("react/jsx-runtime");
		//#region src/protocol.ts
		const MCP_API = {
			servers: "/api/dsh-mcp/servers",
			/** Full entry (including transport secrets) — loopback-only detail fetch for the edit dialog. */
			serversDetail: "/api/dsh-mcp/servers/detail",
			test: "/api/dsh-mcp/servers/test",
			sessionSelection: "/api/dsh-mcp/session-selection",
			/** Start a browser OAuth authorization flow for one server. */
			oauthStart: "/api/dsh-mcp/oauth/start",
			/** Poll one server's OAuth authorization status. */
			oauthStatus: "/api/dsh-mcp/oauth/status",
			/** Drop one server's OAuth session (client + tokens). */
			oauthReset: "/api/dsh-mcp/oauth/reset"
		};
		//#endregion
		//#region src/client/api.ts
		/**
		* Browser-side API client for the /api/dsh-mcp route family. The only data
		* access path the panel components use — plain fetch, same origin.
		*/
		/** Error carrying the route's JSON error message. */
		var McpApiError = class extends Error {
			constructor(message) {
				super(message);
				this.name = "McpApiError";
			}
		};
		/** Parse a JSON response or throw an McpApiError. */
		async function readJson(response) {
			let body;
			try {
				body = await response.json();
			} catch {
				throw new McpApiError(`HTTP ${response.status}: invalid JSON response`);
			}
			if (!response.ok) throw new McpApiError(typeof body === "object" && body !== null && typeof body.error === "string" ? body.error : `HTTP ${response.status}`);
			return body;
		}
		/** Query-string helper. */
		function query(params) {
			const search = new URLSearchParams();
			for (const [key, value] of Object.entries(params)) if (value !== void 0 && value !== "") search.set(key, value);
			const text = search.toString();
			return text === "" ? "" : "?" + text;
		}
		/** The browser half's only data entry point. */
		var McpApi = class {
			async listServers() {
				return (await readJson(await fetch(MCP_API.servers))).servers;
			}
			async createServer(payload) {
				return (await readJson(await fetch(MCP_API.servers, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify(payload)
				}))).server;
			}
			async updateServer(id, patch) {
				return (await readJson(await fetch(MCP_API.servers + query({ id }), {
					method: "PATCH",
					headers: { "content-type": "application/json" },
					body: JSON.stringify(patch)
				}))).server;
			}
			async deleteServer(id) {
				await readJson(await fetch(MCP_API.servers + query({ id }), { method: "DELETE" }));
			}
			/**
			* Fetch one server's FULL stored entry (transport secrets included) for the
			* edit dialog prefill and the JSON view. Loopback-only route.
			*/
			async getServerDetail(id) {
				return (await readJson(await fetch(MCP_API.serversDetail + query({ id })))).server;
			}
			async testServer(id) {
				return (await readJson(await fetch(MCP_API.test, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ id })
				}))).result;
			}
			/** Start a browser OAuth authorization flow for one server. */
			async startOAuth(serverId) {
				return (await readJson(await fetch(MCP_API.oauthStart, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ serverId })
				}))).result;
			}
			/** Poll one server's OAuth authorization status. */
			async oauthStatus(serverId) {
				return (await readJson(await fetch(MCP_API.oauthStatus + query({ serverId })))).result;
			}
			/** Drop one server's OAuth session (client + tokens). */
			async resetOAuth(serverId) {
				await readJson(await fetch(MCP_API.oauthReset, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ serverId })
				}));
			}
			async getSessionSelection(session) {
				return await readJson(await fetch(MCP_API.sessionSelection + query({ session })));
			}
			async setSessionSelection(session, serverIds) {
				return await readJson(await fetch(MCP_API.sessionSelection, {
					method: "PUT",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({
						session,
						serverIds
					})
				}));
			}
			async clearSessionSelection(session) {
				return await readJson(await fetch(MCP_API.sessionSelection + query({ session }), { method: "DELETE" }));
			}
		};
		//#endregion
		//#region src/client/locales.ts
		/**
		* dsh-mcp surface copy: zh is the key source, en mirrors every key.
		*/
		const zh = {
			"entry.label": "MCP",
			"entry.tooltip": "MCP 服务器管理面板",
			"panel.title": "MCP 服务器",
			"panel.backToConversation": "返回会话",
			"tab.servers": "服务器",
			"tab.session": "会话连接",
			"servers.empty": "尚未配置 MCP 服务器。点击「新增服务器」添加（stdio 命令或 Streamable HTTP 地址）。",
			"servers.add": "新增服务器",
			"servers.refresh": "刷新",
			"servers.col.id": "ID",
			"servers.col.name": "名称",
			"servers.col.transport": "传输",
			"servers.col.status": "状态",
			"servers.col.tools": "工具数",
			"servers.col.enabled": "启用",
			"servers.col.actions": "操作",
			"servers.enabled.on": "启用",
			"servers.enabled.off": "已停用",
			"servers.status.connecting": "连接中",
			"servers.status.connected": "已连接",
			"servers.status.reconnecting": "重连中",
			"servers.status.failed": "失败",
			"servers.status.disconnected": "未连接",
			"servers.tools.count": "{count}",
			"servers.tools.hint": "点击罗列该服务器提供的工具",
			"servers.tools.empty": "未连接或没有工具",
			"servers.test": "测试",
			"servers.testing": "测试中…",
			"servers.edit": "编辑",
			"servers.delete": "删除",
			"servers.deleteConfirm": "确定删除服务器「{name}」（{id}）？将断开连接并从所有会话选择中移除。",
			"servers.testingOk": "连接成功，发现 {count} 个工具（{latency} ms）",
			"servers.testingFail": "连接失败：{error}",
			"servers.error": "出错：{error}",
			"servers.toggleFailed": "切换失败：{error}",
			"servers.stdio": "stdio",
			"servers.http": "HTTP",
			"servers.sse": "SSE",
			"servers.headerKeys": "头: {keys}",
			"servers.oauth.need": "需授权",
			"servers.oauth.authorized": "已授权",
			"servers.oauth.authorize": "授权",
			"servers.oauth.reauthorize": "重新授权",
			"servers.oauth.reauthorizeHint": "令牌可能已失效，清除后重新走浏览器授权",
			"servers.oauth.authorizing": "授权中…",
			"servers.oauth.startHint": "在浏览器中完成 OAuth 授权后自动连接",
			"servers.oauth.error": "OAuth 授权失败：{error}",
			"servers.oauth.timeout": "等待授权超时，请在浏览器中完成授权后重试。",
			"oauth.dialog.title": "授权「{name}」",
			"oauth.dialog.step": "操作步骤",
			"oauth.dialog.step1": "复制下面的授权链接，在浏览器中打开（或点「打开授权页」）。",
			"oauth.dialog.step2": "完成登录授权后回到这里，面板会自动检测并继续连接。",
			"oauth.dialog.urlLabel": "授权链接",
			"oauth.dialog.copy": "复制链接",
			"oauth.dialog.open": "打开授权页",
			"oauth.dialog.waiting": "等待授权完成…",
			"oauth.dialog.done": "授权成功",
			"oauth.dialog.failed": "授权失败",
			"oauth.dialog.finish": "完成",
			"form.title.create": "新增 MCP 服务器",
			"form.title.edit": "编辑服务器 {id}",
			"form.mode.form": "表单",
			"form.mode.json": "从 JSON 添加",
			"form.mode.viewJson": "查看 JSON",
			"form.json.viewLabel": "保存的配置",
			"form.json.viewHint": "完整配置（含环境变量与请求头值），只读；编辑时表单已自动预填保存的参数与环境变量。",
			"form.json.copy": "复制",
			"form.json.copied": "已复制",
			"form.json.copyFailed": "复制失败",
			"form.json.placeholder": "[\n  {\n    \"id\": \"filesystem\",\n    \"name\": \"本地文件系统\",\n    \"transport\": { \"type\": \"stdio\", \"command\": \"npx\", \"args\": [\"-y\", \"@modelcontextprotocol/server-filesystem\"] }\n  }\n]",
			"form.json.label": "JSON 配置",
			"form.json.hint": "粘贴单个服务器对象或对象数组；每个对象须含 id、name、transport（stdio 或 streamable-http），可选 enabled / toolCallTimeoutMs。",
			"form.json.invalid": "JSON 解析失败：{error}",
			"form.json.empty": "JSON 数组为空。",
			"form.json.itemError": "{error}",
			"form.id": "ID",
			"form.idHint": "小写字母、数字、连字符/下划线，用于工具命名 mcp__<id>__<工具>",
			"form.name": "名称",
			"form.nameHint": "显示名称",
			"form.transport": "传输方式",
			"form.transport.stdio": "stdio（子进程）",
			"form.transport.http": "Streamable HTTP",
			"form.transport.sse": "SSE（服务器发送事件）",
			"form.command": "启动命令",
			"form.commandHint": "如 npx -y @modelcontextprotocol/server-filesystem",
			"form.args": "参数（每行一个）",
			"form.env": "环境变量（每行 KEY=VALUE）",
			"form.cwd": "工作目录",
			"form.cwdHint": "留空使用默认",
			"form.url": "服务器 URL",
			"form.urlHint": "如 https://example.com/mcp 或 http://127.0.0.1:3001/mcp",
			"form.headers": "请求头（每行 KEY: VALUE）",
			"form.headersHint": "Authorization 等以明文保存在 ~/.dsh/dsh-mcp.json",
			"form.oauth.enabled": "启用 OAuth 浏览器授权",
			"form.oauth.on": "OAuth 授权已启用",
			"form.oauth.off": "OAuth 授权已停用",
			"form.oauth.hint": "服务器要求 Bearer 授权（401）时，在浏览器完成授权后自动携带令牌连接。令牌保存于 ~/.dsh/dsh-mcp-oauth/<id>.json（0600）。",
			"form.timeout": "工具调用超时（毫秒）",
			"form.timeoutHint": "默认 60000",
			"form.save": "保存",
			"form.cancel": "取消",
			"form.required": "请填写必填字段：ID、名称、传输配置。",
			"form.idInvalid": "ID 须为 1-32 位字母、数字、连字符或下划线。",
			"form.urlInvalid": "URL 格式不正确。",
			"session.empty": "当前没有已启用的 MCP 服务器。先到「服务器」页添加并启用。",
			"session.current": "当前会话：{id}",
			"session.title": "本会话连接的 MCP 服务器",
			"session.hint": "勾选后立即生效；未勾选的服务器不会向本会话注册任何工具。默认（未做选择）连接全部已启用服务器。",
			"session.all": "全部已启用",
			"session.none": "不连接任何 MCP 服务器",
			"session.reset": "恢复默认（全部已启用）",
			"session.saved": "已保存：本会话连接 {count} 个服务器。",
			"session.saveFailed": "保存失败：{error}",
			"session.default": "默认",
			"session.custom": "自定义",
			"common.loading": "加载中…"
		};
		const en = {
			"entry.label": "MCP",
			"entry.tooltip": "MCP server manager panel",
			"panel.title": "MCP Servers",
			"panel.backToConversation": "Back to chat",
			"tab.servers": "Servers",
			"tab.session": "Session",
			"servers.empty": "No MCP servers configured yet. Click \"Add server\" to add one (stdio command or Streamable HTTP URL).",
			"servers.add": "Add server",
			"servers.refresh": "Refresh",
			"servers.col.id": "ID",
			"servers.col.name": "Name",
			"servers.col.transport": "Transport",
			"servers.col.status": "Status",
			"servers.col.tools": "Tools",
			"servers.col.enabled": "Enabled",
			"servers.col.actions": "Actions",
			"servers.enabled.on": "Enabled",
			"servers.enabled.off": "Disabled",
			"servers.status.connecting": "Connecting",
			"servers.status.connected": "Connected",
			"servers.status.reconnecting": "Reconnecting",
			"servers.status.failed": "Failed",
			"servers.status.disconnected": "Disconnected",
			"servers.tools.count": "{count}",
			"servers.tools.hint": "Click to list the tools this server provides",
			"servers.tools.empty": "Not connected or no tools",
			"servers.test": "Test",
			"servers.testing": "Testing…",
			"servers.edit": "Edit",
			"servers.delete": "Delete",
			"servers.deleteConfirm": "Delete server \"{name}\" ({id})? It will disconnect and be removed from every session selection.",
			"servers.testingOk": "Connected, {count} tools found ({latency} ms)",
			"servers.testingFail": "Connection failed: {error}",
			"servers.error": "Error: {error}",
			"servers.toggleFailed": "Toggle failed: {error}",
			"servers.stdio": "stdio",
			"servers.http": "HTTP",
			"servers.sse": "SSE",
			"servers.headerKeys": "headers: {keys}",
			"servers.oauth.need": "Needs auth",
			"servers.oauth.authorized": "Authorized",
			"servers.oauth.authorize": "Authorize",
			"servers.oauth.reauthorize": "Re-authorize",
			"servers.oauth.reauthorizeHint": "The token may have expired; reset and authorize again in the browser",
			"servers.oauth.authorizing": "Authorizing…",
			"servers.oauth.startHint": "Complete the OAuth authorization in the browser to connect",
			"servers.oauth.error": "OAuth authorization failed: {error}",
			"servers.oauth.timeout": "Timed out waiting for authorization. Complete it in the browser and retry.",
			"oauth.dialog.title": "Authorize \"{name}\"",
			"oauth.dialog.step": "Steps",
			"oauth.dialog.step1": "Copy the authorization link below and open it in your browser (or click \"Open\").",
			"oauth.dialog.step2": "After signing in, come back here — the panel detects the result automatically.",
			"oauth.dialog.urlLabel": "Authorization link",
			"oauth.dialog.copy": "Copy link",
			"oauth.dialog.open": "Open",
			"oauth.dialog.waiting": "Waiting for authorization…",
			"oauth.dialog.done": "Authorized",
			"oauth.dialog.failed": "Failed",
			"oauth.dialog.finish": "Finish",
			"form.title.create": "Add MCP server",
			"form.title.edit": "Edit server {id}",
			"form.mode.form": "Form",
			"form.mode.json": "Add from JSON",
			"form.mode.viewJson": "View JSON",
			"form.json.viewLabel": "Stored config",
			"form.json.viewHint": "Full config (env and header values included), read-only; the form prefills the saved args and env on edit.",
			"form.json.copy": "Copy",
			"form.json.copied": "Copied",
			"form.json.copyFailed": "Copy failed",
			"form.json.placeholder": "[\n  {\n    \"id\": \"filesystem\",\n    \"name\": \"Local filesystem\",\n    \"transport\": { \"type\": \"stdio\", \"command\": \"npx\", \"args\": [\"-y\", \"@modelcontextprotocol/server-filesystem\"] }\n  }\n]",
			"form.json.label": "JSON config",
			"form.json.hint": "Paste one server object or an array of them; each object needs id, name, transport (stdio or streamable-http), optional enabled / toolCallTimeoutMs.",
			"form.json.invalid": "JSON parse failed: {error}",
			"form.json.empty": "The JSON array is empty.",
			"form.json.itemError": "{error}",
			"form.id": "ID",
			"form.idHint": "Lowercase letters, digits, hyphens/underscores; used in tool names mcp__<id>__<tool>",
			"form.name": "Name",
			"form.nameHint": "Display name",
			"form.transport": "Transport",
			"form.transport.stdio": "stdio (child process)",
			"form.transport.http": "Streamable HTTP",
			"form.transport.sse": "SSE (Server-Sent Events)",
			"form.command": "Command",
			"form.commandHint": "e.g. npx -y @modelcontextprotocol/server-filesystem",
			"form.args": "Arguments (one per line)",
			"form.env": "Environment variables (KEY=VALUE per line)",
			"form.cwd": "Working directory",
			"form.cwdHint": "Leave empty for default",
			"form.url": "Server URL",
			"form.urlHint": "e.g. https://example.com/mcp or http://127.0.0.1:3001/mcp",
			"form.headers": "Request headers (KEY: VALUE per line)",
			"form.headersHint": "Authorization etc. stored in plaintext in ~/.dsh/dsh-mcp.json",
			"form.oauth.enabled": "Enable OAuth browser authorization",
			"form.oauth.on": "OAuth authorization enabled",
			"form.oauth.off": "OAuth authorization disabled",
			"form.oauth.hint": "When the server requires Bearer authorization (401), the flow completes in the browser and the token is attached automatically. Tokens live in ~/.dsh/dsh-mcp-oauth/<id>.json (0600).",
			"form.timeout": "Tool call timeout (ms)",
			"form.timeoutHint": "Default 60000",
			"form.save": "Save",
			"form.cancel": "Cancel",
			"form.required": "Fill in the required fields: ID, name, transport.",
			"form.idInvalid": "ID must be 1-32 letters, digits, hyphens or underscores.",
			"form.urlInvalid": "Invalid URL.",
			"session.empty": "No enabled MCP servers. Add and enable one on the Servers tab first.",
			"session.current": "Current session: {id}",
			"session.title": "MCP servers this session connects to",
			"session.hint": "Changes apply immediately; servers not checked register no tools in this session. Without a selection, all enabled servers connect (default).",
			"session.all": "All enabled",
			"session.none": "Connect no MCP servers",
			"session.reset": "Reset to default (all enabled)",
			"session.saved": "Saved: this session connects {count} server(s).",
			"session.saveFailed": "Save failed: {error}",
			"session.default": "Default",
			"session.custom": "Custom",
			"common.loading": "Loading…"
		};
		/** Template interpolation: {name} → values.name. */
		function t(dictionary, key, values) {
			let text = dictionary[key] ?? key;
			if (values !== void 0) for (const [name, value] of Object.entries(values)) text = text.split(`{${name}}`).join(String(value));
			return text;
		}
		//#endregion
		//#region src/client/panel/helpers.ts
		/**
		* Shared panel helpers: the active-dictionary pick (document-language based)
		* bound to the dsh-mcp interpolator, plus a small error-message extractor.
		*/
		/** Active dictionary, picked by the document language at call time. */
		function dictionary() {
			return (typeof document !== "undefined" ? document.documentElement.lang : "zh").toLowerCase().startsWith("en") ? { ...en } : { ...zh };
		}
		/** Translate a key with optional {name} template params (current language). */
		function tt(key, values) {
			return t(dictionary(), key, values);
		}
		/** Human-readable error text from an unknown thrown value. */
		function errorMessage(error) {
			if (error instanceof Error) return error.message;
			return String(error);
		}
		//#endregion
		//#region \0dsh-css:src/client/panel/panel.module.css.mjs
		const css = ".jbF1yq_settingsPage{height:100%;min-height:0;color:var(--dsw-alias-label-primary,#111);flex-direction:column;display:flex}.jbF1yq_panel{min-height:0;color:var(--dsw-alias-label-primary,#111);flex-direction:column;flex:1;font-size:13px;display:flex}.jbF1yq_tabBar{border-bottom:1px solid var(--dsw-alias-border-l2,#0000001a);flex:none;gap:2px;padding:0 4px;display:flex}.jbF1yq_tab{color:var(--dsw-alias-label-secondary,#555);cursor:pointer;background:0 0;border:none;border-bottom:2px solid #0000;padding:8px 12px;font-size:13px}.jbF1yq_tab:hover{color:var(--dsw-alias-label-primary,#111)}.jbF1yq_tab[data-active]{color:var(--dsw-alias-brand-primary,#4f46e5);border-bottom-color:var(--dsw-alias-brand-primary,#4f46e5)}.jbF1yq_panelContent{flex-direction:column;flex:1;min-height:0;display:flex}.jbF1yq_fillBody{flex-direction:column;flex:1;gap:10px;min-height:0;padding:12px 4px;display:flex;overflow:auto}.jbF1yq_toolbar{flex:none;align-items:center;gap:8px;display:flex}.jbF1yq_ghostButton{background:var(--dsw-alias-button-ghost-active-fill,#00000008);border:1px solid var(--dsw-alias-border-l2,#0000001f);color:var(--dsw-alias-label-primary,#111);cursor:pointer;border-radius:6px;padding:4px 10px;font-size:12px}.jbF1yq_ghostButton:hover:not(:disabled){background:var(--dsw-alias-button-ghost-active-hover,#00000012)}.jbF1yq_ghostButton:disabled{opacity:.5;cursor:default}.jbF1yq_linkButton{color:var(--dsw-alias-brand-primary,#4f46e5);cursor:pointer;background:0 0;border:none;padding:2px 4px;font-size:12px}.jbF1yq_linkButton:hover:not(:disabled){text-decoration:underline}.jbF1yq_linkButton:disabled{opacity:.5;cursor:default}.jbF1yq_linkButton[data-danger]{color:var(--dsw-alias-state-error-primary,#d92d20)}.jbF1yq_table{border-collapse:collapse;width:100%;color:var(--dsw-alias-label-primary,#111);font-size:12px}.jbF1yq_table th{text-align:left;color:var(--dsw-alias-label-secondary,#555);border-bottom:1px solid var(--dsw-alias-border-l2,#0000001a);white-space:nowrap;padding:6px 8px;font-weight:500}.jbF1yq_table td{border-bottom:1px solid var(--dsw-alias-border-l1,#0000000f);vertical-align:middle;padding:6px 8px}.jbF1yq_mono{color:var(--dsw-alias-label-primary,#111);font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12px}.jbF1yq_cellMuted{color:var(--dsw-alias-label-secondary,#555);font-size:12px}.jbF1yq_badge{color:var(--dsw-alias-label-primary,#111);border-radius:999px;padding:1px 8px;font-size:11px;line-height:18px;display:inline-block}.jbF1yq_badge[data-kind=stdio]{background:var(--dsw-static-blue-100,#4f8cff26);color:var(--dsw-static-blue-600,#2563eb)}.jbF1yq_badge[data-kind=streamable-http]{background:var(--dsw-static-green-100,#5ebe7826);color:var(--dsw-static-green-500,#16a34a)}.jbF1yq_badge[data-status=connected]{background:var(--dsw-alias-state-success-secondary,#16a34a26);color:var(--dsw-alias-state-success-primary,#16a34a)}.jbF1yq_badge[data-status=connecting],.jbF1yq_badge[data-status=reconnecting]{background:var(--dsw-alias-state-warn-secondary,#d9770626);color:var(--dsw-alias-state-warn-primary,#d97706)}.jbF1yq_badge[data-status=failed]{background:var(--dsw-alias-state-error-secondary,#d92d201f);color:var(--dsw-alias-state-error-primary,#d92d20)}.jbF1yq_badge[data-status=disconnected],.jbF1yq_badge[data-status=\"\"]{background:var(--dsw-alias-interactive-bg-hover,#0000000f);color:var(--dsw-alias-label-secondary,#555)}.jbF1yq_actions{white-space:nowrap;align-items:center;gap:6px;display:flex}.jbF1yq_spinner{border:2px solid var(--dsw-alias-border-l2,#00000040);border-top-color:var(--dsw-alias-brand-primary,#4f46e5);border-radius:50%;width:12px;height:12px;animation:.8s linear infinite jbF1yq_dshMcpSpin;display:inline-block}@keyframes jbF1yq_dshMcpSpin{to{transform:rotate(360deg)}}.jbF1yq_inlineTest{color:var(--dsw-alias-label-primary,#111);font-size:11px}.jbF1yq_inlineTest[data-status=ok]{color:var(--dsw-alias-state-success-primary,#16a34a)}.jbF1yq_inlineTest[data-status=fail]{color:var(--dsw-alias-state-error-primary,#d92d20)}.jbF1yq_error{color:var(--dsw-alias-state-error-primary,#d92d20);padding:6px 0;font-size:12px}.jbF1yq_notice{color:var(--dsw-alias-state-success-primary,#16a34a);font-size:12px}.jbF1yq_empty{color:var(--dsw-alias-label-secondary,#555);text-align:center;padding:16px 0;font-size:12px}.jbF1yq_toolCell{display:inline-block;position:relative}.jbF1yq_toolCountButton{color:var(--dsw-alias-brand-primary,#4f46e5);cursor:pointer;background:0 0;border:none;border-radius:4px;min-width:22px;padding:1px 4px;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12px}.jbF1yq_toolCountButton:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,#0000000f);text-decoration:underline}.jbF1yq_toolCountButton:disabled{color:var(--dsw-alias-label-secondary,#555);cursor:default}.jbF1yq_toolPopover{z-index:30;background:var(--dsw-alias-bg-overlay,#fff);border:1px solid var(--dsw-alias-border-l3,#00000029);min-width:240px;max-width:380px;max-height:320px;box-shadow:0 8px 24px var(--dsw-alias-bg-mask-1,#0000002e);color:var(--dsw-alias-label-primary,#111);border-radius:8px;padding:8px;position:absolute;top:calc(100% + 4px);left:0;overflow:auto}.jbF1yq_toolPopoverTitle{color:var(--dsw-alias-label-primary,#111);border-bottom:1px solid var(--dsw-alias-border-l1,#0000000f);margin-bottom:6px;padding:2px 4px 6px;font-size:12px;font-weight:600}.jbF1yq_toolList{flex-direction:column;gap:2px;margin:0;padding:0;list-style:none;display:flex}.jbF1yq_toolList li{color:var(--dsw-alias-label-primary,#111);white-space:nowrap;text-overflow:ellipsis;border-radius:4px;padding:3px 6px;font-size:12px;overflow:hidden}.jbF1yq_toolList li:hover{background:var(--dsw-alias-interactive-bg-hover,#0000000f)}.jbF1yq_overlay{background:var(--dsw-alias-bg-mask-3,#0000007a);z-index:1000;justify-content:center;align-items:center;display:flex;position:fixed;inset:0}.jbF1yq_dialog{background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l3,#00000029);width:480px;max-width:calc(100vw - 40px);max-height:calc(100vh - 80px);box-shadow:0 8px 30px var(--dsw-alias-bg-mask-1,#0000003d);color:var(--dsw-alias-label-primary,#111);border-radius:10px;flex-direction:column;gap:10px;padding:16px 18px;display:flex;overflow:auto}.jbF1yq_dialogTitle{color:var(--dsw-alias-label-primary,#111);margin:0;font-size:14px;font-weight:600}.jbF1yq_modeSwitch{gap:6px;display:flex}.jbF1yq_modeButton{border:1px solid var(--dsw-alias-border-l2,#0000001f);color:var(--dsw-alias-label-secondary,#555);cursor:pointer;background:0 0;border-radius:6px;padding:4px 10px;font-size:12px}.jbF1yq_modeButton:hover{background:var(--dsw-alias-interactive-bg-hover,#0000000f)}.jbF1yq_modeButton[data-active]{border-color:var(--dsw-alias-brand-primary,#4f46e5);color:var(--dsw-alias-brand-primary,#4f46e5);background:var(--dsw-static-blue-100,#4f8cff1f)}.jbF1yq_field{flex-direction:column;gap:4px;display:flex}.jbF1yq_fieldLabel{color:var(--dsw-alias-label-secondary,#555);font-size:12px}.jbF1yq_fieldHint{color:var(--dsw-alias-label-tertiary,#888);font-size:11px}.jbF1yq_input{background:var(--dsw-specific-input-major,#0000000a);border:1px solid var(--dsw-alias-border-l2,#00000026);color:var(--dsw-alias-label-primary,#111);box-sizing:border-box;border-radius:6px;width:100%;padding:6px 8px;font-family:inherit;font-size:12px}.jbF1yq_input:focus{border-color:var(--dsw-alias-brand-primary,#4f46e5);outline:none}.jbF1yq_textarea{resize:vertical;min-height:64px;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12px;}.jbF1yq_select{width:100%;}.jbF1yq_dialogActions{justify-content:flex-end;gap:8px;margin-top:4px;display:flex}.jbF1yq_sessionList{flex-direction:column;gap:6px;display:flex}.jbF1yq_sessionRow{border:1px solid var(--dsw-alias-border-l1,#00000014);background:var(--dsw-alias-bg-layer-2,#00000008);color:var(--dsw-alias-label-primary,#111);border-radius:8px;align-items:center;gap:8px;padding:8px 10px;display:flex}.jbF1yq_sessionRowInfo{flex-direction:column;flex:1;gap:2px;min-width:0;display:flex}.jbF1yq_sessionRowName{color:var(--dsw-alias-label-primary,#111);font-size:13px;font-weight:500}.jbF1yq_sessionRowMeta{color:var(--dsw-alias-label-secondary,#555);font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11px}.jbF1yq_checkbox{accent-color:var(--dsw-alias-brand-primary,#4f46e5);flex:none;width:15px;height:15px}.jbF1yq_switch{background:var(--dsw-alias-interactive-bg-active,#0003);cursor:pointer;border:none;border-radius:999px;flex:none;width:34px;height:18px;padding:0;transition:background .15s;position:relative}.jbF1yq_switch:after{content:\"\";background:var(--dsw-static-neutral-00,#fff);border-radius:50%;width:14px;height:14px;transition:transform .15s;position:absolute;top:2px;left:2px}.jbF1yq_switch[data-on]{background:var(--dsw-alias-brand-primary,#4f46e5)}.jbF1yq_switch[data-on]:after{transform:translate(16px)}.jbF1yq_sessionHint{color:var(--dsw-alias-label-secondary,#555);font-size:12px}.jbF1yq_sessionFooter{align-items:center;gap:10px;margin-top:4px;display:flex}.jbF1yq_modeBadge{background:var(--dsw-alias-interactive-bg-hover,#0000000f);color:var(--dsw-alias-label-secondary,#555);border-radius:999px;padding:2px 8px;font-size:11px}.jbF1yq_modeBadge[data-custom]{background:var(--dsw-static-blue-100,#4f8cff26);color:var(--dsw-static-blue-600,#2563eb)}.jbF1yq_sessionSelector{display:inline-flex;position:relative}.jbF1yq_sessionSelectorButton{color:var(--dsw-alias-label-primary,#111);cursor:pointer;background:0 0;border:1px solid #0000;border-radius:6px;align-items:center;gap:5px;padding:3px 8px;font-size:12px;display:inline-flex}.jbF1yq_sessionSelectorButton:hover,.jbF1yq_sessionSelectorButton[data-open]{background:var(--dsw-alias-interactive-bg-hover,#0000000f);border-color:var(--dsw-alias-border-l2,#0000001f)}.jbF1yq_sessionSelectorIcon{color:var(--dsw-alias-brand-primary,#4f46e5);font-size:12px}.jbF1yq_sessionSelectorCount{background:var(--dsw-alias-brand-primary,#4f46e5);min-width:16px;height:16px;color:var(--dsw-static-neutral-00,#fff);border-radius:999px;justify-content:center;align-items:center;padding:0 4px;font-size:10px;font-weight:600;display:inline-flex}.jbF1yq_sessionSelectorPopover{z-index:40;background:var(--dsw-alias-bg-overlay,#fff);border:1px solid var(--dsw-alias-border-l3,#00000029);width:320px;max-width:min(320px,100vw - 16px);max-height:420px;box-shadow:0 8px 24px var(--dsw-alias-bg-mask-1,#0003);color:var(--dsw-alias-label-primary,#111);border-radius:10px;flex-direction:column;gap:8px;padding:10px;display:flex;position:absolute;top:calc(100% + 6px);left:0;overflow:auto}.jbF1yq_sessionSelectorTitle{color:var(--dsw-alias-label-secondary,#555);text-overflow:ellipsis;white-space:nowrap;font-size:11px;overflow:hidden}.jbF1yq_sessionSelectorActions{border-top:1px solid var(--dsw-alias-border-l1,#00000014);gap:8px;padding-top:8px;display:flex}.jbF1yq_fieldLabelRow{justify-content:space-between;align-items:center;gap:8px;display:flex}.jbF1yq_badge[data-oauth]{margin-left:6px}.jbF1yq_badge[data-oauth=need]{background:var(--dsw-alias-state-warn-primary,#b7791f);color:var(--dsw-alias-label-primary,#fff)}.jbF1yq_badge[data-oauth=ok]{background:var(--dsw-alias-state-success-primary,#2e7d32);color:var(--dsw-alias-label-primary,#fff)}.jbF1yq_oauthBadgeRow{margin-top:4px}button.jbF1yq_linkButton[data-oauth]{color:var(--dsw-alias-state-warn-primary,#b7791f)}.jbF1yq_oauthSteps{color:var(--dsw-alias-label-secondary,#888);margin:4px 0 0;padding-left:20px;font-size:13px;line-height:1.7}.jbF1yq_oauthStatusRow{align-items:center;gap:8px;min-height:20px;display:flex}";
		const tagId = "dsh-mcp/panel.module.css";
		if (typeof document !== "undefined" && document.querySelector("style[data-plugin-css=" + JSON.stringify(tagId) + "]") === null) {
			const tag = document.createElement("style");
			tag.dataset.plugin = "dsh-mcp";
			tag.dataset.pluginCss = tagId;
			tag.textContent = css;
			document.head.appendChild(tag);
		}
		var panel_module_css_default = {
			"actions": "jbF1yq_actions",
			"badge": "jbF1yq_badge",
			"cellMuted": "jbF1yq_cellMuted",
			"checkbox": "jbF1yq_checkbox",
			"dialog": "jbF1yq_dialog",
			"dialogActions": "jbF1yq_dialogActions",
			"dialogTitle": "jbF1yq_dialogTitle",
			"dshMcpSpin": "jbF1yq_dshMcpSpin",
			"empty": "jbF1yq_empty",
			"error": "jbF1yq_error",
			"field": "jbF1yq_field",
			"fieldHint": "jbF1yq_fieldHint",
			"fieldLabel": "jbF1yq_fieldLabel",
			"fieldLabelRow": "jbF1yq_fieldLabelRow",
			"fillBody": "jbF1yq_fillBody",
			"ghostButton": "jbF1yq_ghostButton",
			"inlineTest": "jbF1yq_inlineTest",
			"input": "jbF1yq_input",
			"linkButton": "jbF1yq_linkButton",
			"modeBadge": "jbF1yq_modeBadge",
			"modeButton": "jbF1yq_modeButton",
			"modeSwitch": "jbF1yq_modeSwitch",
			"mono": "jbF1yq_mono",
			"notice": "jbF1yq_notice",
			"oauthBadgeRow": "jbF1yq_oauthBadgeRow",
			"oauthStatusRow": "jbF1yq_oauthStatusRow",
			"oauthSteps": "jbF1yq_oauthSteps",
			"overlay": "jbF1yq_overlay",
			"panel": "jbF1yq_panel",
			"panelContent": "jbF1yq_panelContent",
			"select": "jbF1yq_select",
			"sessionFooter": "jbF1yq_sessionFooter",
			"sessionHint": "jbF1yq_sessionHint",
			"sessionList": "jbF1yq_sessionList",
			"sessionRow": "jbF1yq_sessionRow",
			"sessionRowInfo": "jbF1yq_sessionRowInfo",
			"sessionRowMeta": "jbF1yq_sessionRowMeta",
			"sessionRowName": "jbF1yq_sessionRowName",
			"sessionSelector": "jbF1yq_sessionSelector",
			"sessionSelectorActions": "jbF1yq_sessionSelectorActions",
			"sessionSelectorButton": "jbF1yq_sessionSelectorButton",
			"sessionSelectorCount": "jbF1yq_sessionSelectorCount",
			"sessionSelectorIcon": "jbF1yq_sessionSelectorIcon",
			"sessionSelectorPopover": "jbF1yq_sessionSelectorPopover",
			"sessionSelectorTitle": "jbF1yq_sessionSelectorTitle",
			"settingsPage": "jbF1yq_settingsPage",
			"spinner": "jbF1yq_spinner",
			"switch": "jbF1yq_switch",
			"tab": "jbF1yq_tab",
			"tabBar": "jbF1yq_tabBar",
			"table": "jbF1yq_table",
			"textarea": "jbF1yq_textarea",
			"toolCell": "jbF1yq_toolCell",
			"toolCountButton": "jbF1yq_toolCountButton",
			"toolList": "jbF1yq_toolList",
			"toolPopover": "jbF1yq_toolPopover",
			"toolPopoverTitle": "jbF1yq_toolPopoverTitle",
			"toolbar": "jbF1yq_toolbar"
		};
		//#endregion
		//#region src/client/panel/ServerFormDialog.tsx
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
		/** Parse "KEY=VALUE" lines into a record (invalid lines are dropped). */
		function parsePairs(lines, separator) {
			const record = {};
			for (const raw of lines.split(/\r?\n/)) {
				const line = raw.trim();
				if (line === "") continue;
				const index = line.search(separator);
				if (index < 0) continue;
				const key = line.slice(0, index).trim();
				const value = line.slice(index + 1).trim();
				if (key === "") continue;
				record[key] = value;
			}
			return record;
		}
		/** "KEY: VALUE" lines from a header record. */
		function headersToLines(record) {
			if (record === void 0) return "";
			return Object.entries(record).map(([key, value]) => `${key}: ${value}`).join("\n");
		}
		/** "KEY=VALUE" lines from an env record. */
		function envToLines(record) {
			if (record === void 0) return "";
			return Object.entries(record).map(([key, value]) => `${key}=${value}`).join("\n");
		}
		/** The add/edit dialog. */
		function ServerFormDialog({ api, state, onClose, onSaved, onError }) {
			const editing = state.mode === "edit" ? state.server : void 0;
			const [inputMode, setInputMode] = (0, react.useState)("form");
			const [detail, setDetail] = (0, react.useState)(null);
			const [detailError, setDetailError] = (0, react.useState)(null);
			const [id, setId] = (0, react.useState)(editing?.id ?? "");
			const [name, setName] = (0, react.useState)(editing?.name ?? "");
			const [transportType, setTransportType] = (0, react.useState)(editing?.transportType ?? "stdio");
			const [command, setCommand] = (0, react.useState)(editing?.transportDetail.command ?? "");
			const [argsText, setArgsText] = (0, react.useState)("");
			const [envText, setEnvText] = (0, react.useState)("");
			const [cwd, setCwd] = (0, react.useState)("");
			const [url, setUrl] = (0, react.useState)(editing?.transportDetail.url ?? "");
			const [headersText, setHeadersText] = (0, react.useState)("");
			const [timeout, setTimeoutMs] = (0, react.useState)(editing?.toolCallTimeoutMs ?? 6e4);
			const [oauthEnabled, setOauthEnabled] = (0, react.useState)(false);
			const [jsonText, setJsonText] = (0, react.useState)("");
			const [saving, setSaving] = (0, react.useState)(false);
			const [copied, setCopied] = (0, react.useState)(false);
			const loadDetail = (0, react.useCallback)(async () => {
				if (editing === void 0) return;
				try {
					const entry = await api.getServerDetail(editing.id);
					setDetail(entry);
					setDetailError(null);
					setCommand(entry.transport.type === "stdio" ? entry.transport.command : command);
					if (entry.transport.type === "stdio") {
						setArgsText(entry.transport.args.join("\n"));
						setEnvText(envToLines(entry.transport.env));
						setCwd(entry.transport.cwd);
					} else {
						setUrl(entry.transport.url);
						setHeadersText(headersToLines(entry.transport.headers));
					}
					setOauthEnabled(entry.oauth?.enabled ?? false);
				} catch (cause) {
					setDetailError(errorMessage(cause));
				}
			}, [editing, api]);
			(0, react.useEffect)(() => {
				if (state.mode === "edit") loadDetail();
			}, [state.mode, loadDetail]);
			/** Normalize a parsed JSON item into a create payload (or throw). */
			const normalizeJsonItem = (item, index) => {
				if (typeof item !== "object" || item === null || Array.isArray(item)) throw new Error(`第 ${index + 1} 项不是对象`);
				const record = item;
				const payload = {};
				if (record.id !== void 0) payload.id = String(record.id);
				if (record.name !== void 0) payload.name = String(record.name);
				if (record.enabled !== void 0) payload.enabled = Boolean(record.enabled);
				if (record.toolCallTimeoutMs !== void 0) payload.toolCallTimeoutMs = Number(record.toolCallTimeoutMs);
				payload.transport = record.transport;
				return payload;
			};
			const saveFromForm = async () => {
				if (id.trim() === "" || name.trim() === "") {
					onError(tt("form.required"));
					return;
				}
				if (!/^[A-Za-z0-9_-]{1,32}$/.test(id.trim())) {
					onError(tt("form.idInvalid"));
					return;
				}
				const payload = {
					name: name.trim(),
					toolCallTimeoutMs: Number(timeout) || 6e4
				};
				if (transportType === "stdio") {
					if (command.trim() === "") {
						onError(tt("form.required"));
						return;
					}
					payload.transport = {
						type: "stdio",
						command: command.trim(),
						args: argsText.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== ""),
						env: parsePairs(envText, /=/),
						cwd: cwd.trim()
					};
				} else {
					if (url.trim() === "") {
						onError(tt("form.required"));
						return;
					}
					let parsed;
					try {
						parsed = new URL(url.trim());
					} catch {
						onError(tt("form.urlInvalid"));
						return;
					}
					payload.transport = {
						type: transportType,
						url: parsed.toString(),
						headers: parsePairs(headersText, /:/)
					};
					payload.oauth = { enabled: oauthEnabled };
				}
				if (state.mode === "create") await api.createServer({
					...payload,
					id: id.trim()
				});
				else await api.updateServer(editing.id, payload);
			};
			const saveFromJson = async () => {
				let parsed;
				try {
					parsed = JSON.parse(jsonText);
				} catch (cause) {
					onError(tt("form.json.invalid", { error: errorMessage(cause) }));
					return;
				}
				const items = Array.isArray(parsed) ? parsed : [parsed];
				if (items.length === 0) {
					onError(tt("form.json.empty"));
					return;
				}
				for (const [index, item] of items.entries()) {
					let payload;
					try {
						payload = normalizeJsonItem(item, index);
					} catch (cause) {
						onError(tt("form.json.itemError", { error: errorMessage(cause) }));
						return;
					}
					await api.createServer(payload);
				}
			};
			const save = async () => {
				setSaving(true);
				try {
					if (inputMode === "json") await saveFromJson();
					else await saveFromForm();
					onSaved();
				} catch (error) {
					onError(errorMessage(error));
				} finally {
					setSaving(false);
				}
			};
			const copyJson = async () => {
				if (detail === null) return;
				try {
					await navigator.clipboard.writeText(JSON.stringify(detail, null, 2));
					setCopied(true);
					setTimeout(() => {
						setCopied(false);
					}, 1500);
				} catch {
					onError(tt("form.json.copyFailed"));
				}
			};
			const jsonView = detail === null ? detailError ?? tt("common.loading") : JSON.stringify(detail, null, 2);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: panel_module_css_default.overlay,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: panel_module_css_default.dialog,
					role: "dialog",
					"aria-modal": "true",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
							className: panel_module_css_default.dialogTitle,
							children: state.mode === "create" ? tt("form.title.create") : tt("form.title.edit", { id: editing.id })
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: panel_module_css_default.modeSwitch,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: panel_module_css_default.modeButton,
								"data-active": inputMode === "form" ? "" : void 0,
								onClick: () => {
									setInputMode("form");
								},
								children: tt("form.mode.form")
							}), state.mode === "create" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: panel_module_css_default.modeButton,
								"data-active": inputMode === "json" ? "" : void 0,
								onClick: () => {
									setInputMode("json");
								},
								children: tt("form.mode.json")
							}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: panel_module_css_default.modeButton,
								"data-active": inputMode === "view" ? "" : void 0,
								onClick: () => {
									setInputMode("view");
								},
								children: tt("form.mode.viewJson")
							})]
						}),
						inputMode === "json" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: panel_module_css_default.field,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
									className: panel_module_css_default.fieldLabel,
									children: tt("form.json.label")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
									className: panel_module_css_default.textarea,
									rows: 12,
									value: jsonText,
									placeholder: tt("form.json.placeholder"),
									onChange: (event) => {
										setJsonText(event.target.value);
									}
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: panel_module_css_default.fieldHint,
									children: tt("form.json.hint")
								})
							]
						}) : inputMode === "view" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: panel_module_css_default.field,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: panel_module_css_default.fieldLabelRow,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
										className: panel_module_css_default.fieldLabel,
										children: tt("form.json.viewLabel")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: panel_module_css_default.linkButton,
										disabled: detail === null,
										onClick: () => {
											copyJson();
										},
										children: copied ? tt("form.json.copied") : tt("form.json.copy")
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
									className: panel_module_css_default.textarea,
									rows: 14,
									readOnly: true,
									value: jsonView
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: panel_module_css_default.fieldHint,
									children: tt("form.json.viewHint")
								})
							]
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: panel_module_css_default.field,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
										className: panel_module_css_default.fieldLabel,
										children: tt("form.id")
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										className: panel_module_css_default.input,
										value: id,
										disabled: editing !== void 0,
										placeholder: "filesystem",
										onChange: (event) => {
											setId(event.target.value);
										}
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: panel_module_css_default.fieldHint,
										children: tt("form.idHint")
									})
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: panel_module_css_default.field,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
										className: panel_module_css_default.fieldLabel,
										children: tt("form.name")
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										className: panel_module_css_default.input,
										value: name,
										placeholder: "本地文件系统",
										onChange: (event) => {
											setName(event.target.value);
										}
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: panel_module_css_default.fieldHint,
										children: tt("form.nameHint")
									})
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: panel_module_css_default.field,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
									className: panel_module_css_default.fieldLabel,
									children: tt("form.transport")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
									className: panel_module_css_default.select,
									value: transportType,
									onChange: (event) => {
										setTransportType(event.target.value);
									},
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "stdio",
											children: tt("form.transport.stdio")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "streamable-http",
											children: tt("form.transport.http")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "sse",
											children: tt("form.transport.sse")
										})
									]
								})]
							}),
							transportType === "stdio" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: panel_module_css_default.field,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
											className: panel_module_css_default.fieldLabel,
											children: tt("form.command")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
											className: panel_module_css_default.input,
											value: command,
											placeholder: "npx -y @modelcontextprotocol/server-filesystem",
											onChange: (event) => {
												setCommand(event.target.value);
											}
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: panel_module_css_default.fieldHint,
											children: tt("form.commandHint")
										})
									]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: panel_module_css_default.field,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
										className: panel_module_css_default.fieldLabel,
										children: tt("form.args")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
										className: panel_module_css_default.textarea,
										value: argsText,
										placeholder: "--allowed-dir\n~/Documents",
										onChange: (event) => {
											setArgsText(event.target.value);
										}
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: panel_module_css_default.field,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
										className: panel_module_css_default.fieldLabel,
										children: tt("form.env")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
										className: panel_module_css_default.textarea,
										value: envText,
										placeholder: "AMAP_MAPS_API_KEY=xxx",
										onChange: (event) => {
											setEnvText(event.target.value);
										}
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: panel_module_css_default.field,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
											className: panel_module_css_default.fieldLabel,
											children: tt("form.cwd")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
											className: panel_module_css_default.input,
											value: cwd,
											placeholder: "~/",
											onChange: (event) => {
												setCwd(event.target.value);
											}
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: panel_module_css_default.fieldHint,
											children: tt("form.cwdHint")
										})
									]
								})
							] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: panel_module_css_default.field,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
											className: panel_module_css_default.fieldLabel,
											children: tt("form.url")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
											className: panel_module_css_default.input,
											value: url,
											placeholder: "http://127.0.0.1:3001/mcp",
											onChange: (event) => {
												setUrl(event.target.value);
											}
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: panel_module_css_default.fieldHint,
											children: tt("form.urlHint")
										})
									]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: panel_module_css_default.field,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
											className: panel_module_css_default.fieldLabel,
											children: tt("form.headers")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
											className: panel_module_css_default.textarea,
											value: headersText,
											placeholder: "Authorization: Bearer xxx",
											onChange: (event) => {
												setHeadersText(event.target.value);
											}
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: panel_module_css_default.fieldHint,
											children: tt("form.headersHint")
										})
									]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: panel_module_css_default.field,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: panel_module_css_default.fieldLabelRow,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
											className: panel_module_css_default.fieldLabel,
											children: tt("form.oauth.enabled")
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											type: "button",
											className: panel_module_css_default.switch,
											"data-on": oauthEnabled ? "" : void 0,
											"aria-label": oauthEnabled ? tt("form.oauth.on") : tt("form.oauth.off"),
											onClick: () => {
												setOauthEnabled((prev) => !prev);
											}
										})]
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: panel_module_css_default.fieldHint,
										children: tt("form.oauth.hint")
									})]
								})
							] }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: panel_module_css_default.field,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
										className: panel_module_css_default.fieldLabel,
										children: tt("form.timeout")
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										className: panel_module_css_default.input,
										type: "number",
										min: 1e3,
										step: 1e3,
										value: timeout,
										onChange: (event) => {
											setTimeoutMs(Number(event.target.value));
										}
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: panel_module_css_default.fieldHint,
										children: tt("form.timeoutHint")
									})
								]
							})
						] }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: panel_module_css_default.dialogActions,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: panel_module_css_default.ghostButton,
								onClick: onClose,
								children: tt("form.cancel")
							}), inputMode !== "view" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: panel_module_css_default.ghostButton,
								disabled: saving,
								onClick: () => {
									save();
								},
								children: tt("form.save")
							})]
						})
					]
				})
			});
		}
		//#endregion
		//#region src/client/panel/OAuthAuthorizeDialog.tsx
		/**
		* OAuth authorization panel (zcode-style): after the backend starts the
		* flow, this dialog shows the authorization URL and lets the user open it
		* in the browser of their choice (or copy it). It polls the backend until
		* the token arrives (or the flow fails).
		*/
		/** The zcode-style authorization dialog. */
		function OAuthAuthorizeDialog({ api, state, onDone, onClose }) {
			const [copied, setCopied] = (0, react.useState)(false);
			const [status, setStatus] = (0, react.useState)("pending");
			const [error, setError] = (0, react.useState)(null);
			const doneRef = (0, react.useRef)(false);
			const poll = (0, react.useCallback)(async () => {
				try {
					const result = await api.oauthStatus(state.serverId);
					if (result.authorized) {
						setStatus("authorized");
						doneRef.current = true;
						return;
					}
					if (result.status === "error") {
						setStatus("error");
						setError(result.error ?? tt("servers.oauth.error", { error: "" }));
						doneRef.current = true;
					}
				} catch (cause) {}
			}, [api, state.serverId]);
			(0, react.useEffect)(() => {
				let alive = true;
				const timer = setInterval(() => {
					if (alive && !doneRef.current) poll();
				}, 1500);
				poll();
				return () => {
					alive = false;
					clearInterval(timer);
				};
			}, [poll]);
			const copyUrl = async () => {
				try {
					await navigator.clipboard.writeText(state.url);
					setCopied(true);
					setTimeout(() => {
						setCopied(false);
					}, 1500);
				} catch {
					setError(tt("form.json.copyFailed"));
				}
			};
			const openExternal = () => {
				window.open(state.url, "_blank", "noopener");
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: panel_module_css_default.overlay,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: panel_module_css_default.dialog,
					role: "dialog",
					"aria-modal": "true",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
							className: panel_module_css_default.dialogTitle,
							children: tt("oauth.dialog.title", { name: state.name })
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: panel_module_css_default.field,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
								className: panel_module_css_default.fieldLabel,
								children: tt("oauth.dialog.step")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("ol", {
								className: panel_module_css_default.oauthSteps,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", { children: tt("oauth.dialog.step1") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", { children: tt("oauth.dialog.step2") })]
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: panel_module_css_default.field,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
									className: panel_module_css_default.fieldLabel,
									children: tt("oauth.dialog.urlLabel")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
									className: panel_module_css_default.textarea,
									rows: 3,
									readOnly: true,
									value: state.url
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: panel_module_css_default.fieldLabelRow,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: panel_module_css_default.ghostButton,
										onClick: () => {
											copyUrl();
										},
										children: copied ? tt("form.json.copied") : tt("oauth.dialog.copy")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: panel_module_css_default.ghostButton,
										onClick: openExternal,
										children: tt("oauth.dialog.open")
									})]
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: panel_module_css_default.field,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: panel_module_css_default.oauthStatusRow,
								children: [
									status === "pending" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: panel_module_css_default.spinner,
											"aria-hidden": "true"
										}),
										" ",
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: panel_module_css_default.cellMuted,
											children: tt("oauth.dialog.waiting")
										})
									] }),
									status === "authorized" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: panel_module_css_default.badge,
										"data-oauth": "ok",
										children: tt("oauth.dialog.done")
									}),
									status === "error" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: panel_module_css_default.badge,
										"data-status": "failed",
										children: tt("oauth.dialog.failed")
									})
								]
							}), status === "error" && error !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: panel_module_css_default.error,
								children: error
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: panel_module_css_default.dialogActions,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: panel_module_css_default.ghostButton,
								onClick: onClose,
								children: tt("form.cancel")
							}), status === "authorized" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: panel_module_css_default.ghostButton,
								onClick: onDone,
								children: tt("oauth.dialog.finish")
							})]
						})
					]
				})
			});
		}
		//#endregion
		//#region src/client/panel/ServersTab.tsx
		/**
		* Servers tab: the server table with enable toggles, add/edit/delete, one-shot
		* connection test, and a tool-list popup on the tool count.
		*/
		/** The executable only: the first whitespace-delimited token of a stdio command. */
		function firstToken(command) {
			if (command === void 0 || command === "") return "-";
			return command.trim().split(/\s+/)[0] ?? "-";
		}
		/** The servers table plus its toolbar and dialogs. */
		function ServersTab({ api }) {
			const [servers, setServers] = (0, react.useState)(null);
			const [error, setError] = (0, react.useState)(null);
			const [dialog, setDialog] = (0, react.useState)(null);
			const [tests, setTests] = (0, react.useState)({});
			/** Server id whose tool list popup is open. */
			const [toolsOpen, setToolsOpen] = (0, react.useState)(null);
			/** Server id currently running an OAuth authorization flow. */
			const [authorizing, setAuthorizing] = (0, react.useState)(null);
			/** Open OAuth authorization panel. */
			const [oauthDialog, setOauthDialog] = (0, react.useState)(null);
			const seqRef = (0, react.useRef)(0);
			const load = (0, react.useCallback)(async () => {
				const seq = ++seqRef.current;
				try {
					const list = await api.listServers();
					if (seq !== seqRef.current) return;
					setServers(list);
					setError(null);
				} catch (cause) {
					if (seq !== seqRef.current) return;
					setError(errorMessage(cause));
				}
			}, [api]);
			(0, react.useEffect)(() => {
				load();
			}, [load]);
			(0, react.useEffect)(() => {
				if (toolsOpen === null) return;
				const onDown = (event) => {
					const target = event.target;
					if (target !== null && target.closest("[data-mcp-toolpop]") === null) setToolsOpen(null);
				};
				document.addEventListener("mousedown", onDown);
				return () => {
					document.removeEventListener("mousedown", onDown);
				};
			}, [toolsOpen]);
			const toggle = async (server) => {
				try {
					await api.updateServer(server.id, { enabled: !server.enabled });
					load();
				} catch (cause) {
					setError(tt("servers.toggleFailed", { error: errorMessage(cause) }));
				}
			};
			const runTest = async (id) => {
				setTests((prev) => ({
					...prev,
					[id]: { running: true }
				}));
				try {
					const result = await api.testServer(id);
					setTests((prev) => ({
						...prev,
						[id]: {
							running: false,
							result
						}
					}));
				} catch (cause) {
					setTests((prev) => ({
						...prev,
						[id]: {
							running: false,
							result: {
								ok: false,
								error: errorMessage(cause)
							}
						}
					}));
				}
			};
			const authorize = async (server) => {
				setAuthorizing(server.id);
				try {
					if (server.oauth?.authorized === true) await api.resetOAuth(server.id);
					const start = await api.startOAuth(server.id);
					if (start.status === "error") {
						setError(tt("servers.oauth.error", { error: start.error ?? "" }));
						setAuthorizing(null);
						return;
					}
					if (start.status === "authorized") {
						load();
						setAuthorizing(null);
						return;
					}
					setOauthDialog({
						serverId: server.id,
						name: server.name,
						url: start.authorizationUrl ?? ""
					});
					setAuthorizing(null);
				} catch (cause) {
					setAuthorizing(null);
					setError(tt("servers.oauth.error", { error: errorMessage(cause) }));
				}
			};
			const remove = async (server) => {
				if (!window.confirm(tt("servers.deleteConfirm", {
					name: server.name,
					id: server.id
				}))) return;
				try {
					await api.deleteServer(server.id);
					load();
				} catch (cause) {
					setError(errorMessage(cause));
				}
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: panel_module_css_default.fillBody,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: panel_module_css_default.toolbar,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							type: "button",
							className: panel_module_css_default.ghostButton,
							onClick: () => {
								setDialog({ mode: "create" });
							},
							children: ["+ ", tt("servers.add")]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: panel_module_css_default.ghostButton,
							onClick: () => {
								load();
							},
							children: tt("servers.refresh")
						})]
					}),
					error !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: panel_module_css_default.error,
						children: error
					}),
					servers === null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: panel_module_css_default.empty,
						children: tt("common.loading")
					}) : servers.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: panel_module_css_default.empty,
						children: tt("servers.empty")
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("table", {
						className: panel_module_css_default.table,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: tt("servers.col.id") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: tt("servers.col.name") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: tt("servers.col.transport") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: tt("servers.col.status") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: tt("servers.col.tools") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: tt("servers.col.enabled") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: tt("servers.col.actions") })
						] }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tbody", { children: servers.map((server) => {
							const test = tests[server.id];
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
									className: panel_module_css_default.mono,
									children: server.id
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: server.name }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("td", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: panel_module_css_default.badge,
									"data-kind": server.transportType,
									children: server.transportType === "stdio" ? tt("servers.stdio") : server.transportType === "sse" ? tt("servers.sse") : tt("servers.http")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: panel_module_css_default.cellMuted,
									title: server.transportType === "stdio" ? server.transportDetail.command : server.transportDetail.url,
									children: [" ", server.transportType === "stdio" ? firstToken(server.transportDetail.command) : server.transportDetail.url]
								})] }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("td", { children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: panel_module_css_default.badge,
										"data-status": server.status,
										children: server.status === "" ? tt("servers.status.disconnected") : tt(`servers.status.${server.status}`)
									}),
									server.error !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: panel_module_css_default.cellMuted,
										title: server.error,
										children: server.error.slice(0, 60)
									}),
									server.oauth !== void 0 && server.oauth.enabled && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: panel_module_css_default.oauthBadgeRow,
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: panel_module_css_default.badge,
											"data-oauth": server.oauth.authorized ? "ok" : "need",
											children: server.oauth.authorized ? tt("servers.oauth.authorized") : tt("servers.oauth.need")
										})
									})
								] }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: panel_module_css_default.toolCell,
									"data-mcp-toolpop": true,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: panel_module_css_default.toolCountButton,
										disabled: server.toolNames.length === 0,
										title: server.toolNames.length > 0 ? tt("servers.tools.hint") : tt("servers.tools.empty"),
										onClick: () => {
											setToolsOpen((prev) => prev === server.id ? null : server.id);
										},
										children: server.toolNames.length
									}), toolsOpen === server.id && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: panel_module_css_default.toolPopover,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: panel_module_css_default.toolPopoverTitle,
											children: [
												server.id,
												" · ",
												server.toolNames.length,
												" 个工具"
											]
										}), server.toolNames.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
											className: panel_module_css_default.empty,
											children: tt("servers.tools.empty")
										}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
											className: panel_module_css_default.toolList,
											children: server.toolNames.map((name) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", {
												className: panel_module_css_default.mono,
												title: name,
												children: name
											}, name))
										})]
									})]
								}) }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: panel_module_css_default.switch,
									"data-on": server.enabled ? "" : void 0,
									"aria-label": server.enabled ? tt("servers.enabled.on") : tt("servers.enabled.off"),
									onClick: () => {
										toggle(server);
									}
								}) }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: panel_module_css_default.actions,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											type: "button",
											className: panel_module_css_default.linkButton,
											disabled: test?.running === true,
											onClick: () => {
												runTest(server.id);
											},
											children: test?.running === true ? tt("servers.testing") : tt("servers.test")
										}),
										test?.running === true && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: panel_module_css_default.spinner,
											"aria-hidden": "true"
										}),
										test?.running === false && test.result !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: panel_module_css_default.inlineTest,
											"data-status": test.result.ok ? "ok" : "fail",
											children: test.result.ok ? tt("servers.testingOk", {
												count: test.result.toolCount ?? 0,
												latency: test.result.latencyMs ?? 0
											}) : tt("servers.testingFail", { error: test.result.error ?? "" })
										}),
										server.transportType !== "stdio" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											type: "button",
											className: panel_module_css_default.linkButton,
											"data-oauth": true,
											disabled: authorizing === server.id,
											title: server.oauth?.authorized === true ? tt("servers.oauth.reauthorizeHint") : tt("servers.oauth.startHint"),
											onClick: () => {
												authorize(server);
											},
											children: authorizing === server.id ? tt("servers.oauth.authorizing") : server.oauth?.authorized === true ? tt("servers.oauth.reauthorize") : tt("servers.oauth.authorize")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											type: "button",
											className: panel_module_css_default.linkButton,
											onClick: () => {
												setDialog({
													mode: "edit",
													server
												});
											},
											children: tt("servers.edit")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											type: "button",
											className: panel_module_css_default.linkButton,
											"data-danger": true,
											onClick: () => {
												remove(server);
											},
											children: tt("servers.delete")
										})
									]
								}) })
							] }, server.id);
						}) })]
					}),
					oauthDialog !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(OAuthAuthorizeDialog, {
						api,
						state: oauthDialog,
						onClose: () => {
							setOauthDialog(null);
						},
						onDone: () => {
							setOauthDialog(null);
							load();
						}
					}),
					dialog !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ServerFormDialog, {
						api,
						state: dialog,
						onClose: () => {
							setDialog(null);
						},
						onSaved: () => {
							setDialog(null);
							load();
						},
						onError: (message) => {
							setError(message);
						}
					})
				]
			});
		}
		//#endregion
		//#region src/client/panel/SessionTab.tsx
		/**
		* Session tab: choose which MCP servers the CURRENT session connects to.
		* The current session id rides the framework useSessions hook (re-renders on
		* selection change); the panel reads the host's stored selection and writes
		* changes through the API immediately.
		*/
		/** The session connection tab. */
		function SessionTab({ api, useSessions }) {
			useSessions((state) => state);
			const sessionId = useSessions((state) => state.current);
			const [servers, setServers] = (0, react.useState)(null);
			const [selection, setSelection] = (0, react.useState)(null);
			const [notice, setNotice] = (0, react.useState)(null);
			const [error, setError] = (0, react.useState)(null);
			const [saving, setSaving] = (0, react.useState)(false);
			const load = (0, react.useCallback)(async (session) => {
				if (session === void 0) {
					setServers(null);
					setSelection(null);
					return;
				}
				try {
					const [serverList, stored] = await Promise.all([api.listServers(), api.getSessionSelection(session)]);
					setServers(serverList);
					setSelection({
						stored: stored.serverIds,
						effective: stored.serverIds ?? stored.defaultServerIds
					});
					setError(null);
				} catch (cause) {
					setError(errorMessage(cause));
				}
			}, [api]);
			(0, react.useEffect)(() => {
				load(sessionId);
			}, [sessionId, load]);
			const save = async (ids) => {
				if (sessionId === void 0) return;
				setSaving(true);
				try {
					await api.setSessionSelection(sessionId, ids);
					setSelection({
						stored: ids,
						effective: ids
					});
					setNotice(tt("session.saved", { count: ids.length }));
				} catch (cause) {
					setError(tt("session.saveFailed", { error: errorMessage(cause) }));
				} finally {
					setSaving(false);
				}
			};
			const toggleServer = async (id) => {
				if (sessionId === void 0) return;
				const next = (selection?.effective ?? []).includes(id) ? (selection?.effective ?? []).filter((candidate) => candidate !== id) : [...selection?.effective ?? [], id];
				setSelection((prev) => prev === null ? prev : {
					stored: prev.stored,
					effective: next
				});
				await save(next);
			};
			const effectiveIds = selection?.effective ?? [];
			const custom = selection !== null && selection.stored !== null;
			const enabledServers = servers?.filter((server) => server.enabled) ?? [];
			const rows = servers === null ? [] : enabledServers.length === servers.length ? servers : [...enabledServers, ...servers.filter((server) => !server.enabled && effectiveIds.includes(server.id))];
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: panel_module_css_default.fillBody,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: panel_module_css_default.cellMuted,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: panel_module_css_default.mono,
							children: tt("session.current", { id: sessionId ?? "(none)" })
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: panel_module_css_default.sessionHint,
						children: tt("session.hint")
					}),
					error !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: panel_module_css_default.error,
						children: error
					}),
					notice !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: panel_module_css_default.notice,
						children: notice
					}),
					servers === null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: panel_module_css_default.empty,
						children: tt("common.loading")
					}) : rows.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: panel_module_css_default.empty,
						children: tt("session.empty")
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: panel_module_css_default.sessionList,
						children: rows.map((server) => {
							const checked = effectiveIds.includes(server.id);
							const disabled = !server.enabled;
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: panel_module_css_default.sessionRow,
								style: disabled ? { opacity: .55 } : void 0,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									type: "checkbox",
									className: panel_module_css_default.checkbox,
									checked,
									disabled: disabled || saving,
									onChange: () => {
										toggleServer(server.id);
									}
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: panel_module_css_default.sessionRowInfo,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: panel_module_css_default.sessionRowName,
										children: server.name
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: panel_module_css_default.sessionRowMeta,
										children: [
											server.id,
											" · ",
											server.transportType,
											" · ",
											server.toolCount,
											" 个工具"
										]
									})]
								})]
							}, server.id);
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: panel_module_css_default.sessionFooter,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: panel_module_css_default.modeBadge,
								"data-custom": custom ? "" : void 0,
								children: custom ? tt("session.custom") : tt("session.default")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: panel_module_css_default.ghostButton,
								disabled: saving || servers === null,
								onClick: () => {
									save(enabledServers.map((server) => server.id));
								},
								children: tt("session.all")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: panel_module_css_default.ghostButton,
								disabled: saving || servers === null,
								onClick: () => {
									save([]);
								},
								children: tt("session.none")
							}),
							saving && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: panel_module_css_default.spinner,
								"aria-hidden": "true"
							})
						]
					})
				]
			});
		}
		//#endregion
		//#region src/client/panel/McpPanel.tsx
		/**
		* The MCP management panel body: a two-tab bar (servers / session) and the
		* active tab's content. Rendered inside the settings 'mcp' section — the
		* settings shell owns the page chrome, navigation, and close.
		*/
		/** The tab bar definition (labels resolved at render time). */
		const TABS = [{
			id: "servers",
			label: () => tt("tab.servers")
		}, {
			id: "session",
			label: () => tt("tab.session")
		}];
		/** The tabbed MCP panel. */
		function McpPanel({ api, useSessions }) {
			const [activeTab, setActiveTab] = (0, react.useState)("servers");
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: panel_module_css_default.panel,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: panel_module_css_default.tabBar,
					role: "tablist",
					children: TABS.map((tab) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						role: "tab",
						"aria-selected": activeTab === tab.id,
						"data-active": activeTab === tab.id ? "" : void 0,
						className: panel_module_css_default.tab,
						onClick: () => {
							setActiveTab(tab.id);
						},
						children: tab.label()
					}, tab.id))
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: panel_module_css_default.panelContent,
					children: [activeTab === "servers" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ServersTab, { api }), activeTab === "session" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SessionTab, {
						api,
						useSessions
					})]
				})]
			});
		}
		//#endregion
		//#region src/client/panel/McpSettingsSection.tsx
		/** The MCP settings page body. */
		function McpSettingsSection(props) {
			const { api, useSessions } = props;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: panel_module_css_default.settingsPage,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(McpPanel, {
					api,
					useSessions
				})
			});
		}
		//#endregion
		//#region src/client/panel/McpSessionSelector.tsx
		/**
		* Per-session MCP selector in the session bar (conversation header actions).
		* Shows the MCP servers added in the plugin; the user checks which ones THIS
		* session connects to. Unselected servers are not used in this session (their
		* tools are not registered for this session's agent). Changes apply
		* immediately through the host API.
		*/
		/** The session-bar MCP selector. */
		function McpSessionSelector(props) {
			const { sessionId, api } = props;
			const [open, setOpen] = (0, react.useState)(false);
			const [servers, setServers] = (0, react.useState)(null);
			const [selected, setSelected] = (0, react.useState)([]);
			const [loading, setLoading] = (0, react.useState)(false);
			const [error, setError] = (0, react.useState)(null);
			/** Popover horizontal alignment: 'left' = left edge under the button (expand right), 'right' = right edge under the button (expand left). */
			const [popAlign, setPopAlign] = (0, react.useState)("left");
			const rootRef = (0, react.useRef)(null);
			const load = (0, react.useCallback)(async () => {
				if (sessionId === void 0) return;
				try {
					const [serverList, stored] = await Promise.all([api.listServers(), api.getSessionSelection(sessionId)]);
					setServers(serverList);
					setSelected(stored.serverIds ?? stored.defaultServerIds);
					setError(null);
				} catch (cause) {
					setError(errorMessage(cause));
				}
			}, [api, sessionId]);
			(0, react.useEffect)(() => {
				load();
			}, [load]);
			(0, react.useEffect)(() => {
				if (!open) return;
				const measure = () => {
					const button = rootRef.current?.querySelector("button");
					if (button === null || button === void 0) return;
					const rect = button.getBoundingClientRect();
					const viewport = window.innerWidth;
					const POPOVER_WIDTH = 320;
					const spaceRight = viewport - rect.left;
					const spaceLeft = rect.right;
					setPopAlign(spaceRight >= POPOVER_WIDTH || spaceRight >= spaceLeft ? "left" : "right");
				};
				measure();
				window.addEventListener("resize", measure);
				return () => {
					window.removeEventListener("resize", measure);
				};
			}, [open]);
			(0, react.useEffect)(() => {
				if (!open) return;
				const onDown = (event) => {
					if (rootRef.current !== null && !rootRef.current.contains(event.target)) setOpen(false);
				};
				document.addEventListener("mousedown", onDown);
				return () => {
					document.removeEventListener("mousedown", onDown);
				};
			}, [open]);
			const apply = async (ids) => {
				if (sessionId === void 0) return;
				setSelected(ids);
				setLoading(true);
				try {
					await api.setSessionSelection(sessionId, ids);
					setError(null);
				} catch (cause) {
					setError(errorMessage(cause));
				} finally {
					setLoading(false);
				}
			};
			const toggle = (id) => {
				const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
				apply(next);
			};
			const rows = servers ?? [];
			const enabledRows = rows.filter((server) => server.enabled);
			const disabledRows = rows.filter((server) => !server.enabled);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: panel_module_css_default.sessionSelector,
				ref: rootRef,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
					type: "button",
					className: panel_module_css_default.sessionSelectorButton,
					"data-open": open ? "" : void 0,
					title: tt("entry.tooltip"),
					onClick: () => {
						const next = !open;
						setOpen(next);
						if (next) load();
					},
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: panel_module_css_default.sessionSelectorIcon,
							"aria-hidden": "true",
							children: "⇄"
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: tt("entry.label") }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: panel_module_css_default.sessionSelectorCount,
							children: selected.length
						})
					]
				}), open && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: panel_module_css_default.sessionSelectorPopover,
					style: popAlign === "left" ? {
						left: 0,
						right: "auto"
					} : {
						right: 0,
						left: "auto"
					},
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: panel_module_css_default.sessionSelectorTitle,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: panel_module_css_default.mono,
								children: tt("session.current", { id: sessionId ?? "(none)" })
							})
						}),
						error !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: panel_module_css_default.error,
							children: error
						}),
						rows.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: panel_module_css_default.empty,
							children: tt("session.empty")
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: panel_module_css_default.sessionList,
							children: [...enabledRows, ...disabledRows].map((server) => {
								const checked = selected.includes(server.id);
								const disabled = !server.enabled;
								return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
									className: panel_module_css_default.sessionRow,
									style: disabled ? { opacity: .55 } : void 0,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										type: "checkbox",
										className: panel_module_css_default.checkbox,
										checked,
										disabled: disabled || loading,
										onChange: () => {
											toggle(server.id);
										}
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: panel_module_css_default.sessionRowInfo,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: panel_module_css_default.sessionRowName,
											children: server.name
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											className: panel_module_css_default.sessionRowMeta,
											children: [
												server.id,
												" · ",
												server.status === "connected" ? tt("servers.status.connected") : server.status,
												server.toolCount > 0 ? ` · ${server.toolCount} 个工具` : ""
											]
										})]
									})]
								}, server.id);
							})
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: panel_module_css_default.sessionSelectorActions,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: panel_module_css_default.ghostButton,
								disabled: loading,
								onClick: () => {
									apply(enabledRows.map((server) => server.id));
								},
								children: tt("session.all")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: panel_module_css_default.ghostButton,
								disabled: loading,
								onClick: () => {
									apply([]);
								},
								children: tt("session.none")
							})]
						})
					]
				})]
			});
		}
		//#endregion
		//#region src/client/index.ts
		/** Locale namespace this plugin owns. */
		const NS = "dsh-mcp";
		/** Required services (fiber inject waiting — the runtime must be up first). */
		const inject = ["slots", "locale"];
		/**
		* Mount the MCP surfaces.
		* @param ctx - client root context (locale + slots services).
		*/
		function apply(ctx) {
			ctx.effect(() => ctx.locale.register(NS, {
				zh,
				en
			}), "dsh-mcp: dictionaries");
			const api = new McpApi();
			ctx.slots.inject("settings.section", () => ctx.slots.register({
				name: "settings.section",
				id: "mcp",
				order: 120,
				label: () => ctx.locale.bind(NS)("entry.label"),
				locale: NS,
				inject: () => ({ api })
			}, McpSettingsSection));
			ctx.slots.inject("conversation.session.header.actions", () => ctx.slots.register({
				name: "conversation.session.header.actions",
				id: "mcp-session-selector",
				order: 60,
				locale: NS,
				inject: () => ({ api })
			}, McpSessionSelector));
		}
		//#endregion
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});

//# sourceMappingURL=client.js.map