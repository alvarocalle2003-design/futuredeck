#!/usr/bin/env node
// futuredeck-scan — finds the recurring architecture and security traps of AI-built web apps.
// Zero dependencies, Node >= 18.3. Findings are leads to verify, not verdicts.
// Trap IDs (FD01…) match references/traps.md.
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative, sep, dirname, posix } from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { createHash } from "node:crypto";

const HELP = `futuredeck-scan — architecture & security traps in AI-built web apps

Usage: node futuredeck-scan.mjs [path] [options]

Options:
  --json               machine-readable output
  --online             also check that every npm/PyPI dependency exists and is not brand new
  --fail-on <level>    exit 1 if a finding of this level or above exists: high (default), medium, low, none
  --min <level>        hide findings below this level (text and JSON): low (default), medium, high
  --exclude <a,b>      skip paths containing any of these substrings
  --show-snippets      print the matching source line (never for secret findings)
  --badge              print a README badge with the app's rung (from ARCHITECTURE.md) and HIGH count
  -h, --help           this help

Silence a reviewed finding with a comment on the same or previous line:
  // futuredeck-ignore FD19: admin export, capped upstream`;

const REPO_URL = "https://github.com/alvarocalle2003-design/futuredeck"; // set before publishing
const LEVEL = { low: 1, medium: 2, high: 3 };
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", ".next", ".nuxt", ".svelte-kit",
  ".output", "out", "coverage", ".venv", "venv", "env", "__pycache__", ".turbo", ".vercel",
  ".netlify", "vendor", ".cache", "target", ".idea", ".vscode", ".expo", "ios", "android",
  "site-packages", ".pytest_cache", ".mypy_cache", "storybook-static", ".wrangler"]);
const MAX_BYTES = 512 * 1024;
const ARCH_FILES = ["ARCHITECTURE.md", "docs/ARCHITECTURE.md", "architecture.md", "docs/architecture.md"];

