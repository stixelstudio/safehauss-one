/**
 * SafeHauss ONE — Drive filing bridge (NEW Apps Script project; does not touch the old SafeHauss scripts).
 * Runs as the Drive owner and writes ONLY inside the folder ROOT_FOLDER_ID (SAFEHAUSS_ONE_V9.1).
 * Every request must carry an HMAC-SHA256 signature made with SHARED_SECRET (Script Properties),
 * a timestamp within 5 minutes and a fresh nonce (replays are refused).
 * It never shares, deletes or moves files, and never returns file contents.
 */
var ALLOWED_TOP = ['00 System & Configuration', '01 Properties & Agreements', '02 Booking Records', '03 Finance Documents',
  '04 Housekeeping & Inspection', '05 Maintenance & Assets', '07 Reports & Audit', '_STAGING (demo documents only)'];
var MAX_BYTES = 15 * 1024 * 1024;

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    var props = PropertiesService.getScriptProperties();
    var secret = props.getProperty('SHARED_SECRET'), rootId = props.getProperty('ROOT_FOLDER_ID');
    if (!secret || secret.length < 32 || !rootId) return out_({ ok: false, error: 'bridge_not_configured' });
    if (typeof body.payload !== 'string' || typeof body.sig !== 'string') return out_({ ok: false, error: 'bad_request' });
    if (!safeEqual_(hmacHex_(body.payload, secret), body.sig)) return out_({ ok: false, error: 'bad_signature' });
    var p = JSON.parse(body.payload);
    if (Math.abs(Date.now() - Number(p.ts)) > 5 * 60 * 1000) return out_({ ok: false, error: 'stale' });
    var cache = CacheService.getScriptCache();
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(p.nonce || '') || cache.get('n:' + p.nonce)) return out_({ ok: false, error: 'replay' });
    cache.put('n:' + p.nonce, '1', 600);
    var root = DriveApp.getFolderById(rootId);
    if (p.action === 'ping') return out_({ ok: true, root: root.getName() });
    if (p.action !== 'put') return out_({ ok: false, error: 'unknown_action' });
    return out_(put_(root, p));
  } catch (err) {
    return out_({ ok: false, error: 'exception', message: String(err && err.message || err).slice(0, 200) });
  }
}

function put_(root, p) {
  var parts = (p.path || []).map(String);
  if (!parts.length || ALLOWED_TOP.indexOf(parts[0]) < 0) return { ok: false, error: 'path_not_allowed' };
  for (var i = 0; i < parts.length; i++) if (!/^[\w &().,'-]{1,80}$/.test(parts[i]) || parts[i] === '..') return { ok: false, error: 'bad_path' };
  if (!/^[\w.&()-]{5,160}\.pdf$/.test(p.name || '')) return { ok: false, error: 'bad_name' };
  var bytes = Utilities.base64Decode(p.data || '');
  if (!bytes.length || bytes.length > MAX_BYTES) return { ok: false, error: 'bad_size' };
  var sha = hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes));
  if (sha !== p.sha256) return { ok: false, error: 'checksum_mismatch' };
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var folder = root;
    for (var j = 0; j < parts.length; j++) {
      var it = folder.getFoldersByName(parts[j]);
      folder = it.hasNext() ? it.next() : folder.createFolder(parts[j]);
    }
    var same = folder.getFilesByName(p.name);
    while (same.hasNext()) {
      var f = same.next();
      if (f.getDescription() === 'sha256:' + sha) return { ok: true, id: f.getId(), existing: true };
    }
    var file = folder.createFile(Utilities.newBlob(bytes, 'application/pdf', p.name));
    file.setDescription('sha256:' + sha);
    return { ok: true, id: file.getId(), existing: false };
  } finally { lock.releaseLock(); }
}

function hmacHex_(s, key) { return hex_(Utilities.computeHmacSha256Signature(s, key)); }
function hex_(bytes) { return bytes.map(function (b) { var v = (b < 0 ? b + 256 : b).toString(16); return v.length === 1 ? '0' + v : v; }).join(''); }
function safeEqual_(a, b) { if (a.length !== b.length) return false; var r = 0; for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
