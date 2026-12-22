// Desktop CSP allows remote img-src (http/https) and inline data: font-src, but blocks remote
// script-src, style-src, and font-src. Inline scripts/styles fail closed; fonts convert to data:
// under a cap and fall back to system fonts since BLOCKED_LISTENER ignores font-src violations.

const HTML_RENDER_INLINE_MAX_RESOURCE_BYTES = 3 * 1024 * 1024;
const HTML_RENDER_INLINE_MAX_TOTAL_BYTES = 8 * 1024 * 1024;
const HTML_RENDER_INLINE_MAX_FONT_RESOURCE_BYTES = 1 * 1024 * 1024;
const HTML_RENDER_INLINE_MAX_FONT_TOTAL_BYTES = 2 * 1024 * 1024;
const HTML_RENDER_INLINE_FETCH_TIMEOUT_MS = 10_000;

const MAX_CACHE_ENTRIES = 64;
const MAX_CACHE_BYTES = 32 * 1024 * 1024;

interface CachedResource {
  readonly bytes: Uint8Array;
  readonly contentType: string;
}

interface CacheEntry {
  readonly promise: Promise<CachedResource>;
  bytes: number;
}

const resourceCache = new Map<string, CacheEntry>();
let cachedTotalBytes = 0;

export function clearHtmlRenderResourceCache(): void {
  resourceCache.clear();
  cachedTotalBytes = 0;
}

function evictCacheIfNeeded(): void {
  while (
    resourceCache.size > MAX_CACHE_ENTRIES ||
    (cachedTotalBytes > MAX_CACHE_BYTES && resourceCache.size > 1)
  ) {
    const oldestKey = resourceCache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = resourceCache.get(oldestKey);
    resourceCache.delete(oldestKey);
    if (oldest) cachedTotalBytes = Math.max(0, cachedTotalBytes - oldest.bytes);
  }
}

export interface InlineHtmlRenderOptions {
  readonly signal?: AbortSignal | undefined;
  readonly fetch?: typeof globalThis.fetch | undefined;
  readonly timeoutMs?: number | undefined;
  readonly maxResourceBytes?: number | undefined;
  readonly maxTotalBytes?: number | undefined;
  readonly maxFontResourceBytes?: number | undefined;
  readonly maxFontTotalBytes?: number | undefined;
  readonly useCache?: boolean | undefined;
  /**
   * Called before fetching with the page HTML minus the tags/imports that will be inlined.
   * Return true to abort inlining early (e.g. when the rest of the page still needs its own URL).
   */
  readonly rejectRemaining?: ((skeleton: string) => boolean) | undefined;
}

interface ParsedAttribute {
  readonly name: string;
  readonly value: string | null;
}

const CLASSIC_JS_MIME_TYPES = new Set([
  "",
  "application/ecmascript",
  "application/javascript",
  "application/x-ecmascript",
  "application/x-javascript",
  "text/ecmascript",
  "text/javascript",
  "text/javascript1.0",
  "text/javascript1.1",
  "text/javascript1.2",
  "text/javascript1.3",
  "text/javascript1.4",
  "text/javascript1.5",
  "text/jscript",
  "text/livescript",
  "text/x-ecmascript",
  "text/x-javascript",
]);

const STRIPPED_SCRIPT_ATTRS = new Set([
  "src",
  "integrity",
  "crossorigin",
  "referrerpolicy",
  "fetchpriority",
  "defer",
  "async",
]);

const STRIPPED_LINK_ATTRS = new Set([
  "rel",
  "href",
  "integrity",
  "crossorigin",
  "referrerpolicy",
  "fetchpriority",
  "as",
  "type",
]);

const STRIPPED_LINK_RELS = new Set(["preconnect", "dns-prefetch", "preload", "icon", "shortcut"]);

const SRI_STRENGTH: Readonly<Record<string, { readonly alg: string; readonly rank: number }>> = {
  sha256: { alg: "SHA-256", rank: 1 },
  sha384: { alg: "SHA-384", rank: 2 },
  sha512: { alg: "SHA-512", rank: 3 },
};

function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (match, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower === "amp") return "&";
    if (lower === "lt") return "<";
    if (lower === "gt") return ">";
    if (lower === "quot") return '"';
    if (lower === "apos") return "'";
    const code = lower.startsWith("#x")
      ? Number.parseInt(lower.slice(2), 16)
      : Number.parseInt(lower.slice(1), 10);
    if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return match;
    try {
      return String.fromCodePoint(code);
    } catch {
      return match;
    }
  });
}

function escapeHtmlAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

function serializeAttributes(attrs: ReadonlyArray<ParsedAttribute>, strip: ReadonlySet<string>) {
  let out = "";
  for (const attr of attrs) {
    if (strip.has(attr.name)) continue;
    out += attr.value === null ? ` ${attr.name}` : ` ${attr.name}="${escapeHtmlAttr(attr.value)}"`;
  }
  return out;
}

