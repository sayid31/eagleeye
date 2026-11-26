import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import { X509Certificate } from 'node:crypto';
import {
  createIntermediateCaTrust,
  extractPemCertificates,
  installIntermediateCaTrust,
  intermediateFetchTlsOptions,
  readIntermediateCertificates,
  INTERMEDIATE_CA_DIR,
} from './intermediateCaTrust.mjs';

const BUNDLED_DIR = path.resolve(INTERMEDIATE_CA_DIR);

test('extractPemCertificates keeps certificates and drops private keys', () => {
  const text = [
    '-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----',
    '-----BEGIN PRIVATE KEY-----\nSECRET\n-----END PRIVATE KEY-----',
    '-----BEGIN CERTIFICATE-----\nBBBB\n-----END CERTIFICATE-----',
  ].join('\n');
  const certs = extractPemCertificates(text);
  assert.equal(certs.length, 2);
  assert.ok(certs.every((c) => !c.includes('SECRET')));
  assert.deepEqual(extractPemCertificates(''), []);
});

test('readIntermediateCertificates returns [] for a missing directory', () => {
  assert.deepEqual(readIntermediateCertificates(path.join(os.tmpdir(), 'gev-no-such-ca-dir')), []);
});

test('the bundled intermediates (Pasuruan DigiCert G2, Malang GeoTrust G1, Padang Panjang Sectigo R36) are unexpired CA certificates', () => {
  const parsed = readIntermediateCertificates(BUNDLED_DIR).map((pem) => new X509Certificate(pem));
  const subjects = parsed.map((x509) => x509.subject).join('\n');
  assert.match(subjects, /DigiCert Global G2 TLS RSA SHA256 2020 CA1/);
  assert.match(subjects, /GeoTrust TLS RSA CA G1/);
  assert.match(subjects, /Sectigo Public Server Authentication CA DV R36/);
  for (const x509 of parsed) {
    assert.equal(x509.ca, true, x509.subject);
    assert.ok(new Date(x509.validTo) > new Date(), `${x509.subject} must not be expired`);
  }
});

const FAKE_PEM = '-----BEGIN CERTIFICATE-----\nZZZZ\n-----END CERTIFICATE-----';
const fakeTls = (initial = ['existing']) => {
  const fake = {
    store: initial,
    getCACertificates: () => fake.store,
    setDefaultCACertificates: (list) => { fake.store = list; },
  };
  return fake;
};

test('installIntermediateCaTrust appends only missing certs and is idempotent', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gev-ca-'));
  fs.writeFileSync(path.join(dir, 'x.crt'), FAKE_PEM);
  const fake = fakeTls();
  const trust = createIntermediateCaTrust();
  assert.equal(trust.install({ dir, tlsModule: fake }), 1);
  assert.deepEqual(fake.store, ['existing', FAKE_PEM]);
  assert.equal(trust.install({ dir, tlsModule: fake }), 0);
  assert.equal(fake.store.length, 2);
  fs.rmSync(dir, { recursive: true });
});

test('installIntermediateCaTrust warns instead of throwing on an old Node, and leaves no fetch options', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gev-ca-'));
  fs.writeFileSync(path.join(dir, 'x.crt'), FAKE_PEM);
  const warnings = [];
  const trust = createIntermediateCaTrust();
  const added = trust.install({ dir, tlsModule: {}, warn: (m) => warnings.push(m) });
  assert.equal(added, 0);
  assert.equal(warnings.length, 1);
  assert.equal(trust.fetchTlsOptions(), undefined);
  fs.rmSync(dir, { recursive: true });
});

test('certificates (embedded PEM texts) replace reading the directory', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gev-ca-'));
  fs.writeFileSync(path.join(dir, 'from-disk.crt'), '-----BEGIN CERTIFICATE-----\nDISK\n-----END CERTIFICATE-----');
  const fake = fakeTls();
  const trust = createIntermediateCaTrust();
  const keyText = '-----BEGIN PRIVATE KEY-----\nSECRET\n-----END PRIVATE KEY-----';
  assert.equal(trust.install({ dir, certificates: [`${FAKE_PEM}\n${keyText}`], tlsModule: fake }), 1);
  assert.deepEqual(fake.store, ['existing', FAKE_PEM], 'the directory was not read and the key was dropped');
  assert.equal(createIntermediateCaTrust().install({ certificates: [], tlsModule: fakeTls() }), 0, 'an empty list adds nothing (no dir fallback)');
  fs.rmSync(dir, { recursive: true });
});

