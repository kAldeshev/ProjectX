// Runs the app's TypeScript in Node: native modules are stubs, storage and network are in memory.
const Module = require('module'), fs = require('fs'), path = require('path'), ts = require('typescript');
for (const ext of ['.ts', '.tsx']) {
  Module._extensions[ext] = (m, file) => m._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true }, fileName: file,
  }).outputText, file);
}

const ROW_LIMIT = 2 * 1024 * 1024;
const rows = new Map();
const storage = { rows, broken: new Set(), failWrites: false };
const read = key => {
  const v = rows.get(key) ?? null;
  // What Android does with a row that does not fit into its cursor window.
  if (storage.broken.has(key) || (v && Buffer.byteLength(v) > ROW_LIMIT)) throw new Error('Row too big to fit into CursorWindow');
  return v;
};
const put = pairs => { if (storage.failWrites) throw new Error('disk full'); for (const [k, v] of pairs) rows.set(k, v); };
const AsyncStorage = {
  getItem: async k => read(k), setItem: async (k, v) => put([[k, v]]), removeItem: async k => { rows.delete(k); },
  getAllKeys: async () => [...rows.keys()], multiGet: async ks => ks.map(k => [k, read(k)]),
  multiSet: async pairs => put(pairs), multiRemove: async ks => ks.forEach(k => rows.delete(k)),
};
const any = new Proxy(function () {}, {
  get: (_, k) => (k === '__esModule' ? false : k === Symbol.toPrimitive ? () => '' : any), apply: () => any, construct: () => any,
});
const stubs = {
  '@react-native-async-storage/async-storage': { __esModule: true, default: AsyncStorage },
  'react-native': { Platform: { OS: 'android', select: o => o.android ?? o.default }, AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } },
};
const load = Module._load;
Module._load = function (request, parent, isMain) {
  if (stubs[request]) return stubs[request];
  if (/^(expo|@expo|react-native|@react-native)/.test(request)) return any;
  return load.call(this, request, parent, isMain);
};
console.warn = () => {};

const root = path.join(__dirname, '..', 'src') + path.sep;
const src = p => require(root + p);
/** Closes and opens the app: storage stays, everything in memory goes. */
const restart = () => { for (const k of Object.keys(require.cache)) if (k.startsWith(root)) delete require.cache[k]; };
const op = (id, updatedAt, more = {}) => ({
  id, type: 'expense', amount: 1500, categoryId: 'food', accountId: 'acc', note: 'Продукты в магазине', detail: '', date: '2026-12-01T10:00:00.000Z',
  tags: [], recurring: 'none', createdAt: '2026-12-01T10:00:00.000Z', updatedAt, ...more,
});
const many = n => Array.from({ length: n }, (_, i) => op(`tx_1766000000000_abcdefghij${i}`, 1766000000000 + i));
module.exports = { storage, src, restart, op, many };