function getAttr(attrs: ReadonlyArray<ParsedAttribute>, name: string): string | null | undefined {
  for (const attr of attrs) {
    if (attr.name === name) return attr.value;
  }
  return undefined;
}

function hasAttr(attrs: ReadonlyArray<ParsedAttribute>, name: string): boolean {
  return attrs.some((attr) => attr.name === name);
}

function resolveRemoteHttpsUrl(raw: string, baseUrl?: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  try {
    const candidate = trimmed.startsWith("//")
      ? `https:${trimmed}`
      : baseUrl !== undefined
        ? new URL(trimmed, baseUrl).href
        : trimmed;
    const parsed = new URL(candidate);
    return parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}

function isRemoteLikeUrl(raw: string): boolean {
  const trimmed = raw.trim();
  return /^(?:https?:)?\/\//i.test(trimmed);
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += 0x8000) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + 0x8000)));
  }
  return btoa(chunks.join(""));
}

async function verifySubresourceIntegrity(bytes: Uint8Array, integrity: string): Promise<boolean> {
  const tokens = integrity.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  if (typeof globalThis.crypto?.subtle?.digest !== "function") return false;

  const grouped = new Map<string, { readonly rank: number; readonly digests: string[] }>();
  for (const token of tokens) {
    const dash = token.indexOf("-");
    if (dash <= 0) continue;
    const prefix = token.slice(0, dash).toLowerCase();
    const spec = SRI_STRENGTH[prefix];
    if (!spec) continue;
    const digestPart = token.slice(dash + 1).split("?", 1)[0] ?? "";
    if (digestPart.length === 0) continue;
    const existing = grouped.get(spec.alg);
    if (existing) existing.digests.push(digestPart);
    else grouped.set(spec.alg, { rank: spec.rank, digests: [digestPart] });
  }

  if (grouped.size === 0) return false;

  let strongestAlg = "";
  let strongestRank = -1;
  let expectedDigests: string[] = [];
  for (const [alg, entry] of grouped) {
    if (entry.rank > strongestRank) {
      strongestRank = entry.rank;
      strongestAlg = alg;
      expectedDigests = entry.digests;
    }
  }

  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const hashBuffer = await globalThis.crypto.subtle.digest(strongestAlg, copy);
  const actual = bytesToBase64(new Uint8Array(hashBuffer));
  return expectedDigests.includes(actual);
}

async function readBoundedBytes(response: Response, maxBytes: number): Promise<Uint8Array | null> {
  const contentLength = response.headers.get("content-length");
  if (contentLength !== null) {
    const declared = Number(contentLength);
    if (Number.isFinite(declared) && declared > maxBytes) {
      void response.body?.cancel().catch(() => {});
      return null;
    }
  }

  if (!response.body) {
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > maxBytes) return null;
    return new Uint8Array(buffer);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        void reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } catch {
    void reader.cancel().catch(() => {});
    return null;
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

function raceWithSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(new DOMException("Aborted", "AbortError"));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException("Aborted", "AbortError"));
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

async function fetchVerifiedResource(
  url: string,
  integrity: string | null,
  config: {
    readonly fetchImpl: typeof globalThis.fetch;
    readonly timeoutMs: number;
    readonly maxBytes: number;
    readonly signal?: AbortSignal | undefined;
    readonly useCache: boolean;
  },
): Promise<CachedResource | null> {
  const normalizedIntegrity = integrity?.trim() || "";
  const cacheKey = `${url}\0${normalizedIntegrity}`;

  const runFetch = async (): Promise<CachedResource> => {
    const timeoutController = new AbortController();
    const timer = setTimeout(() => timeoutController.abort(), config.timeoutMs);
    try {
      const response = await config.fetchImpl(url, {
        credentials: "omit",
        mode: "cors",
        signal: timeoutController.signal,
      });
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        throw new Error(`HTTP ${response.status}`);
      }
      const bytes = await readBoundedBytes(response, config.maxBytes);
      if (bytes === null) {
        throw new Error("Resource exceeded size limit");
      }
      if (normalizedIntegrity.length > 0) {
        const valid = await verifySubresourceIntegrity(bytes, normalizedIntegrity);
        if (!valid) throw new Error("Integrity mismatch");
      }
      const contentType = response.headers.get("content-type")?.split(";", 1)[0]?.trim() ?? "";
      return { bytes, contentType };
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    if (!config.useCache) {
      return await raceWithSignal(runFetch(), config.signal);
    }

    let entry = resourceCache.get(cacheKey);
    if (entry !== undefined) {
      // Refresh LRU order.
      resourceCache.delete(cacheKey);
      resourceCache.set(cacheKey, entry);
      const cached = await raceWithSignal(entry.promise, config.signal);
      if (cached.bytes.byteLength > config.maxBytes) return null;
      return cached;
    }

    const created: CacheEntry = {
      bytes: 0,
      promise: runFetch().then(
        (result) => {
          created.bytes = result.bytes.byteLength;
          cachedTotalBytes += created.bytes;
          evictCacheIfNeeded();
          return result;
        },
        (error) => {
          if (resourceCache.get(cacheKey) === created) {
            resourceCache.delete(cacheKey);
          }
          throw error;
        },
      ),
    };
    resourceCache.set(cacheKey, created);
    evictCacheIfNeeded();
    return await raceWithSignal(created.promise, config.signal);
  } catch {
    return null;
  }
}

