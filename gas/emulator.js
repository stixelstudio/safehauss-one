'use strict';
// Local Google Apps Script emulator for tests: runs gas/Code.gs + the built backend (dist/backend) in a bare
// V8 context (no require/process/Buffer/URL/TextEncoder — like Apps Script), with in-memory Drive,
// Script Properties, Cache, Lock, triggers and UrlFetch. Every call is a fresh "execution" (new context),
// so nothing survives between requests except what the backend stores in Drive/Properties/Cache.
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const signed = (u8) => Array.from(u8, (b) => (b > 127 ? b - 256 : b));
const unsigned = (arr) => Uint8Array.from(arr, (b) => b & 255);

function createEmulator({ distDir = path.join(ROOT, 'dist', 'backend'), rootFolderId = 'ROOT_FOLDER', pdfHtmlDir = null, fetchLog = [] } = {}) {
  const code = fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8').replace(/ROOT_FOLDER_ID: '[^']*'/, `ROOT_FOLDER_ID: '${rootFolderId}'`);
  // ---------- Drive ----------
  const items = new Map(); let seq = 0;
  const newId = () => 'id' + (++seq).toString(36).padStart(12, 'x');
  const iter = (arr) => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };
  function blob(bytes, mime = 'application/octet-stream', name = 'blob') {
    const u8 = bytes instanceof Uint8Array ? bytes : typeof bytes === 'string' ? new Uint8Array(Buffer.from(bytes, 'utf8')) : unsigned(bytes);
    const b = {
      getBytes: () => signed(u8), getDataAsString: () => Buffer.from(u8).toString('utf8'), getContentType: () => mime, getName: () => name, setName: (n) => { name = n; return b; },
      getAs: (to) => {
        if (to !== 'application/pdf' || !/^text\/html/.test(mime)) throw new Error('emulator: unsupported conversion ' + mime + ' → ' + to);
        const html = Buffer.from(u8).toString('utf8');
        if (pdfHtmlDir) { fs.mkdirSync(pdfHtmlDir, { recursive: true }); fs.writeFileSync(path.join(pdfHtmlDir, name.replace(/[^\w.-]/g, '_')), html); }
        const text = html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        return blob(new Uint8Array(Buffer.from('%PDF-1.4\n% SafeHauss emulator render (real Apps Script converts the HTML)\n% ' + text + '\n%%EOF\n')), 'application/pdf', name.replace(/\.html$/, '.pdf'));
      },
    };
    return b;
  }
  function file(name, u8, mime, parent) {
    const f = { kind: 'file', id: newId(), name, u8, mime, parent, desc: '', trashed: false };
    items.set(f.id, f);
    return api(f);
  }
  function folder(name, parent) { const d = { kind: 'folder', id: parent ? newId() : rootFolderId, name, parent, trashed: false }; items.set(d.id, d); return api(d); }
  const children = (id, kind) => [...items.values()].filter(x => x.parent === id && x.kind === kind && !x.trashed);
  function api(x) {
    if (x.kind === 'folder') return {
      getId: () => x.id, getName: () => x.name,
      getFoldersByName: (n) => iter(children(x.id, 'folder').filter(c => c.name === n).map(api)),
      getFilesByName: (n) => iter(children(x.id, 'file').filter(c => c.name === n).map(api)),
      getFiles: () => iter(children(x.id, 'file').map(api)),
      createFolder: (n) => folder(n, x.id),
      createFile: (a, content, mime) => typeof a === 'string' ? file(a, new Uint8Array(Buffer.from(content || '', 'utf8')), mime || 'text/plain', x.id) : file(a.getName(), unsigned(a.getBytes()), a.getContentType(), x.id),
    };
    return {
      getId: () => x.id, getName: () => x.name, getBlob: () => blob(x.u8, x.mime, x.name), getSize: () => x.u8.length,
      setContent: (s) => { x.u8 = new Uint8Array(Buffer.from(String(s), 'utf8')); x.updated = Math.max(Date.now(), (x.updated || 0) + 1); return api(x); },
      getLastUpdated: () => new Date(x.updated || 1),
      getDescription: () => x.desc, setDescription: (d) => { x.desc = d; return api(x); }, setTrashed: (t) => { x.trashed = !!t; return api(x); },
    };
  }
  folder('SAFEHAUSS_ONE_V9.1', null);
  const byId = (id, kind) => { const x = items.get(id); if (!x || x.kind !== kind || x.trashed) throw new Error('No item with the given ID could be found, or you do not have permission to access it.'); return api(x); };
  const DriveApp = { getFolderById: (id) => byId(id, 'folder'), getFileById: (id) => byId(id, 'file'), createFile: () => { throw new Error('emulator: root createFile not used'); }, getRootFolder: () => api(items.get(rootFolderId)) };
  // ---------- other services ----------
  const props = new Map(); const cache = new Map(); const triggers = []; const logs = [];
  let locked = false;
  const svc = {
    DriveApp,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (props.has(k) ? props.get(k) : null), setProperty: (k, v) => { props.set(k, String(v)); }, deleteProperty: (k) => { props.delete(k); }, getProperties: () => Object.fromEntries(props) }) },
    CacheService: { getScriptCache: () => ({
      get: (k) => (cache.has(k) ? cache.get(k) : null), getAll: (ks) => Object.fromEntries(ks.filter(k => cache.has(k)).map(k => [k, cache.get(k)])),
      put: (k, v) => { if (String(v).length > 100 * 1024) throw new Error('Argument too large: value'); cache.set(k, String(v)); },
      remove: (k) => { cache.delete(k); },
      putAll: (o) => { for (const [k, v] of Object.entries(o)) { if (String(v).length > 100 * 1024) throw new Error('Argument too large: value'); cache.set(k, String(v)); } },
    }) },
    LockService: { getScriptLock: () => ({ tryLock: () => { if (locked) return false; locked = true; return true; }, waitLock: () => { if (locked) throw new Error('Lock timeout'); locked = true; }, releaseLock: () => { locked = false; } }) },
    ScriptApp: { getProjectTriggers: () => triggers.map(t => ({ getHandlerFunction: () => t })), newTrigger: (fn) => { const ch = { timeBased: () => ch, everyDays: () => ch, everyHours: () => ch, atHour: () => ch, create: () => { triggers.push(fn); return {}; } }; return ch; } },
    UrlFetchApp: { fetch: (url) => {
      fetchLog.push(url);
      const m = /^https:\/\/stixelstudio\.github\.io\/safehauss-one\/backend\/([\w.-]+)(\?.*)?$/.exec(url);
      const p = m && path.join(distDir, m[1]);
      const ok = p && fs.existsSync(p);
      return { getResponseCode: () => (ok ? 200 : 404), getContentText: () => (ok ? fs.readFileSync(p, 'utf8') : 'Not found') };
    } },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      newBlob: (data, mime, name) => blob(data, mime, name),
      computeDigest: (alg, s) => signed(crypto.createHash('sha256').update(String(s), 'utf8').digest()),
      DigestAlgorithm: { SHA_256: 'SHA_256' }, Charset: { UTF_8: 'UTF_8' },
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => { const o = { content: s, setMimeType: () => o, getContent: () => s }; return o; } },
    Logger: { log: (s) => { logs.push(String(s)); } },
  };
  function run(fn, ...args) {
    const ctx = vm.createContext({ ...svc, console: { log: (...a) => logs.push(a.join(' ')), error: (...a) => logs.push('ERROR ' + a.map(x => (x && x.stack) || x).join(' ')), warn: () => {} } });
    vm.runInContext(code, ctx, { filename: 'Code.gs' });
    return ctx[fn](...args);
  }
  return {
    run, logs, props, cache, triggers, items, rootFolderId,
    holdLock(on) { locked = !!on; }, // simulate another execution holding the script lock
    post(envelope) { const out = run('doPost', { postData: { contents: JSON.stringify(envelope), type: 'text/plain' } }); return JSON.parse(out.getContent()); },
    get() { return JSON.parse(run('doGet', { parameter: {} }).getContent()); },
    setup() { logs.length = 0; run('setup'); return logs.join('\n'); },
    driveTree() {
      const out = []; const walk = (id, pre) => { for (const k of ['folder', 'file']) for (const c of children(id, k).sort((a, b) => (a.name < b.name ? -1 : 1))) { out.push(pre + c.name + (k === 'folder' ? '/' : ` (${c.u8.length} B)`)); if (k === 'folder') walk(c.id, pre + '  '); } };
      walk(rootFolderId, ''); return out;
    },
    readDb() { const f = items.get(props.get('DB_FILE_ID')); return Buffer.from(Buffer.from(f.u8).toString('utf8'), 'base64'); },
  };
}
module.exports = { createEmulator };
