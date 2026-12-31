const { test, beforeEach } = require('node:test'), assert = require('node:assert');
const { storage, src, restart, op, many } = require('./setup');
const OLD = '@transactions_v2', HEAD = '@transactions_v3';
const store = () => src('store/useTransactionsStore').useTransactionsStore.getState();
const saved = () => src('store/transactionStorage').transactionsSaved();
const failed = () => src('store/safeStorage').useStorageHealth.getState().failed;
const reopen = async () => { await saved(); restart(); await store().load(); return store().transactions; };
const { id: _i, updatedAt: _u, ...draft } = op('x', 1);

beforeEach(() => { storage.rows.clear(); storage.broken.clear(); storage.failWrites = false; restart(); });

test('a failed read never leads to writing over the data', async () => {
  storage.rows.set(OLD, JSON.stringify(many(3000)));
  storage.broken.add(OLD);
  await store().load();
  assert.deepEqual(failed(), [OLD]);
  store().add(draft);
  store().replaceFromSync([op('partner', 5)]);
  await saved();
  assert.equal(JSON.parse(storage.rows.get(OLD)).length, 3000);
  assert.equal(storage.rows.has(HEAD), false);
  storage.broken.clear();
  await store().load(); // «Повторить»
  assert.deepEqual(failed(), []);
  assert.equal(store().transactions.length, 3000);
});

test('the same for a missing part and for damaged text', async () => {
  await store().load();
  store().replaceFromSync(many(3000));
  await saved(); restart();
  storage.rows.delete(HEAD + '_1');
  await store().load();
  assert.deepEqual(failed(), [HEAD.replace('3', '2')]);
  storage.rows.clear(); restart();
  storage.rows.set(OLD, '[{"id":');
  await store().load();
  assert.deepEqual(failed(), [OLD]);
});

test('nothing is written before the load', async () => {
  storage.rows.set(OLD, JSON.stringify(many(5)));
  store().add(draft);
  await saved();
  assert.equal(JSON.parse(storage.rows.get(OLD)).length, 5);
});

test('operations move to parts, keep their order, and 20 000 of them can be read back', async () => {
  const list = many(3000);
  storage.rows.set(OLD, JSON.stringify(list));
  await store().load();
  await saved();
  assert.equal(storage.rows.has(OLD), false);
  assert.deepEqual(await reopen(), list);
  const big = many(20000);
  store().replaceFromSync(big);
  assert.deepEqual(await reopen(), big);
  assert.deepEqual(failed(), []);
});

test('adding rewrites one part; shrinking and clearing leave nothing behind', async () => {
  await store().load();
  store().replaceFromSync(many(5000));
  await saved();
  const before = new Map(storage.rows);
  store().add(draft);
  await saved();
  const changed = [...storage.rows].filter(([k, v]) => k.startsWith(HEAD) && before.get(k) !== v).map(([k]) => k);
  assert.equal(changed.length, 1);
  assert.equal((await reopen()).length, 5001);
  store().replaceFromSync(many(3));
  assert.equal((await reopen()).length, 3);
  assert.equal([...storage.rows.keys()].filter(k => k.startsWith(HEAD + '_')).length, 1);
  store().clearAll();
  assert.equal((await reopen()).length, 0);
});

test('quick changes in a row all get saved, also after a failed write', async () => {
  await store().load();
  for (let i = 0; i < 20; i++) store().add(draft);
  assert.equal((await reopen()).length, 20);
  storage.failWrites = true;
  store().add(draft);
  await saved();
  storage.failWrites = false;
  store().add(draft);
  assert.equal((await reopen()).length, 22);
});

test('recovery takes the unread part from a backup and leaves the rest', async () => {
  storage.rows.set(OLD, 'x'); storage.broken.add(OLD);
  storage.rows.set('@budgets_v2', JSON.stringify([{ id: 'mine', limit: 5, period: 'monthly', updatedAt: 9 }]));
  storage.rows.set('@tombstones_v1', JSON.stringify({ transactions: { gone: 100 } }));
  storage.rows.set('@sync_v1', JSON.stringify({ pair: { serverId: 's' }, since: 7, lastPush: 8 }));
  storage.rows.set('@shared_v1', JSON.stringify({ refreshToken: 'r', pushed: { a: 1 }, cursor: { sid: 'z' } }));
  await src('store/syncMeta').loadTombstones();
  await store().load();
  await src('store/useBudgetsStore').useBudgetsStore.getState().load();
  await src('utils/recovery').recoverUnread({ data: {
    transactions: [op('kept', 50), op('gone', 50)], accounts: [], accountGroups: [], categories: [], budgets: [{ id: 'old' }], notes: {}, settings: {} } });
  assert.deepEqual(failed(), []);
  assert.deepEqual((await reopen()).map(t => t.id), ['kept']);
  assert.equal(JSON.parse(storage.rows.get('@budgets_v2'))[0].id, 'mine');
  const sync = JSON.parse(storage.rows.get('@sync_v1')), shared = JSON.parse(storage.rows.get('@shared_v1'));
  assert.deepEqual([sync.since, sync.lastPush, sync.pair.serverId], [0, 0, 's']);
  assert.deepEqual([shared.cursor, shared.refreshToken, shared.pushed], [{}, 'r', { a: 1 }]);
});

test('going on without a backup works after the next start too', async () => {
  storage.rows.set(OLD, 'x'); storage.broken.add(OLD);
  await store().load();
  await src('utils/recovery').recoverUnread(null);
  store().add(draft);
  assert.equal((await reopen()).length, 1);
  assert.deepEqual(failed(), []);
});
