/**
 * intermediateCaTrust.mjs — lets the Node dev proxy validate upstream hosts
 * that send an incomplete TLS chain (leaf only, intermediate missing).
 *
 * Browsers and curl repair such chains through the certificate's AIA
 * "CA Issuers" URL; Node's fetch does not, so the proxy answered 502
 * (UNABLE_TO_VERIFY_LEAF_SIGNATURE) for hosts that play fine in a browser.
 * The fix is to add the missing PUBLIC intermediate certificates (committed
 * under config/ca/) to Node's default trust list. Verification stays on:
 * an intermediate only vouches for certificates it issued, and it chains to
 * a root the system already trusts, so no host gains trust it would not
 * already have with a complete chain (expired/self-signed hosts still fail).
 * Under Bun the default list does not reach global fetch(), so CCTV upstream
 * fetches also pass `intermediateFetchTlsOptions()` (see cctvUpstreamFetch.mjs).
 *
 * Server-only (imported by cctvProxy.mjs), never bundled for the browser.
 */

import fs from 'node:fs';
import path from 'node:path';
import tls from 'node:tls';

/** Directory (relative to the repo root) holding the bundled intermediates. */
export const INTERMEDIATE_CA_DIR = path.join('config', 'ca');

const PEM_CERT_RE = /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g;

/**
 * Extract every PEM certificate block from a file's text. Private keys or any
 * other PEM type are ignored, so a stray key file can never become a trust anchor.
 * @param {string} text
 * @returns {string[]}
 */
export function extractPemCertificates(text) {
  return String(text || '').match(PEM_CERT_RE) || [];
}

/** Whitespace-free PEM body, so comparison ignores line endings / wrapping. */
const pemBody = (pem) => String(pem).replace(/-----[A-Z ]+-----|\s+/g, '');

/**
 * Read every `*.crt` / `*.pem` certificate in `dir`.
 * @param {string} dir
 * @returns {string[]} PEM certificate blocks (empty when the dir is missing).
 */
export function readIntermediateCertificates(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((name) => /\.(crt|pem)$/i.test(name))
    .sort()
    .flatMap((name) => extractPemCertificates(fs.readFileSync(path.join(dir, name), 'utf8')));
}

/** Concatenate PEM lists, keeping the first copy of each certificate. */
const uniquePems = (pems) => {
  const seen = new Set();
  return pems.filter((pem) => {
    const body = pemBody(pem);
    if (seen.has(body)) return false;
    seen.add(body);
    return true;
  });
};

/**
 * One trust state: the installer plus the per-request fetch options it leaves
 * behind. The module exports a shared instance; tests make their own.
 *
 * Why two mechanisms (W0 spike, Bun 1.4.4): `tls.setDefaultCACertificates`
 * reaches Node's global `fetch()` and `node:https` on both runtimes, but NOT
 * Bun's global `fetch()`. Bun honours a per-request `fetch(url, {tls: {ca}})`,
 * and that `ca` REPLACES the store, so it must carry the defaults too. Node
 * ignores the `tls` fetch option, so passing it is safe everywhere.
 *
 * @returns {{install: typeof installIntermediateCaTrust, fetchTlsOptions: typeof intermediateFetchTlsOptions}}
 */
export function createIntermediateCaTrust() {
  /** @type {{ca: string[]} | undefined} */
  let fetchTls;

  /**
   * Add the intermediates to the default CA list and compute the fetch options. Idempotent.
   * @param {{dir?: string, certificates?: string[], tlsModule?: typeof tls, warn?: (...args: unknown[]) => void}} [options]
   *   `certificates` (PEM texts, e.g. embedded in the binary) replaces reading `dir`.
   * @returns {number} Number of certificates added to the default list (0 when none/unsupported).
   */
  function install({
    dir = path.resolve(process.cwd(), INTERMEDIATE_CA_DIR),
    certificates,
    tlsModule = tls,
    warn = console.warn,
  } = {}) {
    const certs = Array.isArray(certificates)
      ? certificates.flatMap(extractPemCertificates)
      : readIntermediateCertificates(dir);
    if (certs.length === 0) return 0;
    if (typeof tlsModule.setDefaultCACertificates !== 'function') {
      warn('[CCTV] this Node version cannot extend the default CA list; hosts with an incomplete TLS chain will fail');
      return 0;
    }
    const current = tlsModule.getCACertificates('default');
    const known = new Set(current.map(pemBody));
    const missing = certs.filter((cert) => !known.has(pemBody(cert)));
    if (missing.length > 0) tlsModule.setDefaultCACertificates([...current, ...missing]);
    // Computed once per install (not per request): defaults first, then every intermediate.
    fetchTls = { ca: uniquePems([...tlsModule.getCACertificates('default'), ...(fetchTls?.ca ?? []), ...certs]) };
    return missing.length;
  }

  /**
   * `fetch()` TLS options that trust the installed intermediates in Bun:
   * `{ca: [...defaults, ...intermediates]}`, or undefined before any install.
   * @returns {{ca: string[]} | undefined}
   */
  const fetchTlsOptions = () => fetchTls;

  return { install, fetchTlsOptions };
}

const sharedTrust = createIntermediateCaTrust();

/**
 * Add the bundled intermediates to the process-wide default CA list (and remember
 * them for `intermediateFetchTlsOptions`). Idempotent.
 */
export const installIntermediateCaTrust = sharedTrust.install;

/** Per-request `fetch()` TLS options for the installed intermediates, or undefined. */
export const intermediateFetchTlsOptions = sharedTrust.fetchTlsOptions;
