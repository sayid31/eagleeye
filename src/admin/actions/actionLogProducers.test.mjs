import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { OWNER_EMAIL, actorFor, signInOwner, startAuthTestServer } from '../../auth/__fixtures__/authTestServer.mjs';
import { createLoginRecorder } from '../../auth/loginLog.mjs';
import { createAuditWriter } from '../../auth/auditLog.mjs';
import { createAdminAuditLog } from '../audit/adminAuditLog.mjs';
import { mirrorAdminAudit, mirrorAuditRow, recordSignIn, recordSignOut } from './actionLogProducers.mjs';
import { getActionLog } from './actionLogStore.mjs';

const collect = () => { const calls = []; return { calls, record: (event, who) => { calls.push({ event, who }); return true; } }; };

test('recordSignIn: a failure carries the reason code and never the email or its hash', () => {
  const c = collect();
  recordSignIn({ userId: null, emailHash: 'abc'.repeat(20), email: 'someone@example.test', success: false, reason: 'bad_credentials', method: 'password' }, c.record);
  assert.deepEqual(c.calls[0], { event: { feature: 'auth', action: 'sign_in', origin: 'api', outcome: 'fail', result: { reason: 'bad_credentials' } }, who: { actor: null } });
  assert.doesNotMatch(JSON.stringify(c.calls), /example\.test|abcabc/);
  recordSignIn({ userId: 'u1', success: true, reason: null }, c.record);
  assert.deepEqual([c.calls[1].event.outcome, c.calls[1].who], ['ok', { actor: 'u1' }]);
});

test('createLoginRecorder calls onRecorded after the write, and a throwing hook cannot fail the sign-in', async () => {
  const seen = [];
  const warnings = [];
  const recorder = createLoginRecorder(async () => {}, (m) => warnings.push(m), { onRecorded: (row) => { seen.push(row.reason); throw new Error('hook'); } });
  assert.equal(await recorder({ success: false, reason: 'throttled', method: 'password' }), true);
  assert.deepEqual(seen, ['throttled']);
  assert.equal(warnings.length, 1);
  const failing = createLoginRecorder(async () => { throw new Error('db'); }, () => {}, { onRecorded: () => seen.push('never') });
  assert.equal(await failing({ success: false, reason: 'throttled', method: 'password' }), false);
  assert.equal(seen.includes('never'), false);
});

test('recordSignOut records the acting user, and nothing without one', () => {
  const c = collect();
  assert.equal(recordSignOut(null, true, c.record), false);
  recordSignOut({ user: { id: 'u5' }, role: 'admin' }, true, c.record);
  assert.deepEqual(c.calls, [{ event: { feature: 'auth', action: 'sign_out', origin: 'api', outcome: 'ok' }, who: { actor: 'u5', role: 'admin' } }]);
});

test('the audit mirrors carry the action code and target type only', async () => {
  const c = collect();
  mirrorAuditRow({ action: 'user.create', actorId: 'u1', actorRole: 'super_admin', targetType: 'user', targetId: 'victim-id', targetEmailMasked: 'b***@example.test', summary: 'secret words', meta: '{"x":1}' }, c.record);
  mirrorAdminAudit({ event: 'keys.update', actor: 'u2', provider: 'openai', saved: ['OPENAI_API_KEY'] }, c.record);
  assert.deepEqual(c.calls.map((x) => x.event.args), [{ code: 'user.create', targetType: 'user' }, { code: 'keys.update', targetType: 'provider' }]);
  assert.doesNotMatch(JSON.stringify(c.calls), /victim-id|example\.test|secret words|OPENAI_API_KEY/);

  const written = [];
  const writer = createAuditWriter({ getContext: async () => ({ adapter: { create: async () => {} } }), onWritten: (row) => written.push(row.action) });
  await writer.write({ action: 'user.create', targetId: 't1' });
  assert.deepEqual(written, ['user.create']);

  const mirrored = [];
  const audit = createAdminAuditLog({ filePath: '/nonexistent-dir/never/audit.jsonl', fileSystem: { mkdirSync() { throw new Error('no'); } }, onRecord: (e) => mirrored.push(e.event) });
  const warn = console.warn; console.warn = () => {};
  try { audit.record({ event: 'log.cleared', source: 'admin' }); } finally { console.warn = warn; }
  assert.deepEqual(mirrored, ['log.cleared']);
});

let t;
before(async () => { t = await startAuthTestServer(); });
after(() => t.close());

const waitFor = async (predicate) => {
  for (let i = 0; i < 50 && !predicate(); i += 1) await new Promise((r) => setTimeout(r, 20));
};

test('real sign-in, failed sign-in, sign-out and an account audit reach the Action Log with codes only', async () => {
  const log = getActionLog();
  const cookie = await signInOwner(t);
  const owner = await actorFor(t, cookie);
  const bad = await t.post('/api/auth/sign-in/email', { email: 'nobody@example.test', password: 'wrong-password-123' });
  assert.ok(bad.status >= 400);
  const created = await t.state.services.accounts.createUser(owner, { email: 'mirror@example.test', name: 'Mirror', role: 'user', password: 'mirror-test-password-12' });
  assert.equal(created.ok, true);
  await t.post('/api/auth/sign-out', {}, { cookie });
  await waitFor(() => log.query({ action: 'auth.sign_out' }).total > 0);

  const codes = log.query({ limit: 200 }).entries.map((e) => `${e.feature}.${e.action}:${e.outcome}`);
  assert.ok(codes.includes('auth.sign_in:ok'), codes.join());
  assert.ok(codes.includes('auth.sign_in:fail'), codes.join());
  assert.ok(codes.includes('auth.sign_out:ok'), codes.join());
  const audit = log.query({ action: 'admin.audit' }).entries.find((e) => e.args.code === 'user.create');
  assert.deepEqual([audit.args, audit.actor, audit.origin], [{ code: 'user.create', targetType: 'user' }, owner.user.id, 'api']);
  const signOut = log.query({ action: 'auth.sign_out' }).entries[0];
  assert.equal(signOut.actor, owner.user.id);
  const failRow = log.query({ outcome: 'fail', action: 'auth.sign_in' }).entries[0];
  assert.deepEqual(failRow.result, { reason: 'bad_credentials' });
  assert.equal(failRow.actor, null);
  assert.doesNotMatch(JSON.stringify(log.query({ limit: 200 })), new RegExp(`${OWNER_EMAIL}|nobody@|mirror@|wrong-password`));
});
