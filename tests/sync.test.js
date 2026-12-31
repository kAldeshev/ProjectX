// The phone between the computer and a shared account: what one sends must reach the other.
globalThis.mmDesktop = { serverUrl: 'http://pc' }; // the plain-text path; collecting and applying are the same as on the phone
const { test, beforeEach, after } = require('node:test'), assert = require('node:assert');
const { storage, src, restart, op } = require('./setup');

const enc = v => v === null || v === undefined ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) }
  : typeof v === 'string' ? { stringValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : { mapValue: { fields: fields(v) } };
const fields = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
let toPc, fromPc, cloudOps, writes, revision;
const json = o => ({ ok: true, status: 200, json: async () => o, text: async () => JSON.stringify(o) });
global.fetch = async (url, init = {}) => {
  if (url.endsWith('/api/pairing')) return json({ serverId: 's', hosts: [], port: 1, token: 't' });
  if (url.endsWith('/api/sync')) {
    toPc.push(JSON.parse(init.body).changes.transactions);
    const transactions = fromPc; fromPc = [];
    return json({ serverId: 's', revision: ++revision, changes: { transactions } });
  }
  if (url.includes('securetoken')) return json({ refresh_token: 'r', id_token: 'i', expires_in: '3600' });
  if (url.endsWith(':commit')) { writes.push(...JSON.parse(init.body).writes); return json({}); }
  const q = JSON.parse(init.body).structuredQuery;
  const doc = (name, data) => ({ document: { name, fields: fields(data) } });
  if (q.from[0].collectionId === 'ops') { const r = cloudOps; cloudOps = []; return json(r.map(o => doc(`x/ops/${o.id}`, o))); }
  if (q.where.fieldFilter.field.fieldPath === 'invites') return json([]);
  return json([doc('x/sid', { name: 'Общий', ownerUid: 'me', members: ['me', 'other'], people: {}, invites: [], account: { currency: 'KZT' }, accountUpdatedAt: Date.now() + 1e6 })]);
};
const store = () => src('store/useTransactionsStore').useTransactionsStore.getState();
const ids = list => list.map(x => x.id);
const pc = () => src('sync/syncClient').syncNow();
const cloud = () => src('sync/shared').syncShared();

beforeEach(async () => {
  storage.rows.clear(); restart();
  toPc = []; fromPc = []; cloudOps = []; writes = []; revision = 1;
  const account = { id: 'acc', name: 'Общий', openingBalance: 0, balance: 0, currency: 'KZT', groupId: 'g_bank', assetType: 'asset', updatedAt: 1, shared: { id: 'sid', role: 'owner' } };
  storage.rows.set('@accounts_v2', JSON.stringify([account]));
  storage.rows.set('@transactions_v2', JSON.stringify([op('mine', 1000)]));
  storage.rows.set('@shared_v1', JSON.stringify({ refreshToken: 'r', user: { uid: 'me', email: 'me@example.com' }, pushed: {}, cursor: {}, authorsV: 1, moneyV: 1 }));
  await src('store/syncMeta').loadTombstones();
  await src('store/useAccountsStore').useAccountsStore.getState().load();
  await store().load();
  await src('sync/shared').startShared();
  await cloud();
  await pc();
});
// The app's own polling timers would keep the process running.
after(() => setImmediate(() => process.exit()));

test("a partner's operation made before the last sync reaches the computer", async () => {
  cloudOps = [{ ...op('partner', Date.now() - 60_000, { accountId: '@sid' }), creatorUid: 'other', authorUid: 'other', serverAt: '2026-12-31T00:00:00Z' }];
  await cloud();
  assert.ok(store().transactions.some(t => t.id === 'partner'));
  await pc();
  assert.deepEqual(ids(toPc.at(-1)), ['partner']);
  assert.equal('receivedAt' in toPc.at(-1)[0].data, false);
});

test('a deletion on the computer reaches the partners and is not sent twice', async () => {
  assert.ok(writes.some(w => w.update.name.endsWith('/ops/mine')));
  writes = [];
  const at = Date.now();
  fromPc = [{ id: 'mine', updatedAt: at, deleted: true }];
  await pc();
  assert.equal(store().transactions.length, 0);
  await cloud();
  const mark = writes.filter(w => w.update.name.endsWith('/ops/mine'));
  assert.equal(mark.length, 1);
  assert.equal(mark[0].update.fields.deleted.booleanValue, true);
  assert.equal(mark[0].update.fields.updatedAt.integerValue, String(at));
  writes = [];
  await cloud();
  assert.equal(writes.length, 0);
});

test('an update of the app sends everything to the computer once', async () => {
  storage.rows.set('@sync_v1', JSON.stringify({ pair: { serverId: 's' }, since: 5, lastPush: Date.now() }));
  await src('store/transactionStorage').transactionsSaved();
  restart(); toPc = []; revision = 5;
  await store().load();
  await src('sync/syncClient').startSync();
  await pc();
  assert.ok(toPc.some(c => ids(c).includes('mine')));
  toPc = [];
  await pc();
  assert.deepEqual(ids(toPc.at(-1)), []);
});
