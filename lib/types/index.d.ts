/**
 * dsh-mcp — host half. Mounts the MCP server manager engine (per-server
 * connections over @modelcontextprotocol/sdk, per-session scoped tool
 * registration), the /api/dsh-mcp route family, the mcp_list agent tool, and
 * a system-prompt announcement. The browser half (./client) renders the
 * server manager and per-session selection panel. Everything rides official
 * NPM SDK packages — no dsh source changes.
 */
import type { Context } from '@deepseek-ai/cordis';
import z from '@deepseek-ai/schemastery';
/** Public host surfaces (tests and integration). */
export { McpEngine } from './engine.ts';
export { McpServerStore } from './store.ts';
/** Stable cordis plugin name. */
export declare const name = "mcp";
/** Services required before the MCP surfaces can mount. */
export declare const inject: string[];
/**
 * Settings namespace of the MCP capability — the section the web settings
 * surface edits. Spelled here rather than imported: the browser half spells
 * the same value and must not depend on a Host package.
 */
export declare const MCP_SETTINGS_NAMESPACE: import("@deepseek-ai/dsh-settings").SettingsNamespace;
/** Plugin config, validated by the same-named schemastery schema. */
export interface Config {
    /**
     * When true (default), a system-prompt section announces the MCP plugin to
     * every agent (mcp_list tool + server store). Set false to keep it silent.
     */
    announceToAgent?: boolean;
    /**
     * When true (default), enabled MCP servers connect automatically and their
     * tools register in every session (subject to per-session selection). Set
     * false to keep the engine dormant until the GUI toggles a server.
     */
    autoConnect?: boolean;
    /** Master switch for the plugin (routes, tools, prompt section). */
    enabled?: boolean;
}
export declare const Config: z<Config>;
/** Model-facing announcement: plugin presence, capabilities, and limits. */
export declare const MCP_GUIDANCE = "\u672C\u673A\u5DF2\u5B89\u88C5 dsh-mcp \u63D2\u4EF6\uFF08MCP \u670D\u52A1\u5668\u7BA1\u7406\uFF09\uFF1A\u4FA7\u8FB9\u680F\u300CMCP\u300D\u5165\u53E3\u3002\u80FD\u529B\uFF1A\u670D\u52A1\u5668\u5217\u8868\u5B58 ~/.dsh/dsh-mcp.json\uFF08\u7528\u6237\u53EF\u5728 GUI \u589E\u5220\u6539\u3001\u542F\u7528/\u7981\u7528\u3001\u6D4B\u8BD5\u8FDE\u63A5\uFF09\uFF1B\u6BCF\u4E2A\u5DF2\u542F\u7528\u7684\u670D\u52A1\u5668\u901A\u8FC7 MCP \u534F\u8BAE\u8FDE\u63A5\uFF0C\u5176\u5DE5\u5177\u4EE5 mcp__<\u670D\u52A1\u5668id>__<\u5DE5\u5177\u540D> \u6CE8\u518C\u5230\u4F1A\u8BDD\uFF08\u6BCF\u4F1A\u8BDD\u53EF\u5728 MCP \u9762\u677F\u9009\u62E9\u8FDE\u63A5\u54EA\u4E9B\u670D\u52A1\u5668\uFF0C\u9ED8\u8BA4\u5168\u90E8\u5DF2\u542F\u7528\uFF09\uFF1Bmcp_list \u5217\u51FA\u5DF2\u914D\u7F6E\u670D\u52A1\u5668\u53CA\u8FD0\u884C\u72B6\u6001\u3002\u9650\u5236\uFF1AMCP \u670D\u52A1\u5668\u4F1A\u6267\u884C\u771F\u5B9E\u7684\u5916\u90E8\u8FDB\u7A0B/\u7F51\u7EDC\u8BF7\u6C42\uFF0C\u5DE5\u5177\u8F93\u51FA\u539F\u6837\u8FD4\u56DE\u3001\u53EF\u80FD\u542B\u654F\u611F\u4FE1\u606F\uFF1Bstdio \u4F20\u8F93\u4F1A\u542F\u52A8\u7528\u6237\u914D\u7F6E\u7684\u547D\u4EE4\uFF1B\u914D\u7F6E\u4E2D\u7684\u73AF\u5883\u53D8\u91CF\u4E0E HTTP \u5934\uFF08\u5982 Authorization\uFF09\u4EE5\u660E\u6587\u5B58\u5728\u672C\u673A\u79C1\u6709\u6587\u4EF6\u3002\u7528\u6237\u63D0\u5230\u300CMCP / mcp\u670D\u52A1\u5668 / mcp server\u300D\u65F6\u5373\u6307\u672C\u63D2\u4EF6\uFF0C\u8BF7\u636E\u6B64\u534F\u4F5C\u3002";
/**
 * Mount the MCP engine, routes, tools, and announcement.
 * @param ctx - host plugin context carrying webServer/tools/systemPrompt.
 * @param config - resolved plugin config (schema defaults applied by the loader).
 */
export declare const apply: typeof applyImpl;
declare function applyImpl(ctx: Context, config?: Config): void;
