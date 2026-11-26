// Real TLS check of the intermediate CA trust, under BOTH `node --test` and `bun test`.
//
// openssl makes a throwaway root → intermediate → leaf chain at test time; a node:https
// server presents ONLY the leaf (the incomplete chain some CCTV hosts send). The root is
// added to the process default list to play the part of a system root.
//
// What each runtime does (W0 spike, Bun 1.4.4; plan/bun-binary-design.md):
//  - Bun: `tls.setDefaultCACertificates` does NOT reach global fetch(). Only the per-request
//    `fetch(url, {tls: {ca}})` works, and that `ca` replaces the store, so it carries the
//    defaults too — exactly what `intermediateFetchTlsOptions()` returns.
//  - Node: fetch() ignores the `tls` option; the global setter (installIntermediateCaTrust)
//    is what makes the chain verify.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import { createIntermediateCaTrust } from './intermediateCaTrust.mjs';
import { createCctvUpstreamFetch } from '../data/cctvUpstreamFetch.mjs';

const IS_BUN = typeof globalThis.Bun !== 'undefined';
const HAS_OPENSSL = spawnSync('openssl', ['version'], { encoding: 'utf8' }).status === 0;
const SKIP = HAS_OPENSSL ? false : 'openssl is not installed, so the test certificate chain cannot be generated';

/** Run openssl in `dir`; throw with its stderr on failure. */
function openssl(dir, args) {
  const result = spawnSync('openssl', args, { cwd: dir, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`openssl ${args[0]} failed: ${result.stderr || result.error?.message}`);
}

/** Root → intermediate → leaf (SAN cam.example.test + 127.0.0.1), short-lived EC keys. */
function makeChain(dir) {
  const ec = ['-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes'];
  fs.writeFileSync(path.join(dir, 'ca.ext'), 'basicConstraints=critical,CA:TRUE,pathlen:0\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\n');
  fs.writeFileSync(path.join(dir, 'leaf.ext'), 'basicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\nsubjectAltName=DNS:cam.example.test,IP:127.0.0.1\nauthorityKeyIdentifier=keyid\n');
  openssl(dir, ['req', '-x509', ...ec, '-keyout', 'root.key', '-out', 'root.crt', '-days', '2', '-subj', '/CN=GEV Test Root',
    '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign']);
  openssl(dir, ['req', '-new', ...ec, '-keyout', 'int.key', '-out', 'int.csr', '-subj', '/CN=GEV Test Intermediate']);
  openssl(dir, ['x509', '-req', '-in', 'int.csr', '-CA', 'root.crt', '-CAkey', 'root.key', '-set_serial', '2', '-days', '2', '-extfile', 'ca.ext', '-out', 'int.crt']);
  openssl(dir, ['req', '-new', ...ec, '-keyout', 'leaf.key', '-out', 'leaf.csr', '-subj', '/CN=cam.example.test']);
  openssl(dir, ['x509', '-req', '-in', 'leaf.csr', '-CA', 'int.crt', '-CAkey', 'int.key', '-set_serial', '3', '-days', '2', '-extfile', 'leaf.ext', '-out', 'leaf.crt']);
  const read = (name) => fs.readFileSync(path.join(dir, name), 'utf8');
  return { root: read('root.crt'), intermediate: read('int.crt'), leafKey: read('leaf.key'), leafCert: read('leaf.crt') };
}

/** HTTPS server that sends only the leaf certificate (no intermediate in the handshake). */
async function leafOnlyServer({ leafKey, leafCert }) {
  const server = https.createServer({ key: leafKey, cert: leafCert }, (_req, res) => {
    res.writeHead(200, { 'content-type': 'image/jpeg', connection: 'close' });
    res.end('frame');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `https://127.0.0.1:${server.address().port}/still.jpg`,
    close: () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); }),
  };
}

/** 'ok' when the fetch returned 200 with the body, otherwise 'failed' (TLS verification refused it). */
async function outcome(fetchPromise) {
  try {
    const res = await fetchPromise;
    return res.status === 200 && (await res.text()) === 'frame' ? 'ok' : `status ${res.status}`;
  } catch {
    return 'failed';
  }
}

test('a leaf-only host verifies through the installed intermediate (Bun: per-request tls, Node: global list)', { skip: SKIP }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gev-ca-tls-'));
  const originalDefaults = tls.getCACertificates('default');
  const chain = makeChain(dir);
  const server = await leafOnlyServer(chain);
  try {
    // The root stands in for a system root; the intermediate is what the host forgot to send.
    tls.setDefaultCACertificates([...originalDefaults, chain.root]);
    assert.equal(await outcome(fetch(server.url)), 'failed', 'incomplete chain: refused without the intermediate');

    const trust = createIntermediateCaTrust();
    assert.equal(trust.fetchTlsOptions(), undefined);
    assert.equal(trust.install({ certificates: [chain.intermediate] }), 1);
    const options = trust.fetchTlsOptions();
    assert.ok(options.ca.includes(chain.root) && options.ca.includes(chain.intermediate));
    const upstreamFetch = createCctvUpstreamFetch({ tlsOptions: trust.fetchTlsOptions });

    if (IS_BUN) {
      // Bun: the global setter never reaches fetch(), so plain fetch still fails …
      assert.equal(await outcome(fetch(server.url)), 'failed', 'Bun fetch ignores tls.setDefaultCACertificates');
      // … and the per-request options (defaults + intermediate) make it verify.
      assert.equal(await outcome(fetch(server.url, { tls: options })), 'ok');
      assert.equal(await outcome(upstreamFetch(server.url)), 'ok', 'cctvUpstreamFetch carries the trust');
    } else {
      // Node: the global setter is what works; the tls option is ignored (passing it is harmless).
      assert.equal(await outcome(fetch(server.url)), 'ok', 'Node fetch uses the extended default list');
      assert.equal(await outcome(upstreamFetch(server.url)), 'ok');
    }
  } finally {
    tls.setDefaultCACertificates(originalDefaults);
    await server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Node ignores the per-request tls option; Bun honours it (no global install at all)', { skip: SKIP }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gev-ca-tls-'));
  const chain = makeChain(dir);
  const server = await leafOnlyServer(chain);
  try {
    const perRequest = { tls: { ca: [...tls.getCACertificates('default'), chain.root, chain.intermediate] } };
    assert.equal(await outcome(fetch(server.url)), 'failed', 'an unknown root is refused on both runtimes');
    assert.equal(await outcome(fetch(server.url, perRequest)), IS_BUN ? 'ok' : 'failed');
  } finally {
    await server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