test('fetch TLS options: undefined before install, then defaults + intermediates, computed once', () => {
  const fake = fakeTls(['root-a', 'root-b']);
  const trust = createIntermediateCaTrust();
  assert.equal(trust.fetchTlsOptions(), undefined);
  assert.equal(trust.install({ certificates: [], tlsModule: fake }), 0);
  assert.equal(trust.fetchTlsOptions(), undefined, 'no intermediates → no options');
  trust.install({ certificates: [FAKE_PEM], tlsModule: fake });
  const options = trust.fetchTlsOptions();
  assert.deepEqual(options, { ca: ['root-a', 'root-b', FAKE_PEM] }, 'defaults first, each certificate once');
  assert.equal(trust.fetchTlsOptions(), options, 'the same object on every call');
  trust.install({ certificates: [FAKE_PEM], tlsModule: fake });
  assert.deepEqual(trust.fetchTlsOptions().ca, ['root-a', 'root-b', FAKE_PEM], 'a repeat install does not duplicate');
});

test('binary boot order: embedded certificates survive the later disk install cctvProxy() runs', () => {
  // binaryEntry installs the embedded config/ca first; cctvProxy() then calls
  // install() with the default cwd/config/ca, which in a binary's app root is
  // usually missing (or empty) and must not clobber them.
  const fake = fakeTls(['root-a']);
  const trust = createIntermediateCaTrust();
  assert.equal(trust.install({ certificates: [FAKE_PEM], tlsModule: fake }), 1);
  const missingDir = path.join(os.tmpdir(), 'gev-no-such-ca-dir-boot');
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gev-ca-empty-'));
  assert.equal(trust.install({ dir: missingDir, tlsModule: fake }), 0);
  assert.equal(trust.install({ dir: emptyDir, tlsModule: fake }), 0);
  assert.deepEqual(fake.store, ['root-a', FAKE_PEM], 'the default list keeps the embedded certificate');
  assert.deepEqual(trust.fetchTlsOptions(), { ca: ['root-a', FAKE_PEM] }, 'the fetch options keep it too');
  fs.rmSync(emptyDir, { recursive: true });
});

test('installing the bundled intermediate adds it to the real default CA list and the shared fetch options', () => {
  const before = tls.getCACertificates('default').length;
  const added = installIntermediateCaTrust({ dir: BUNDLED_DIR });
  assert.equal(tls.getCACertificates('default').length, before + added);
  assert.equal(installIntermediateCaTrust({ dir: BUNDLED_DIR }), 0);
  const { ca } = intermediateFetchTlsOptions();
  assert.equal(ca.length, tls.getCACertificates('default').length, 'defaults (which now hold the intermediates) without duplicates');
  // The runtime re-serializes PEM text, so compare certificate bodies.
  const body = (pem) => pem.replace(/-----[A-Z ]+-----|\s+/g, '');
  const bodies = new Set(ca.map(body));
  for (const pem of readIntermediateCertificates(BUNDLED_DIR)) assert.ok(bodies.has(body(pem)), new X509Certificate(pem).subject);
});

test('every bundled certificate is a non-expired CA intermediate, never a self-signed root', () => {
  const certs = readIntermediateCertificates(BUNDLED_DIR).map((pem) => new X509Certificate(pem));
  assert.ok(certs.length >= 4, 'expected the bundled intermediates');
  for (const cert of certs) {
    assert.equal(cert.ca, true, cert.subject);
    assert.notEqual(cert.subject, cert.issuer, `${cert.subject} must be an intermediate, not a root`);
    assert.ok(new Date(cert.validTo) > new Date(), `${cert.subject} expired ${cert.validTo}`);
  }
});

test('the Kota Serang intermediate (GlobalSign GCC R6 AlphaSSL CA 2025) is bundled and chains to a Mozilla root', () => {
  const certs = readIntermediateCertificates(BUNDLED_DIR).map((pem) => new X509Certificate(pem));
  const serang = certs.find((cert) => /GlobalSign GCC R6 AlphaSSL CA 2025/.test(cert.subject));
  assert.ok(serang, 'Serang intermediate missing from config/ca/');
  const roots = tls.getCACertificates('bundled').map((pem) => new X509Certificate(pem));
  assert.ok(roots.some((root) => serang.checkIssued(root) && serang.verify(root.publicKey)), 'must chain to a root in Node\'s bundled Mozilla store');
});