const JS = /\.(m?[jt]sx?|c[jt]s|vue|svelte|astro)$/i;
const COMPONENT = /\.(jsx|tsx|vue|svelte|astro)$/i;
const PY = /\.py$/i;
const SQL = /\.sql$/i;
const PRISMA = /\.prisma$/i;
const TEMPLATE = /\.(html|jinja2?|j2)$/i;
const ENV = /(^|\/)\.env(\.[\w.-]+)?$/;
const ENV_TEMPLATE = /\.(example|sample|template|dist|defaults)$/i;
const TEXTLIKE = /\.(m?[jt]sx?|c[jt]s|vue|svelte|astro|py|json|ya?ml|toml|ini|cfg|conf|sh|ps1|rb|php|go|java|kt|swift|dart|rs|cs|html|jinja2?|j2|sql|prisma|rules|tf|properties|xml|gradle|plist)$/i;
const TEST = /(^|\/)(__tests__|tests?|spec|specs|e2e|fixtures?|__mocks__|mocks?)\/|\.(test|spec)\.[^/]+$|\.(helper|fixtures?|mock|stub)\.[cm]?[jt]sx?$|(^|\/)test_[^/]+\.py$|_test\.py$|(^|\/)conftest\.py$/i;
const OFFLINE = /(^|\/)(scripts?|bin|migrations|seeds?|notebooks|examples?|docs)\/|^tools\//i; // not request paths: one level lower
const SERVERISH = /(^|\/)(api|server|routes|backend|functions|handlers|controllers|middleware|services|workers?|jobs)(\/|$)|\.server\.[jt]s$|(^|\/)(server|app|index|main|worker)\.(m?[jt]s|py)$/i;
const SERVER_IMPORT = /from ["'](express|fastify|hono|koa|next\/server|@nestjs\/)|require\(["'](express|fastify|koa)["']\)|^\s*(from|import) (flask|fastapi|django|starlette)/m;
const ESCAPER = /\b(esc|escape|escapeHtml|escHtml|htmlEscape|encodeHTML)\s*\(/;
const MONEY = "(?:price|amount|total|cost|balance|credit|fee|salary|payment|subtotal|tax|payout|refund|wallet)";

const LIMITER = /rate-?limit|ratelimit|rateLimiter|\blimiter\b|slowapi|throttl|express-slow-down|@upstash\/ratelimit|django-ratelimit|flask-limiter|rate_limit/i;
const LLM_CALL = /\.(chat\.completions\.create|completions\.create|responses\.create|messages\.create|messages\.stream|generateContent|generateContentStream)\s*\(|\b(generateText|streamText|generateObject|streamObject)\s*\(|\blitellm\.a?completion\s*\(|\bnew Chat(OpenAI|Anthropic|GoogleGenerativeAI)\s*\(/g;
const MAX_TOKENS = /\b(max_tokens|max_completion_tokens|max_output_tokens|maxTokens|maxOutputTokens|maxCompletionTokens|max_tokens_to_sample)\b(?!\s*[:=]\s*(null|undefined|None)\b)/;
// a call that actually checks a provider signature (reading the header is not enough)
const VERIFIER = /constructEvent(Async)?\(|construct_event\(|verifyHeader|webhooks?\.(verify|unwrap)\(|verify\w*(Signature|Webhook)\w*\(|validate\w*(Signature|Webhook)\w*\(|\bsvix\b|new Webhook\(|createHmac\(|hmac\.(new|compare_digest)|compare_digest\(|timingSafeEqual\(|verify_webhook|Webhook\.verify|_and_token\(/i;
const PRODUCER = /hljs\.highlight\w*\(|codeToHtml\(|katex\.renderToString\(|renderSVG\(|QRCode\.toString\(|mermaid\.render\(|Prism\.highlight\(|DOMPurify|sanitize\w*\(|purify\w*\(|\bescape\w*\(|marked\.parseInline\(|renderToString\(|&lt;/i;
// public Standard Webhooks / SDK test vectors (hash prefixes, so this file holds no key-shaped literal)
const KNOWN_VECTORS = new Set(["ac345d6a1a46e0f6", "96ad2ccd81462a76", "2f92525a0801449b"]);

// ---------- helpers ----------
const lineStarts = (text) => { const s = [0]; for (let i = 0; i < text.length; i++) if (text[i] === "\n") s.push(i + 1); return s; };
function lineOf(starts, idx) { let lo = 0, hi = starts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= idx) lo = m; else hi = m - 1; } return lo + 1; }
function argsAfter(text, openIdx, open = "(", close = ")") { // text from the opener to its match, naive about strings
  let depth = 0; const end = Math.min(text.length, openIdx + 4000);
  for (let i = openIdx; i < end; i++) { const c = text[i]; if (c === open) depth++; else if (c === close && --depth === 0) return text.slice(openIdx, i + 1); }
  return text.slice(openIdx, end);
}
const stripStrings = (l) => l.replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""');
const isComment = (l) => /^\s*(\/\/|#|\*|\/\*|<!--|--|\{#)/.test(l);
const entropy = (s) => { const c = {}; for (const ch of s) c[ch] = (c[ch] || 0) + 1; return Object.values(c).reduce((a, n) => a - (n / s.length) * Math.log2(n / s.length), 0); };
const STRONG = /\b(sk_live_[0-9A-Za-z]{10,}|rk_live_[0-9A-Za-z]{10,}|whsec_[A-Za-z0-9+/=]{20,}|sk-ant-[A-Za-z0-9_-]{20,}|sk-proj-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9]{32,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{36}|xox[baprs]-\d{8,}-\d{8,}-[A-Za-z0-9-]{20,}|-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----)/;
function fakeSecret(v) {
  if (/PRIVATE KEY/.test(v)) return false;
  const body = v.replace(/^(sk_live_|rk_live_|whsec_|sk-ant-|sk-proj-|sk-|AKIA|ghp_|xox[baprs]-)/, "");
  if (new Set(body).size < 6 || /EXAMPLE$/.test(v)) return true;
  if (/fake|test|dummy|example|sample|mock|local|demo|placeholder|replace|redact|xxxx|your/i.test(body) || /0123|1234|2345|abcd|bcde|ABCD/.test(body)) return true;
  if (KNOWN_VECTORS.has(createHash("sha256").update(v).digest("hex").slice(0, 16))) return true;
  if (v.startsWith("whsec_")) { const d = Buffer.from(body, "base64").toString("latin1"); if (d.length && (d.match(/[A-Za-z0-9 _\-]/g) || []).length >= 0.9 * d.length) return true; }
  return false;
}
const PUBLIC_PREFIX = /^(NEXT_PUBLIC|VITE|REACT_APP|EXPO_PUBLIC|NUXT_PUBLIC|GATSBY|PUBLIC)_/;
// a client-prefixed var whose name says it holds a private key (feature flags, org ids, URLs and publishable keys don't)
function clientSecretName(n) {
  const rest = n.replace(PUBLIC_PREFIX, "");
  return /(SECRET|SERVICE_ROLE|PRIVATE|PASSWORD|OPENAI|ANTHROPIC|GEMINI|GROQ|MISTRAL|DEEPSEEK|OPENROUTER|STRIPE|RESEND|SENDGRID|TWILIO|AWS)/.test(rest)
    && /(SECRET|KEY|TOKEN|PASSWORD|SERVICE_ROLE)$/.test(rest)
    && !/PUBLISHABLE|ANON|PUBLIC_KEY|SITE_KEY|^(DISABLE|ENABLE|ALLOW|SHOW|HIDE|USE|REQUIRE|IS|HAS)_/.test(rest);
}
// SQL template whose interpolations look like constants or joined fragments while values use placeholders
function constantsOnly(l, f) {
  const parts = [...l.matchAll(/\$\{([^}]*)\}|\{([^}{]*)\}/g)].map((m) => (m[1] ?? m[2]).trim());
  const consts = moduleConsts(f);
  const constant = (x) => /^[A-Z_][A-Z0-9_.]*(\[[\w'"]+\])?$/.test(x) || consts.has(x); // SELECT_FACTURAS, PAGO_DE[tipo], const table = "t"
  const fragment = (x) => /\.join\(|^where|^cond|^filtros?|^clause/i.test(x) || new RegExp(`\\b${x.replace(/\W/g, "")}\\s*=\\s*["'] (OR|AND) ["']\\.join\\(`).test(f.text);
  return parts.length > 0 && (parts.every(constant) || ((/\?|\$\d|%s|:\w+/.test(l) || parts.some(fragment)) && parts.every((x) => constant(x) || fragment(x))));
}
function moduleConsts(f) { // names bound to a plain string literal anywhere in the file
  if (!f._consts) f._consts = new Set([...f.text.matchAll(/^\s*(?:export\s+)?const\s+(\w+)\s*(?::\s*string\s*)?=\s*(['"`])(?:[^$\n]|\$(?!\{))*?\2\s*;?\s*$/gm)].map((m) => m[1]));
  return f._consts;
}
const reqNamesRe = /(?:const|let|var)\s+(\w+)\s*(?::[^=\n]+)?=\s*(?:await\s+)?(?:req\.body|request\.body|(?:req|request|c\.req)\.json\(\)|JSON\.parse\(\s*(?:event|req)\.body\s*\))/g;
const reqDestructRe = /(?:const|let|var)\s*\{([^}]*)\}\s*(?::[^=\n]+)?=\s*(?:await\s+)?(?:req\.body|request\.body|(?:req|request|c\.req)\.json\(\)|JSON\.parse\(\s*(?:event|req)\.body\s*\)|(\w+))/g;
function reqTaint(f) { // names holding the parsed request body, and fields destructured straight from it
  if (f._taint) return f._taint;
  const names = new Set([...f.text.matchAll(reqNamesRe)].map((m) => m[1]));
  const fields = new Map();
  for (const m of f.text.matchAll(reqDestructRe)) {
    if (m[2] && !names.has(m[2])) continue;
    for (const part of m[1].split(",")) { const p = part.match(/^\s*(\w+)\s*(?::\s*(\w+))?/); if (p) fields.set(p[2] || p[1], p[1]); }
  }
  return (f._taint = { names, fields });
}

function walk(root, exclude) {
  const out = [], skipped = { size: 0, minified: 0, unreadable: 0 };
  (function rec(dir) {
    let entries; try { entries = readdirSync(dir, { withFileTypes: true }); } catch { skipped.unreadable++; return; }
    for (const e of entries) {
      const full = join(dir, e.name);
      const rel = relative(root, full).split(sep).join("/");
      if (exclude.some((x) => rel.includes(x))) continue;
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) && (!e.name.startsWith(".") || e.name === ".github")) rec(full); continue; }
      if (!e.isFile()) continue;
      const interesting = TEXTLIKE.test(e.name) || ENV.test(rel) || /^(package\.json|requirements[\w.-]*\.txt|pyproject\.toml|\.gitignore|Dockerfile)$/i.test(e.name);
      if (!interesting || /(^|[-.])lock(file)?\b|\.lock$/i.test(e.name)) continue;
      if (/\.min\.(js|css)$/.test(e.name)) { skipped.minified++; continue; }
      let size; try { size = statSync(full).size; } catch { skipped.unreadable++; continue; }
      if (size > MAX_BYTES) { skipped.size++; continue; }
      let text; try { text = readFileSync(full, "utf8"); } catch { skipped.unreadable++; continue; }
      out.push({ rel, name: e.name, text, lines: text.split(/\r?\n/), starts: lineStarts(text), isTest: TEST.test(rel) });
    }
  })(root);
  return { files: out, skipped };
}

// ---------- line rules ----------
// files: which files; re: per-line regex; when(f): file-level condition; code: skip comment lines;
// test(f, i, m, line): extra check returning false (drop), a severity (override) or undefined (keep)
const isServer = (f) => SERVERISH.test(f.rel) || SERVER_IMPORT.test(f.text);
const CLI = (f) => /(^|\/)(cli|manage)\.py$|(^|\/)(management\/commands|config|scripts?|bin)\//.test(f.rel) || /^#!|process\.argv|@click\.command|argparse/.test(f.text);
const MONEY_FIELD = new RegExp(`^(${MONEY}\\w*|unitPrice|unit_amount|role|isAdmin|is_admin|plan|tier)$`, "i");
const NOT_MONEY = /(_?(url|id|ids|method|methods|status|type|intent|count|pages|currency|link|session|options?)|totalCount|totalPages|totalDocuments|totalItems)$/i;
const WRITE_CTX = /\.(create|update|updateMany|upsert|insert|set|values|save)\w*\(|charge\w*\(|unit_amount|\bamount\s*:|paymentIntents|checkout\.sessions|\bprice\s*:/;

function fd10Js(f, i, line) { // request-derived price/role used in a write => high; other reads => medium
  const { names } = reqTaint(f);
  const recv = ["req\\.body", "request\\.body", "\\(await (?:req|request|c\\.req)\\.json\\(\\)\\)", ...[...names].map((n) => `\\b${n}`)].join("|");
  const code = stripStrings(line);
  const re = new RegExp(`(${recv})\\??\\.(\\w+)\\b`, "g");
  for (const m of code.matchAll(re)) {
    const field = m[2];
    if (!MONEY_FIELD.test(field) || NOT_MONEY.test(field)) continue;
    if (/^plan$/i.test(field) && !/stripe|price|subscription|billing|checkout/i.test(f.text)) continue;
    const after = code.slice(m.index + m[0].length), before = code.slice(0, m.index);
    if (/^\s*(===?|!==?|>=?|<=?|\?\?|\binstanceof\b)/.test(after) || /(===?|!==?|typeof|!)\s*$/.test(before)) continue; // comparisons and checks
    if (/role/i.test(field) && f.lines.slice(Math.max(0, i - 15), i + 16).some((x) => /hierarchy|canAssign|authoriz|hasPermission|assertRole|requireRole|WithinUser|isAdmin\(|checkRole|ensureRole/i.test(x))) continue;
    const write = /[:=]\s*$/.test(before.replace(/[(\s]*(Number|parseFloat|parseInt|Math\.\w+|String|BigInt)\($/, "")) && !/[=!<>]=\s*$/.test(before) || WRITE_CTX.test(code);
    return write ? "high" : "low"; // reads are review leads; writes are the trap
  }
  return false;
}

const LINE_RULES = [
  // FD03 secrets — strong patterns, everywhere including tests (except .env files: checked for being tracked instead)
  { id: "FD03", sev: "high", inTests: true, files: (f) => !ENV.test(f.rel) && !/\.md$/i.test(f.rel), re: STRONG,
    test: (f, i, m) => fakeSecret(m[0]) ? false : f.isTest ? (entropy(m[0]) >= 3.5 ? "medium" : false) : undefined,
    title: "Secret key committed in source", fix: "Move it to a server-side env var and ROTATE the key — removing the line doesn't un-leak it." },
  { id: "FD03", sev: "medium", files: (f) => (JS.test(f.rel) || PY.test(f.rel)) && !ENV.test(f.rel), code: true,
    re: /\b(password|passwd|secret|api_?key|apikey|auth_?token|access_?token|private_?key|client_?secret)\b["']?\s*[:=]\s*["'](?![^"']*(your|example|xxx|changeme|placeholder|dummy|test|fake|password|current|new-|<|\$\{|process\.env|os\.environ))([^"'\s]{12,})["']/i,
    test: (f, i, m) => {
      const v = m[3] || "";
      if (/^[A-Z][A-Z0-9_]+$|^[a-z0-9_]+(\.[a-z0-9_-]+)+$|^com_|^[a-z]+(_[a-z]+){2,}$|^[a-z]+(-[a-z]+){2,}$/.test(v)) return false; // env-var names, config and i18n keys
      if (!(/\d/.test(v) && /[a-z]/i.test(v)) && entropy(v) < 3.5) return false;
    },
    title: "Hardcoded credential-looking value", fix: "Read it from an environment variable; if it was real, rotate it." },
  { id: "FD03", sev: "high", inTests: true, files: (f) => !/\.d\.ts$|(^|\/)turbo\.json$/.test(f.rel),
    re: /\b(?:NEXT_PUBLIC|VITE|REACT_APP|EXPO_PUBLIC|NUXT_PUBLIC|GATSBY|PUBLIC)_[A-Z0-9_]+/,
    test: (f, i, m, line) => [...line.matchAll(/\b(?:NEXT_PUBLIC|VITE|REACT_APP|EXPO_PUBLIC|NUXT_PUBLIC|GATSBY|PUBLIC)_[A-Z0-9_]+/g)].some((x) => clientSecretName(x[0])) ? undefined : false,
    title: "Private key exposed through a client-side env prefix", fix: "Client-prefixed vars are bundled into the browser. Keep this server-only and call the provider from a server route." },
  // FD04 injection
  { id: "FD04", sev: "high", files: (f) => JS.test(f.rel), code: true, ddl: true,
    re: /\.(query|execute|exec|prepare|raw|unsafe|\$queryRawUnsafe|\$executeRawUnsafe|sql)\(\s*`[^`]*\$\{|\$(query|execute)RawUnsafe\(|\.(query|execute)\(\s*["'][^"']*["']\s*\+/,
    test: (f, i, m, l) => /\/[dgimsuyv]*\.exec\(|\b(re|regex|pattern|\w+_RE|\w+Regex|\w+Pattern|\w+RE)\.exec\(/.test(l) ? false : COMPONENT.test(f.rel) ? "low" : undefined,
    title: "SQL built from interpolated strings", fix: "Use parameters (?, $1) or the ORM / tagged-template raw query." },
  { id: "FD04", sev: "high", files: (f) => PY.test(f.rel), code: true, ddl: true,
    re: /\.(execute|executemany|raw)\(\s*f["']|\.(execute|raw)\(\s*["'][^"']*["']\s*(%|\.format\()|\btext\(\s*f["']/,
    title: "SQL built with f-strings / % / format", fix: "Pass parameters separately: execute(sql, params)." },
  { id: "FD04", sev: "high", files: (f) => JS.test(f.rel), code: true, re: /(^|[^.\w$])eval\(\s*[^)\s]/,
    test: (f, i, m, l) => (/^\s*(public\s+|async\s+)*eval\s*\(\s*\w+\s*\??:/.test(l) ? false : COMPONENT.test(f.rel) ? "low" : isServer(f) ? undefined : "medium"), // TS method signatures; browser components
    title: "Dynamic code execution (eval)", fix: "Never eval input; parse data with JSON.parse or a real parser." },
  { id: "FD04", sev: "high", files: (f) => JS.test(f.rel), when: (f) => /child_process/.test(f.text), code: true,
    re: /(?<![.\w])(execSync|exec)\(\s*`[^`]*\$\{|child_process[^\n]*exec\(\s*[^"'`\s)]/,
    test: (f, i, m, l) => CLI(f) ? "low" : (isServer(f) || /\$\{[^}]*\b(req|body|params|query)\b/.test(l)) ? undefined : "medium",
    title: "Shell command built from interpolated strings", fix: "Use execFile with a fixed executable and an argument array; allow-list argument shapes." },
  { id: "FD04", sev: "medium", files: (f) => PY.test(f.rel), code: true,
    re: /(^|[^.\w])(eval|exec)\(|subprocess\.\w+\([^)]*shell\s*=\s*True|\bos\.system\(|pickle\.loads?\(|yaml\.load\((?![^)]*SafeLoader)/,
    test: (f, i, m, l) => /\bos\.system\(\s*(["'])[^"']*\1\s*\)/.test(l) ? false : CLI(f) ? "low" : undefined,
    title: "Dynamic code, shell or unsafe deserialization", fix: "Avoid on any input that can come from users; use safe alternatives (argument lists, json, yaml.safe_load)." },
  // FD05 XSS
  { id: "FD05", sev: "high", files: (f) => JS.test(f.rel), code: true, re: /dangerouslySetInnerHTML|\bv-html=|\{@html\s/, test: (f, i) => htmlSink(f, i),
    title: "Raw HTML rendering without sanitization", fix: "Render as text, or sanitize with DOMPurify first (never raw user or AI output)." },
  { id: "FD05", sev: "medium", files: (f) => JS.test(f.rel), code: true,
    re: /\.(innerHTML|outerHTML)\s*\+?=\s*(?!\s*(["'])[^"'`]*\2\s*;?\s*$)(?!\s*["'`]{2})/, test: (f, i, m) => innerHtml(f, i, m),
    title: "innerHTML assigned from dynamic content", fix: "Use textContent, or make sure every interpolated value is escaped (user and AI text especially)." },
  { id: "FD05", sev: "medium", files: (f) => PY.test(f.rel) || TEMPLATE.test(f.rel), code: true,
    when: (f) => !/bleach|sanitize/i.test(f.text) && (!TEMPLATE.test(f.rel) || (/<[a-z]/i.test(f.text) && !/[_-](message|desc|subject|text|sms)\.html$/i.test(f.rel))),
    re: /\|\s*safe\b|mark_safe\(|Markup\(/, test: (f, i, m, l) => safeTemplate(f, i, l),
    title: "Template output marked safe", fix: "Only mark trusted, sanitized HTML as safe (a maintained sanitizer for this context)." },
  // FD06 auth
  { id: "FD06", sev: "high", files: (f) => JS.test(f.rel) || PY.test(f.rel), code: true,
    re: /createHash\(\s*["'](md5|sha1|sha256|sha512)["']\)|hashlib\.(md5|sha1|sha256|sha512)\(/, test: (f, i, m, l) => (passwordHash(f, i, l) ? undefined : false),
    title: "Fast hash used for passwords", fix: "Use argon2 or bcrypt (or the auth provider) for passwords." },
  { id: "FD06", sev: "high", files: (f) => JS.test(f.rel) || PY.test(f.rel), code: true,
    re: /algorithms\s*[:=]\s*\[[^\]]*["']none["']|ignoreExpiration\s*:\s*true|["']?verify_signature["']?\s*:\s*False|verify\s*=\s*False[^\n]*jwt|jwt\.decode\([^)]*verify\s*=\s*False/,
    test: (f, i, m, l) => {
      if (/ignoreExpiration/.test(m[0])) return /\?\s*\{\s*ignoreExpiration|allowExpired/.test(l) || f.lines.slice(Math.max(0, i - 8), i).some((x) => /TokenExpiredError/.test(x)) ? "low" : undefined; // signature still verified
      if (/verify_signature|verify\s*=\s*False/.test(m[0])) {
        const near = f.lines.slice(i, i + 5).join("\n"), later = f.lines.slice(i + 1, i + 60).join("\n");
        if (/unverified\w*\s*=/.test(l) || /\.get\(\s*["'](exp|iss|kid)["']\)|\[["'](exp|iss|kid)["']\]/.test(near) || /jwt\.decode\([^)]*(key\s*=|signing_key)|PyJWKClient|jwks/i.test(later)) return "low";
      }
    },
    title: "JWT verification weakened", fix: "Verify signature and expiry with an explicit algorithm list." },
  { id: "FD06", sev: "medium", files: (f) => JS.test(f.rel), when: (f) => !/jwt\.verify|jwtVerify/.test(f.text), code: true,
    re: /\bjwt\.decode\(/, test: (f, i, m, l) => { if (/jwt\.decode\(\s*(\w+\.)?(id_?token|idToken|identity\w*Token|tokenset|tokens\.)/i.test(l)) return "low"; /* token straight from the IdP */ const next = f.lines.slice(i, i + 5).join("\n"); return /\.(exp|iat|iss)\b/.test(next) && !/\.(sub|role|roles|id|email|userId|user_id|org\w*)\b/.test(next) ? "low" : undefined; },
    title: "JWT decoded without verification in this file", fix: "jwt.decode does not check the signature; use jwt.verify / jwtVerify." },
  { id: "FD06", sev: "medium", files: (f) => JS.test(f.rel), code: true,
    re: /localStorage\.setItem\(\s*["'`][^"'`]*(token|jwt|session|auth)/i,
    title: "Auth token stored in localStorage", fix: "Use HttpOnly, Secure, SameSite cookies — localStorage is readable by any XSS." },
  // FD10 trusting the client
  { id: "FD10", sev: "high", files: (f) => JS.test(f.rel) && !COMPONENT.test(f.rel), code: true, when: isServer,
    re: new RegExp(`\\.(${MONEY}\\w*|unitPrice|unit_amount|role|isAdmin|is_admin|plan|tier)\\b`, "i"), test: (f, i, m, l) => fd10Js(f, i, l),
    title: "Price, balance or role taken from the request", fix: "Look prices/roles up on the server; never trust these fields from the client." },
  { id: "FD10", sev: "high", files: (f) => PY.test(f.rel), code: true,
    re: new RegExp(`(request\\.(json|data|POST|form)|payload|body)\\s*(\\[|\\.get\\()\\s*["'](${MONEY}\\w*|role|is_admin|plan|tier)["']\\s*\\]?\\)?\\s*(?!==|!=|\\bin\\b|is\\b)`, "i"),
    title: "Price, balance or role taken from the request", fix: "Look prices/roles up on the server; never trust these fields from the client." },
  { id: "FD10", sev: "high", files: (f) => JS.test(f.rel), code: true,
    re: /\.(create|update|updateMany|upsert|insert|insertMany|findOneAndUpdate|values|set)\(\s*(\{\s*data\s*:\s*)?(\w+|req\.body|await req\.json\(\)|request\.body|await request\.json\(\))\s*[,})]/,
    test: (f, i, m, l) => /Object\s*$/.test(l.slice(0, m.index)) ? false : (/^(req\.body|await req\.json\(\)|request\.body|await request\.json\(\))$/.test(m[3]) || (reqTaint(f).names.has(m[3]) && (m[2] || !/^(set|update)$/.test(m[1])))) ? undefined : false,
    title: "Request body written straight to the database (mass assignment)", fix: "Validate with a schema that lists allowed fields, then write only those." },
  { id: "FD10", sev: "medium", files: (f) => PY.test(f.rel), code: true,
    re: /\(\s*\*\*\s*(request\.(json|data|get_json\(\))|await request\.json\(\))\s*\)/,
    title: "Request body unpacked into a model (mass assignment)", fix: "Validate with a schema (pydantic/serializer) that lists allowed fields." },
  // FD11 config
  { id: "FD11", sev: "medium", files: (f) => JS.test(f.rel), when: (f) => /credentials\s*:\s*true/.test(f.text), code: true,
    re: /origin\s*:\s*(["']\*["']|true\b)/, title: "CORS allows any origin with credentials", fix: "Use an explicit allow-list of origins." },
  { id: "FD11", sev: "medium", files: (f) => PY.test(f.rel), code: true,
    re: /CORS_ALLOW_ALL_ORIGINS\s*=\s*True/, title: "CORS allows any origin", fix: "Use an explicit allow-list of origins." },
  { id: "FD11", sev: "medium", files: (f) => JS.test(f.rel) || PY.test(f.rel), code: true,
    re: /rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*["']?0|requests\.\w+\([^)]*verify\s*=\s*False|ssl\._create_unverified_context/,
    title: "TLS certificate verification disabled", fix: "Keep verification on; fix the certificate chain instead." },
  { id: "FD11", sev: "medium", files: (f) => PY.test(f.rel), code: true,
    re: /^\s*DEBUG\s*=\s*True\b|\.run\([^)]*debug\s*=\s*True/, title: "Debug mode enabled", fix: "Read DEBUG from the environment and default it to off." },
  // FD12 errors
  { id: "FD12", sev: "medium", files: (f) => JS.test(f.rel) || PY.test(f.rel), code: true,
    re: /(res\.(json|send)|Response\.json|NextResponse\.json|jsonify|JSONResponse)\([^)]*(\.stack\b|traceback\.format_exc\(\))/,
    title: "Stack trace returned to the client", fix: "Log details server-side; return a generic message with a request ID." },
  // FD14 logging secrets
  { id: "FD14", sev: "medium", files: (f) => JS.test(f.rel), code: true, noStrings: true,
    re: /console\.(log|info|debug|warn)\([^)]*\b(password|passwd|secret|authorization|apiKey|api_key|cookie|(access|refresh|auth|api|bearer|id|session|csrf)_?tokens?)\b/i,
    title: "Sensitive value written to logs", fix: "Log identifiers and events, not credentials or tokens." },
  { id: "FD14", sev: "medium", files: (f) => PY.test(f.rel), code: true, noStrings: true,
    re: /(print|logger\.\w+|logging\.\w+)\([^)]*\b(password|passwd|secret|authorization|api_key|(access|refresh|auth|api|bearer|id|session|csrf)_?tokens?)\b/i,
    title: "Sensitive value written to logs", fix: "Log identifiers and events, not credentials or tokens." },
  { id: "FD14", sev: "low", files: (f) => JS.test(f.rel), when: isServer, code: true,
    re: /console\.log\(\s*(req\.body|body|await req\.json\(\))\s*\)/, title: "Full request body logged", fix: "Bodies can contain passwords and personal data; log selected fields." },
  // FD15 SSRF
  { id: "FD15", sev: "medium", files: (f) => JS.test(f.rel), code: true,
    re: /\b(fetch|axios(\.(get|post|request))?|got|ky)\(\s*(req\.(body|query|params)\.\w+|body\.\w*url\w*|[^)]*searchParams\.get\(\s*["'](url|link|href|target)["'])/i,
    title: "Server fetches a user-supplied URL", fix: "Allow-list hosts or block private/link-local IPs after DNS resolution." },
  { id: "FD15", sev: "medium", files: (f) => PY.test(f.rel), code: true,
    re: /(requests|httpx)\.(get|post|request)\(\s*(request\.(args|json|data|GET|POST|query_params)|payload\[|body\[)/,
    title: "Server fetches a user-supplied URL", fix: "Allow-list hosts or block private/link-local IPs after DNS resolution." },
  // FD16 state in memory
  { id: "FD16", sev: "high", files: (f) => JS.test(f.rel), code: true, re: /new\s+MemoryStore\b/,
    test: (f) => (/RedisStore|connect-redis|ioredis|USE_REDIS|redis/i.test(f.text) ? "medium" : undefined),
    title: "In-memory session/cache store (check it is not the production path)", fix: "Use a database/Redis-backed store; memory sessions vanish per instance and restart." },
  { id: "FD16", sev: "medium", files: (f) => JS.test(f.rel) && !COMPONENT.test(f.rel), when: isServer,
    re: /^(export\s+)?(const|let|var)\s+(\w*(cache|store|sessions?|queue|jobs|attempts|counter|counts|rateLimit|limits|users|tokens|rooms|connections)\w*)\s*(:[^=]+)?=\s*(new\s+(Map|Set)\b|\{\s*\}|\[\s*\])/i,
    test: (f, i, m, l) => /new\s+(Set|Map)(<[^>]*>)?\(\s*\[|Readonly(Set|Map)/.test(l) || /^(warned|seen|logged|printed|reported)/i.test(m[3]) ? false
      : /sessions?|attempts|counter|rateLimit|rooms|queue|jobs/i.test(m[3]) ? undefined : "low", // caches, client maps and in-flight dedupe are per-process by design
    title: "Module-level mutable state on the server", fix: "Shared state belongs in the database or Redis; this breaks with a second instance or serverless." },
  { id: "FD16", sev: "medium", files: (f) => PY.test(f.rel), when: isServer,
    re: /^( {4})?(\w*(cache|store|sessions|queue|jobs|attempts|counter|counts|rate|limits|tokens|rooms|connections|pool|registry)\w*)\s*(:[^=]+)?=\s*(\{\s*\}|\[\s*\]|dict\(\)|set\(\)|defaultdict\()/i,
    test: (f, i, m) => {
      if (m[1]) { let j = i - 1; while (j >= 0 && !/^\S/.test(f.lines[j])) j--; if (j < 0 || !/^(if|else|elif|try|except)\b/.test(f.lines[j])) return false; } // indented only under a top-level if/else
      return /sessions?|usage|attempts|counter|rate|limits|queue|jobs|rooms|tokens/i.test(m[2]) ? undefined : "low";
    },
    title: "Module-level mutable state on the server", fix: "Shared state belongs in the database or Redis; this breaks with a second worker or instance." },
  // FD17 uploads on disk
  { id: "FD17", sev: "high", files: (f) => JS.test(f.rel), code: true,
    re: /multer\(\s*\{\s*dest\s*:|diskStorage\(|(writeFile|writeFileSync|createWriteStream)\([^)]*upload/i,
    test: (f, i) => (f.lines.slice(Math.max(0, i - 3), i + 12).some((x) => /temp|tmp|tmpdir|CACHE_DIR/i.test(x)) ? "low" : undefined),
    title: "Uploads stored on the server's local disk", fix: "Use private object storage (S3/R2/Supabase Storage) with signed URLs." },
  { id: "FD17", sev: "medium", files: (f) => PY.test(f.rel), code: true,
    re: /UPLOAD_FOLDER|\.save\(\s*os\.path\.join\([^)]*upload/i,
    test: (f, i, m, l) => (/temp|tmp|CACHE_DIR/i.test(l) || /get_admin_user/.test(f.text) ? "low" : undefined),
    title: "Uploads stored on the server's local disk", fix: "Use private object storage with signed URLs." },
  // FD24 migrations
  { id: "FD24", sev: "medium", files: (f) => JS.test(f.rel), code: true, re: /synchronize\s*:\s*true/,
    title: "ORM auto-synchronizes the schema", fix: "Use versioned migrations; auto-sync can drop columns in production." },
  { id: "FD24", sev: "high", files: (f) => /package\.json$/.test(f.rel), re: /--accept-data-loss|"(build|start|deploy|postinstall|vercel-build)"\s*:\s*"[^"]*prisma db push/,
    title: "Schema pushed without migrations in a build/deploy script", fix: "Use `prisma migrate deploy` with committed migrations." },
];

// ---------- sink helpers (FD05, FD06) ----------
function assignedRhs(f, name) { // right-hand sides assigned to a variable in this file
  const n = name.replace(/[^\w$]/g, "");
  if (!n) return [];
  return [...f.text.matchAll(new RegExp(`(?:\\b(?:const|let|var)\\s+|\\$:\\s*|[^.\\w$])${n}\\s*(?::[^=\\n]+)?=(?!=)\\s*((?:[^;]|;(?=\\S)){0,300})`, "g"))].map((m) => m[1]);
}
function importsSanitizer(f, expr) { // a function from a relative module that sanitizes (one hop)
  for (const call of expr.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) {
    const imp = f.text.match(new RegExp(`import\\s*\\{[^}]*\\b${call[1]}\\b[^}]*\\}\\s*from\\s*["']((\\.{1,2}|\\$lib|@|~)\\/[^"']+)["']`));
    if (!imp) continue;
    const src = f.rel.includes("src/") ? f.rel.slice(0, f.rel.indexOf("src/")) + "src/" : "";
    const base = imp[2] === "$lib" ? src + "lib" + imp[1].slice(4) : /^[@~]$/.test(imp[2]) ? src + imp[1].slice(2) : posix.join(posix.dirname(f.rel), imp[1]);
    for (const ext of ["", ".ts", ".js", ".tsx", ".jsx", ".mjs", "/index.ts", "/index.js"]) { const g = f.repo?.byRel.get(base + ext); if (g) { if (/DOMPurify|sanitize|codeToHtml|hljs\.highlight|katex|escapeHtml/i.test(g.text)) return true; break; } }
  }
  return false;
}
function cleanExpr(f, expr, depth = 0) { // sanitized/escaped here, or every assignment to the variable is (two hops)
  if (PRODUCER.test(expr) || importsSanitizer(f, expr) || /^\s*(null|undefined|false|(["'`])(?:(?!\2)[^$\\]|\\.)*\2)\s*([;,)}\n]|$)/.test(expr)) return true;
  if (/\bmarked\b/.test(expr) && /html\s*\([^)]*\)\s*\{\s*return\s*["']{2}/.test(f.text)) return true; // raw HTML disabled in marked
  const id = expr.match(/^\s*\(?\s*(?:await\s+)?([\w$.]+)\s*\)?\s*;?\s*$/);
  if (!id || depth > 1) return false;
  const rhs = assignedRhs(f, id[1].split(".").pop());
  return rhs.length > 0 && rhs.every((r) => cleanExpr(f, r, depth + 1));
}
function htmlSink(f, i) {
  const ctx = f.lines.slice(Math.max(0, i - 2), i + 1).join("\n");
  if (/<style\b/i.test(ctx)) return false; // shadcn chart and theme CSS
  const ahead = f.lines.slice(i, i + 16).filter((x, k) => !k || !isComment(x)).slice(0, 8).join("\n");
  const m = ahead.match(/__html\s*:\s*([^\n}]*)/) || ahead.match(/v-html="([^"]*)"/) || ahead.match(/\{@html\s+([^}]*)/);
  const expr = m ? m[1].trim().replace(/,\s*$/, "") : "";
  if (/^[A-Z][A-Z0-9_]*$/.test(expr) || /^(["'])[^"']*\1$/.test(expr) || /^`[^`$]*`$/.test(expr)) return false; // constants
  if (/^JSON\.stringify\(/.test(expr) || (/^`/.test(expr) && [...expr.matchAll(/\$\{([^}]*)\}/g)].every((x) => /^\s*JSON\.stringify\(/.test(x[1])))) return "low";
  if (expr && cleanExpr(f, expr)) return false;
  if (/marked[\s\S]{0,400}html\s*\([^)]*\)\s*\{\s*return\s*["']{2}/.test(f.text)) return false; // raw HTML disabled in marked
  if (/editor\.getHTML\(\)|getHTML\(\)/.test(expr)) return "low";
  return /DOMPurify|sanitize/i.test(f.text) ? "low" : undefined;
}
function innerHtml(f, i, m) {
  const line = f.lines[i];
  let rhs = line.slice(m.index + m[0].length).trim();
  if (!rhs) rhs = (f.lines[i + 1] || "").trim();
  if (/^(["'])(?:(?!\1).)*\1[;,]?$/.test(rhs)) return false;
  if (f.lines.slice(Math.max(0, i - 15), i).some((x) => /success\s*:\s*function\s*\(\s*\w+|\.done\(\s*function|onreadystatechange|\.onload\s*=/.test(x)) && /^\w+;?$/.test(rhs)) return "low"; // HTML partial from our own server
  if (/(^|\W)(responseText|response\.text|\.text\(\)|xhr\.response)\b/.test(rhs) || assignedRhs(f, rhs.replace(/;$/, "")).some((r) => /\.text\(\)|responseText/.test(r))) return "low"; // server-rendered partial
  if (rhs.startsWith("`")) { // whole template literal, possibly multi-line
    const start = f.starts[i] + line.indexOf("`", m.index), end = f.text.indexOf("`", start + 1);
    if (end > 0 && !f.text.slice(start, end).includes("${")) return false;
  }
  if (cleanExpr(f, rhs.replace(/;$/, ""))) return false;
  if (/renderToString\(|getHTML\(\)/.test(rhs)) return "low";
  return ESCAPER.test(f.text) || /DOMPurify|sanitize/i.test(f.text) ? "low" : undefined;
}
function safeTemplate(f, i, l) {
  if (/mark_safe\(\s*$/.test(l) && /^\s*("""|'''|"[^"{%]*"\s*\)?$|'[^'{%]*'\s*\)?$)/.test(f.lines[i + 1] || "") && !/\.format\(|%\s*\(|\bf"""/.test(f.lines.slice(i, i + 12).join("\n"))) return false; // literal HTML
  if (/mark_safe\([^)]*(urlencode|&#)/.test(l)) return false; // URL-encoded or entity-encoded output
  if (/mark_safe\(/.test(l)) { // escaped earlier in the same function
    let j = i; while (j > 0 && i - j < 25 && !/^\s*def\s/.test(f.lines[j])) j--;
    if (f.lines.slice(j, i + 1).some((x) => /\b(escape|conditional_escape|format_html)\(/.test(x))) return false;
  }
  const v = l.match(/\{\{\s*([\w.]+)\s*\|\s*safe/);
  if (v && new RegExp(`\\{%\\s*(cycle[^%]*\\bas\\s+${v[1]}\\b|with\\s+${v[1]}\\s*=)`).test(f.text)) return false;
}
function passwordHash(f, i, l) {
  const code = stripStrings(l);
  if (/passw|pwd/i.test(code)) return true;
  const def = l.match(/(?:const|let|var)\s+(\w+)\s*=|function\s+(\w+)|def\s+(\w+)/);
  const name = def && (def[1] || def[2] || def[3]);
  if (name && new RegExp(`\\b${name}\\([^)\\n]*(passw|pwd)`, "i").test(f.text)) return true; // const md5 = …; md5(req.body.password)
  for (let j = i; j >= 0 && i - j < 15; j--) { const d = f.lines[j].match(/def\s+(\w+)|function\s+(\w+)|(\w+)\s*=\s*(async\s*)?\(/); if (d) return /(set|hash|check|verify|make|encode|encrypt)_?pass(word)?|pass(word)?_?hash|hash_?pass/i.test(d[1] || d[2] || d[3]); }
  return false;
}

// ---------- file and repo checks ----------
function push(out, f, idx, id, sev, title, fix) {
  const line = typeof idx === "number" && f ? lineOf(f.starts, idx) : null;
  if (f && line && (JS.test(f.rel) || PY.test(f.rel))) {
    if (isComment(f.lines[line - 1])) return;
    if ((OFFLINE.test(f.rel) || (JS.test(f.rel) && /^#!|process\.argv\b|process\.exit\(/.test(f.text) && !isServer(f))) && id !== "FD03") sev = sev === "high" ? "medium" : "low";
  }
  out.push({ id, severity: sev, file: f ? f.rel : ".", line, title, fix });
}

function llmCalls(f) {
  if (!f._llm) {
    const aiSdk = /from\s+["']ai["']|require\(\s*["']ai["']\s*\)/.test(f.text);
    f._llm = [...f.text.matchAll(LLM_CALL)].filter((m) => {
      if (m[2] && (!aiSdk || !/^\(\s*\{/.test(f.text.slice(m.index + m[0].length - 1)))) return false; // Hono/local streamText helpers
      if (/generateContent/.test(m[0]) && /image|imagen/i.test(f.rel + argsAfter(f.text, m.index + m[0].length - 1))) return false;
      return true;
    });
  }
  return f._llm;
}

function webhookHandlers(f) {
  const t = f.text, hs = [];
  if (JS.test(f.rel)) {
    const provider = /(stripe|paddle|lemon\w*|clerk|polar|razorpay|paypal|svix|resend|github)/i.test(f.rel) && /\b(event|evt)\.type\b|\.type\s*===?\s*["'][a-z]+\.[a-z_.]+["']/.test(t);
    for (const m of t.matchAll(/export\s+(async\s+)?(function|const)\s+POST\b|\b(app|router|server|fastify|hono|api)\.post\s*\(\s*["'`]([^"'`]*)["'`]/g))
      if (m[4] !== undefined ? /webhook/i.test(m[4]) || (/webhook/i.test(f.rel) && !/\//.test(m[4].replace(/^\//, ""))) : /webhook/i.test(f.rel) || provider) hs.push(m.index);
  } else if (PY.test(f.rel) && !/(^|\/)(models|utils|migrations)\//.test(f.rel)) {
    for (const m of t.matchAll(/^[ \t]*(?:async\s+)?def\s+(\w+)\s*\(([^)]*)\)/gm)) {
      const before = t.slice(Math.max(0, m.index - 300), m.index).split("\n").slice(-4).join("\n");
      const routed = /@\w+\.(post|put|api_route|route)\(\s*["'][^"']*webhook/i.test(before) && !/^(create|update|delete|get|list|add|edit|remove)_/.test(m[1])
        && !/Depends\(\s*get_\w*user/.test(t.slice(m.index, m.index + 400)); // authenticated CRUD for outgoing-webhook settings
      const named = /webhook/i.test(m[1]) && /\brequest\b/.test(m[2]) && !/^(send|_send|post_|notify|dispatch|insert|get|has|normalize|create|update|delete|add_|edit_)|_form$/.test(m[1])
        && /request\.(body|data|get_data|json|POST)|json\.loads\(\s*request/.test(t.slice(m.index, m.index + 3000));
      if (routed || named) hs.push(m.index);
    }
  }
  return hs.map((idx, k) => ({ idx, seg: t.slice(idx, hs[k + 1] ?? t.length), only: hs.length === 1 }));
}

function fileChecks(f, out, repo) {
  const t = f.text;
  if (f.isTest) return;
  const code = JS.test(f.rel) || PY.test(f.rel);

  // FD12 swallowed errors
  if (JS.test(f.rel)) for (const m of t.matchAll(/catch\s*(\([^)]*\))?\s*\{\s*\}/g)) push(out, f, m.index, "FD12", "low", "Empty catch block swallows errors", "Handle or rethrow; at minimum log with context.");
  if (PY.test(f.rel)) for (const m of t.matchAll(/except[^:\n]*:\s*(\n\s*)?pass\b/g)) push(out, f, m.index, "FD12", "low", "Exception silenced with pass", "Catch specific exceptions and log them.");

  // FD08 paid AI calls without max tokens, per call
  if (code) for (const m of llmCalls(f)) {
    const args = argsAfter(t, m.index + m[0].length - 1);
    if (MAX_TOKENS.test(args)) continue;
    if ((/\.\.\.\w|^\(\s*[\w.]+\s*[,)]/.test(args)) && MAX_TOKENS.test(t)) continue; // options built elsewhere in the file
    const byok = /apiKey\s*:\s*\w+\.api_key\b|customModel\./.test(t); // the user's own key (BYOK)
    push(out, f, m.index, "FD08", byok ? "low" : "medium", "Paid model call without a max tokens limit", "Set max_tokens / maxOutputTokens on every call (doors.md D13).");
  }

  // FD09 webhooks, per handler
  if (code && /webhook|stripe|paddle|clerk|svix/i.test(f.rel + t.slice(0, 20000))) {
    const hs = webhookHandlers(f);
    const prefix = hs.length ? t.slice(0, hs[0].idx) : "";
    const helpers = [...prefix.matchAll(/(?:function\s+(\w+)|(?:const|let)\s+(\w+)\s*=\s*(?:async\s*)?\(|def\s+(\w+))/g)].map((m) => m[1] || m[2] || m[3]).filter((n) => VERIFIER.test(argsAfter(prefix, prefix.indexOf("{", prefix.indexOf(n)), "{", "}")) || VERIFIER.test(prefix.slice(prefix.indexOf(n), prefix.indexOf(n) + 800)));
    for (const h of hs) {
      const verified = VERIFIER.test(h.only ? t : h.seg) || helpers.some((n) => new RegExp(`\\b${n}\\(`).test(h.seg));
      if (!verified) { push(out, f, h.idx, "FD09", "high", "Webhook handler without signature verification", "Verify the provider signature on the raw body before trusting the event."); continue; }
      if (!/event\.id|evt\.id|event\[["']id|idempot|processed|already|on conflict|upsert|unique/i.test(h.only ? t : h.seg)) {
        const grants = /increment|\+=|credits?|balance|\.insert\(|\.create\(|insert into|grant/i.test(h.only ? t : h.seg);
        if (!repo.idempotent || grants) push(out, f, h.idx, "FD09", grants && !repo.idempotent ? "medium" : "low", "Webhook handler without visible idempotency", "Store processed event IDs under a unique constraint; providers retry and duplicate.");
      }
    }
  }

  // FD11 FastAPI/Starlette CORS: wildcard origins with credentials in the same call
  if (PY.test(f.rel)) for (const m of t.matchAll(/add_middleware\(\s*CORSMiddleware/g)) {
    const a = argsAfter(t, m.index + "add_middleware".length);
    if (/allow_credentials\s*=\s*True/.test(a) && /allow_origins\s*=\s*\[\s*["']\*["']\s*\]/.test(a)) push(out, f, m.index, "FD11", "medium", "CORS allows any origin with credentials", "Use an explicit allow-list of origins.");
  }

  // FD10 payment amount from the request body handed to a payment provider
  if (JS.test(f.rel) && !COMPONENT.test(f.rel) && /stripe|paymentIntents|checkout\.sessions|fedapay|paypal|razorpay|lemonsqueezy|mollie|paddle/i.test(t)) {
    const { fields } = reqTaint(f);
    const money = [...fields.keys()].filter((n) => /^(amount|unit_amount|unitAmount|price|total|subtotal|cost)$/i.test(n));
    for (const n of money) for (const m of t.matchAll(new RegExp(`\\b(unit_amount|unitAmount|amount|price|total)\\s*:\\s*[^,\\n}]*\\b${n}\\b`, "g")))
    { push(out, f, m.index, "FD10", /donat|\btip\b|pay.?what/i.test(t) ? "medium" : "high", "Payment amount taken from the request body", "Look the price up on the server (or use a provider price ID); never charge what the client sends."); break; }
  }

  // FD19 unbounded queries
  if (JS.test(f.rel)) {
    for (const m of t.matchAll(/(\w+)\.findMany\s*\(/g)) {
      const a = argsAfter(t, m.index + m[0].length - 1);
      if (/\btake\b/.test(a) || /\b(id|\w+Id|token|email)\s*:|[{,]\s*(id|\w+Id)\s*[,}]|\bin\s*:\s*\[/.test(a) || /settings|config/i.test(m[1])) continue;
      push(out, f, m.index, "FD19", "medium", "findMany without take (unbounded list)", "Paginate with take + cursor and a server-side maximum.");
    }
    if (/mongoose|Schema\(|\.model\(/.test(t)) for (const m of t.matchAll(/\.find\(\s*(\{\s*\})?\s*\)/g)) {
      const chain = t.slice(m.index, m.index + 300).split(/;|\n\s*\n/)[0];
      if (!/\.limit\(|\.cursor\(|\.batchSize\(/.test(chain)) push(out, f, m.index, "FD19", "medium", "Mongo find without limit", "Add .limit() with a server-side maximum and paginate.");
    }
  }
  if (PY.test(f.rel) && /(views|api|routers?|endpoints)/i.test(f.rel))
    for (const m of t.matchAll(/\.objects\.all\(\)(?!\s*\[)/g)) push(out, f, m.index, "FD19", "low", "Unbounded queryset in a view", "Paginate (Paginator / DRF pagination) with a maximum page size.");

  // FD20 N+1: a DB call inside a loop body (braces for JS, indentation for Python)
  if (code) n1(f, out);

  // FD25 connection per request
  if (JS.test(f.rel)) for (const m of t.matchAll(/^[ \t]+.*new\s+(PrismaClient|Pool|Client)\s*\(/gm)) {
    if (m[1] !== "PrismaClient" && !/from ["']pg["']|require\(["']pg["']\)/.test(t)) continue;
    const i = lineOf(f.starts, m.index) - 1;
    if (f.lines.slice(Math.max(0, i - 3), i + 1).some((x) => /remember\(|globalThis|globalFor\w*|\?\?=|singleton/i.test(x))) continue;
    let fn = null; for (let j = i; j >= 0 && i - j < 15 && !fn; j--) { const d = f.lines[j].match(/function\s+(\w+)|(?:const|let)\s+(\w+)\s*=\s*(?:async\s*)?\(/); if (d) fn = d[1] || d[2]; }
    if (fn && repo.files.some((g) => new RegExp(`(globalThis|global)\\.\\w+\\s*(\\?\\?|\\|\\|)=?\\s*(await\\s+)?${fn}\\(`).test(g.text))) continue; // cached factory
    push(out, f, m.index, "FD25", "medium", `new ${m[1]}() created inside a function`, "Create one client per process at module level (and use a pooler on serverless).");
  }

  // FD16 express-session without a store
  if (JS.test(f.rel) && /express-session/.test(t)) for (const m of t.matchAll(/\bsession\s*\(\s*\{/g)) {
    if (!/\bstore\s*:/.test(argsAfter(t, t.indexOf("(", m.index)))) push(out, f, m.index, "FD16", "high", "express-session without a store (defaults to memory)", "Configure a Redis/database session store.");
  }
  if (JS.test(f.rel) && /express-rate-limit/.test(t) && !/\bstore\s*:/.test(t)) {
    const m = t.match(/\brateLimit\(\s*\{/);
    if (m) push(out, f, m.index, "FD16", "low", "Rate limiter keeps counters in memory", "With more than one instance, give it a shared store (Redis) or limits multiply.");
  }

  // Schema-level: money as float (FD23), FK indexes (FD21)
  const moneyFloat = PRISMA.test(f.rel) ? new RegExp(`^\\s*${MONEY.replace("(?:", "\\w*(?:")}\\w*\\s+Float\\b`, "gim")
    : SQL.test(f.rel) ? new RegExp(`^\\s*"?\\w*${MONEY}\\w*"?\\s+(real|float\\d*|double precision|double)\\b`, "gim")
    : PY.test(f.rel) ? new RegExp(`^\\s*\\w*${MONEY}\\w*\\s*(:[^=]+)?=\\s*(models\\.FloatField|(db\\.)?Column\\(\\s*(db\\.)?Float|mapped_column\\(\\s*Float)`, "gim") : null;
  if (moneyFloat) for (const m of t.matchAll(moneyFloat)) push(out, f, m.index, "FD23", "high", "Money stored as floating point", "Store integer minor units (cents) or an exact decimal/numeric type.");
  if (PRISMA.test(f.rel)) prismaIndexes(f, out);
}

function n1(f, out) {
  const L = f.lines, js = JS.test(f.rel), t = f.text;
  const dbcall = js
    ? new RegExp(`await\\s+(prisma|db|knex|sql|pool|tx|trx${/from ["'](pg|mongodb|@prisma[^"']*)["']|require\(["']pg["']\)/.test(t) ? "|client" : ""})\\b[.\`(]|await\\s+\\w*(supabase|Supabase|admin|Admin)\\w*\\s*\\.(from|rpc)\\(|await\\s+\\w+(Repository|Repo|Model)\\.\\w+\\(`)
    : /\.objects\.(get|filter|create)\(|session\.(query|execute|scalar)\(|session\.get\(\s*[A-Z]|await\s+(?!(?:Config|config|request|client|redis|cache|httpx|aiohttp|self)\b)\w+\.(fetch|fetchrow|fetchval|execute|get|find)\w*\(/;
  const loop = js ? /\bfor\s*\(|\.(map|forEach)\(\s*async\b/ : /^(\s*)(async\s+)?for\s+\w+(\s*,\s*\w+)*\s+in\s/;
  for (let i = 0; i < L.length; i++) {
    const m = L[i].match(loop);
    if (!m || isComment(L[i])) continue;
    let body = [], bodyStart = i + 1;
    if (js) {
      if (/for\s*\(\s*;\s*;/.test(L[i])) continue; // keyset pagination / polling loops
      const at = f.starts[i] + m.index + m[0].length - 1;
      let s;
      if (m[1]) s = argsAfter(t, at); // .map(async … )
      else { const hdr = argsAfter(t, at), after = at + hdr.length, k = t.slice(after).search(/\S/); s = t[after + k] === "{" ? argsAfter(t, after + k, "{", "}") : t.slice(after, t.indexOf("\n", after + k)); }
      bodyStart = lineOf(f.starts, at + (m[1] ? 0 : argsAfter(t, at).length)) - 1;
      body = s.split(/\r?\n/);
      if (!m[1]) body[0] = ""; // the rest of the header line belongs to the loop
    } else {
      if (/range\(.*,.*,\s*\w+\s*\)\s*:/.test(L[i])) continue; // chunked batches
      let h = i; while (h < L.length - 1 && h - i < 8 && !/:\s*(#.*)?$/.test(L[h])) h++; // a multi-line iterable runs once
      const ind = m[1].length;
      bodyStart = h + 1;
      for (let j = h + 1; j < L.length; j++) { if (!L[j].trim()) { body.push(""); continue; } if (L[j].match(/^\s*/)[0].length <= ind) break; body.push(L[j]); }
    }
    const text = body.join("\n");
    if (/\b(retry|retries|attempts?)\b/i.test(text + L[i]) || (/\bLIMIT\b|\btake\s*:|cursor/.test(text) && /while|for\s*\(\s*;/.test(L[i]))) continue;
    for (let k = 0; k < Math.min(body.length, 25); k++) if (dbcall.test(body[k]) && !isComment(body[k])) {
      const line = bodyStart + k;
      out.push({ id: "FD20", severity: OFFLINE.test(f.rel) ? "low" : "medium", file: f.rel, line: line + 1, title: "Database call inside a loop (possible N+1)", fix: "Load related rows in one query (include/join/IN/select_related) or batch." });
      break;
    }
  }
}

function prismaIndexes(f, out) {
  if (/provider\s*=\s*"mysql"/.test(f.text) && !/relationMode\s*=\s*"prisma"/.test(f.text)) return; // InnoDB indexes FKs itself
  for (const m of f.text.matchAll(/model\s+\w+\s*\{([\s\S]*?)\n\}/g)) {
    const body = m[1], base = m.index + m[0].indexOf("{") + 1;
    const indexed = new Set();
    for (const x of body.matchAll(/@@(index|unique|id)\(\s*(?:fields\s*:\s*)?\[\s*(\w+)/g)) indexed.add(x[2]);
    for (const x of body.matchAll(/^\s*(\w+)\s+\S+[^\n]*@(id|unique)\b/gm)) indexed.add(x[1]);
    for (const x of body.matchAll(/@relation\([^)]*fields\s*:\s*\[\s*(\w+)/g))
      if (!indexed.has(x[1])) push(out, f, base + x.index, "FD21", "medium", `Foreign key "${x[1]}" has no index`, `Add @@index([${x[1]}]) — Postgres doesn't index foreign keys automatically.`);
  }
}

// ---------- SQL: tables, RLS, policies, grants, indexes (in migration order, comments stripped) ----------
const NAME = `((?:"?\\w+"?\\.)?"?\\w+"?)`;
const TABLE_CONSTRAINT = /^(constraint|primary|foreign|unique|check|exclude|like)\b/i;
function defs(block) { // column and constraint definitions of a CREATE TABLE, split on top-level commas
  const body = block.slice(1, block.endsWith(")") ? -1 : undefined), parts = [];
  let depth = 0, start = 0;
  for (let i = 0; i < body.length; i++) { const c = body[i]; if (c === "(") depth++; else if (c === ")") depth--; else if (c === "," && depth === 0) { parts.push(body.slice(start, i)); start = i + 1; } }
  parts.push(body.slice(start));
  return parts.map((x) => x.trim()).filter(Boolean);
}
const qn = (s) => { const p = s.replace(/"/g, "").toLowerCase().split("."); return p.length > 1 ? p.join(".") : "public." + p[0]; };
const bare = (k) => k.split(".").pop();
const PRIV_COL = /^(is_|has_)?(role|user_role|admin|super_?user|credits?|credit_balance|balance|plan|tier|subscription_tier|\w*badge\w*|verified|approved|commission\w*|premium|reported_count|wallet\w*)$/i;
const SENSITIVE_TABLE = /(^|_)(profiles?|users?|subscribers?|newsletters?|emails?|payments?|orders?|tokens?|codes?|verifications?|secrets?)($|_)/;
const SENSITIVE_COL = /email|phone|token|password|address|iban|secret/i;
const OPEN_INSERT = /(^|_)(leads?|contacts?|newsletters?|subscribers?|clicks?|feedback|events?|analytics|logs?|waitlist|page_?views?)($|_)/;

function sqlRepoChecks(files, out, isSupabase) {
  // one database per scope: Supabase-shaped SQL together, other SQL by top-level folder (a separate backend DB)
  const scopes = new Map();
  for (const f of files.filter((f) => SQL.test(f.rel) && !f.isTest).sort((a, b) => (a.rel < b.rel ? -1 : 1))) {
    const k = /(^|\/)supabase\//.test(f.rel) || /auth\.uid\(\)|auth\.users/.test(f.text) ? "supabase" : f.rel.includes("/") ? f.rel.split("/")[0] : ".";
    if (!scopes.has(k)) scopes.set(k, []);
    scopes.get(k).push(f);
  }
  for (const sqlFiles of scopes.values()) sqlDatabase(sqlFiles, out, isSupabase);
}
function sqlDatabase(sqlFiles, out, isSupabase) {
  const tables = new Map(), policies = new Map(), protectedT = new Set(), covered = new Set(), definers = new Set(), ev = [];
  for (const [fi, f] of sqlFiles.entries()) {
    const s = f.text.replace(/\/\*[\s\S]*?\*\/|--[^\n]*/g, (m) => m.replace(/[^\n]/g, " "));
    f.sql = s;
    const add = (re, kind) => { for (const m of s.matchAll(re)) ev.push({ fi, f, idx: m.index, kind, m }); };
    add(new RegExp(`create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?${NAME}\\s*\\(`, "gi"), "table");
    add(new RegExp(`alter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?${NAME}\\s+(enable|disable)\\s+row\\s+level\\s+security`, "gi"), "rls");
    add(new RegExp(`alter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?${NAME}\\s+([^;]*)`, "gi"), "alter");
    add(new RegExp(`drop\\s+table\\s+(?:if\\s+exists\\s+)?${NAME}`, "gi"), "drop");
    add(new RegExp(`create\\s+policy\\s+("[^"]+"|\\w+)\\s+on\\s+${NAME}([^;]*)`, "gi"), "policy");
    add(new RegExp(`drop\\s+policy\\s+(?:if\\s+exists\\s+)?("[^"]+"|\\w+)\\s+on\\s+${NAME}`, "gi"), "droppolicy");
    for (const m of s.matchAll(new RegExp(`create\\s+(?:unique\\s+)?index\\s+(?:concurrently\\s+)?(?:if\\s+not\\s+exists\\s+)?(?:"?\\w+"?\\s+)?on\\s+(?:only\\s+)?${NAME}\\s*(?:using\\s+\\w+\\s*)?\\(\\s*"?(\\w+)"?`, "gi"))) covered.add(qn(m[1]) + "." + m[2].toLowerCase());
    for (const m of s.matchAll(new RegExp(`revoke\\s+[^;]*\\b(update|insert|all)\\b[^;]*\\bon\\s+(?:table\\s+)?${NAME}|grant\\s+(?:update|insert)\\s*\\([^)]*\\)\\s*on\\s+(?:table\\s+)?${NAME}|create\\s+(?:or\\s+replace\\s+)?trigger\\s+(\\w+)\\s+before\\s+[^;]*?\\b(?:update|insert)\\b[^;]*?\\bon\\s+${NAME}([^;]*)`, "gi")))
      if (!m[4] || /protect|guard|prevent|restrict|immutable|privilege|escalat|forbid|lock|read_?only/i.test(m[4] + m[6])) protectedT.add(qn(m[2] || m[3] || m[5])); // touch/updated_at triggers don't guard columns
    for (const m of s.matchAll(new RegExp(`create\\s+(?:or\\s+replace\\s+)?function\\s+${NAME}\\s*\\(`, "gi"))) if (/security\s+definer/i.test(s.slice(m.index, m.index + 600).split(/\$\w*\$/)[0] + (s.slice(m.index).match(/\$\w*\$[\s\S]*?\$\w*\$([^;]*)/)?.[1] || ""))) definers.add(bare(qn(m[1])));
    for (const m of s.matchAll(/grant\s+([^;]*?)\s+on\s+([^;]*?)\s+to\s+([^;]*)/gi)) {
      if (!/\banon\b/i.test(m[3])) continue;
      if (/^all(\s+privileges)?$/i.test(m[1].trim()) && /^all\s+(tables|routines|functions)\s+in\s+schema\s+public$/i.test(m[2].trim()))
        ev.push({ fi, f, idx: m.index, kind: "grantall", what: m[2].trim().split(/\s+/)[1].toLowerCase() });
      const fn = m[2].match(/^function\s+((?:"?\w+"?\.)?"?\w+"?)/i);
      if (fn) ev.push({ fi, f, idx: m.index, kind: "grantfn", name: bare(qn(fn[1])) });
    }
  }
  ev.sort((a, b) => a.fi - b.fi || a.idx - b.idx);
  const colsOf = (block) => defs(block).filter((d) => !TABLE_CONSTRAINT.test(d)).map((d) => d.match(/^"?(\w+)"?/)?.[1]?.toLowerCase()).filter(Boolean);
  for (const e of ev) {
    const { f, m } = e;
    if (e.kind === "table") {
      const k = qn(m[1]), block = argsAfter(f.sql, e.idx + m[0].length - 1);
      const tb = tables.get(k);
      if (tb && !tb.dropped) { colsOf(block).forEach((c) => tb.cols.add(c)); continue; }
      tables.set(k, { name: m[1].replace(/"/g, "").split(".").pop(), f, idx: e.idx, rls: false, disabledAt: null, cols: new Set(colsOf(block)), block, dropped: false });
    } else if (e.kind === "rls") { const tb = tables.get(qn(m[1])); if (tb) { tb.rls = m[2].toLowerCase() === "enable"; tb.disabledAt = tb.rls ? null : e; } else if (m[2].toLowerCase() === "disable") tables.set(qn(m[1]), { f, idx: e.idx, rls: false, disabledAt: e, cols: new Set(), block: "", dropped: false, external: true }); }
    else if (e.kind === "alter") { const tb = tables.get(qn(m[1])); if (tb) for (const c of m[2].matchAll(/\badd\s+(?:column\s+)?(?:if\s+not\s+exists\s+)?"?(\w+)"?/gi)) if (!/^(constraint|primary|foreign|unique|check)$/i.test(c[1])) tb.cols.add(c[1].toLowerCase());
      for (const c of m[2].matchAll(/\badd\s+(?:constraint\s+"?\w+"?\s+)?(?:unique|primary\s+key)\s*\(\s*"?(\w+)"?/gi)) covered.add(qn(m[1]) + "." + c[1].toLowerCase()); }
    else if (e.kind === "drop") { const tb = tables.get(qn(m[1])); if (tb) tb.dropped = true; for (const key of policies.keys()) if (key.startsWith(qn(m[1]) + "|")) policies.delete(key); }
    else if (e.kind === "policy") policies.set(qn(m[2]) + "|" + m[1].replace(/"/g, "").toLowerCase(), { f, idx: e.idx, table: qn(m[2]), body: m[3] });
    else if (e.kind === "droppolicy") policies.delete(qn(m[2]) + "|" + m[1].replace(/"/g, "").toLowerCase());
    else if (e.kind === "grantall") push(out, f, e.idx, "FD02", "high", `Everything in schema public granted to anon (all ${e.what})${e.what !== "tables" && definers.size ? `, including ${definers.size} SECURITY DEFINER function(s)` : ""}`, "Grant anon only what it needs; SECURITY DEFINER functions run with the owner's rights and bypass RLS.");
    else if (e.kind === "grantfn" && definers.has(e.name)) push(out, f, e.idx, "FD02", "high", `Anonymous users can call SECURITY DEFINER function ${e.name}`, "It runs with the owner's rights and bypasses RLS: revoke from anon or check auth.uid() inside.");
  }
  // FD02 tables without RLS (Supabase-exposed SQL only), and RLS left disabled
  const exposed = (f) => /(^|\/)supabase\//.test(f.rel) || /auth\.uid\(\)|auth\.users/.test(f.text);
  if (isSupabase) for (const [k, tb] of tables) {
    if (tb.dropped || tb.rls || !k.startsWith("public.")) continue;
    if (tb.disabledAt) push(out, tb.disabledAt.f, tb.disabledAt.idx, "FD02", "high", `Row-level security disabled on "${bare(k)}"`, "Keep RLS on for every table reachable from the client.");
    else if (exposed(tb.f)) push(out, tb.f, tb.idx, "FD02", "high", `Table "${bare(k)}" has no row-level security`, "ALTER TABLE … ENABLE ROW LEVEL SECURITY and add policies on auth.uid().");
  }
  // policies that are live at the end of the migrations
  if (isSupabase) for (const p of policies.values()) {
    const b = p.body, cmd = (b.match(/\bfor\s+(all|select|insert|update|delete)\b/i)?.[1] || "all").toLowerCase();
    const roles = b.match(/\bto\s+([\w\s,"]+?)(?=\s+using\b|\s+with\b|\s*$)/i)?.[1] || "public";
    if (/^\s*"?service_role"?\s*$/i.test(roles)) continue;
    const ui = b.search(/\busing\s*\(/i), ci = b.search(/\bwith\s+check\s*\(/i);
    const using = ui >= 0 ? argsAfter(b, b.indexOf("(", ui)) : "", check = ci >= 0 ? argsAfter(b, b.indexOf("(", ci)) : "";
    const expr = (using + " " + check).toLowerCase(), tb = tables.get(p.table), name = bare(p.table);
    if (/^\(\s*true\s*\)$/i.test(using.trim()) || /^\(\s*true\s*\)$/i.test(check.trim())) {
      if (cmd === "select") {
        const cols = SENSITIVE_TABLE.test(name) && tb ? [...tb.cols].filter((c) => SENSITIVE_COL.test(c)) : [], sens = cols.length > 0;
        push(out, p.f, p.idx, "FD02", sens ? "high" : "low", sens ? `Anyone can read every row of "${name}", including ${cols.slice(0, 3).join(", ")}` : `Public read policy on "${name}" (fine for catalogs and public content)`, "Key the policy on auth.uid() unless every row is meant to be public; expose public columns through a view.");
      } else if (cmd === "insert") push(out, p.f, p.idx, "FD02", OPEN_INSERT.test(name) ? "low" : "medium", `Anyone can insert into "${name}"`, "Confirm open inserts are intended (forms, tracking); otherwise check auth.uid() in WITH CHECK and rate limit.");
      else push(out, p.f, p.idx, "FD02", "high", `Policy lets anyone ${cmd === "all" ? "read and write" : cmd} every row of "${name}"`, "Key the policy on auth.uid() (and a role check for admin-only writes).");
      continue;
    }
    // FD10/FD32: users can write privileged columns of their own row
    if (!["update", "all", "insert"].includes(cmd) || !tb || protectedT.has(p.table) || !/auth\.uid\(\)/.test(expr)) continue;
    const payish = /pay|stripe|subscription|commission|affiliate|order|invoice/.test(name + " " + [...tb.cols].join(" "));
    const priv = [...tb.cols].filter((c) => (PRIV_COL.test(c) && !(/role/.test(c) && /message|chat|conversation|turn/.test(name))) || (c === "status" && payish))
      .filter((c) => !expr.includes(c) && (cmd !== "insert" || !/^(status|reported_count)$/.test(c))); // chat message roles are not privileges
    if (!priv.length || /has_role|is_admin|admin|role\s*\)?\s*=|jwt\(\)|current_setting|old\./.test(expr.replace(/(auth\.role\(\)|current_setting\(\s*'role'\s*\))\s*=\s*'(authenticated|service_role)'/g, ""))) continue;
    const norm = (x) => x.replace(/\(\s*select\s+auth\.uid\(\)\s*\)/g, "UID").replace(/auth\.uid\(\)/g, "UID").replace(/auth\.role\(\)|current_setting\(\s*'role'\s*\)/g, "AROLE").replace(/[()]/g, " ").replace(/\s+/g, " ").trim();
    const simple = [using, check].filter((x) => x.trim()).every((x) => norm(x).split(/ (?:and|or) /).every((a) => /^(UID = [\w."]+|[\w."]+ = UID|AROLE = '\w+'|UID is not null)$/.test(a)));
    const sev = cmd === "insert" || !simple ? "medium" : "high";
    push(out, p.f, p.idx, cmd === "insert" ? "FD10" : "FD32", sev, `Users can ${cmd === "insert" ? "insert" : "update"} their own "${name}" row including ${priv.slice(0, 4).join(", ")}`, "Restrict writable columns (GRANT UPDATE (cols) / a BEFORE trigger) or move privileged fields to an admin-only table.");
  }
  // FD21 foreign keys without an index (leading column of any index, unique or primary key counts)
  const seen = new Set();
  for (const [k, tb] of tables) {
    if (!tb.block) continue;
    const block = tb.block;
    const fks = [];
    for (const d of defs(block)) {
      const lead = d.match(/^(?:constraint\s+"?\w+"?\s+)?(?:unique|primary\s+key)\s*\(\s*"?(\w+)"?/i); // composite: leading column only
      if (lead) { covered.add(k + "." + lead[1].toLowerCase()); continue; }
      const fk = d.match(/^(?:constraint\s+"?\w+"?\s+)?foreign\s+key\s*\(\s*"?(\w+)"?/i);
      if (fk) { fks.push(fk[1]); continue; }
      if (TABLE_CONSTRAINT.test(d)) continue;
      const col = d.match(/^"?(\w+)"?\s/)?.[1];
      if (!col) continue;
      if (/\b(primary\s+key|unique)\b/i.test(d)) covered.add(k + "." + col.toLowerCase());
      if (/\breferences\b/i.test(d)) fks.push(col);
    }
    for (const col of fks) {
      const key = k + "." + col.toLowerCase();
      if (covered.has(key) || seen.has(key)) continue;
      seen.add(key);
      push(out, tb.f, tb.idx, "FD21", "medium", `Foreign key ${tb.name || bare(k)}.${col} has no index`, `CREATE INDEX ON ${tb.name || bare(k)} (${col}); Postgres doesn't create it automatically.`);
    }
  }
}

// FD35: Supabase edge functions with the service-role key and no caller check
function edgeFunctionChecks(files, out, byRel) {
  const cfg = files.find((f) => /(^|\/)supabase\/config\.toml$/.test(f.rel));
  const fns = new Map();
  for (const f of files) { const m = f.rel.match(/^(.*?(?:^|\/)supabase\/functions\/)([^/_.][^/]*)\/.+\.(m?[jt]s)$/); if (m && !f.isTest) fns.set(m[2], [...(fns.get(m[2]) || []), f]); }
  const CALLER = new RegExp(`auth\\.getUser\\(|auth\\.getClaims\\(|jwtVerify\\(|jwt\\.verify\\(|\\bverify(Jwt|Token|Auth)\\w*\\(|require(User|Auth)\\w*\\(|[!=]==?\\s*[\\w.]*(secret|serviceRole|service_role)\\w*\\b|\\b\\w*secret\\w*\\s*[!=]==?|checkout\\.sessions\\.retrieve\\(|paymentIntents\\.retrieve\\(|${VERIFIER.source}`, "i");
  for (const [name, fs] of fns) {
    let text = fs.map((f) => f.text).join("\n");
    for (const f of fs) for (const imp of f.text.matchAll(/from\s+["'](\.{1,2}\/[^"']+)["']/g)) { const g = byRel.get(posix.join(posix.dirname(f.rel), imp[1])); if (g) text += "\n" + g.text; }
    if (!/SERVICE_ROLE|service_role/.test(text) || CALLER.test(text)) continue;
    const sec = cfg && cfg.text.match(new RegExp(`^\\[functions\\.${name.replace(/[-.]/g, "\\$&")}\\][^\\[]*?verify_jwt\\s*=\\s*false`, "m"));
    const publicByDesign = /sign-?up|register|password|reset|forgot|contact|health|oauth|callback|deauthori[sz]e|data-deletion|unsubscribe|webhook/i.test(name);
    const main = fs.find((f) => /index\.[jt]s$/.test(f.rel)) || fs[0];
    if (sec) push(out, cfg, sec.index + sec[0].lastIndexOf("verify_jwt"), "FD35", publicByDesign ? "low" : "high", `Edge function "${name}" uses the service-role key with verify_jwt = false and no caller check`, "Check the caller inside the function (auth.getUser(token)) and authorize the action; only provider webhooks skip JWT, and they verify signatures.");
    else push(out, main, main.text.search(/SERVICE_ROLE|service_role/), "FD35", publicByDesign ? "low" : "medium", `Edge function "${name}" uses the service-role key and never checks who is calling`, "verify_jwt accepts the public anon key: call auth.getUser(token) and authorize the action before using the service role.");
  }
}

function envSeverity(f) { // tracked .env: high only if something in it looks like a live secret
  const m = f.text.match(new RegExp(STRONG.source, "g")) || [];
  if (m.some((v) => !fakeSecret(v))) return "high";
  for (const l of f.lines) {
    const kv = l.match(/^\s*(?:export\s+)?([A-Za-z_][\w.]*)\s*=\s*(.*)$/);
    if (!kv || !/SECRET|PASSWORD|PASSWD|TOKEN|PRIVATE|API_?KEY|SERVICE_ROLE|ACCESS_KEY|CREDENTIAL|_DSN|DATABASE_URL|DB_URL|MONGO\w*URI/i.test(kv[1])) continue;
    if (PUBLIC_PREFIX.test(kv[1]) && !clientSecretName(kv[1])) continue;
    const v = kv[2].replace(/\s+#.*$/, "").trim().replace(/^["']|["']$/g, "");
    if (!v || /^(changethis|changeme|change_me|todo|null|none|true|false|secret|password|xxx+|\*+)$/i.test(v) || /your[_-]|example|changeme|changethis|placeholder|dummy|<[^>]*>|\$\{|xxxx|replace_?me/i.test(v)) continue;
    if (/^\w+:\/\/[^@]*@?(localhost|127\.0\.0\.1|0\.0\.0\.0|db|postgres|mysql|mongo|redis|host\.docker\.internal)[:/]/i.test(v) || /^pk_(test|live)_/.test(v)) continue;
    return "high";
  }
  return "low";
}

function repoChecks(root, files, out) {
  const nonTest = files.filter((f) => !f.isTest);
  const codeFiles = nonTest.filter((f) => JS.test(f.rel) || PY.test(f.rel));
  const deps = files.filter((f) => /(^|\/)package\.json$|requirements[\w.-]*\.txt$|pyproject\.toml$/.test(f.rel)).map((f) => f.text).join("\n");
  const isSupabase = existsSync(join(root, "supabase")) || /@supabase\//.test(deps) || files.some((f) => /supabase/i.test(f.rel) && SQL.test(f.rel));
  sqlRepoChecks(files, out, isSupabase);
  edgeFunctionChecks(files, out, files.byRel);

  // FD02 Firebase rules
  for (const f of files.filter((f) => /\.rules$/.test(f.rel) || /database\.rules\.json$/.test(f.rel))) {
    for (const m of f.text.matchAll(/allow\s+(read|write)(\s*,\s*(read|write))?\s*(:\s*if\s+true\s*)?;|"\.(read|write)"\s*:\s*true/g))
      push(out, f, m.index, "FD02", "high", "Firebase rules open to everyone", "Require request.auth and match the document owner.");
    for (const m of f.text.matchAll(/request\.time\s*<\s*timestamp\.date\(/g))
      push(out, f, m.index, "FD02", "medium", "Review time-limited Firebase rule", "Test-mode rules expire into lock-out or stay open until then; require request.auth and match the owner.");
  }

  // FD03 tracked .env files (content-aware: placeholders and public keys are low)
  let tracked = null;
  try { tracked = new Set(execFileSync("git", ["ls-files", "-z", "--", "*.env", "*.env.*", ".env*"], { cwd: root, stdio: ["ignore", "pipe", "ignore"] }).toString().split("\0")); } catch {}
  const envFiles = files.filter((f) => ENV.test(f.rel) && !ENV_TEMPLATE.test(f.rel));
  if (tracked) { for (const f of envFiles) if (tracked.has(f.rel)) { const s = envSeverity(f); push(out, f, null, "FD03", s, s === "high" ? ".env file with secrets is committed to git" : ".env file committed (only placeholders or public values found)", "git rm --cached it, add .env* to .gitignore, and rotate every secret it held."); } }
  else if (envFiles.length && !/(^|\n)\s*\*?\.env(\*|\s|$)/.test(files.find((f) => f.rel === ".gitignore")?.text || "")) { const s = envSeverity(envFiles[0]); push(out, envFiles[0], null, "FD03", s === "high" ? "medium" : "low", ".env file not covered by .gitignore", "Add .env* (except .env.example) to .gitignore before the first commit."); }

  // FD07 / FD08 rate limiting
  const hasLimiter = LIMITER.test(deps) || codeFiles.some((f) => LIMITER.test(f.text));
  const llm = codeFiles.find((f) => llmCalls(f).length);
  const metered = codeFiles.some((f) => /\b(quota|cuota_|credits?_(left|remaining|balance)|deduct_?credits|creditos|saldo|usage_limit|daily_limit)\b/i.test(f.text));
  if (llm && !hasLimiter) push(out, llm, llmCalls(llm)[0].index, "FD08", metered ? "medium" : "high",
    metered ? "Paid AI calls: no rate limiter found (credits/quota code exists — verify it gates every call)" : "The app calls paid AI APIs and no rate limiting was found anywhere",
    "Require auth, add per-user rate limits and daily quotas, and set a spending cap at the provider.");
  const ownPasswords = /bcrypt|argon2|passlib|scrypt|pbkdf2/i.test(deps);
  const hostedAuth = /@supabase\/|@clerk\/|auth0|firebase|@kinde|workos|stytch/i.test(deps) && !ownPasswords;
  const AUTH_DEF = /\.(post|route|get)\(\s*["'`][^"'`]*\/(login|signin|sign-in|signup|sign-up|register|forgot-password|reset-password|password-recovery|access-token|otp)\b|export\s+(async\s+)?(function|const)\s+(signIn|signUp|login|register|resetPassword)\b|@\w+\.(post|route)\(\s*["'][^"']*(login|signin|signup|register|reset|recover|access-token)/i;
  const authRoute = codeFiles.find((f) => AUTH_DEF.test(f.text)) || codeFiles.find((f) => /["'`\/](login|signin|sign-in|signup|sign-up|register|forgot-password|reset-password|verify-otp|otp)["'`\/]/i.test(f.text) && isServer(f));
  if (authRoute && !hasLimiter && !hostedAuth) push(out, authRoute, null, "FD07", "medium", "Auth endpoints with no rate limiting found in the project", "Limit login/signup/reset/OTP per IP and per account.");

  // FD13 lockfiles and pins
  for (const f of files.filter((f) => /(^|\/)package\.json$/.test(f.rel))) {
    const d = dirname(join(root, f.rel));
    const has = (dir) => ["package-lock.json", "yarn.lock", "pnpm-lock.yaml", "bun.lockb", "bun.lock", "npm-shrinkwrap.json"].some((l) => existsSync(join(dir, l)));
    if (!has(d) && !has(root) && /"(dependencies|devDependencies)"/.test(f.text)) push(out, f, null, "FD13", "medium", "No lockfile next to package.json", "Commit the lockfile so every install gets the exact versions you reviewed.");
  }
  for (const f of files.filter((f) => /requirements[\w.-]*\.txt$/.test(f.rel))) {
    const loose = f.lines.filter((l) => l.trim() && !/^\s*(#|-)/.test(l) && !/==|@/.test(l));
    if (loose.length) push(out, f, null, "FD13", "low", `${loose.length} unpinned requirement(s)`, "Pin versions (==) or use a lockfile (uv.lock, poetry.lock).");
  }

  // FD18 SQLite
  const sqlite = codeFiles.concat(nonTest.filter((f) => PRISMA.test(f.rel))).find((f) => /better-sqlite3|from ["']bun:sqlite["']|require\(["']sqlite3["']\)|provider\s*=\s*"sqlite"|django\.db\.backends\.sqlite3|sqlite:\/\/|sqlite3\.connect\(/.test(f.text));
  if (sqlite) push(out, sqlite, null, "FD18", "low", "SQLite in use", "Fine on rung 1 with one instance and WAL; record the trigger to move (second instance, serverless, lock errors).");

  // FD25 multiple Prisma clients
  const prismaFiles = codeFiles.filter((f) => /new\s+PrismaClient\s*\(/.test(f.text));
  if (prismaFiles.length > 1) push(out, prismaFiles[1], null, "FD25", "medium", `PrismaClient created in ${prismaFiles.length} files`, "Export one shared client; each instance opens its own connection pool.");

  // FD30 architecture record
  if (!archFile(root)) out.push({ id: "FD30", severity: "low", file: ".", line: null, title: "No ARCHITECTURE.md", fix: "Record one-way decisions and rules so the next session doesn't undo them (templates/ARCHITECTURE.md)." });
}
function archFile(root) { for (const p of ARCH_FILES) { try { if (statSync(join(root, p)).isFile()) return join(root, p); } catch {} } return null; }

// "strict" for `futuredeck-ignore FDnn: reason`, "bare" for the old catch-all form, null if not silenced
function ignored(f, line, id) {
  for (const l of [f.lines[line - 1], f.lines[line - 2]]) {
    const m = l && l.match(/(?:\/\/|#|--|\/\*|<!--|\{#)\s*futuredeck-ignore\b([^\n]*)/);
    if (!m) continue;
    const ids = m[1].match(/FD\d\d/g);
    if (!ids) return "bare";
    if (ids.includes(id)) return /^\s*FD\d\d(\s*,\s*FD\d\d)*\s*:\s*\S/.test(m[1]) ? "strict" : "bare";
  }
  return null;
}

// ---------- online dependency check (FD13) ----------
async function onlineDeps(files, out) {
  const now = Date.now(), NEW = 60 * 864e5;
  const jobs = [];
  for (const f of files.filter((f) => /(^|\/)package\.json$/.test(f.rel))) {
    let pkg; try { pkg = JSON.parse(f.text); } catch { continue; }
    if (!pkg || typeof pkg !== "object") continue;
    for (const [name, ver] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies }))
      if (!/^(workspace:|file:|link:|git|https?:|npm:|portal:)/.test(String(ver))) jobs.push({ f, name, eco: "npm" });
  }
  for (const f of files.filter((f) => /requirements[\w.-]*\.txt$/.test(f.rel)))
    for (const l of f.lines) { const m = l.match(/^\s*([A-Za-z0-9][A-Za-z0-9._-]*)/); if (m && !/^\s*(#|-)/.test(l)) jobs.push({ f, name: m[1], eco: "pypi" }); }
  const seen = new Set(), uniq = jobs.filter((j) => !seen.has(j.eco + j.name) && seen.add(j.eco + j.name));
  let unknown = 0;
  async function check(j) {
    const url = j.eco === "npm" ? `https://registry.npmjs.org/${j.name.replace("/", "%2f")}` : `https://pypi.org/pypi/${j.name}/json`;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(10000), headers: { accept: "application/json" } });
      if (r.status === 404) return push(out, j.f, null, "FD13", "high", `Package "${j.name}" does not exist on ${j.eco}`, "Possibly hallucinated (or private): remove it, or an attacker may register the name (slopsquatting).");
      if (!r.ok) { unknown++; return; }
      const d = await r.json();
      const created = j.eco === "npm" ? d.time?.created : Object.values(d.releases || {}).flat().map((x) => x.upload_time_iso_8601).filter(Boolean).sort()[0];
      if (created && now - Date.parse(created) < NEW) push(out, j.f, null, "FD13", "medium", `Package "${j.name}" was first published ${created.slice(0, 10)}`, "Brand-new packages deserve a look at the author and source before trusting them.");
    } catch { unknown++; }
  }
  for (let i = 0; i < uniq.length; i += 8) await Promise.all(uniq.slice(i, i + 8).map(check));
  return { checked: uniq.length - unknown, unknown };
}

// ---------- main scan ----------
export async function scan(root, opts = {}) {
  const { files, skipped } = walk(root, opts.exclude || []);
  files.byRel = new Map(files.map((f) => [f.rel, f]));
  const out = [];
  const repo = { files, byRel: files.byRel, idempotent: files.some((f) => !f.isTest && /(event|evento|evt)_?id\b[^\n]*(unique|select|exists|on conflict)|(unique|select)[^\n]*(event|evento|evt)_?id\b|idempoten/i.test(f.text)) };
  for (const f of files) {
    f.repo = repo;
    for (const r of LINE_RULES) {
      if ((f.isTest && !r.inTests) || !r.files(f) || (r.when && !r.when(f))) continue;
      for (let i = 0; i < f.lines.length; i++) {
        const l = f.lines[i];
        if (l.length > 2000 || (r.code && isComment(l))) continue;
        const m = (r.noStrings ? stripStrings(l) : l).match(r.re);
        if (!m) continue;
        let sev = typeof r.sev === "function" ? r.sev(f) : r.sev;
        if (r.test) { const v = r.test(f, i, m, l); if (v === false) continue; if (v) sev = v; }
        if (r.ddl && (f.lines.slice(i, i + 4).some((x) => /\b(PRAGMA|ALTER|CREATE|DROP|COPY|TRUNCATE|ATTACH)\b/i.test(x)) || constantsOnly(l, f)
          || f.lines.slice(Math.max(0, i - 12), i + 1).some((x) => /\bquote\(|identifier_preparer|sql\.Identifier|quote_ident/.test(x)))) sev = "low"; // identifiers/fragments can't be bound; usually internal
        if (r.id !== "FD03" && OFFLINE.test(f.rel)) sev = sev === "high" && !r.ddl ? "medium" : "low";
        out.push({ id: r.id, severity: sev, file: f.rel, line: i + 1, title: r.title, fix: r.fix });
      }
    }
    fileChecks(f, out, repo);
  }
  repoChecks(root, files, out);
  let deps = { checked: 0, unknown: 0 };
  if (opts.online) deps = await onlineDeps(files, out);
  const seen = new Set(), suppressed = { strict: 0, bare: 0 };
  const kept = out.filter((x) => {
    const key = `${x.id}|${x.file}|${x.line}|${x.title}`;
    if (seen.has(key)) return false; seen.add(key);
    const how = x.line && files.byRel.get(x.file) ? ignored(files.byRel.get(x.file), x.line, x.id) : null;
    if (how) suppressed[how]++;
    return !how;
  });
  const groups = new Map(); // show 3 per rule and file, count the rest (Map.groupBy needs Node 21)
  for (const x of kept) { const k = `${x.id}|${x.severity}|${x.title}|${x.file}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
  const findings = [...groups.values()].flatMap((g) => {
    if (g.length > 3) g[2] = { ...g[2], title: `${g[2].title} (+${g.length - 3} more in this file)` };
    return g.slice(0, 3);
  }).sort((a, b) => LEVEL[b.severity] - LEVEL[a.severity] || a.id.localeCompare(b.id) || a.file.localeCompare(b.file) || (a.line || 0) - (b.line || 0));
  if (opts.showSnippets) for (const x of findings) { // never echo values for secret or env findings
    const f = files.byRel.get(x.file);
    if (f && x.line && x.id !== "FD03" && !ENV.test(x.file)) x.snippet = f.lines[x.line - 1].trim().slice(0, 160);
  }
  const notRead = skipped.size + skipped.minified + skipped.unreadable;
  return { root, filesScanned: files.length, skipped, incomplete: notRead > 0 || deps.unknown > 0, depsChecked: deps.checked, depsUnknown: deps.unknown, suppressed, findings };
}

export function badge(root, res) {
  let rung = null;
  try { const a = archFile(root); rung = a && readFileSync(a, "utf8").match(/Current rung\**\s*:?\**\s*([0-5])\b/i)?.[1]; } catch {}
  const high = res.findings.filter((f) => f.severity === "high").length;
  const msg = `${rung ? `rung ${rung}` : "rung unknown"} · ${high} high`;
  const color = high ? "red" : rung && !res.incomplete ? "brightgreen" : "lightgrey";
  return `[![futuredeck](https://img.shields.io/badge/futuredeck-${encodeURIComponent(msg).replace(/-/g, "--")}-${color})](${REPO_URL})`;
}

function report(res, min) {
  const shown = res.findings.filter((f) => LEVEL[f.severity] >= LEVEL[min]);
  const n = (s) => res.findings.filter((f) => f.severity === s).length;
  const sk = res.skipped, notRead = sk.size + sk.minified + sk.unreadable;
  const lines = [`futuredeck scan — ${res.root} (${res.filesScanned} files${res.depsChecked ? `, ${res.depsChecked} dependencies checked online` : ""})`,
    `HIGH ${n("high")} · MEDIUM ${n("medium")} · LOW ${n("low")}   — leads to verify, not verdicts; details in references/traps.md`];
  if (res.incomplete) lines.push(`INCOMPLETE: ${[notRead ? `${notRead} files not read (${sk.size} too large, ${sk.minified} minified, ${sk.unreadable} unreadable)` : "", res.depsUnknown ? `${res.depsUnknown} dependencies could not be checked online` : ""].filter(Boolean).join("; ")}`);
  if (res.suppressed.bare) lines.push(`${res.suppressed.bare} finding(s) silenced by a futuredeck-ignore without rule ID and reason — use "futuredeck-ignore FDnn: reason"`);
  lines.push("");
  for (const sev of ["high", "medium", "low"]) {
    const g = shown.filter((f) => f.severity === sev);
    if (!g.length) continue;
    lines.push(sev.toUpperCase());
    for (const f of g) {
      lines.push(`  ${f.id}  ${f.file}${f.line ? ":" + f.line : ""}  ${f.title}`);
      if (f.snippet) lines.push(`        ${f.snippet}`);
      lines.push(`        fix: ${f.fix}`);
    }
    lines.push("");
  }
  if (!res.findings.length) lines.push("No findings. The scanner can't see authorization logic (FD01) or slow work in requests (FD22): review those by hand.");
  return lines.join("\n");
}

async function main(argv) {
  let a;
  try {
    a = parseArgs({ args: argv.slice(2), allowPositionals: true, strict: true, options: {
      json: { type: "boolean" }, online: { type: "boolean" }, badge: { type: "boolean" }, "show-snippets": { type: "boolean" }, help: { type: "boolean", short: "h" },
      "fail-on": { type: "string", default: "high" }, min: { type: "string", default: "low" }, exclude: { type: "string", default: "" } } });
  } catch (e) { console.error(`${e.message}\n\n${HELP}`); return 2; }
  const v = a.values;
  if (v.help) { console.log(HELP); return 0; }
  if (a.positionals.length > 1) { console.error(`One path only; got: ${a.positionals.join(", ")}`); return 2; }
  const root = a.positionals[0] || ".";
  if (!existsSync(root) || !statSync(root).isDirectory()) { console.error(`Not a directory: ${root}`); return 2; }
  if (!Object.hasOwn(LEVEL, v["fail-on"]) && v["fail-on"] !== "none") { console.error("--fail-on must be high, medium, low or none"); return 2; }
  if (!Object.hasOwn(LEVEL, v.min)) { console.error("--min must be high, medium or low"); return 2; }
  const res = await scan(root, { online: v.online, showSnippets: v["show-snippets"], exclude: v.exclude.split(",").filter(Boolean) });
  const counts = Object.fromEntries(["high", "medium", "low"].map((s) => [s, res.findings.filter((f) => f.severity === s).length]));
  if (v.badge) console.log(badge(root, res));
  else if (v.json) console.log(JSON.stringify({ ...res, counts, findings: res.findings.filter((f) => LEVEL[f.severity] >= LEVEL[v.min]) }, null, 2));
  else console.log(report(res, v.min));
  return v["fail-on"] !== "none" && res.findings.some((f) => LEVEL[f.severity] >= LEVEL[v["fail-on"]]) ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main(process.argv).then((c) => { process.exitCode = c; }, (e) => { console.error(e?.stack || e); process.exitCode = 2; });
