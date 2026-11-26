// src/server/hostGuards.mjs
/**
 * Two guards the standalone (binary) server mounts first, standing in for what
 * Vite's dev server does from `vite.config.js` (`server.headers`,
 * `server.allowedHosts`).
 *
 * - `securityHeaders()` puts the anti-framing baseline on every response.
 * - `hostAllowlist()` refuses requests whose `Host` is not a local or
 *   configured name — the DNS-rebinding defence. A rebinding attack always
 *   presents a DNS name it controls, never an IP literal, which is why IP
 *   literals pass (as they do in Vite).
 *
 * @module server/hostGuards
 */

import net from 'node:net';

/** Headers set on every response (`vite.config.js` `server.headers`, plus nosniff). */
export const SECURITY_HEADERS = Object.freeze({
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
});

const WILDCARD_BIND_HOSTS = new Set(['0.0.0.0', '::']);
const BLOCKED_BODY = 'Blocked request: this host is not allowed.';

/**
 * Middleware that sets {@link SECURITY_HEADERS} before any later handler runs.
 *
 * Rule: this is a baseline, and a later handler wins. The headers are set with
 * `setHeader` on entry, so a handler that deliberately sets its own value
 * (`setHeader` or `writeHead(status, headers)`) replaces it — e.g. a CSP that
 * adds directives keeps whatever `frame-ancestors` that handler chose. Nothing
 * here rewrites a header after the handler has run.
 * @returns {(req: any, res: import('node:http').ServerResponse, next: Function) => void}
 */
export function securityHeaders() {
  return function securityHeadersMiddleware(_req, res, next) {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    next();
  };
}

/** Lower-cased hostname of a `Host` value, port dropped; brackets kept for IPv6. */
function hostnameOf(hostValue) {
  const trimmed = String(hostValue ?? '').trim().toLowerCase();
  if (trimmed[0] === '[') {
    const end = trimmed.indexOf(']');
    return end < 0 ? '' : trimmed.slice(0, end + 1);
  }
  const colon = trimmed.indexOf(':');
  return colon === -1 ? trimmed : trimmed.slice(0, colon);
}

/** Configured extra names: the bind host, `BETTER_AUTH_URL`'s host, `GEV_ALLOWED_HOSTS` (comma-separated). */
function configuredHosts(bindHost, env) {
  const names = [];
  // An IPv6 bind host is already covered by the IP-literal rule.
  if (bindHost) names.push(hostnameOf(bindHost));
  const authUrl = String(env.BETTER_AUTH_URL ?? '').trim();
  if (authUrl && URL.canParse(authUrl)) names.push(new URL(authUrl).hostname.toLowerCase());
  for (const entry of String(env.GEV_ALLOWED_HOSTS ?? '').split(',')) {
    const raw = entry.trim().toLowerCase();
    if (!raw) continue;
    names.push(raw[0] === '.' ? raw : hostnameOf(raw));
  }
  return names.filter(Boolean);
}

/** `name` matches `pattern`; a leading `.` means "this domain and every subdomain". */
function matchesPattern(name, pattern) {
  if (pattern[0] === '.') return name === pattern.slice(1) || name.endsWith(pattern);
  return name === pattern;
}

/**
 * Whether a request's `Host` header is acceptable.
 * Allowed: any `Host` when the server binds `0.0.0.0` / `::`; otherwise an IP
 * literal (v4, or bracketed v6 such as `[::1]`), `localhost` / `*.localhost`,
 * `local` / `*.local`, the bind host, the hostname of `env.BETTER_AUTH_URL`,
 * and each `env.GEV_ALLOWED_HOSTS` entry (`.example.com` = domain + subdomains).
 * A missing `Host` is refused. Ports are ignored; comparison is case-insensitive.
 * @param {string | undefined} hostHeader
 * @param {{ bindHost?: string, env?: Record<string, string | undefined> }} [options]
 * @returns {boolean}
 */
export function isAllowedHost(hostHeader, { bindHost = '', env = {} } = {}) {
  if (WILDCARD_BIND_HOSTS.has(String(bindHost).trim())) return true;
  const name = hostnameOf(hostHeader);
  if (!name) return false;
  if (name[0] === '[') return net.isIP(name.slice(1, -1)) === 6;
  if (net.isIP(name) === 4) return true;
  if (matchesPattern(name, '.localhost') || matchesPattern(name, '.local')) return true;
  return configuredHosts(String(bindHost).trim(), env).some((pattern) => matchesPattern(name, pattern));
}

/**
 * Middleware that answers 403 for a `Host` that {@link isAllowedHost} refuses.
 * The env is read per request, so a live `process.env` change applies at once.
 * The reply never echoes the refused host.
 * @param {{ host?: string, env?: Record<string, string | undefined> }} [options]
 *   `host` is the bind host (defaults to `env.HOST`, else `localhost` as in Vite).
 * @returns {(req: any, res: import('node:http').ServerResponse, next: Function) => void}
 */
export function hostAllowlist({ host, env = process.env } = {}) {
  return function hostAllowlistMiddleware(req, res, next) {
    const bindHost = host ?? (env.HOST || 'localhost');
    if (isAllowedHost(req.headers?.host, { bindHost, env })) { next(); return; }
    res.statusCode = 403;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(BLOCKED_BODY);
  };
}
