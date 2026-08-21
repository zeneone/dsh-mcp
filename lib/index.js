import { buildToolDefinition, fetchToolCatalog } from "./engine/bridge.js";
import { McpServerStore } from "./store.js";
import { installSettingsSection, settingsNamespace } from "@deepseek-ai/dsh-settings";
import { randomUUID } from "node:crypto";
import { ToolListChangedNotificationSchema } from "@modelcontextprotocol/sdk/types.js";
import { defineTool } from "@deepseek-ai/dsh-tools";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createServer } from "node:http";
import { auth } from "@modelcontextprotocol/sdk/client/auth.js";
//#region node_modules/.pnpm/@deepseek-ai+cosmokit@1.8.2/node_modules/@deepseek-ai/cosmokit/lib/index.js
/** Return true when a value is `null` or `undefined`. */
function isNullable(value) {
	return value === null || value === void 0;
}
/** Return true for non-array object values. */
function isPlainObject(data) {
	return data && typeof data === "object" && !Array.isArray(data);
}
/** Filter object entries and return a new object. */
function filterKeys(object, filter) {
	return Object.fromEntries(Object.entries(object).filter(([key, value]) => filter(key, value)));
}
/** Map object values while preserving the original key set. */
function mapValues(object, transform) {
	return Object.fromEntries(Object.entries(object).map(([key, value]) => [key, transform(value, key)]));
}
/** Pick selected keys from an object, optionally including `undefined` values. */
function pick(source, keys, forced) {
	if (!keys) return { ...source };
	const result = {};
	for (const key of keys) if (forced || source[key] !== void 0) result[key] = source[key];
	return result;
}
/** Test values using `instanceof` with a `toStringTag` fallback. */
function is(type, value) {
	if (arguments.length === 1) return (value) => is(type, value);
	return type in globalThis && value instanceof globalThis[type] || Object.prototype.toString.call(value).slice(8, -1) === type;
}
function isArrayBufferLike(value) {
	return is("ArrayBuffer", value) || is("SharedArrayBuffer", value);
}
function isArrayBufferSource(value) {
	return isArrayBufferLike(value) || ArrayBuffer.isView(value);
}
/** Binary source detection and base64/hex conversion helpers. */
var Binary;
(function(Binary) {
	Binary.is = isArrayBufferLike;
	Binary.isSource = isArrayBufferSource;
	function fromSource(source) {
		if (ArrayBuffer.isView(source)) return source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
		else return source;
	}
	Binary.fromSource = fromSource;
	function toBase64(source) {
		source = fromSource(source);
		if (typeof Buffer !== "undefined") return Buffer.from(source).toString("base64");
		let binary = "";
		const bytes = new Uint8Array(source);
		for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
		return btoa(binary);
	}
	Binary.toBase64 = toBase64;
	function fromBase64(source) {
		if (typeof Buffer !== "undefined") return fromSource(Buffer.from(source, "base64"));
		return Uint8Array.from(atob(source), (c) => c.charCodeAt(0));
	}
	Binary.fromBase64 = fromBase64;
	function toHex(source) {
		source = fromSource(source);
		if (typeof Buffer !== "undefined") return Buffer.from(source).toString("hex");
		return Array.from(new Uint8Array(source), (byte) => byte.toString(16).padStart(2, "0")).join("");
	}
	Binary.toHex = toHex;
	function fromHex(source) {
		if (typeof Buffer !== "undefined") return fromSource(Buffer.from(source, "hex"));
		const hex = source.length % 2 === 0 ? source : source.slice(0, source.length - 1);
		const buffer = [];
		for (let i = 0; i < hex.length; i += 2) buffer.push(parseInt(`${hex[i]}${hex[i + 1]}`, 16));
		return Uint8Array.from(buffer).buffer;
	}
	Binary.fromHex = fromHex;
})(Binary || (Binary = {}));
Binary.fromBase64;
Binary.toBase64;
Binary.fromHex;
Binary.toHex;
/** Deep-clone common JavaScript values while preserving prototypes and cycles. */
function clone(source, refs = /* @__PURE__ */ new Map()) {
	if (!source || typeof source !== "object") return source;
	if (is("Date", source)) return new Date(source.valueOf());
	if (is("RegExp", source)) return new RegExp(source.source, source.flags);
	if (isArrayBufferLike(source)) return source.slice(0);
	if (ArrayBuffer.isView(source)) return source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
	const cached = refs.get(source);
	if (cached) return cached;
	if (Array.isArray(source)) {
		const result = [];
		refs.set(source, result);
		source.forEach((value, index) => {
			result[index] = Reflect.apply(clone, null, [value, refs]);
		});
		return result;
	}
	const result = Object.create(Object.getPrototypeOf(source));
	refs.set(source, result);
	for (const key of Reflect.ownKeys(source)) {
		const descriptor = { ...Reflect.getOwnPropertyDescriptor(source, key) };
		if ("value" in descriptor) descriptor.value = Reflect.apply(clone, null, [descriptor.value, refs]);
		Reflect.defineProperty(result, key, descriptor);
	}
	return result;
}
/** Deeply compare arrays, dates, regexps, buffers, and plain object fields. */
function deepEqual(a, b, strict) {
	if (a === b) return true;
	if (!strict && isNullable(a) && isNullable(b)) return true;
	if (typeof a !== typeof b) return false;
	if (typeof a !== "object") return false;
	if (!a || !b) return false;
	function check(test, then) {
		return test(a) ? test(b) ? then(a, b) : false : test(b) ? false : void 0;
	}
	return check(Array.isArray, (a, b) => a.length === b.length && a.every((item, index) => deepEqual(item, b[index]))) ?? check(is("Date"), (a, b) => a.valueOf() === b.valueOf()) ?? check(is("RegExp"), (a, b) => a.source === b.source && a.flags === b.flags) ?? check(isArrayBufferLike, (a, b) => {
		if (a.byteLength !== b.byteLength) return false;
		const viewA = new Uint8Array(a);
		const viewB = new Uint8Array(b);
		for (let i = 0; i < viewA.length; i++) if (viewA[i] !== viewB[i]) return false;
		return true;
	}) ?? Object.keys({
		...a,
		...b
	}).every((key) => deepEqual(a[key], b[key], strict));
}
/** Time constants plus parsing and formatting helpers. */
var Time;
(function(Time) {
	Time.millisecond = 1;
	Time.second = 1e3;
	Time.minute = Time.second * 60;
	Time.hour = Time.minute * 60;
	Time.day = Time.hour * 24;
	Time.week = Time.day * 7;
	let timezoneOffset = (/* @__PURE__ */ new Date()).getTimezoneOffset();
	function setTimezoneOffset(offset) {
		timezoneOffset = offset;
	}
	Time.setTimezoneOffset = setTimezoneOffset;
	function getTimezoneOffset() {
		return timezoneOffset;
	}
	Time.getTimezoneOffset = getTimezoneOffset;
	function getDateNumber(date = /* @__PURE__ */ new Date(), offset) {
		if (typeof date === "number") date = new Date(date);
		if (offset === void 0) offset = timezoneOffset;
		return Math.floor((date.valueOf() / Time.minute - offset) / 1440);
	}
	Time.getDateNumber = getDateNumber;
	function fromDateNumber(value, offset) {
		const date = new Date(value * Time.day);
		if (offset === void 0) offset = timezoneOffset;
		return new Date(+date + offset * Time.minute);
	}
	Time.fromDateNumber = fromDateNumber;
	const numeric = /\d+(?:\.\d+)?/.source;
	const timeRegExp = new RegExp(`^${[
		"w(?:eek(?:s)?)?",
		"d(?:ay(?:s)?)?",
		"h(?:our(?:s)?)?",
		"m(?:in(?:ute)?(?:s)?)?",
		"s(?:ec(?:ond)?(?:s)?)?"
	].map((unit) => `(${numeric}${unit})?`).join("")}$`);
	function parseTime(source) {
		const capture = timeRegExp.exec(source);
		if (!capture) return 0;
		return (parseFloat(capture[1]) * Time.week || 0) + (parseFloat(capture[2]) * Time.day || 0) + (parseFloat(capture[3]) * Time.hour || 0) + (parseFloat(capture[4]) * Time.minute || 0) + (parseFloat(capture[5]) * Time.second || 0);
	}
	Time.parseTime = parseTime;
	function parseDate(date) {
		const parsed = parseTime(date);
		if (parsed) date = Date.now() + parsed;
		else if (/^\d{1,2}(:\d{1,2}){1,2}$/.test(date)) date = `${(/* @__PURE__ */ new Date()).toLocaleDateString()}-${date}`;
		else if (/^\d{1,2}-\d{1,2}-\d{1,2}(:\d{1,2}){1,2}$/.test(date)) date = `${(/* @__PURE__ */ new Date()).getFullYear()}-${date}`;
		return date ? new Date(date) : /* @__PURE__ */ new Date();
	}
	Time.parseDate = parseDate;
	function format(ms) {
		const abs = Math.abs(ms);
		if (abs >= Time.day - Time.hour / 2) return Math.round(ms / Time.day) + "d";
		else if (abs >= Time.hour - Time.minute / 2) return Math.round(ms / Time.hour) + "h";
		else if (abs >= Time.minute - Time.second / 2) return Math.round(ms / Time.minute) + "m";
		else if (abs >= Time.second) return Math.round(ms / Time.second) + "s";
		return ms + "ms";
	}
	Time.format = format;
	function toDigits(source, length = 2) {
		return source.toString().padStart(length, "0");
	}
	Time.toDigits = toDigits;
	function template(template, time = /* @__PURE__ */ new Date()) {
		return template.replace("yyyy", time.getFullYear().toString()).replace("yy", time.getFullYear().toString().slice(2)).replace("MM", toDigits(time.getMonth() + 1)).replace("dd", toDigits(time.getDate())).replace("hh", toDigits(time.getHours())).replace("mm", toDigits(time.getMinutes())).replace("ss", toDigits(time.getSeconds())).replace("SSS", toDigits(time.getMilliseconds(), 3));
	}
	Time.template = template;
})(Time || (Time = {}));
//#endregion
//#region node_modules/.pnpm/@deepseek-ai+schemastery@3.18.1/node_modules/@deepseek-ai/schemastery/lib/index.mjs
const kSchema = Symbol.for("schemastery");
const kValidationError = Symbol.for("ValidationError");
globalThis.__schemastery_index__ ??= 0;
globalThis.__schemastery_refs__ = void 0;
var ValidationError = class extends TypeError {
	options;
	name = "ValidationError";
	constructor(message, options) {
		let prefix = "$";
		for (const segment of options.path || []) if (typeof segment === "string") prefix += "." + segment;
		else if (typeof segment === "number") prefix += "[" + segment + "]";
		else if (typeof segment === "symbol") prefix += `[Symbol(${segment.toString()})]`;
		if (prefix.startsWith(".")) prefix = prefix.slice(1);
		super((prefix === "$" ? "" : `${prefix} `) + message);
		this.options = options;
	}
	static is(error) {
		return !!error?.[kValidationError];
	}
};
Object.defineProperty(ValidationError.prototype, kValidationError, { value: true });
const Schema = function(options) {
	const schema = function(data, options = {}) {
		return Schema.resolve(data, schema, options)[0];
	};
	if (options.refs) {
		const refs = mapValues(options.refs, (options) => new Schema(options));
		const getRef = (uid) => refs[uid];
		for (const key in refs) {
			const options = refs[key];
			options.sKey = getRef(options.sKey);
			options.inner = getRef(options.inner);
			options.list = options.list && options.list.map(getRef);
			options.dict = options.dict && mapValues(options.dict, getRef);
		}
		return refs[options.uid];
	}
	Object.assign(schema, options);
	if (typeof schema.callback === "string") try {
		schema.callback = new Function("return " + schema.callback)();
	} catch {}
	Object.defineProperty(schema, "uid", { value: globalThis.__schemastery_index__++ });
	Object.setPrototypeOf(schema, Schema.prototype);
	schema.meta ||= {};
	schema.toString = schema.toString.bind(schema);
	return schema;
};
Schema.prototype = Object.create(Function.prototype);
Schema.prototype[kSchema] = true;
Object.defineProperty(Schema.prototype, "~standard", { get() {
	return {
		version: 1,
		vendor: "schemastery",
		validate: (value) => {
			try {
				return { value: Schema.resolve(value, this, {})[0] };
			} catch (error) {
				if (ValidationError.is(error)) return { issues: [{
					message: error.message,
					path: error.options.path
				}] };
				throw error;
			}
		}
	};
} });
Schema.ValidationError = ValidationError;
Schema.prototype.toJSON = function toJSON() {
	if (globalThis.__schemastery_refs__) {
		globalThis.__schemastery_refs__[this.uid] ??= JSON.parse(JSON.stringify({ ...this }));
		return this.uid;
	}
	globalThis.__schemastery_refs__ = { [this.uid]: { ...this } };
	globalThis.__schemastery_refs__[this.uid] = JSON.parse(JSON.stringify({ ...this }));
	const result = {
		uid: this.uid,
		refs: globalThis.__schemastery_refs__
	};
	globalThis.__schemastery_refs__ = void 0;
	return result;
};
Schema.prototype.set = function set(key, value) {
	this.dict[key] = value;
	return this;
};
Schema.prototype.push = function push(value) {
	this.list.push(value);
	return this;
};
function mergeDesc(original, messages) {
	const result = typeof original === "string" ? { "": original } : { ...original };
	for (const locale in messages) {
		const value = messages[locale];
		if (value?.$description || value?.$desc) result[locale] = value.$description || value.$desc;
		else if (typeof value === "string") result[locale] = value;
	}
	return result;
}
function getInner(value) {
	return value?.$value ?? value?.$inner;
}
function extractKeys(data) {
	return filterKeys(data ?? {}, (key) => !key.startsWith("$"));
}
Schema.prototype.i18n = function i18n(messages) {
	const schema = Schema(this);
	const desc = mergeDesc(schema.meta.description, messages);
	if (Object.keys(desc).length) schema.meta.description = desc;
	if (schema.dict) schema.dict = mapValues(schema.dict, (inner, key) => {
		return inner.i18n(mapValues(messages, (data) => getInner(data)?.[key] ?? data?.[key]));
	});
	if (schema.list) schema.list = schema.list.map((inner, index) => {
		return inner.i18n(mapValues(messages, (data = {}) => {
			if (Array.isArray(getInner(data))) return getInner(data)[index];
			if (Array.isArray(data)) return data[index];
			return extractKeys(data);
		}));
	});
	if (schema.inner) schema.inner = schema.inner.i18n(mapValues(messages, (data) => {
		if (getInner(data)) return getInner(data);
		return extractKeys(data);
	}));
	if (schema.sKey) schema.sKey = schema.sKey.i18n(mapValues(messages, (data) => data?.$key));
	return schema;
};
Schema.prototype.extra = function extra(key, value) {
	const schema = Schema(this);
	schema.meta = {
		...schema.meta,
		[key]: value
	};
	return schema;
};
for (const key of [
	"required",
	"disabled",
	"collapse",
	"hidden",
	"loose"
]) Object.assign(Schema.prototype, { [key](value = true) {
	const schema = Schema(this);
	schema.meta = {
		...schema.meta,
		[key]: value
	};
	return schema;
} });
Schema.prototype.deprecated = function deprecated() {
	const schema = Schema(this);
	schema.meta.badges ||= [];
	schema.meta.badges.push({
		text: "deprecated",
		type: "danger"
	});
	return schema;
};
Schema.prototype.experimental = function experimental() {
	const schema = Schema(this);
	schema.meta.badges ||= [];
	schema.meta.badges.push({
		text: "experimental",
		type: "warning"
	});
	return schema;
};
Schema.prototype.pattern = function pattern(regexp) {
	const schema = Schema(this);
	const pattern = pick(regexp, ["source", "flags"]);
	schema.meta = {
		...schema.meta,
		pattern
	};
	return schema;
};
Schema.prototype.simplify = function simplify(value) {
	if (deepEqual(value, this.meta.default, this.type === "dict")) return null;
	if (isNullable(value)) return value;
	if (this.type === "object" || this.type === "dict") {
		const result = {};
		for (const key in value) {
			const item = (this.type === "object" ? this.dict[key] : this.inner)?.simplify(value[key]);
			if (this.type === "dict" || !isNullable(item)) result[key] = item;
		}
		if (deepEqual(result, this.meta.default, this.type === "dict")) return null;
		return result;
	} else if (this.type === "array" || this.type === "tuple") {
		const result = [];
		value.forEach((value, index) => {
			const schema = this.type === "array" ? this.inner : this.list[index];
			const item = schema ? schema.simplify(value) : value;
			result.push(item);
		});
		return result;
	} else if (this.type === "intersect") {
		const result = {};
		for (const item of this.list) Object.assign(result, item.simplify(value));
		return result;
	} else if (this.type === "union") for (const schema of this.list) try {
		Schema.resolve(value, schema, {});
		return schema.simplify(value);
	} catch {}
	return value;
};
Schema.prototype.toString = function toString(inline) {
	return formatters[this.type]?.(this, inline) ?? `Schema<${this.type}>`;
};
Schema.prototype.role = function role(role, extra) {
	const schema = Schema(this);
	schema.meta = {
		...schema.meta,
		role,
		extra
	};
	return schema;
};
for (const key of [
	"default",
	"link",
	"comment",
	"description",
	"max",
	"min",
	"step"
]) Object.assign(Schema.prototype, { [key](value) {
	const schema = Schema(this);
	schema.meta = {
		...schema.meta,
		[key]: value
	};
	return schema;
} });
const resolvers = {};
Schema.extend = function extend(type, resolve) {
	resolvers[type] = resolve;
};
Schema.resolve = function resolve(data, schema, options = {}, strict = false) {
	if (!schema) return [data];
	if (options.ignore?.(data, schema)) return [data];
	if (isNullable(data) && schema.type !== "lazy") {
		if (schema.meta.required) throw new ValidationError(`missing required value`, options);
		let current = schema;
		let fallback = schema.meta.default;
		while (current?.type === "intersect" && isNullable(fallback)) {
			current = current.list[0];
			fallback = current?.meta.default;
		}
		if (isNullable(fallback)) return [data];
		data = clone(fallback);
	}
	const callback = resolvers[schema.type];
	if (!callback) throw new ValidationError(`unsupported type "${schema.type}"`, options);
	try {
		return callback(data, schema, options, strict);
	} catch (error) {
		if (!schema.meta.loose) throw error;
		return [schema.meta.default];
	}
};
Schema.from = function from(source) {
	if (isNullable(source)) return Schema.any();
	else if ([
		"string",
		"number",
		"boolean"
	].includes(typeof source)) return Schema.const(source).required();
	else if (source[kSchema]) return source;
	else if (typeof source === "function") switch (source) {
		case String: return Schema.string().required();
		case Number: return Schema.number().required();
		case Boolean: return Schema.boolean().required();
		case Function: return Schema.function().required();
		default: return Schema.is(source).required();
	}
	else throw new TypeError(`cannot infer schema from ${source}`);
};
Schema.lazy = function lazy(builder) {
	const toJSON = () => {
		if (!schema.inner[kSchema]) {
			schema.inner = schema.builder();
			schema.inner.meta = {
				...schema.meta,
				...schema.inner.meta
			};
		}
		return schema.inner.toJSON();
	};
	const schema = new Schema({
		type: "lazy",
		builder,
		inner: { toJSON }
	});
	return schema;
};
Schema.natural = function natural() {
	return Schema.number().step(1).min(0);
};
Schema.percent = function percent() {
	return Schema.number().step(.01).min(0).max(1).role("slider");
};
Schema.date = function date() {
	return Schema.union([Schema.is(Date), Schema.transform(Schema.string().role("datetime"), (value, options) => {
		const date = new Date(value);
		if (isNaN(+date)) throw new ValidationError(`invalid date "${value}"`, options);
		return date;
	}, true)]);
};
Schema.regExp = function regExp(flag = "") {
	return Schema.union([Schema.is(RegExp), Schema.transform(Schema.string().role("regexp", { flag }), (value, options) => {
		try {
			return new RegExp(value, flag);
		} catch (e) {
			throw new ValidationError(e.message, options);
		}
	}, true)]);
};
Schema.arrayBuffer = function arrayBuffer(encoding) {
	return Schema.union([
		Schema.is(ArrayBuffer),
		Schema.is(SharedArrayBuffer),
		Schema.transform(Schema.any(), (value, options) => {
			if (Binary.isSource(value)) return Binary.fromSource(value);
			throw new ValidationError(`expected ArrayBufferSource but got ${value}`, options);
		}, true),
		...encoding ? [Schema.transform(Schema.string(), (value, options) => {
			try {
				return encoding === "base64" ? Binary.fromBase64(value) : Binary.fromHex(value);
			} catch (e) {
				throw new ValidationError(e.message, options);
			}
		}, true)] : []
	]);
};
Schema.extend("lazy", (data, schema, options, strict) => {
	if (!schema.inner[kSchema]) {
		schema.inner = schema.builder();
		schema.inner.meta = {
			...schema.meta,
			...schema.inner.meta
		};
	}
	return Schema.resolve(data, schema.inner, options, strict);
});
Schema.extend("any", (data) => {
	return [data];
});
Schema.extend("never", (data, _, options) => {
	throw new ValidationError(`expected nullable but got ${data}`, options);
});
Schema.extend("const", (data, { value }, options) => {
	if (deepEqual(data, value)) return [value];
	throw new ValidationError(`expected ${value} but got ${data}`, options);
});
function checkWithinRange(data, meta, description, options, skipMin = false) {
	const { max = Infinity, min = -Infinity } = meta;
	if (data > max) throw new ValidationError(`expected ${description} <= ${max} but got ${data}`, options);
	if (data < min && !skipMin) throw new ValidationError(`expected ${description} >= ${min} but got ${data}`, options);
}
Schema.extend("string", (data, { meta }, options) => {
	if (typeof data !== "string") throw new ValidationError(`expected string but got ${data}`, options);
	if (meta.pattern) {
		const regexp = new RegExp(meta.pattern.source, meta.pattern.flags);
		if (!regexp.test(data)) throw new ValidationError(`expect string to match regexp ${regexp}`, options);
	}
	checkWithinRange(data.length, meta, "string length", options);
	return [data];
});
function decimalShift(data, digits) {
	const str = data.toString();
	if (str.includes("e")) return data * Math.pow(10, digits);
	const index = str.indexOf(".");
	if (index === -1) return data * Math.pow(10, digits);
	const frac = str.slice(index + 1);
	const integer = str.slice(0, index);
	if (frac.length <= digits) return +(integer + frac.padEnd(digits, "0"));
	return +(integer + frac.slice(0, digits) + "." + frac.slice(digits));
}
function isMultipleOf(data, min, step) {
	step = Math.abs(step);
	if (!/^\d+\.\d+$/.test(step.toString())) return (data - min) % step === 0;
	const index = step.toString().indexOf(".");
	const digits = step.toString().slice(index + 1).length;
	return Math.abs(decimalShift(data, digits) - decimalShift(min, digits)) % decimalShift(step, digits) === 0;
}
Schema.extend("number", (data, { meta }, options) => {
	if (typeof data !== "number") throw new ValidationError(`expected number but got ${data}`, options);
	checkWithinRange(data, meta, "number", options);
	const { step } = meta;
	if (step && !isMultipleOf(data, meta.min ?? 0, step)) throw new ValidationError(`expected number multiple of ${step} but got ${data}`, options);
	return [data];
});
Schema.extend("boolean", (data, _, options) => {
	if (typeof data === "boolean") return [data];
	throw new ValidationError(`expected boolean but got ${data}`, options);
});
Schema.extend("bitset", (data, { bits, meta }, options) => {
	let value = 0, keys = [];
	if (typeof data === "number") {
		value = data;
		for (const key in bits) if (data & bits[key]) keys.push(key);
	} else if (Array.isArray(data)) {
		keys = data;
		for (const key of keys) {
			if (typeof key !== "string") throw new ValidationError(`expected string but got ${key}`, options);
			if (key in bits) value |= bits[key];
		}
	} else throw new ValidationError(`expected number or array but got ${data}`, options);
	if (value === meta.default) return [value];
	return [value, keys];
});
Schema.extend("function", (data, _, options) => {
	if (typeof data === "function") return [data];
	throw new ValidationError(`expected function but got ${data}`, options);
});
Schema.extend("is", (data, { constructor }, options) => {
	if (typeof constructor === "function") {
		if (data instanceof constructor) return [data];
		throw new ValidationError(`expected ${constructor.name} but got ${data}`, options);
	} else {
		if (isNullable(data)) throw new ValidationError(`expected ${constructor} but got ${data}`, options);
		let prototype = Object.getPrototypeOf(data);
		while (prototype) {
			if (prototype.constructor?.name === constructor) return [data];
			prototype = Object.getPrototypeOf(prototype);
		}
		throw new ValidationError(`expected ${constructor} but got ${data}`, options);
	}
});
function property(data, key, schema, options) {
	try {
		const [value, adapted] = Schema.resolve(data[key], schema, {
			...options,
			path: [...options.path || [], key]
		});
		if (adapted !== void 0) data[key] = adapted;
		return value;
	} catch (e) {
		if (!options?.autofix) throw e;
		delete data[key];
		return schema.meta.default;
	}
}
Schema.extend("array", (data, { inner, meta }, options) => {
	if (!Array.isArray(data)) throw new ValidationError(`expected array but got ${data}`, options);
	checkWithinRange(data.length, meta, "array length", options, !isNullable(inner.meta.default));
	return [data.map((_, index) => property(data, index, inner, options))];
});
Schema.extend("dict", (data, { inner, sKey }, options, strict) => {
	if (!isPlainObject(data)) throw new ValidationError(`expected object but got ${data}`, options);
	const result = {};
	for (const key in data) {
		let rKey;
		try {
			rKey = Schema.resolve(key, sKey, options)[0];
		} catch (error) {
			if (strict) continue;
			throw error;
		}
		result[rKey] = property(data, key, inner, options);
		data[rKey] = data[key];
		if (key !== rKey) delete data[key];
	}
	return [result];
});
Schema.extend("tuple", (data, { list }, options, strict) => {
	if (!Array.isArray(data)) throw new ValidationError(`expected array but got ${data}`, options);
	const result = list.map((inner, index) => property(data, index, inner, options));
	if (strict) return [result];
	result.push(...data.slice(list.length));
	return [result];
});
function merge(result, data) {
	for (const key in data) {
		if (key in result) continue;
		result[key] = data[key];
	}
}
Schema.extend("object", (data, { dict }, options, strict) => {
	if (!isPlainObject(data)) throw new ValidationError(`expected object but got ${data}`, options);
	const result = {};
	for (const key in dict) {
		const value = property(data, key, dict[key], options);
		if (!isNullable(value) || key in data) result[key] = value;
	}
	if (!strict) merge(result, data);
	return [result];
});
Schema.extend("union", (data, { list, toString }, options, strict) => {
	const messages = [];
	for (const inner of list) try {
		return Schema.resolve(data, inner, options, strict);
	} catch (error) {
		messages.push(error);
	}
	throw new ValidationError(`expected ${toString()} but got ${JSON.stringify(data)}`, options);
});
Schema.extend("intersect", (data, { list, toString }, options, strict) => {
	if (!list.length) return [data];
	let result;
	for (const inner of list) {
		const value = Schema.resolve(data, inner, options, true)[0];
		if (isNullable(value)) continue;
		if (isNullable(result)) result = value;
		else if (typeof result !== typeof value) throw new ValidationError(`expected ${toString()} but got ${JSON.stringify(data)}`, options);
		else if (typeof value === "object") merge(result ??= {}, value);
		else if (result !== value) throw new ValidationError(`expected ${toString()} but got ${JSON.stringify(data)}`, options);
	}
	if (!strict && isPlainObject(data)) merge(result, data);
	return [result];
});
Schema.extend("transform", (data, { inner, callback, preserve }, options) => {
	const [result, adapted = data] = Schema.resolve(data, inner, options, true);
	if (preserve) return [callback(result)];
	else return [callback(result), callback(adapted)];
});
const formatters = {};
function defineMethod(name, keys, format) {
	formatters[name] = format;
	Object.assign(Schema, { [name](...args) {
		const schema = new Schema({ type: name });
		keys.forEach((key, index) => {
			switch (key) {
				case "sKey":
					schema.sKey = args[index] ?? Schema.string();
					break;
				case "inner":
					schema.inner = Schema.from(args[index]);
					break;
				case "list":
					schema.list = args[index].map(Schema.from);
					break;
				case "dict":
					schema.dict = mapValues(args[index], Schema.from);
					break;
				case "bits":
					schema.bits = {};
					for (const key in args[index]) {
						if (typeof args[index][key] !== "number") continue;
						schema.bits[key] = args[index][key];
					}
					break;
				case "callback": {
					const callback = schema.callback = args[index];
					callback["toJSON"] ||= () => callback.toString();
					break;
				}
				case "constructor": {
					const constructor = schema.constructor = args[index];
					if (typeof constructor === "function") constructor["toJSON"] ||= () => constructor["name"];
					break;
				}
				default: schema[key] = args[index];
			}
		});
		if (name === "object" || name === "dict") schema.meta.default = {};
		else if (name === "array" || name === "tuple") schema.meta.default = [];
		else if (name === "bitset") schema.meta.default = 0;
		return schema;
	} });
}
defineMethod("is", ["constructor"], ({ constructor }) => {
	if (typeof constructor === "function") return constructor.name;
	else return constructor;
});
defineMethod("any", [], () => "any");
defineMethod("never", [], () => "never");
defineMethod("const", ["value"], ({ value }) => typeof value === "string" ? JSON.stringify(value) : value);
defineMethod("string", [], () => "string");
defineMethod("number", [], () => "number");
defineMethod("boolean", [], () => "boolean");
defineMethod("bitset", ["bits"], () => "bitset");
defineMethod("function", [], () => "function");
defineMethod("array", ["inner"], ({ inner }) => `${inner.toString(true)}[]`);
defineMethod("dict", ["inner", "sKey"], ({ inner, sKey }) => `{ [key: ${sKey.toString()}]: ${inner.toString()} }`);
defineMethod("tuple", ["list"], ({ list }) => `[${list.map((inner) => inner.toString()).join(", ")}]`);
defineMethod("object", ["dict"], ({ dict }) => {
	if (Object.keys(dict).length === 0) return "{}";
	return `{ ${Object.entries(dict).map(([key, inner]) => {
		return `${key}${inner.meta.required ? "" : "?"}: ${inner.toString()}`;
	}).join(", ")} }`;
});
defineMethod("union", ["list"], ({ list }, inline) => {
	const result = list.map(({ toString: format }) => format()).join(" | ");
	return inline ? `(${result})` : result;
});
defineMethod("intersect", ["list"], ({ list }) => {
	return `${list.map((inner) => inner.toString(true)).join(" & ")}`;
});
defineMethod("transform", [
	"inner",
	"callback",
	"preserve"
], ({ inner }, isInner) => inner.toString(isInner));
//#endregion
//#region src/engine/connection.ts
/**
* Per-server connection supervisor: owns the MCP client/transport generation
* for one configured server, keeps the tool catalog in sync (including
* `notifications/tools/list_changed` re-syncs), and restarts the server with
* bounded exponential backoff when the connection drops.
*
* One outage shares one attempt budget (maxAttempts consecutive failed
* attempts, delays doubling from initialDelayMs up to maxDelayMs). A
* connection that stays up past the stability window closes the outage, so a
* crash-looping server still exhausts the cap instead of restarting forever.
* Exhaustion marks the server `failed` and stops; the only way back is an
* explicit start (server toggle / edit / test).
*/
/** Defaults shared with the engine. */
const RECONNECT_DEFAULTS = Object.freeze({
	enabled: true,
	initialDelayMs: 500,
	maxDelayMs: 3e4,
	maxAttempts: 10
});
/** How long a generation close may take before teardown proceeds anyway. */
const CLOSE_RACE_TIMEOUT_MS = 5e3;
/** Scrub the ambient env for a spawned MCP server process. */
function buildChildEnv(extra) {
	const env = {};
	for (const [key, value] of Object.entries(process.env)) {
		if (value === void 0) continue;
		if (key.toUpperCase().startsWith("DSH_")) continue;
		if (SENSITIVE_ENV_PATTERN.test(key)) continue;
		env[key] = value;
	}
	return {
		...env,
		...extra
	};
}
/** Credential-shaped environment variable names (same scrub as dsh-subprocess). */
const SENSITIVE_ENV_PATTERN = /(^|_)(KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|API_KEY|AUTH)(_|$)/i;
/**
* Build the MCP transport for one server entry. When an OAuth provider is
* supplied (and the transport supports it), a 401 Bearer challenge triggers
* the SDK's OAuth flow instead of failing the connection.
*/
function createTransport(entry, authProvider) {
	const transport = entry.transport;
	if (transport.type === "stdio") return new StdioClientTransport({
		command: transport.command,
		args: transport.args,
		env: buildChildEnv(transport.env),
		cwd: transport.cwd === "" ? void 0 : transport.cwd
	});
	if (transport.type === "sse") return new SSEClientTransport(new URL(transport.url), {
		requestInit: { headers: transport.headers },
		...authProvider !== void 0 ? { authProvider } : {}
	});
	return new StreamableHTTPClientTransport(new URL(transport.url), {
		requestInit: { headers: transport.headers },
		...authProvider !== void 0 ? { authProvider } : {}
	});
}
/**
* The connection supervisor for one server. Not disposable by itself — the
* engine owns lifecycle (start/dispose); test() runs its own one-shot
* generation.
*/
var ServerConnection = class {
	serverId;
	entry;
	toolCallTimeoutMs;
	onStatusChange;
	onCatalogChange;
	logger;
	reconnect;
	authProviderFactory;
	authProvider;
	status = "disconnected";
	error;
	catalog = /* @__PURE__ */ new Map();
	/** The current generation's client; undefined during backoff and after final failure. */
	client;
	disposed = false;
	reconnectTimer;
	failedAttempts = 0;
	connectedAt;
	generationId = 0;
	/** Serializes catalog builds so two re-syncs never interleave. */
	syncChain = Promise.resolve();
	constructor(entry, opts) {
		this.serverId = entry.id;
		this.entry = entry;
		this.toolCallTimeoutMs = opts.toolCallTimeoutMs;
		this.onStatusChange = opts.onStatusChange;
		this.onCatalogChange = opts.onCatalogChange;
		this.logger = opts.logger;
		this.reconnect = {
			...RECONNECT_DEFAULTS,
			...opts.reconnect
		};
		this.authProviderFactory = opts.authProviderFactory;
		this.authProvider = opts.authProviderFactory?.();
	}
	getStatus() {
		return this.status;
	}
	getError() {
		return this.error;
	}
	getCatalog() {
		return this.catalog;
	}
	getToolCount() {
		return this.catalog.size;
	}
	/** The live client, or undefined while not connected. */
	getClient() {
		return this.client;
	}
	/** The entry snapshot this connection was started from. */
	getEntry() {
		return this.entry;
	}
	/** Replace the underlying entry (edit) and restart from the new config. */
	async reconfigure(entry) {
		this.entry = entry;
		this.toolCallTimeoutMs = entry.toolCallTimeoutMs;
		if (this.reconnectTimer !== void 0) {
			clearTimeout(this.reconnectTimer);
			this.reconnectTimer = void 0;
		}
		await this.disposeGeneration();
		this.failedAttempts = 0;
		this.connectedAt = void 0;
		this.authProvider = this.authProviderFactory?.();
		this.connectGeneration();
	}
	/** Start connecting (idempotent; an active/reconnecting connection is left alone). */
	start() {
		if (this.disposed) return;
		if (this.status === "connecting" || this.status === "connected" || this.status === "reconnecting") return;
		this.failedAttempts = 0;
		this.connectedAt = void 0;
		this.connectGeneration();
	}
	/** One-shot probe: connect, list tools, close. Never leaves a live connection. */
	async test() {
		const started = Date.now();
		const generation = new Client({
			name: "dsh-mcp",
			version: "0.2.0"
		}, { capabilities: {} });
		try {
			await generation.connect(createTransport(this.entry, this.authProvider));
			const catalog = await fetchToolCatalog(generation);
			await generation.close();
			return {
				ok: true,
				toolCount: catalog.size,
				latencyMs: Date.now() - started
			};
		} catch (error) {
			try {
				await generation.close();
			} catch {}
			return {
				ok: false,
				latencyMs: Date.now() - started,
				error: error instanceof Error ? error.message : String(error)
			};
		}
	}
	/** Close the connection and cancel any pending reconnect. */
	async dispose() {
		this.disposed = true;
		if (this.reconnectTimer !== void 0) {
			clearTimeout(this.reconnectTimer);
			this.reconnectTimer = void 0;
		}
		await this.disposeGeneration();
		this.setStatus("disconnected");
	}
	label() {
		return `dsh-mcp(${this.serverId})`;
	}
	setStatus(status, error) {
		if (this.status === status && this.error === error) return;
		this.status = status;
		this.error = error;
		this.onStatusChange?.(status, error);
	}
	async connectGeneration() {
		const generationId = ++this.generationId;
		const generation = new Client({
			name: "dsh-mcp",
			version: "0.2.0"
		}, { capabilities: {} });
		this.client = generation;
		this.setStatus(this.connectedAt === void 0 ? "connecting" : "reconnecting");
		const isCurrent = () => !this.disposed && this.client === generation && generationId === this.generationId;
		generation.onclose = () => {
			if (!isCurrent()) return;
			this.client = void 0;
			this.scheduleReconnect();
		};
		generation.setNotificationHandler(ToolListChangedNotificationSchema, () => {
			if (!isCurrent()) return;
			this.logger?.info?.(this.label() + ": tool list changed, re-syncing");
			this.enqueueCatalogSync(generation);
		});
		try {
			await generation.connect(createTransport(this.entry, this.authProvider));
			if (!isCurrent()) {
				try {
					await generation.close();
				} catch {}
				return;
			}
			await this.enqueueCatalogSync(generation);
			if (!isCurrent()) {
				try {
					await generation.close();
				} catch {}
				return;
			}
			this.connectedAt = Date.now();
			this.failedAttempts = 0;
			this.setStatus("connected");
		} catch (error) {
			if (!isCurrent()) return;
			this.client = void 0;
			this.logger?.warn(`${this.label()}: connection attempt failed: ${error instanceof Error ? error.message : String(error)}`);
			try {
				await generation.close();
			} catch {}
			this.scheduleReconnect(error instanceof Error ? error.message : String(error));
		}
	}
	scheduleReconnect(error) {
		if (this.disposed) return;
		const policy = this.reconnect;
		if (this.connectedAt !== void 0 && Date.now() - this.connectedAt >= policy.maxDelayMs) this.failedAttempts = 0;
		this.connectedAt = void 0;
		this.failedAttempts += 1;
		if (this.failedAttempts > policy.maxAttempts) {
			this.setStatus("failed", error ?? "connection failed and reconnect gave up");
			this.logger?.error(`${this.label()}: giving up after ${policy.maxAttempts} consecutive failed reconnect attempts — tools stay registered but calls fail until the server is restarted`);
			return;
		}
		const delayMs = Math.min(policy.maxDelayMs, policy.initialDelayMs * 2 ** (this.failedAttempts - 1));
		this.setStatus("reconnecting", error);
		this.logger?.warn(`${this.label()}: reconnecting in ${delayMs}ms (attempt ${this.failedAttempts}/${policy.maxAttempts})`);
		this.reconnectTimer = setTimeout(() => {
			this.reconnectTimer = void 0;
			this.connectGeneration();
		}, delayMs);
		this.reconnectTimer.unref?.();
	}
	/** Serialize catalog fetches and fire onCatalogChange after each success. */
	enqueueCatalogSync(generation) {
		const run = this.syncChain.then(async () => {
			if (this.disposed || this.client !== generation) return;
			const next = await fetchToolCatalog(generation);
			if (this.disposed || this.client !== generation) return;
			this.catalog = next;
			this.onCatalogChange?.(this.catalog);
		});
		this.syncChain = run.catch(() => {});
		return run;
	}
	async disposeGeneration() {
		const generation = this.client;
		this.client = void 0;
		this.generationId += 1;
		if (generation === void 0) return;
		try {
			await Promise.race([generation.close(), new Promise((resolve) => {
				setTimeout(() => resolve(void 0), CLOSE_RACE_TIMEOUT_MS).unref?.();
			})]);
		} catch {}
	}
};
//#endregion
//#region src/engine.ts
/** Secret-free transport detail for a summary. */
function transportDetailOf(entry) {
	if (entry.transport.type === "stdio") return {
		command: entry.transport.command,
		argCount: entry.transport.args.length,
		headerKeys: []
	};
	return {
		url: entry.transport.url,
		headerKeys: Object.keys(entry.transport.headers)
	};
}
/** The engine. Owns connections and per-session registrations. */
var McpEngine = class {
	store;
	ctx;
	connections = /* @__PURE__ */ new Map();
	/** sessionId -> serverId -> tool registration disposers. */
	registrations = /* @__PURE__ */ new Map();
	disposed = false;
	/**
	* @param store - the server config store.
	* @param ctx - host context carrying agents/logger.
	*/
	oauth;
	constructor(store, ctx, oauth) {
		this.store = store;
		this.ctx = ctx;
		this.oauth = oauth;
	}
	/**
	* Reconcile the store against live connections: start newly enabled
	* servers, reconfigure changed transports, dispose disabled/deleted ones.
	*/
	resync() {
		const entries = this.store.list();
		const live = /* @__PURE__ */ new Set();
		for (const entry of entries) {
			if (!entry.enabled) continue;
			live.add(entry.id);
			const existing = this.connections.get(entry.id);
			if (existing === void 0) this.startConnection(entry);
			else if (!sameTransport(existing.getEntry(), entry) || existing.getEntry().toolCallTimeoutMs !== entry.toolCallTimeoutMs) existing.reconfigure(entry).catch((error) => this.ctx.logger.error(`dsh-mcp(${entry.id}): reconfigure failed: ${String(error)}`));
		}
		for (const [id, connection] of [...this.connections]) if (!live.has(id)) {
			this.connections.delete(id);
			connection.dispose();
			this.resyncAllSessions();
		}
	}
	/**
	* Restart one server's connection (authorization just completed): tear
	* down the old generation (which may have given up reconnecting while
	* unauthenticated) and start a fresh one with the now-valid token.
	*/
	restartServer(serverId) {
		const entry = this.store.find(serverId);
		if (entry === void 0 || !entry.enabled) return;
		const existing = this.connections.get(serverId);
		if (existing !== void 0) {
			this.connections.delete(serverId);
			existing.dispose();
		}
		this.startConnection(entry);
	}
	/** Summary projection of every configured server (status from the engine). */
	listSummaries() {
		return this.store.list().map((entry) => {
			const connection = this.connections.get(entry.id);
			const status = connection?.getStatus() ?? "";
			const toolCount = connection?.getToolCount() ?? 0;
			const toolNames = connection === void 0 ? [] : [...connection.getCatalog().keys()].sort();
			const error = connection?.getError();
			return {
				id: entry.id,
				name: entry.name,
				enabled: entry.enabled,
				transportType: entry.transport.type,
				transportDetail: transportDetailOf(entry),
				toolCallTimeoutMs: entry.toolCallTimeoutMs,
				status,
				toolCount,
				toolNames,
				...error !== void 0 && error !== "" ? { error } : {},
				...entry.oauth !== void 0 ? { oauth: {
					enabled: entry.oauth.enabled === true && entry.transport.type !== "stdio",
					authorized: this.oauth?.authorized(entry.id) ?? false
				} } : {},
				createdAt: entry.createdAt,
				updatedAt: entry.updatedAt
			};
		});
	}
	/** One-shot connection probe for one server (no lasting connection). */
	async test(id) {
		const entry = this.store.find(id);
		if (entry === void 0) return {
			ok: false,
			error: `server '${id}' not found`
		};
		const existing = this.connections.get(id);
		if (existing !== void 0) return existing.test();
		return new ServerConnection(entry, {
			toolCallTimeoutMs: entry.toolCallTimeoutMs,
			logger: this.ctx.logger,
			authProviderFactory: () => {
				if (this.oauth === void 0 || !this.oauth.authorized(entry.id)) return void 0;
				return this.oauth.providerFor(this.store.find(entry.id) ?? entry);
			}
		}).test();
	}
	/**
	* Attach a live agent: register the tools of every server selected for its
	* session, scoped to the agent. The selection defaults to all enabled
	* servers when the session has no stored selection.
	*/
	attachAgent(agent) {
		const agentId = agent.id;
		if (this.registrations.has(agentId)) return;
		const wanted = this.wantedServers(agentId);
		this.registrations.set(agentId, /* @__PURE__ */ new Map());
		for (const serverId of wanted) this.registerServerForSession(agentId, serverId, agent);
	}
	/** Detach a live agent: dispose every scoped registration. */
	detachAgent(agent) {
		const agentId = agent.id;
		const perServer = this.registrations.get(agentId);
		if (perServer === void 0) return;
		for (const disposers of perServer.values()) for (const dispose of disposers) dispose();
		this.registrations.delete(agentId);
	}
	/** Re-judge one session's registrations (selection changed or server set changed). */
	resyncSession(sessionId) {
		const agent = this.agentOf(sessionId);
		if (agent === void 0) return;
		this.detachAgent(agent);
		this.attachAgent(agent);
	}
	/** Re-judge every live session (server enabled/disabled/created/deleted). */
	resyncAllSessions() {
		const sessionIds = [...this.registrations.keys()];
		for (const sessionId of sessionIds) {
			if (this.agentOf(sessionId) === void 0) {
				this.detachAgent({
					id: sessionId,
					ctx: { tools: { register: () => () => {} } }
				});
				continue;
			}
			this.resyncSession(sessionId);
		}
	}
	/** Persist a session selection and re-register that session's tools. */
	setSessionSelection(sessionId, serverIds) {
		this.store.setSelection(sessionId, serverIds);
		this.resyncSession(sessionId);
	}
	/** Clear a session selection (falls back to all enabled servers). */
	clearSessionSelection(sessionId) {
		this.store.clearSelection(sessionId);
		this.resyncSession(sessionId);
	}
	/** The server ids a session currently connects (stored selection or default). */
	sessionServerIds(sessionId) {
		const selected = this.store.getSelection(sessionId);
		if (selected !== void 0) return selected;
		return this.store.list().filter((entry) => entry.enabled).map((entry) => entry.id);
	}
	/** Start a connection for one entry and wire its callbacks. */
	startConnection(entry) {
		const connection = new ServerConnection(entry, {
			toolCallTimeoutMs: entry.toolCallTimeoutMs,
			logger: this.ctx.logger,
			authProviderFactory: () => this.oauth?.providerFor(this.store.find(entry.id) ?? entry),
			onStatusChange: () => {},
			onCatalogChange: (catalog) => {
				for (const sessionId of [...this.registrations.keys()]) if (this.wantedServers(sessionId).includes(entry.id)) {
					const agent = this.agentOf(sessionId);
					if (agent !== void 0) this.registerServerForSession(sessionId, entry.id, agent);
				}
			}
		});
		this.connections.set(entry.id, connection);
		connection.start();
	}
	/** The wanted server ids for one session (selection or all enabled). */
	wantedServers(sessionId) {
		return this.sessionServerIds(sessionId).filter((id) => this.store.find(id)?.enabled === true);
	}
	/** Register (or re-register) one server's tools scoped to one session's agent. */
	registerServerForSession(sessionId, serverId, agent) {
		const perServer = this.registrations.get(sessionId);
		if (perServer === void 0) return;
		const previous = perServer.get(serverId);
		if (previous !== void 0) {
			for (const dispose of previous) dispose();
			perServer.delete(serverId);
		}
		const connection = this.connections.get(serverId);
		if (connection === void 0) return;
		const client = connection.getClient();
		if (client === void 0) return;
		const timeout = connection.getEntry().toolCallTimeoutMs;
		const disposers = [];
		try {
			for (const catalogEntry of connection.getCatalog().values()) {
				const definition = buildToolDefinition(client, serverId, catalogEntry, timeout);
				disposers.push(agent.ctx.tools.register(definition));
			}
			perServer.set(serverId, disposers);
		} catch (error) {
			for (const dispose of disposers) dispose();
			this.ctx.logger.error(`dsh-mcp(${serverId}): scoped registration for session ${sessionId} failed: ${String(error)}`);
		}
	}
	/** Resolve a session id to its live agent (undefined when agents is not
	* injected or the session has no live agent). Never throws. */
	agentOf(sessionId) {
		return this.ctx.agents?.get(sessionId);
	}
	/** Close every connection and drop every registration. */
	dispose() {
		if (this.disposed) return;
		this.disposed = true;
		for (const [sessionId, perServer] of this.registrations) for (const disposers of perServer.values()) for (const dispose of disposers) dispose();
		this.registrations.clear();
		for (const connection of this.connections.values()) connection.dispose();
		this.connections.clear();
	}
};
/** Whether two entries describe the same transport + timeout (no reconnect needed). */
function sameTransport(a, b) {
	if (a.toolCallTimeoutMs !== b.toolCallTimeoutMs) return false;
	const ta = a.transport;
	const tb = b.transport;
	if (ta.type !== tb.type) return false;
	if (ta.type === "stdio" && tb.type === "stdio") return ta.command === tb.command && sameArray(ta.args, tb.args) && sameRecord(ta.env, tb.env) && ta.cwd === tb.cwd;
	if (ta.type === "streamable-http" && tb.type === "streamable-http") return ta.url === tb.url && sameRecord(ta.headers, tb.headers);
	if (ta.type === "sse" && tb.type === "sse") return ta.url === tb.url && sameRecord(ta.headers, tb.headers);
	return false;
}
function sameArray(a, b) {
	return a.length === b.length && a.every((value, index) => value === b[index]);
}
function sameRecord(a, b) {
	const aKeys = Object.keys(a);
	const bKeys = Object.keys(b);
	return aKeys.length === bKeys.length && aKeys.every((key) => a[key] === b[key]);
}
//#endregion
//#region src/loopback.ts
/** IPv4 127/8 predicate (four decimal octets, first == 127). */
function isIPv4Loopback(v4) {
	const parts = v4.split(".");
	return parts.length === 4 && parts[0] === "127" && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}
