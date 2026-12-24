'use strict';
// Apps Script filing adapter: the backend already runs inside the owner's Google account, so documents are
// written straight into SAFEHAUSS_ONE_V9.1 (no separate bridge). Same contract as src/drive.js.
const platform = require('../src/platform');
function configured() { return !!platform.get().drivePut; }
function ping() { return { ok: true, root: platform.get().driveRootName() }; }
function put(cfg, { path, name, buf }) {
  try { return platform.get().drivePut(path, name, buf); }
  catch (e) { throw Object.assign(new Error('Google Drive: ' + e.message), { code: e.code || 'drive_error' }); }
}
module.exports = { configured, ping, put };