function escapeInlineScript(code: string): string {
  return code.replace(/<\/script/gi, (match) => `<\\/${match.slice(2)}`);
}

function escapeInlineStyle(css: string): string {
  return css.replace(/<\/style/gi, (match) => `<\\/${match.slice(2)}`);
}

function inferFontMimeType(url: string, contentType: string): string {
  if (/^(?:font\/|application\/(?:font-|vnd\.ms-fontobject|x-font-))/i.test(contentType)) {
    return contentType.toLowerCase();
  }
  const path = url.split(/[?#]/, 1)[0]?.toLowerCase() ?? "";
  if (path.endsWith(".woff2")) return "font/woff2";
  if (path.endsWith(".woff")) return "font/woff";
  if (path.endsWith(".ttf")) return "font/ttf";
  if (path.endsWith(".otf")) return "font/otf";
  if (path.endsWith(".eot")) return "application/vnd.ms-fontobject";
  if (path.endsWith(".svg")) return "image/svg+xml";
  return contentType || "application/octet-stream";
}

function skipCssComment(css: string, start: number): number {
  const close = css.indexOf("*/", start + 2);
  return close === -1 ? css.length : close + 2;
}

function skipCssString(css: string, start: number): number {
  const quote = css[start];
  let i = start + 1;
  while (i < css.length) {
    if (css[i] === "\\") {
      i += 2;
      continue;
    }
    if (css[i] === quote) return i + 1;
    i += 1;
  }
  return css.length;
}

function skipCssWhitespaceAndComments(css: string, start: number): number {
  let i = start;
  while (i < css.length) {
    if (/\s/.test(css[i]!)) {
      i += 1;
    } else if (css[i] === "/" && css[i + 1] === "*") {
      i = skipCssComment(css, i);
    } else {
      break;
    }
  }
  return i;
}

interface CssUrlSpan {
  readonly start: number;
  readonly end: number;
  readonly rawUrl: string;
}

function parseCssUrlAt(css: string, start: number): CssUrlSpan | null {
  if (!/^url\s*\(/i.test(css.slice(start, start + 16))) return null;
  const openParen = css.indexOf("(", start);
  let i = skipCssWhitespaceAndComments(css, openParen + 1);
  if (i >= css.length) return null;

  let rawUrl = "";
  const ch = css[i]!;
  if (ch === '"' || ch === "'") {
    const endQuote = skipCssString(css, i);
    rawUrl = css.slice(i + 1, endQuote - 1).replace(/\\(.)/g, "$1");
    i = skipCssWhitespaceAndComments(css, endQuote);
    if (css[i] !== ")") return null;
    return { start, end: i + 1, rawUrl: rawUrl.trim() };
  }

  const valueStart = i;
  while (i < css.length && css[i] !== ")") {
    if (css[i] === "\\") {
      i += 2;
      continue;
    }
    i += 1;
  }
  if (i >= css.length) return null;
  rawUrl = css.slice(valueStart, i).trim().replace(/\\(.)/g, "$1");
  return { start, end: i + 1, rawUrl };
}

function rewriteCssUrls(css: string, baseUrl: string): string {
  let out = "";
  let last = 0;
  let i = 0;
  while (i < css.length) {
    const ch = css[i]!;
    if (ch === "/" && css[i + 1] === "*") {
      i = skipCssComment(css, i);
      continue;
    }
    if (ch === '"' || ch === "'") {
      i = skipCssString(css, i);
      continue;
    }
    if (
      (ch === "u" || ch === "U") &&
      (i === 0 || !/[a-zA-Z0-9_-]/.test(css[i - 1]!)) &&
      /^url\s*\(/i.test(css.slice(i, i + 16))
    ) {
      const parsed = parseCssUrlAt(css, i);
      if (parsed !== null) {
        const raw = parsed.rawUrl;
        if (raw.length > 0 && !raw.startsWith("#") && !/^(?:data|blob|about):/i.test(raw)) {
          try {
            const resolved = raw.startsWith("//")
              ? new URL(`https:${raw}`).href
              : new URL(raw, baseUrl).href;
            const escaped = resolved.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
            out += css.slice(last, parsed.start) + `url("${escaped}")`;
            last = parsed.end;
          } catch {
            // Keep unparseable url() as-is.
          }
        }
        i = parsed.end;
        continue;
      }
    }
    i += 1;
  }
  return last === 0 ? css : out + css.slice(last);
}

interface CssImportRule {
  readonly start: number;
  readonly end: number;
  readonly rawUrl: string;
  readonly trailing: string;
}

function findCssImports(css: string): CssImportRule[] {
  const imports: CssImportRule[] = [];
  let i = 0;
  let braceDepth = 0;
  while (i < css.length) {
    const ch = css[i]!;
    if (ch === "/" && css[i + 1] === "*") {
      i = skipCssComment(css, i);
      continue;
    }
    if (ch === '"' || ch === "'") {
      i = skipCssString(css, i);
      continue;
    }
    if (ch === "{") {
      braceDepth += 1;
      i += 1;
      continue;
    }
    if (ch === "}") {
      braceDepth = Math.max(0, braceDepth - 1);
      i += 1;
      continue;
    }
    if (braceDepth === 0 && ch === "@" && /^@import(?=[\s("'])/i.test(css.slice(i, i + 8))) {
      const start = i;
      let cursor = skipCssWhitespaceAndComments(css, i + 7);
      let rawUrl: string | null = null;
      if (css[cursor] === '"' || css[cursor] === "'") {
        const endStr = skipCssString(css, cursor);
        rawUrl = css.slice(cursor + 1, endStr - 1).replace(/\\(.)/g, "$1");
        cursor = endStr;
      } else {
        const urlSpan = parseCssUrlAt(css, cursor);
        if (urlSpan !== null) {
          rawUrl = urlSpan.rawUrl;
          cursor = urlSpan.end;
        }
      }
      // Advance to terminating semicolon outside strings/comments/parens.
      let parenDepth = 0;
      const trailingStart = cursor;
      while (cursor < css.length) {
        const c = css[cursor]!;
        if (c === "/" && css[cursor + 1] === "*") {
          cursor = skipCssComment(css, cursor);
          continue;
        }
        if (c === '"' || c === "'") {
          cursor = skipCssString(css, cursor);
          continue;
        }
        if (c === "(") parenDepth += 1;
        else if (c === ")") parenDepth = Math.max(0, parenDepth - 1);
        else if (c === ";" && parenDepth === 0) break;
        cursor += 1;
      }
      const trailing = css.slice(trailingStart, cursor).trim();
      const end = cursor < css.length && css[cursor] === ";" ? cursor + 1 : cursor;
      if (rawUrl !== null) {
        imports.push({ start, end, rawUrl: rawUrl.trim(), trailing });
      }
      i = end;
      continue;
    }
    i += 1;
  }
  return imports;
}

interface FontFaceUrlMatch {
  readonly start: number;
  readonly end: number;
  readonly url: string;
}

function findFontFaceRemoteUrls(css: string): FontFaceUrlMatch[] {
  const matches: FontFaceUrlMatch[] = [];
  let i = 0;
  while (i < css.length) {
    const ch = css[i]!;
    if (ch === "/" && css[i + 1] === "*") {
      i = skipCssComment(css, i);
      continue;
    }
    if (ch === '"' || ch === "'") {
      i = skipCssString(css, i);
      continue;
    }
    if (ch === "@" && /^@font-face(?=[\s{])/i.test(css.slice(i, i + 11))) {
      let cursor = skipCssWhitespaceAndComments(css, i + 10);
      if (css[cursor] !== "{") {
        i = cursor;
        continue;
      }
      cursor += 1;
      let depth = 1;
      while (cursor < css.length && depth > 0) {
        const c = css[cursor]!;
        if (c === "/" && css[cursor + 1] === "*") {
          cursor = skipCssComment(css, cursor);
          continue;
        }
        if (c === '"' || c === "'") {
          cursor = skipCssString(css, cursor);
          continue;
        }
        if (c === "{") {
          depth += 1;
          cursor += 1;
          continue;
        }
        if (c === "}") {
          depth -= 1;
          cursor += 1;
          continue;
        }
        if (
          (c === "u" || c === "U") &&
          !/[a-zA-Z0-9_-]/.test(css[cursor - 1] ?? "") &&
          /^url\s*\(/i.test(css.slice(cursor, cursor + 16))
        ) {
          const parsed = parseCssUrlAt(css, cursor);
          if (parsed !== null) {
            const resolved = resolveRemoteHttpsUrl(parsed.rawUrl);
            if (resolved !== null) {
              matches.push({ start: parsed.start, end: parsed.end, url: resolved });
            }
            cursor = parsed.end;
            continue;
          }
        }
        cursor += 1;
      }
      i = cursor;
      continue;
    }
    i += 1;
  }
  return matches;
}

interface ByteBudget {
  usedBytes: number;
  fontBytes: number;
  readonly maxTotalBytes: number;
  readonly maxFontTotalBytes: number;
}

async function processStylesheetCss(
  css: string,
  baseUrl: string | undefined,
  depth: number,
  budget: ByteBudget,
  fetchConfig: {
    readonly fetchImpl: typeof globalThis.fetch;
    readonly timeoutMs: number;
    readonly maxResourceBytes: number;
    readonly signal?: AbortSignal | undefined;
    readonly useCache: boolean;
  },
): Promise<string | null> {
  const rewritten = baseUrl !== undefined ? rewriteCssUrls(css, baseUrl) : css;
  const imports = findCssImports(rewritten);
  if (imports.length === 0) return rewritten;
  // Inline @import one level deep, else fall back.
  if (depth >= 1) return null;

  const resolvedImports = await Promise.all(
    imports.map(async (rule) => {
      // Layer or supports conditions on @import cannot be safely wrapped with @media alone.
      if (/\b(?:layer|supports)\s*\(/i.test(rule.trailing) || /\blayer\b/i.test(rule.trailing)) {
        return null;
      }
      const targetUrl = resolveRemoteHttpsUrl(rule.rawUrl, baseUrl);
      if (targetUrl === null) return null;
      const resource = await fetchVerifiedResource(targetUrl, null, {
        ...fetchConfig,
        maxBytes: fetchConfig.maxResourceBytes,
      });
      if (resource === null) return null;
      budget.usedBytes += resource.bytes.byteLength;
      if (budget.usedBytes > budget.maxTotalBytes) return null;
      const text = new TextDecoder("utf-8").decode(resource.bytes);
      const nested = await processStylesheetCss(text, targetUrl, depth + 1, budget, fetchConfig);
      if (nested === null) return null;
      return rule.trailing.length > 0 ? `@media ${rule.trailing} {\n${nested}\n}` : nested;
    }),
  );

  if (resolvedImports.some((entry) => entry === null)) return null;

  let out = "";
  let last = 0;
  for (let idx = 0; idx < imports.length; idx += 1) {
    const rule = imports[idx]!;
    out += rewritten.slice(last, rule.start) + resolvedImports[idx]!;
    last = rule.end;
  }
  return out + rewritten.slice(last);
}

async function inlineFontFaceUrls(
  stylesheets: ReadonlyArray<string>,
  budget: ByteBudget,
  fetchConfig: {
    readonly fetchImpl: typeof globalThis.fetch;
    readonly timeoutMs: number;
    readonly maxFontResourceBytes: number;
    readonly signal?: AbortSignal | undefined;
    readonly useCache: boolean;
  },
): Promise<string[]> {
  const matchesPerSheet = stylesheets.map((css) => findFontFaceRemoteUrls(css));
  const uniqueUrls = new Set<string>();
  for (const list of matchesPerSheet) {
    for (const match of list) uniqueUrls.add(match.url);
  }
  if (uniqueUrls.size === 0) return [...stylesheets];

  const fetched = await Promise.all(
    [...uniqueUrls].map(async (url) => {
      const resource = await fetchVerifiedResource(url, null, {
        fetchImpl: fetchConfig.fetchImpl,
        timeoutMs: fetchConfig.timeoutMs,
        maxBytes: fetchConfig.maxFontResourceBytes,
        signal: fetchConfig.signal,
        useCache: fetchConfig.useCache,
      });
      return [url, resource] as const;
    }),
  );

  const dataUriByUrl = new Map<string, string>();
  for (const [url, resource] of fetched) {
    if (resource === null) continue;
    const size = resource.bytes.byteLength;
    if (
      budget.fontBytes + size > budget.maxFontTotalBytes ||
      budget.usedBytes + size > budget.maxTotalBytes
    ) {
      continue;
    }
    budget.fontBytes += size;
    budget.usedBytes += size;
    const mime = inferFontMimeType(url, resource.contentType);
    dataUriByUrl.set(url, `url("data:${mime};base64,${bytesToBase64(resource.bytes)}")`);
  }

  return stylesheets.map((css, index) => {
    const matches = matchesPerSheet[index]!;
    if (matches.length === 0 || dataUriByUrl.size === 0) return css;
    let out = "";
    let last = 0;
    for (const match of matches) {
      const replacement = dataUriByUrl.get(match.url);
      if (replacement === undefined) continue;
      out += css.slice(last, match.start) + replacement;
      last = match.end;
    }
    return last === 0 ? css : out + css.slice(last);
  });
}

function parseOpeningTag(
  html: string,
  start: number,
): { readonly tagName: string; readonly attrs: ParsedAttribute[]; readonly end: number } | null {
  let i = start + 1;
  const nameStart = i;
  while (i < html.length && /[a-zA-Z0-9:-]/.test(html[i]!)) i += 1;
  if (i === nameStart) return null;
  const tagName = html.slice(nameStart, i).toLowerCase();
  const attrs: ParsedAttribute[] = [];

  while (i < html.length) {
    while (i < html.length && /\s/.test(html[i]!)) i += 1;
    if (i >= html.length) return null;
    if (html[i] === ">") return { tagName, attrs, end: i + 1 };
    if (html[i] === "/" && html[i + 1] === ">") return { tagName, attrs, end: i + 2 };

    const attrStart = i;
    while (i < html.length && !/[\s=/>]/.test(html[i]!)) i += 1;
    if (i === attrStart) {
      i += 1;
      continue;
    }
    const attrName = html.slice(attrStart, i).toLowerCase();
    while (i < html.length && /\s/.test(html[i]!)) i += 1;

    let attrValue: string | null = null;
    if (html[i] === "=") {
      i += 1;
      while (i < html.length && /\s/.test(html[i]!)) i += 1;
      const quote = html[i];
      if (quote === '"' || quote === "'") {
        const closeQuote = html.indexOf(quote, i + 1);
        if (closeQuote === -1) return null;
        attrValue = decodeHtmlEntities(html.slice(i + 1, closeQuote));
        i = closeQuote + 1;
      } else {
        const valStart = i;
        while (i < html.length && !/[\s>]/.test(html[i]!)) i += 1;
        attrValue = decodeHtmlEntities(html.slice(valStart, i));
      }
    }
    attrs.push({ name: attrName, value: attrValue });
  }
  return null;
}

function findRawTextCloseTag(
  html: string,
  tagName: "script" | "style",
  start: number,
): { readonly contentEnd: number; readonly tagEnd: number } | null {
  const pattern = tagName === "script" ? /<\/script(?=[\s/>])/gi : /<\/style(?=[\s/>])/gi;
  pattern.lastIndex = start;
  const match = pattern.exec(html);
  if (!match) return null;
  const closeEnd = html.indexOf(">", match.index + match[0].length);
  if (closeEnd === -1) return null;
  return { contentEnd: match.index, tagEnd: closeEnd + 1 };
}

function skipHtmlComment(html: string, start: number): number {
  if (html.startsWith("<!-->", start)) return start + 5;
  if (html.startsWith("<!--->", start)) return start + 6;
  const pattern = /--!?>/g;
  pattern.lastIndex = start + 4;
  const match = pattern.exec(html);
  return match ? match.index + match[0].length : html.length;
}

type HtmlWorkItem =
  | {
      readonly kind: "script";
      readonly start: number;
      readonly end: number;
      readonly url: string;
      readonly integrity: string | null;
      readonly attrs: ReadonlyArray<ParsedAttribute>;
      readonly defer: boolean;
    }
  | {
      readonly kind: "stylesheet-link";
      readonly start: number;
      readonly end: number;
      readonly url: string;
      readonly integrity: string | null;
      readonly attrs: ReadonlyArray<ParsedAttribute>;
    }
  | {
      readonly kind: "inline-style";
      readonly start: number;
      readonly end: number;
      readonly openTag: string;
      readonly css: string;
    }
  | {
      readonly kind: "strip";
      readonly start: number;
      readonly end: number;
    };

function insertBeforeClosingBody(html: string, deferredScripts: ReadonlyArray<string>): string {
  if (deferredScripts.length === 0) return html;
  const block = deferredScripts.join("\n");
  const bodyClose = /<\/body\s*>/gi;
  let lastBodyMatch: RegExpExecArray | null = null;
  for (let match = bodyClose.exec(html); match !== null; match = bodyClose.exec(html)) {
    lastBodyMatch = match;
  }
  if (lastBodyMatch !== null) {
    return `${html.slice(0, lastBodyMatch.index)}${block}\n${html.slice(lastBodyMatch.index)}`;
  }
  const htmlClose = /<\/html\s*>/gi;
  let lastHtmlMatch: RegExpExecArray | null = null;
  for (let match = htmlClose.exec(html); match !== null; match = htmlClose.exec(html)) {
    lastHtmlMatch = match;
  }
  if (lastHtmlMatch !== null) {
    return `${html.slice(0, lastHtmlMatch.index)}${block}\n${html.slice(lastHtmlMatch.index)}`;
  }
  return `${html}\n${block}`;
}

/**
 * Inlines remote classic `<script src>`, `<link rel="stylesheet">`, single-level `@import`, and
 * `@font-face` font URLs (as `data:` URIs under a size cap). Returns `null` on any failure so the
 * caller falls back to loading the page from its own URL without the Cite bridge.
 */
export async function inlineHtmlRenderResources(
  html: string,
  options: InlineHtmlRenderOptions = {},
): Promise<string | null> {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? HTML_RENDER_INLINE_FETCH_TIMEOUT_MS;
  const maxResourceBytes = options.maxResourceBytes ?? HTML_RENDER_INLINE_MAX_RESOURCE_BYTES;
  const maxTotalBytes = options.maxTotalBytes ?? HTML_RENDER_INLINE_MAX_TOTAL_BYTES;
  const maxFontResourceBytes =
    options.maxFontResourceBytes ?? HTML_RENDER_INLINE_MAX_FONT_RESOURCE_BYTES;
  const maxFontTotalBytes = options.maxFontTotalBytes ?? HTML_RENDER_INLINE_MAX_FONT_TOTAL_BYTES;
  const useCache = options.useCache ?? true;

  const items: HtmlWorkItem[] = [];
  let i = 0;

  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt === -1) break;

    if (html.startsWith("<!--", lt)) {
      i = skipHtmlComment(html, lt);
      continue;
    }
    if (html[lt + 1] === "!" || html[lt + 1] === "/" || html[lt + 1] === "?") {
      const gt = html.indexOf(">", lt + 1);
      i = gt === -1 ? html.length : gt + 1;
      continue;
    }

    const tag = parseOpeningTag(html, lt);
    if (tag === null) {
      i = lt + 1;
      continue;
    }

    if (tag.tagName === "script") {
      const close = findRawTextCloseTag(html, "script", tag.end);
      if (close === null) return null;
      const src = getAttr(tag.attrs, "src");
      if (typeof src === "string" && isRemoteLikeUrl(src)) {
        const rawType = (getAttr(tag.attrs, "type") ?? "").split(";", 1)[0]!.trim().toLowerCase();
        if (rawType === "module") {
          // Module scripts with remote sources keep today's fallback.
          return null;
        }
        if (CLASSIC_JS_MIME_TYPES.has(rawType)) {
          if (hasAttr(tag.attrs, "nomodule")) {
            items.push({ kind: "strip", start: lt, end: close.tagEnd });
          } else {
            const resolved = resolveRemoteHttpsUrl(src);
            if (resolved === null) return null;
            items.push({
              kind: "script",
              start: lt,
              end: close.tagEnd,
              url: resolved,
              integrity: getAttr(tag.attrs, "integrity") ?? null,
              attrs: tag.attrs,
              defer: hasAttr(tag.attrs, "defer") && !hasAttr(tag.attrs, "async"),
            });
          }
        }
      }
      i = close.tagEnd;
      continue;
    }

    if (tag.tagName === "style") {
      const close = findRawTextCloseTag(html, "style", tag.end);
      if (close === null) return null;
      const css = html.slice(tag.end, close.contentEnd);
      if (findCssImports(css).length > 0 || findFontFaceRemoteUrls(css).length > 0) {
        items.push({
          kind: "inline-style",
          start: lt,
          end: close.tagEnd,
          openTag: html.slice(lt, tag.end),
          css,
        });
      }
      i = close.tagEnd;
      continue;
    }

    if (tag.tagName === "link") {
      const href = getAttr(tag.attrs, "href");
      if (typeof href === "string" && isRemoteLikeUrl(href)) {
        const relTokens = (getAttr(tag.attrs, "rel") ?? "")
          .toLowerCase()
          .split(/\s+/)
          .filter(Boolean);
        if (relTokens.includes("stylesheet") && !relTokens.includes("alternate")) {
          const resolved = resolveRemoteHttpsUrl(href);
          if (resolved === null) return null;
          items.push({
            kind: "stylesheet-link",
            start: lt,
            end: tag.end,
            url: resolved,
            integrity: getAttr(tag.attrs, "integrity") ?? null,
            attrs: tag.attrs,
          });
        } else if (relTokens.some((token) => STRIPPED_LINK_RELS.has(token))) {
          items.push({ kind: "strip", start: lt, end: tag.end });
        }
      }
      i = tag.end;
      continue;
    }

    i = tag.end;
  }

  if (options.rejectRemaining) {
    let skeleton = "";
    let skelCursor = 0;
    for (const item of items) {
      skeleton += html.slice(skelCursor, item.start);
      skelCursor = item.end;
      if (item.kind === "inline-style") {
        // Keep non-@import CSS in the skeleton so protocol-relative URLs outside @import are still caught.
        const imports = findCssImports(item.css);
        let strippedCss = "";
        let cssCursor = 0;
        for (const rule of imports) {
          strippedCss += item.css.slice(cssCursor, rule.start);
          cssCursor = rule.end;
        }
        strippedCss += item.css.slice(cssCursor);
        skeleton += `${item.openTag}${strippedCss}</style>`;
      }
    }
    skeleton += html.slice(skelCursor);
    if (options.rejectRemaining(skeleton)) return null;
  }

  if (items.length === 0) return html;

  const budget: ByteBudget = {
    usedBytes: 0,
    fontBytes: 0,
    maxTotalBytes,
    maxFontTotalBytes,
  };
  const fetchConfig = {
    fetchImpl,
    timeoutMs,
    maxResourceBytes,
    signal: options.signal,
    useCache,
  };

  type ResolvedItem =
    | {
        readonly kind: "script";
        readonly item: Extract<HtmlWorkItem, { kind: "script" }>;
        readonly code: string;
      }
    | {
        readonly kind: "stylesheet-link";
        readonly item: Extract<HtmlWorkItem, { kind: "stylesheet-link" }>;
        readonly css: string;
      }
    | {
        readonly kind: "inline-style";
        readonly item: Extract<HtmlWorkItem, { kind: "inline-style" }>;
        readonly css: string;
      }
    | { readonly kind: "strip"; readonly item: Extract<HtmlWorkItem, { kind: "strip" }> };

  const resolved = await Promise.all(
    items.map(async (item): Promise<ResolvedItem | null> => {
      if (item.kind === "strip") return { kind: "strip", item };

      if (item.kind === "script") {
        const resource = await fetchVerifiedResource(item.url, item.integrity, {
          ...fetchConfig,
          maxBytes: maxResourceBytes,
        });
        if (resource === null) return null;
        budget.usedBytes += resource.bytes.byteLength;
        if (budget.usedBytes > budget.maxTotalBytes) return null;
        return { kind: "script", item, code: new TextDecoder("utf-8").decode(resource.bytes) };
      }

      if (item.kind === "stylesheet-link") {
        const resource = await fetchVerifiedResource(item.url, item.integrity, {
          ...fetchConfig,
          maxBytes: maxResourceBytes,
        });
        if (resource === null) return null;
        budget.usedBytes += resource.bytes.byteLength;
        if (budget.usedBytes > budget.maxTotalBytes) return null;
        const text = new TextDecoder("utf-8").decode(resource.bytes);
        const css = await processStylesheetCss(text, item.url, 0, budget, fetchConfig);
        if (css === null) return null;
        return { kind: "stylesheet-link", item, css };
      }

      const css = await processStylesheetCss(item.css, undefined, 0, budget, fetchConfig);
      if (css === null) return null;
      return { kind: "inline-style", item, css };
    }),
  );

  if (resolved.some((entry) => entry === null) || budget.usedBytes > budget.maxTotalBytes) {
    return null;
  }

  const resolvedItems = resolved as ResolvedItem[];
  const styleIndices: number[] = [];
  const styleCssList: string[] = [];
  for (let idx = 0; idx < resolvedItems.length; idx += 1) {
    const entry = resolvedItems[idx]!;
    if (entry.kind === "stylesheet-link" || entry.kind === "inline-style") {
      styleIndices.push(idx);
      styleCssList.push(entry.css);
    }
  }

  const inlinedCssList =
    styleCssList.length > 0
      ? await inlineFontFaceUrls(styleCssList, budget, {
          fetchImpl,
          timeoutMs,
          maxFontResourceBytes,
          signal: options.signal,
          useCache,
        })
      : [];

  const finalCssByIndex = new Map<number, string>();
  for (let idx = 0; idx < styleIndices.length; idx += 1) {
    finalCssByIndex.set(styleIndices[idx]!, inlinedCssList[idx]!);
  }

  const deferredScripts: string[] = [];
  let output = "";
  let cursor = 0;

  for (let idx = 0; idx < resolvedItems.length; idx += 1) {
    const entry = resolvedItems[idx]!;
    output += html.slice(cursor, entry.item.start);
    cursor = entry.item.end;

    if (entry.kind === "strip") {
      continue;
    }

    if (entry.kind === "script") {
      const attrs = serializeAttributes(entry.item.attrs, STRIPPED_SCRIPT_ATTRS);
      const tag = `<script${attrs}>${escapeInlineScript(entry.code)}</script>`;
      if (entry.item.defer) deferredScripts.push(tag);
      else output += tag;
      continue;
    }

    if (entry.kind === "stylesheet-link") {
      const attrs = serializeAttributes(entry.item.attrs, STRIPPED_LINK_ATTRS);
      const css = finalCssByIndex.get(idx) ?? entry.css;
      output += `<style${attrs}>${escapeInlineStyle(css)}</style>`;
      continue;
    }

    const css = finalCssByIndex.get(idx) ?? entry.css;
    output += `${entry.item.openTag}${escapeInlineStyle(css)}</style>`;
  }

  output += html.slice(cursor);
  return insertBeforeClosingBody(output, deferredScripts);
}
