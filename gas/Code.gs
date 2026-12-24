/**
 * SafeHauss ONE — Apps Script loader (paste this ONE file into a NEW Apps Script project; nothing else).
 *
 * What it does: loads the SafeHauss ONE backend published on GitHub Pages (same deployment as the app pages),
 * checks each part against the sha256 in manifest.json, caches it, and runs it. Updates arrive automatically
 * when the GitHub repository is updated — you do not paste code again.
 *
 * Where data lives (your Google Drive, folder SAFEHAUSS_ONE_V9.1):
 *   00 System & Configuration/App data (do not edit)/  database + private uploads (proofs, QR, photos)
 *   03 Finance Documents/…  and  _STAGING (demo documents only)/…  filed PDFs
 *   99 Backups & Previous Versions/App database/       daily database backups (latest 30)
 * Secrets (APP_SECRET, setup token hash) stay in Script Properties. Nothing is shared or made public by this script.
 *
 * One-time steps: run setup → Deploy as web app (Execute as: Me, Who has access: Anyone) → open host.html.
 */
var SH = {
  BASE: 'https://stixelstudio.github.io/safehauss-one/backend/',   // where GitHub Pages publishes the backend
  ROOT_FOLDER_ID: '1oi4NNyoDTQrlpWSGIvHGBV7OKXmSPtqC',            // SAFEHAUSS_ONE_V9.1 in your Drive
};

function doPost(e) { return SH_json_(SH_app_().handle(e)); }
function doGet(e) { return SH_json_(SH_app_().handle(e)); }

/** Run once (Run ▶ setup). Safe to run again. Prints a one-time setup token while no host exists. */
function setup() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('ROOT_FOLDER_ID')) p.setProperty('ROOT_FOLDER_ID', SH.ROOT_FOLDER_ID);
  DriveApp.getFolderById(p.getProperty('ROOT_FOLDER_ID')).getName(); // fails early if the folder is not reachable
  SH_installTriggers_();
  Logger.log(SH_app_(true).setup());
}
/** Daily at ~3 AM: database backup into 99 Backups + books check. Installed by setup. */
function dailyBackup() { Logger.log(SH_app_().backup()); }
/** Every hour: file new receipts/vouchers as PDFs into the Drive folder plan. Installed by setup. */
function fileDocuments() { Logger.log(SH_app_().fileDocumentsNow()); }

function SH_installTriggers_() {
  var have = {};
  ScriptApp.getProjectTriggers().forEach(function (t) { have[t.getHandlerFunction()] = true; });
  if (!have.dailyBackup) ScriptApp.newTrigger('dailyBackup').timeBased().everyDays(1).atHour(3).create();
  if (!have.fileDocuments) ScriptApp.newTrigger('fileDocuments').timeBased().everyHours(1).create();
}
function SH_json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function SH_app_(fresh) {
  if (globalThis.SH_APP) return globalThis.SH_APP;
  var cache = CacheService.getScriptCache();
  var man = fresh ? null : cache.get('sh1_manifest');
  if (!man) {
    var r = UrlFetchApp.fetch(SH.BASE + 'manifest.json?t=' + Date.now(), { muteHttpExceptions: true, followRedirects: true });
    if (r.getResponseCode() !== 200) throw new Error('Cannot load backend manifest (' + r.getResponseCode() + ') from ' + SH.BASE);
    man = r.getContentText();
    cache.put('sh1_manifest', man, 300);
  }
  var m = JSON.parse(man), code = [];
  for (var i = 0; i < m.parts.length; i++) code.push(SH_part_(cache, m.parts[i]));
  (0, eval)(code.join('\n;\n'));
  if (!globalThis.SH_APP) throw new Error('Backend did not start');
  return globalThis.SH_APP;
}
function SH_part_(cache, part) {
  if (!/^[\w.-]+\.js$/.test(part.name) || !/^[0-9a-f]{64}$/.test(part.sha256)) throw new Error('Bad manifest');
  var CH = 90000, n = Math.ceil(part.bytes / CH), keys = [];
  for (var i = 0; i < n; i++) keys.push('sh1_' + part.sha256.slice(0, 20) + '_' + i);
  var got = cache.getAll(keys), s = '';
  for (var j = 0; j < n; j++) { if (got[keys[j]] == null) { s = null; break; } s += got[keys[j]]; }
  if (s && SH_sha_(s) === part.sha256) return s;
  var r = UrlFetchApp.fetch(SH.BASE + part.name, { muteHttpExceptions: true, followRedirects: true });
  if (r.getResponseCode() !== 200) throw new Error('Cannot load ' + part.name + ' (' + r.getResponseCode() + ')');
  s = r.getContentText();
  if (SH_sha_(s) !== part.sha256) throw new Error('Checksum mismatch for ' + part.name + ' — GitHub Pages may still be updating; try again in a few minutes');
  var put = {};
  for (var k = 0; k < n; k++) put[keys[k]] = s.slice(k * CH, (k + 1) * CH);
  try { cache.putAll(put, 21600); } catch (e) { /* cache full: load from GitHub next time */ }
  return s;
}
function SH_sha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}
/* Services the backend uses (listed so Google asks for exactly these permissions when you authorise):
   DriveApp.getFolderById DriveApp.getFileById DriveApp.createFile LockService.getScriptLock
   Utilities.newBlob Utilities.getUuid ContentService.createTextOutput */
function SH_scopes_() { DriveApp.getFileById(''); DriveApp.createFile(''); LockService.getScriptLock(); Utilities.newBlob(''); }