/** Whether a socket remote address names the loopback range (127/8, ::1, IPv4-mapped). */
function isLoopbackAddress(address) {
	if (address === void 0) return false;
	const normalized = address.toLowerCase();
	if (normalized === "::1") return true;
	if (normalized.startsWith("::ffff:")) return isIPv4Loopback(normalized.slice(7));
	return isIPv4Loopback(normalized);
}
/** Whether a normalized URL hostname names the loopback authority. */
function isLoopbackHostname(hostname) {
	if (hostname === "localhost" || hostname === "[::1]") return true;
	return isIPv4Loopback(hostname);
}
/** Request-level trust fence: loopback socket + loopback Host + same-origin markers. */
function isLoopbackRequest(request) {
	if (!isLoopbackAddress(request.socket.remoteAddress)) return false;
	const host = request.headers.host;
	if (typeof host !== "string") return false;
	let hostUrl;
	try {
		hostUrl = new URL("http://" + host);
	} catch {
		return false;
	}
	if (!isLoopbackHostname(hostUrl.hostname)) return false;
	if (request.headers["sec-fetch-site"] === "cross-site") return false;
	const origin = request.headers.origin;
	if (origin === void 0) return true;
	try {
		return new URL(origin).host === hostUrl.host;
	} catch {
		return false;
	}
}
//#endregion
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
//#region src/routes.ts
/** Cap on JSON request bodies (server entries and selections are small). */
const MAX_JSON_BODY_BYTES = 64 * 1024;
/** One JSON response. */
function writeJson(res, status, body) {
	const payload = JSON.stringify(body);
	res.writeHead(status, {
		"content-type": "application/json; charset=utf-8",
		"referrer-policy": "no-referrer"
	});
	res.end(payload);
}
/** Read a JSON request body (undefined when too large or unparseable). */
async function readJsonBody(req) {
	const chunks = [];
	let size = 0;
	for await (const chunk of req) {
		const buffer = chunk;
		size += buffer.length;
		if (size > MAX_JSON_BODY_BYTES) return void 0;
		chunks.push(buffer);
	}
	try {
		const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
		return typeof parsed === "object" && parsed !== null ? parsed : void 0;
	} catch {
		return;
	}
}
/** URL query helper (first value, decoded). */
function queryParam(url, name) {
	const value = url.searchParams.get(name);
	return value === null ? void 0 : value;
}
/**
* Build every /api/dsh-mcp route (exact paths).
* @param deps - store and engine.
* @returns the route list.
*/
function makeRoutes(deps) {
	const { store, engine, oauth } = deps;
	const guard = (req, res) => {
		if (!isLoopbackRequest(req)) {
			writeJson(res, 403, { error: "forbidden: loopback-only" });
			return false;
		}
		return true;
	};
	return [
		{
			kind: "exact",
			path: MCP_API.servers,
			handler: async (req, res) => {
				if (!guard(req, res)) return;
				const method = req.method ?? "GET";
				if (method === "GET") {
					writeJson(res, 200, { servers: engine.listSummaries() });
					return;
				}
				if (method === "POST") {
					const body = await readJsonBody(req);
					if (body === void 0) {
						writeJson(res, 400, { error: "invalid JSON body" });
						return;
					}
					try {
						const entry = store.create(body);
						engine.resync();
						writeJson(res, 201, { server: engine.listSummaries().find((summary) => summary.id === entry.id) ?? { id: entry.id } });
					} catch (error) {
						writeJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
					}
					return;
				}
				if (method !== "PATCH" && method !== "DELETE") {
					writeJson(res, 405, { error: `method not allowed: ${method}` });
					return;
				}
				const id = queryParam(new URL(req.url ?? "/", "http://localhost"), "id");
				if (id === void 0 || id === "") {
					writeJson(res, 400, { error: "id query parameter is required" });
					return;
				}
				if (method === "PATCH") {
					const body = await readJsonBody(req);
					if (body === void 0) {
						writeJson(res, 400, { error: "invalid JSON body" });
						return;
					}
					try {
						store.update(id, body);
						engine.resync();
						writeJson(res, 200, { server: engine.listSummaries().find((summary) => summary.id === id) ?? { id } });
					} catch (error) {
						writeJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
					}
					return;
				}
				try {
					store.delete(id);
					engine.resync();
					await oauth.reset(id);
					writeJson(res, 200, { ok: true });
				} catch (error) {
					writeJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
				}
			}
		},
		{
			kind: "exact",
			path: MCP_API.serversDetail,
			handler: async (req, res) => {
				if (!guard(req, res)) return;
				if (req.method !== "GET") {
					writeJson(res, 405, { error: `method not allowed: ${req.method}` });
					return;
				}
				const id = queryParam(new URL(req.url ?? "/", "http://localhost"), "id");
				if (id === void 0 || id === "") {
					writeJson(res, 400, { error: "id query parameter is required" });
					return;
				}
				const entry = store.find(id);
				if (entry === void 0) {
					writeJson(res, 404, { error: `server '${id}' not found` });
					return;
				}
				writeJson(res, 200, { server: entry });
			}
		},
		{
			kind: "exact",
			path: MCP_API.test,
			handler: async (req, res) => {
				if (!guard(req, res)) return;
				if (req.method !== "POST") {
					writeJson(res, 405, { error: `method not allowed: ${req.method}` });
					return;
				}
				const body = await readJsonBody(req);
				if (body === void 0 || typeof body.id !== "string" || body.id === "") {
					writeJson(res, 400, { error: "id is required" });
					return;
				}
				writeJson(res, 200, { result: await engine.test(body.id) });
			}
		},
		{
			kind: "exact",
			path: MCP_API.sessionSelection,
			handler: async (req, res) => {
				if (!guard(req, res)) return;
				const method = req.method ?? "GET";
				const url = new URL(req.url ?? "/", "http://localhost");
				if (method === "GET") {
					const session = queryParam(url, "session");
					if (session === void 0 || session === "") {
						writeJson(res, 400, { error: "session query parameter is required" });
						return;
					}
					writeJson(res, 200, {
						session,
						serverIds: store.getSelection(session) ?? null,
						defaultServerIds: engine.sessionServerIds(session)
					});
					return;
				}
				if (method === "PUT") {
					const body = await readJsonBody(req);
					if (body === void 0 || typeof body.session !== "string" || body.session === "") {
						writeJson(res, 400, { error: "session is required" });
						return;
					}
					if (!Array.isArray(body.serverIds) || body.serverIds.some((x) => typeof x !== "string")) {
						writeJson(res, 400, { error: "serverIds must be an array of strings" });
						return;
					}
					try {
						engine.setSessionSelection(body.session, body.serverIds);
					} catch (error) {
						writeJson(res, 200, {
							session: body.session,
							serverIds: engine.sessionServerIds(body.session),
							stored: store.getSelection(body.session) ?? null,
							warning: error instanceof Error ? error.message : String(error)
						});
						return;
					}
					writeJson(res, 200, {
						session: body.session,
						serverIds: engine.sessionServerIds(body.session),
						stored: store.getSelection(body.session) ?? null
					});
					return;
				}
				if (method === "DELETE") {
					const session = queryParam(url, "session");
					if (session === void 0 || session === "") {
						writeJson(res, 400, { error: "session query parameter is required" });
						return;
					}
					try {
						engine.clearSessionSelection(session);
					} catch (error) {
						writeJson(res, 200, {
							ok: true,
							serverIds: engine.sessionServerIds(session),
							warning: error instanceof Error ? error.message : String(error)
						});
						return;
					}
					writeJson(res, 200, {
						ok: true,
						serverIds: engine.sessionServerIds(session)
					});
					return;
				}
				writeJson(res, 405, { error: `method not allowed: ${method}` });
			}
		},
		{
			kind: "exact",
			path: MCP_API.oauthStart,
			handler: async (req, res) => {
				if (!guard(req, res)) return;
				if (req.method !== "POST") {
					writeJson(res, 405, { error: `method not allowed: ${req.method}` });
					return;
				}
				const body = await readJsonBody(req);
				if (body === void 0 || typeof body.serverId !== "string" || body.serverId === "") {
					writeJson(res, 400, { error: "serverId is required" });
					return;
				}
				writeJson(res, 200, { result: await oauth.start(body.serverId) });
			}
		},
		{
			kind: "exact",
			path: MCP_API.oauthStatus,
			handler: async (req, res) => {
				if (!guard(req, res)) return;
				if (req.method !== "GET") {
					writeJson(res, 405, { error: `method not allowed: ${req.method}` });
					return;
				}
				const serverId = queryParam(new URL(req.url ?? "/", "http://localhost"), "serverId");
				if (serverId === void 0 || serverId === "") {
					writeJson(res, 400, { error: "serverId query parameter is required" });
					return;
				}
				writeJson(res, 200, { result: await oauth.status(serverId) });
			}
		},
		{
			kind: "exact",
			path: MCP_API.oauthReset,
			handler: async (req, res) => {
				if (!guard(req, res)) return;
				if (req.method !== "POST") {
					writeJson(res, 405, { error: `method not allowed: ${req.method}` });
					return;
				}
				const body = await readJsonBody(req);
				if (body === void 0 || typeof body.serverId !== "string" || body.serverId === "") {
					writeJson(res, 400, { error: "serverId is required" });
					return;
				}
				try {
					await oauth.reset(body.serverId);
				} catch (error) {
					writeJson(res, 200, {
						ok: true,
						warning: error instanceof Error ? error.message : String(error)
					});
					return;
				}
				writeJson(res, 200, { ok: true });
			}
		}
	];
}
//#endregion
//#region src/oauth.ts
/**
* MCP OAuth browser authorization (RFC 9728 protected-resource discovery,
* RFC 8414 authorization-server metadata, RFC 7591 dynamic client
* registration, RFC 7636 PKCE). Bridges the SDK's OAuthClientProvider
* contract into this plugin:
*
* - A streamable-http / sse transport that answers 401 with a
*   `WWW-Authenticate: Bearer` challenge makes the SDK transport call
*   auth(provider) automatically; with a stored token the request is
*   retried with `Authorization: Bearer <access_token>`.
* - When the provider holds no usable token, the SDK builds the
*   authorization URL and calls provider.redirectToAuthorization() - this
*   implementation opens the system browser.
* - The user authorizes in the browser, which redirects to a local
*   loopback callback server (the provider's redirect_uri). The callback
*   captures the code and exchanges it for tokens via
*   auth(provider, { authorizationCode }).
* - Tokens persist per server under ~/.dsh/dsh-mcp-oauth/<serverId>.json
*   (0600, same trust model as dsh-mcp.json: plaintext on the user's own
*   machine - refresh tokens ARE stored here).
*/
/**
* Preferred loopback port for the shared callback server. A STABLE port
* keeps the registered client's redirect_uris valid across dsh restarts
* (a random port would change on every restart, and the authorization
* server rejects the new redirect_uri against the old registration — the
* "invalid redirect_uri" failure). Falls back to an OS-assigned port when
* taken.
*/
const OAUTH_CALLBACK_PORT = 3085;
/** Default OAuth session directory: <home>/.dsh/dsh-mcp-oauth. */
function oauthStoreDir() {
	return join(homedir(), ".dsh", "dsh-mcp-oauth");
}
/**
* Per-server OAuth persistence. One JSON file per server, written
* atomically (tmp + rename) with 0600 permissions. Tokens, client secrets
* and PKCE verifiers are sensitive but intentionally plaintext - the same
* trust model the plugin already applies to ~/.dsh/dsh-mcp.json.
*/
var OAuthTokenStore = class {
	dir;
	constructor(dir) {
		this.dir = resolve(dir ?? oauthStoreDir());
	}
	pathFor(serverId) {
		return join(this.dir, serverId + ".json");
	}
	/** Load one server's session file (empty object when absent/corrupt). */
	load(serverId) {
		try {
			const parsed = JSON.parse(readFileSync(this.pathFor(serverId), "utf8"));
			return typeof parsed === "object" && parsed !== null ? parsed : {};
		} catch {
			return {};
		}
	}
	/** Persist one server's session file atomically. */
	save(serverId, file) {
		const path = this.pathFor(serverId);
		const dir = dirname(path);
		if (!existsSync(dir)) mkdirSync(dir, {
			recursive: true,
			mode: 448
		});
		const tmp = path + ".tmp";
		writeFileSync(tmp, JSON.stringify(file, null, 2) + "\n", {
			encoding: "utf8",
			mode: 384
		});
		renameSync(tmp, path);
	}
	/** Whether a usable access token exists for a server. */
	hasTokens(serverId) {
		return this.load(serverId).tokens?.access_token !== void 0;
	}
	/** Drop a server's whole OAuth session (client + tokens + verifier). */
	clear(serverId) {
		try {
			unlinkSync(this.pathFor(serverId));
		} catch {}
	}
};
/**
* Single loopback callback server shared by every server's authorization
* flow. Listening on 127.0.0.1 with an OS-assigned port keeps the
* redirect_uri stable across flows (dynamic client registration requires
* the exact redirect_uri to stay constant). The `state` parameter carries
* the server id so one listener can route callbacks to their flow.
*/
var OAuthCallbackServer = class {
	preferredPort;
	server;
	port;
	/** serverId -> latest browser callback captured. */
	callbacks = /* @__PURE__ */ new Map();
	/**
	* @param preferredPort - loopback port tried first (defaults to
	* OAUTH_CALLBACK_PORT); falls back to an OS-assigned port when taken.
	*/
	constructor(preferredPort = OAUTH_CALLBACK_PORT) {
		this.preferredPort = preferredPort;
	}
	/** The loopback redirect URL (undefined before the listener is up). */
	get redirectUrl() {
		return this.port === void 0 ? void 0 : "http://127.0.0.1:" + this.port + "/callback";
	}
	/** Start the listener once and return the redirect URL. */
	async ensureStarted() {
		if (this.port !== void 0) return this.redirectUrl;
		const server = createServer((req, res) => {
			this.handle(req, res).catch(() => {
				try {
					res.writeHead(500);
					res.end("internal error");
				} catch {}
			});
		});
		this.port = await this.tryListen(server, this.preferredPort);
		if (this.port === void 0) this.port = await this.tryListen(server, 0);
		this.server = server;
		server.unref?.();
		return this.redirectUrl;
	}
	/** Try listening on one port; resolves the bound port or undefined on failure. */
	tryListen(server, port) {
		return new Promise((resolvePromise) => {
			const onError = () => {
				server.removeListener("listening", onListening);
				resolvePromise(void 0);
			};
			const onListening = () => {
				server.removeListener("error", onError);
				const address = server.address();
				resolvePromise(typeof address === "object" && address !== null ? address.port : void 0);
			};
			server.once("error", onError);
			server.once("listening", onListening);
			server.listen(port, "127.0.0.1");
		});
	}
	/** The captured callback for one server, without consuming it. */
	peek(serverId) {
		return this.callbacks.get(serverId);
	}
	/**
	* Wait for the browser callback of one server. Resolves with the code
	* (or the error the provider sent back); rejects on timeout.
	*/
	waitForCallback(serverId, timeoutMs = 12e4) {
		return new Promise((resolvePromise, reject) => {
			const deadline = Date.now() + timeoutMs;
			const poll = () => {
				const cb = this.callbacks.get(serverId);
				if (cb !== void 0) {
					this.callbacks.delete(serverId);
					if (cb.error !== void 0) resolvePromise({ error: cb.error });
					else if (cb.code !== void 0) resolvePromise({ code: cb.code });
					else reject(/* @__PURE__ */ new Error("callback arrived without a code"));
					return;
				}
				if (Date.now() > deadline) {
					reject(/* @__PURE__ */ new Error("timed out waiting for browser authorization"));
					return;
				}
				setTimeout(poll, 250).unref?.();
			};
			poll();
		});
	}
	async close() {
		if (this.server === void 0) return;
		const server = this.server;
		this.server = void 0;
		this.port = void 0;
		await new Promise((resolvePromise) => {
			server.close(() => resolvePromise());
		});
	}
	async handle(req, res) {
		const url = new URL(req.url ?? "/", "http://localhost");
		if (url.pathname !== "/callback") {
			res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
			res.end("not found");
			return;
		}
		const state = url.searchParams.get("state") ?? "";
		const serverId = state.split(":")[0];
		const code = url.searchParams.get("code") ?? void 0;
		const error = url.searchParams.get("error") ?? void 0;
		if (serverId === "") {
			res.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
			res.end("missing state");
			return;
		}
		this.callbacks.set(serverId, {
			code,
			error,
			state,
			ts: Date.now()
		});
		const title = error !== void 0 ? "授权失败" : "授权成功";
		const message = error !== void 0 ? error : "已授权，可以关闭此窗口回到 dsh。";
		res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
		res.end("<!doctype html><html lang=\"zh\"><head><meta charset=\"utf-8\"><title>" + title + "</title></head><body style=\"font-family:system-ui;background:#111;color:#eee;display:flex;align-items:center;justify-content:center;height:100vh;margin:0\"><div style=\"text-align:center\"><h2>" + title + "</h2><p>" + message + "</p></div></body></html>");
	}
};
/**
* Probe the RFC 9728 protected-resource metadata URL for one server.
*
* The SDK's own discovery probes the well-known path APPENDED to the server
* path, then falls back to the origin root. Some gateways (Supabase Edge
* Functions) only serve the well-known doc PREPENDED to the resource path
* (`/functions/v1/mcp/.well-known/oauth-protected-resource`), which the SDK
* never finds without a 401 challenge. So we probe in order:
*  1. a real 401 challenge (initialize without a token) - the authoritative
*     WWW-Authenticate resource_metadata the transport would have extracted,
*  2. the prepended well-known path,
*  3. the origin-root well-known path.
*/
async function probeResourceMetadataUrl(serverUrl, fetchFn = fetch, timeoutMs = 8e3) {
	const resource = new URL(serverUrl);
	try {
		const response = await fetchFn(resource, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				accept: "application/json, text/event-stream"
			},
			body: JSON.stringify({
				jsonrpc: "2.0",
				id: 1,
				method: "initialize",
				params: {
					protocolVersion: "2025-06-18",
					capabilities: {},
					clientInfo: {
						name: "dsh-mcp-probe",
						version: "0.1.0"
					}
				}
			}),
			signal: AbortSignal.timeout(timeoutMs)
		});
		if (response.status === 401) {
			const challenge = response.headers.get("WWW-Authenticate") ?? "";
			const match = /resource_metadata=(?:"([^"]+)"|([^\s,]+))/.exec(challenge);
			const raw = match?.[1] ?? match?.[2];
			if (raw !== void 0) try {
				return new URL(raw);
			} catch {}
		}
	} catch {}
	const pathname = resource.pathname.replace(/\/$/, "");
	const candidates = [new URL(pathname + "/.well-known/oauth-protected-resource", resource.origin), new URL("/.well-known/oauth-protected-resource", resource.origin)];
	for (const candidate of candidates) try {
		const response = await fetchFn(candidate, {
			headers: { "mcp-protocol-version": "2025-06-18" },
			signal: AbortSignal.timeout(timeoutMs)
		});
		if (response.ok) {
			await response.body?.cancel();
			return candidate;
		}
	} catch {}
}
/**
* OAuthClientProvider implementation backed by OAuthTokenStore. Stateless
* across constructions (every access reads/writes the store), so a fresh
* provider can be built per connection attempt without losing state.
*/
var McpOAuthProvider = class {
	serverId;
	store;
	callbacks;
	/** Captures the authorization URL instead of auto-opening a browser. */
	onAuthorizationUrl;
	/** Captures the PKCE verifier for the authorization URL (snapshot for exchange). */
	onCodeVerifier;
	constructor(serverId, store, callbacks, onAuthorizationUrl, onCodeVerifier) {
		this.serverId = serverId;
		this.store = store;
		this.callbacks = callbacks;
		this.onAuthorizationUrl = onAuthorizationUrl;
		this.onCodeVerifier = onCodeVerifier;
	}
	get redirectUrl() {
		return this.callbacks.redirectUrl;
	}
	get clientMetadata() {
		return {
			client_name: "dsh-mcp",
			redirect_uris: [String(this.callbacks.redirectUrl)],
			token_endpoint_auth_method: "none",
			grant_types: ["authorization_code", "refresh_token"],
			response_types: ["code"]
		};
	}
	/** state = "<serverId>:<uuid>" so the shared callback listener can route. */
	state() {
		return this.serverId + ":" + randomUUID();
	}
	async clientInformation() {
		return this.store.load(this.serverId).clientInformation;
	}
	async saveClientInformation(clientInformation) {
		const file = this.store.load(this.serverId);
		file.clientInformation = clientInformation;
		this.store.save(this.serverId, file);
	}
	async tokens() {
		return this.store.load(this.serverId).tokens;
	}
	async saveTokens(tokens) {
		const file = this.store.load(this.serverId);
		file.tokens = tokens;
		this.store.save(this.serverId, file);
	}
	redirectToAuthorization(authorizationUrl) {
		this.onAuthorizationUrl?.(String(authorizationUrl));
	}
	async saveCodeVerifier(codeVerifier) {
		const file = this.store.load(this.serverId);
		file.codeVerifier = codeVerifier;
		this.store.save(this.serverId, file);
		this.onCodeVerifier?.(codeVerifier);
	}
	async codeVerifier() {
		const file = this.store.load(this.serverId);
		if (file.codeVerifier === void 0) throw new Error("no PKCE code verifier stored for this server");
		return file.codeVerifier;
	}
	async saveDiscoveryState(state) {
		const file = this.store.load(this.serverId);
		file.discoveryState = state;
		this.store.save(this.serverId, file);
	}
	async discoveryState() {
		return this.store.load(this.serverId).discoveryState;
	}
	async invalidateCredentials(scope) {
		const file = this.store.load(this.serverId);
		if (scope === "all") {
			this.store.clear(this.serverId);
			return;
		}
		if (scope === "client") delete file.clientInformation;
		if (scope === "tokens") delete file.tokens;
		if (scope === "verifier") delete file.codeVerifier;
		if (scope === "discovery") delete file.discoveryState;
		this.store.save(this.serverId, file);
	}
};
/**
* OAuthClientProvider wrapper with a FIXED codeVerifier (the snapshot taken
* when the authorization URL was built). The code exchange reads the
* verifier through this wrapper, so stale connections' in-flight auth()
* calls overwriting tokenStore.codeVerifier cannot break the exchange.
*/
var FixedVerifierProvider = class {
	inner;
	verifier;
	constructor(inner, verifier) {
		this.inner = inner;
		this.verifier = verifier;
	}
	get redirectUrl() {
		return this.inner.redirectUrl;
	}
	get clientMetadata() {
		return this.inner.clientMetadata;
	}
	state() {
		return this.inner.state();
	}
	clientInformation() {
		return this.inner.clientInformation();
	}
	saveClientInformation(info) {
		return this.inner.saveClientInformation?.(info);
	}
	tokens() {
		return this.inner.tokens();
	}
	saveTokens(tokens) {
		return this.inner.saveTokens(tokens);
	}
	redirectToAuthorization(url) {
		return this.inner.redirectToAuthorization(url);
	}
	saveCodeVerifier(v) {
		return this.inner.saveCodeVerifier(v);
	}
	codeVerifier() {
		return this.verifier;
	}
	saveDiscoveryState(state) {
		return this.inner.saveDiscoveryState?.(state);
	}
	discoveryState() {
		return this.inner.discoveryState?.();
	}
	invalidateCredentials(scope) {
		return this.inner.invalidateCredentials?.(scope);
	}
};
/**
* OAuth orchestration for the plugin: starts authorization flows (which
* open the browser and exchange the returned code in the background),
* reports status, resets sessions, and hands out providers for transports.
*/
var McpOAuthService = class {
	/**
	* Invoked after an authorization flow completes (tokens persisted). The
	* engine uses it to restart the server connection so the fresh token
	* takes effect immediately.
	*/
	onAuthorized;
	store;
	tokenStore;
	callbacks;
	logger;
	/** serverId -> authorization URL captured from the last flow (for the GUI panel). */
	pendingUrls = /* @__PURE__ */ new Map();
	/** serverId -> in-flight background completion promise. */
	flows = /* @__PURE__ */ new Map();
	constructor(deps) {
		this.store = deps.store;
		this.tokenStore = deps.tokenStore;
		this.callbacks = deps.callbacks;
		this.logger = deps.logger;
	}
	/** Provider for one entry, or undefined when OAuth is off / not applicable. */
	providerFor(entry) {
		if (entry.oauth?.enabled !== true) return void 0;
		if (entry.transport.type === "stdio") return void 0;
		return new McpOAuthProvider(entry.id, this.tokenStore, this.callbacks, (url) => {
			this.pendingUrls.set(entry.id, url);
		});
	}
	/** Whether a server holds a usable access token. */
	authorized(serverId) {
		return this.tokenStore.hasTokens(serverId);
	}
	/**
	* Start (or resume) the authorization flow for one server. Opens the
	* system browser when user interaction is required; the code exchange
	* continues in the background and status() reports the outcome.
	*/
	async start(serverId) {
		let entry = this.store.find(serverId);
		if (entry === void 0) return {
			status: "error",
			error: "server not found: " + serverId
		};
		if (entry.transport.type === "stdio") return {
			status: "error",
			error: "OAuth 仅支持 HTTP / SSE 传输（当前为 stdio），请先改用 HTTP 或 SSE"
		};
		const serverUrl = entry.transport.url;
		if (entry.oauth?.enabled !== true) try {
			this.store.update(serverId, { oauth: { enabled: true } });
			entry = this.store.find(serverId) ?? entry;
		} catch (error) {
			return {
				status: "error",
				error: "failed to enable OAuth: " + (error instanceof Error ? error.message : String(error))
			};
		}
		let capturedVerifier;
		const provider = new McpOAuthProvider(entry.id, this.tokenStore, this.callbacks, (url) => {
			this.pendingUrls.set(entry.id, url);
		}, (verifier) => {
			capturedVerifier = verifier;
		});
		await this.callbacks.ensureStarted();
		const session = this.tokenStore.load(serverId);
		const currentRedirect = this.callbacks.redirectUrl;
		if (session.clientInformation !== void 0 && currentRedirect !== void 0) {
			const registered = session.clientInformation;
			if (registered.redirect_uris !== void 0 && !registered.redirect_uris.includes(currentRedirect)) {
				this.tokenStore.clear(serverId);
				this.logger?.info?.("dsh-mcp(" + serverId + "): callback URL changed, dropping stale OAuth registration");
			}
		}
		if (this.tokenStore.hasTokens(serverId)) return { status: "authorized" };
		const resourceMetadataUrl = await probeResourceMetadataUrl(serverUrl);
		const file = this.tokenStore.load(serverId);
		file.pendingAuth = {
			serverUrl,
			...resourceMetadataUrl !== void 0 ? { resourceMetadataUrl: resourceMetadataUrl.toString() } : {},
			startedAt: Date.now(),
			status: "pending"
		};
		this.tokenStore.save(serverId, file);
		const flow = this.completeAfterCallback(serverId, serverUrl);
		this.flows.set(serverId, flow);
		flow.catch(() => {}).finally(() => {
			this.flows.delete(serverId);
		});
		try {
			if (await auth(provider, {
				serverUrl,
				...resourceMetadataUrl !== void 0 ? { resourceMetadataUrl } : {}
			}) === "AUTHORIZED") {
				this.mark(serverId, "completed", void 0);
				this.onAuthorized?.(serverId);
				return { status: "authorized" };
			}
			const authorizationUrl = this.pendingUrls.get(serverId);
			this.pendingUrls.delete(serverId);
			if (capturedVerifier !== void 0) {
				const snapshot = this.tokenStore.load(serverId);
				if (snapshot.pendingAuth !== void 0) snapshot.pendingAuth.verifier = capturedVerifier;
				this.tokenStore.save(serverId, snapshot);
			}
			return {
				status: "redirected",
				...authorizationUrl !== void 0 ? { authorizationUrl } : {}
			};
		} catch (error) {
			this.mark(serverId, "error", error instanceof Error ? error.message : String(error));
			return {
				status: "error",
				error: error instanceof Error ? error.message : String(error)
			};
		}
	}
	/** Current authorization status of one server (for the GUI badge). */
	async status(serverId) {
		const entry = this.store.find(serverId);
		const configured = entry?.oauth?.enabled === true && entry.transport.type !== "stdio";
		const file = this.tokenStore.load(serverId);
		const authorized = file.tokens?.access_token !== void 0;
		const pending = file.pendingAuth;
		let status;
		if (authorized) status = "authorized";
		else if (pending?.status === "error") status = "error";
		else if (pending?.status === "pending") status = "pending";
		else status = "unauthorized";
		return {
			serverId,
			configured,
			authorized,
			status,
			...status === "error" && pending?.error !== void 0 ? { error: pending.error } : {}
		};
	}
	/** Drop one server's OAuth session (client + tokens + pending flow). */
	async reset(serverId) {
		this.tokenStore.clear(serverId);
	}
	async dispose() {
		await this.callbacks.close();
	}
	async completeAfterCallback(serverId, serverUrl) {
		try {
			const callback = await this.callbacks.waitForCallback(serverId);
			const entry = this.store.find(serverId);
			if (entry === void 0) throw new Error("server deleted during authorization");
			const provider = this.providerFor(entry);
			if (provider === void 0) throw new Error("OAuth is no longer enabled for this server");
			if ("error" in callback) throw new Error("authorization rejected by provider: " + callback.error);
			const pending = this.tokenStore.load(serverId).pendingAuth;
			const resourceMetadataUrl = pending?.resourceMetadataUrl;
			await auth(pending?.verifier !== void 0 ? new FixedVerifierProvider(provider, pending.verifier) : provider, {
				serverUrl,
				authorizationCode: callback.code,
				...resourceMetadataUrl !== void 0 ? { resourceMetadataUrl: new URL(resourceMetadataUrl) } : {}
			});
			this.mark(serverId, "completed", void 0);
			this.logger?.info?.("dsh-mcp(" + serverId + "): OAuth authorization completed");
			this.onAuthorized?.(serverId);
		} catch (error) {
			this.mark(serverId, "error", error instanceof Error ? error.message : String(error));
			this.logger?.warn?.("dsh-mcp(" + serverId + "): OAuth completion failed: " + (error instanceof Error ? error.message : String(error)));
		}
	}
	mark(serverId, status, error) {
		const file = this.tokenStore.load(serverId);
		file.pendingAuth = {
			...file.pendingAuth ?? {
				serverUrl: "",
				startedAt: Date.now()
			},
			status,
			...error !== void 0 ? { error } : {},
			completedAt: Date.now()
		};
		this.tokenStore.save(serverId, file);
	}
};
//#endregion
//#region src/tools.ts
/**
* Agent tools: the model-facing surface of the MCP server manager. The MCP
* servers' own tools appear in the agent's toolset as
* `mcp__<serverId>__<rawName>` (registered per session); this tool answers
* "what MCP servers are configured and what is their state".
*/
/** One text content block (the only render shape these tools emit). */
function text(value) {
	return [{
		type: "text",
		text: value
	}];
}
/** Server table render. */
function renderServers(servers) {
	if (servers.length === 0) return "no MCP servers configured — add them in the GUI (MCP panel)";
	return [
		"id | name | enabled | transport | status | tools | error",
		"--- | --- | --- | --- | --- | --- | ---",
		...servers.map((server) => [
			server.id,
			server.name,
			server.enabled ? "enabled" : "disabled",
			server.transportType,
			server.status === "" ? "-" : server.status,
			String(server.toolCount),
			server.error ?? ""
		].join(" | "))
	].join("\n");
}
/** The server-list tool. */
function mcpListTool(engine) {
	return defineTool({
		name: "mcp_list",
		description: "List configured MCP servers (id, name, enabled, transport, runtime status, tool count). Use mcp__<serverId>__<toolName> tools to call the servers' own tools; the enabled servers a session connects to are governed by the GUI MCP panel selection. Triggers: MCP servers, mcp, configured servers, which tools are available.",
		parameters: {},
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: { servers: {
					type: "array",
					required: true,
					items: {
						type: "object",
						additionalProperties: false,
						properties: {
							id: {
								type: "string",
								required: true
							},
							name: {
								type: "string",
								required: true
							},
							enabled: {
								type: "boolean",
								required: true
							},
							transportType: {
								type: "string",
								enum: [
									"stdio",
									"streamable-http",
									"sse"
								],
								required: true
							},
							status: {
								type: "string",
								required: true
							},
							toolCount: {
								type: "integer",
								required: true
							},
							error: { type: "string" }
						}
					}
				} }
			},
			render: (_args, value) => text(renderServers(value.servers))
		},
		async execute() {
			return { servers: engine.listSummaries().map((summary) => ({
				id: summary.id,
				name: summary.name,
				enabled: summary.enabled,
				transportType: summary.transportType,
				status: summary.status,
				toolCount: summary.toolCount,
				...summary.error !== void 0 ? { error: summary.error } : {}
			})) };
		}
	});
}
//#endregion
//#region src/mount-once.ts
/**
* Host single-instance guard shared by the plugin family. Without this guard
* a second instance of the same package would re-register the same webserver
* routes, tools, and system-prompt sections and fail the boot. mountOnce makes
* the second host apply a no-op for the lifetime of the first instance (the
* browser half is already deduped by package name in the client module host).
*/
const MOUNTED = Symbol.for("dsh-web-ui.mounted-plugins");
function mountedSet() {
	const registry = globalThis;
	return registry[MOUNTED] ??= /* @__PURE__ */ new Set();
}
/**
* Wrap a cordis plugin apply so the package runs at most once per process.
* @param packageName - npm package identity shared by every install source.
* @param fn - the original plugin apply.
* @returns an apply of the same shape.
*/
function mountOnce(packageName, fn) {
	return ((...args) => {
		const mounted = mountedSet();
		if (mounted.has(packageName)) return;
		mounted.add(packageName);
		args[0]?.effect?.(() => () => {
			mounted.delete(packageName);
		});
		return fn(...args);
	});
}
//#endregion
//#region src/index.ts
/** Stable cordis plugin name. */
const name = "mcp";
/** Services required before the MCP surfaces can mount. */
const inject = [
	"webServer",
	"tools",
	"systemPrompt",
	"agents"
];
/**
* Settings namespace of the MCP capability — the section the web settings
* surface edits. Spelled here rather than imported: the browser half spells
* the same value and must not depend on a Host package.
*/
const MCP_SETTINGS_NAMESPACE = settingsNamespace("dsh-mcp");
const Config = Schema.object({
	announceToAgent: Schema.boolean().default(true),
	autoConnect: Schema.boolean().default(true),
	enabled: Schema.boolean().default(true)
});
/** Schema default, re-read for hand-built test contexts. */
const DEFAULT_ANNOUNCE = true;
const DEFAULT_AUTOCONNECT = true;
/** Order of the announcement section within the tool-guidance band. */
const SECTION_ORDER = 160;
/** Model-facing announcement: plugin presence, capabilities, and limits. */
const MCP_GUIDANCE = "本机已安装 dsh-mcp 插件（MCP 服务器管理）：侧边栏「MCP」入口。能力：服务器列表存 ~/.dsh/dsh-mcp.json（用户可在 GUI 增删改、启用/禁用、测试连接）；每个已启用的服务器通过 MCP 协议连接，其工具以 mcp__<服务器id>__<工具名> 注册到会话（每会话可在 MCP 面板选择连接哪些服务器，默认全部已启用）；mcp_list 列出已配置服务器及运行状态。限制：MCP 服务器会执行真实的外部进程/网络请求，工具输出原样返回、可能含敏感信息；stdio 传输会启动用户配置的命令；配置中的环境变量与 HTTP 头（如 Authorization）以明文存在本机私有文件。用户提到「MCP / mcp服务器 / mcp server」时即指本插件，请据此协作。";
/**
* Mount the MCP engine, routes, tools, and announcement.
* @param ctx - host plugin context carrying webServer/tools/systemPrompt.
* @param config - resolved plugin config (schema defaults applied by the loader).
*/
const apply = mountOnce("dsh-mcp", applyImpl);
function applyImpl(ctx, config) {
	let current = () => config ?? {};
	const resolve = () => {
		const value = current();
		return {
			announceToAgent: value.announceToAgent ?? DEFAULT_ANNOUNCE,
			autoConnect: value.autoConnect ?? DEFAULT_AUTOCONNECT,
			enabled: value.enabled ?? true
		};
	};
	const store = new McpServerStore();
	const oauth = new McpOAuthService({
		store,
		tokenStore: new OAuthTokenStore(),
		callbacks: new OAuthCallbackServer(),
		logger: ctx.logger
	});
	const engine = new McpEngine(store, ctx, oauth);
	oauth.onAuthorized = (serverId) => {
		engine.restartServer(serverId);
	};
	ctx.effect(() => () => {
		engine.dispose();
	}, "dsh-mcp: engine");
	ctx.effect(() => () => {
		oauth.dispose();
	}, "dsh-mcp: oauth");
	const routes = makeRoutes({
		store,
		engine,
		oauth
	});
	let disposeRoutes;
	const tool = mcpListTool(engine);
	let disposeTool;
	let disposeSection;
	const attach = (agent) => {
		if (!resolve().enabled) return;
		engine.attachAgent(agent);
	};
	const detach = (agent) => {
		engine.detachAgent(agent);
	};
	const onAgentCreated = (payload) => {
		attach(payload.agent);
	};
	const onAgentDisposed = (payload) => {
		detach(payload.agent);
	};
	let disposeHooks;
	const sync = () => {
		if (disposeSection !== void 0) {
			disposeSection();
			disposeSection = void 0;
		}
		if (disposeRoutes !== void 0) {
			disposeRoutes();
			disposeRoutes = void 0;
		}
		if (disposeTool !== void 0) {
			disposeTool();
			disposeTool = void 0;
		}
		if (disposeHooks !== void 0) {
			disposeHooks();
			disposeHooks = void 0;
		}
		if (!resolve().enabled) return;
		if (resolve().announceToAgent) disposeSection = ctx.systemPrompt.section({
			name: "plugin:dsh-mcp",
			order: SECTION_ORDER,
			text: MCP_GUIDANCE
		});
		disposeRoutes = ctx.effect(() => {
			const disposers = routes.map((route) => ctx.webServer.register(route));
			return () => {
				for (const dispose of disposers) dispose();
			};
		}, "dsh-mcp: routes");
		disposeTool = ctx.effect(() => ctx.tools.register(tool), "dsh-mcp: tools");
		disposeHooks = ctx.effect(() => {
			const created = ctx.on("agent/created", onAgentCreated);
			const disposed = ctx.on("agent/disposed", onAgentDisposed);
			return () => {
				created();
				disposed();
			};
		}, "dsh-mcp: session hooks");
		if (resolve().autoConnect) engine.resync();
	};
	installSettingsSection(ctx, MCP_SETTINGS_NAMESPACE, Config, config ?? {}, {
		setSource: (source) => {
			current = source;
			sync();
		},
		onChange: sync
	});
	sync();
}
//#endregion
export { Config, MCP_GUIDANCE, MCP_SETTINGS_NAMESPACE, McpEngine, McpServerStore, apply, inject, name };
