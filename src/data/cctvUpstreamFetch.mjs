/**
 * cctvUpstreamFetch.mjs — the one fetch() every CCTV upstream request goes through
 * (frames, HLS playlists and segments, MJPEG/FLV media, portal-session bootstraps,
 * page tokens, on-demand viewer sessions).
 *
 * It adds `tls: intermediateFetchTlsOptions()` when intermediates are installed, so
 * hosts with an incomplete TLS chain verify under Bun, whose global fetch() ignores
 * `tls.setDefaultCACertificates`. Node ignores the `tls` option and keeps using the
 * process-wide default list, so Node behaviour is unchanged. Server-only.
 */
import { intermediateFetchTlsOptions } from '../server/intermediateCaTrust.mjs';

/**
 * Build a fetch() that carries the intermediate CA trust.
 * @param {object} [options]
 * @param {typeof fetch} [options.fetchImpl] Defaults to the global fetch, looked up per call.
 * @param {() => ({ca: string[]} | undefined)} [options.tlsOptions]
 * @returns {typeof fetch}
 */
export function createCctvUpstreamFetch({
  fetchImpl = (url, init) => globalThis.fetch(url, init),
  tlsOptions = intermediateFetchTlsOptions,
} = {}) {
  return (url, init = {}) => {
    const tls = tlsOptions();
    // A caller's own `tls` wins; nothing is added when no intermediate is installed.
    return fetchImpl(url, tls && !init.tls ? { ...init, tls } : init);
  };
}

/** Shared CCTV upstream fetch (global fetch + the shared intermediate trust). */
export const cctvUpstreamFetch = createCctvUpstreamFetch();
