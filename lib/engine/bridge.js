import { createHash } from "node:crypto";
import { z } from "zod";
import { ListToolsResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { assertSupportedJsonSchema } from "@deepseek-ai/dsh-tools";
//#region src/engine/bridge.ts
/**
* MCP tool bridge: discovers an MCP server's tools and builds DSH ToolRuntime
* definitions that proxy each call to the server over `tools/call`.
*
* Naming contract (shared with @deepseek-ai/dsh-mcp-client): every MCP tool
* has the stable identity `(serverId, rawName)`; the model-facing public
* name is `mcp__<serverId>__<rawName>`, normalized to the DeepSeek
* function-name constraints (at most 64 chars of [A-Za-z0-9_-], with a
* SHA-256 identity hash appended when normalization is lossy). The raw name
* is only ever sent on the wire; the public name is never parsed to recover
* it.
*
* Definitions are built as RAW registry definitions (not via defineTool):
* an MCP tool's `inputSchema` is already a JSON Schema object root, while
* defineTool compiles a per-property map into one. The registry accepts raw
* schemas in `parameters` directly — same approach as the official
* mcp-client bridge.
*/
/** DeepSeek function-name contract: at most 64 characters. */
const MAX_PUBLIC_NAME_LENGTH = 64;
/** DeepSeek function-name contract: only [A-Za-z0-9_-] is allowed. */
const INVALID_NAME_CHARS = /[^A-Za-z0-9_-]/g;
/** Hex chars of the SHA-256 identity hash appended on lossy normalization. */
const HASH_LENGTH = 12;
/** Raw result record: the bridge owns JSON-value validation after transport. */
const RawCallToolResultSchema = z.record(z.string(), z.unknown());
/**
* Derive the model-facing public name for one MCP tool. Deterministic pure
* function of (serverId, rawName): `mcp__<serverId>__<rawName>` verbatim
* when it fits the function-name contract, else a hash-suffixed truncation.
*/
function publicToolName(serverId, rawName) {
	const joined = `mcp__${serverId}__${rawName}`;
	const normalized = joined.replace(INVALID_NAME_CHARS, "_");
	if (normalized === joined && normalized.length <= MAX_PUBLIC_NAME_LENGTH) return normalized;
	const hash = createHash("sha256").update(`${serverId}\0${rawName}`).digest("hex").slice(0, HASH_LENGTH);
	return `${normalized.slice(0, MAX_PUBLIC_NAME_LENGTH - HASH_LENGTH - 1)}_${hash}`;
}
/** List without mutating the SDK's per-page output-validator cache. */
async function listToolsUncached(client, cursor) {
	return client.request({
		method: "tools/list",
		...cursor === void 0 ? {} : { params: { cursor } }
	}, ListToolsResultSchema);
}
/**
* Drain the server's tools/list pagination into a full catalog.
* @returns the catalog keyed by raw name.
* @throws on network failure or a duplicate raw name (invalid server list).
*/
async function fetchToolCatalog(client) {
	const catalog = /* @__PURE__ */ new Map();
	let cursor;
	do {
		const response = await listToolsUncached(client, cursor);
		for (const tool of response.tools) {
			if (catalog.has(tool.name)) throw new Error(`server listed tool "${tool.name}" more than once — invalid tool list`);
			catalog.set(tool.name, {
				rawName: tool.name,
				description: tool.description ?? "",
				inputSchema: tool.inputSchema ?? {},
				outputSchema: supportedOutputSchema(tool.outputSchema),
				taskRequired: tool.execution?.taskSupport === "required"
			});
		}
		cursor = response.nextCursor;
	} while (cursor !== void 0);
	return catalog;
}
/** Keep a supported advertised schema; unsupported MCP vocabulary falls back to JsonValue. */
function supportedOutputSchema(candidate) {
	if (candidate === void 0) return void 0;
	try {
		assertSupportedJsonSchema(candidate);
		return candidate;
	} catch {
		return;
	}
}
/**
* Build one raw ToolDefinition proxying `tools/call` for one MCP tool.
* The executor closes over the RAW MCP tool name and sends an uncached
* request with abort signal and timeout; `isError` results throw so the
* ToolRuntime's catch path produces an `isError` result for the model.
*/
function buildToolDefinition(client, serverId, entry, toolCallTimeoutMs) {
	return {
		name: publicToolName(serverId, entry.rawName),
		description: entry.description,
		parameters: entry.inputSchema,
		output: {
			schema: {
				type: "object",
				properties: {
					content: {
						type: "array",
						items: {}
					},
					...entry.outputSchema !== void 0 ? { structuredContent: entry.outputSchema } : {}
				},
				...entry.outputSchema === void 0 ? { required: ["content"] } : { required: ["content", "structuredContent"] },
				additionalProperties: false
			},
			render: (_args, value) => text(extractText(value !== null && typeof value === "object" && !Array.isArray(value) ? value.content : void 0, entry.rawName))
		},
		async execute(args, exec) {
			if (entry.taskRequired) throw new Error(`Tool "${entry.rawName}" requires task-based execution, which this bridge does not support`);
			const result = await client.request({
				method: "tools/call",
				params: {
					name: entry.rawName,
					arguments: typeof args === "object" && args !== null ? args : {}
				}
			}, RawCallToolResultSchema, {
				signal: exec.signal,
				timeout: toolCallTimeoutMs
			});
			if (!Array.isArray(result.content)) {
				const rendered = "toolResult" in result ? JSON.stringify(result.toolResult) : "(no output)";
				const textValue = typeof rendered === "string" ? rendered : "(no output)";
				if (result.isError === true) throw new Error(textValue);
				return {
					content: [{
						type: "text",
						text: textValue
					}],
					...result.structuredContent !== void 0 ? { structuredContent: result.structuredContent } : {}
				};
			}
			const textValue = extractText(result.content, entry.rawName);
			if (result.isError === true) throw new Error(textValue);
			return {
				content: result.content,
				...result.structuredContent !== void 0 ? { structuredContent: result.structuredContent } : {}
			};
		}
	};
}
/** One text content block (the only render shape these tools emit). */
function text(value) {
	return [{
		type: "text",
		text: value
	}];
}
/**
* Extract text from an MCP content array into a single string. Text blocks
* join with newlines; image/audio/resource blocks become placeholders.
* Defensive: fields the MCP spec declares required are guarded with fallbacks
* because this is a network trust boundary.
*/
function extractText(mcpContent, toolName) {
	return projectContent(mcpContent, toolName).map((block) => block.text).join("\n");
}
/** Project ordered MCP blocks into the core text content vocabulary. */
function projectContent(mcpContent, toolName) {
	const projected = [];
	const textParts = [];
	const flushText = () => {
		if (textParts.length === 0) return;
		projected.push({
			type: "text",
			text: textParts.splice(0).join("\n")
		});
	};
	if (!Array.isArray(mcpContent)) return [{
		type: "text",
		text: `(${toolName} returned no model-visible content)`
	}];
	for (const value of mcpContent) {
		if (typeof value !== "object" || value === null || Array.isArray(value)) {
			textParts.push("[unsupported MCP content block: expected an object]");
			continue;
		}
		const block = value;
		switch (block.type) {
			case "text":
				if (block.text !== void 0) textParts.push(String(block.text));
				break;
			case "image":
				flushText();
				projected.push({
					type: "text",
					text: `[image unavailable: ${block.mimeType ?? "unknown media type"}; raw image data remains available to programmatic callers]`
				});
				break;
			case "resource_link":
				if (block.name === void 0 || block.uri === void 0) textParts.push("[resource link unavailable: the MCP block is missing its name or URI]");
				else textParts.push(`Resource link: ${String(block.name)} (${String(block.uri)})`);
				break;
			case "audio":
				textParts.push(`[audio result unsupported: ${block.mimeType ?? "unknown media type"}; raw audio data remains available to programmatic callers]`);
				break;
			case "resource":
				textParts.push("[embedded resource unsupported; raw resource data remains available to programmatic callers]");
				break;
			default: textParts.push(`[unsupported MCP content type: ${String(block.type)}]`);
		}
	}
	flushText();
	return projected.length > 0 ? projected : [{
		type: "text",
		text: `(${toolName} returned no model-visible content)`
	}];
}
//#endregion
export { buildToolDefinition, extractText, fetchToolCatalog, listToolsUncached, publicToolName };
