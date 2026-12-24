'use strict';
// Client for the SafeHauss ONE Drive filing bridge (integrations/drive-bridge/Code.gs, a NEW Apps Script web app
// deployed by the owner). Signed with HMAC-SHA256; the bridge writes only inside SAFEHAUSS_ONE_V9.1.
const crypto = require('crypto');

function configured(cfg) { return !!(cfg.driveBridgeUrl && cfg.driveBridgeSecret && cfg.driveBridgeSecret.length >= 32); }
async function call(cfg, payload, { timeoutMs = 60000 } = {}) {
  if (!configured(cfg)) throw Object.assign(new Error('Drive bridge is not configured'), { code: 'not_configured' });
  const p = JSON.stringify({ ...payload, ts: Date.now(), nonce: crypto.randomBytes(18).toString('base64url') });
  const sig = crypto.createHmac('sha256', cfg.driveBridgeSecret).update(p).digest('hex');
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
  let r;
  try { r = await fetch(cfg.driveBridgeUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ payload: p, sig }), redirect: 'follow', signal: ctl.signal }); }
  catch (e) { throw Object.assign(new Error('Drive bridge unreachable: ' + (e.name === 'AbortError' ? 'timeout' : e.message)), { code: 'unreachable' }); }
  finally { clearTimeout(t); }
  const text = await r.text();
  let j; try { j = JSON.parse(text); } catch { throw Object.assign(new Error(`Drive bridge answered HTTP ${r.status} without JSON (check the deployment URL and access "Anyone")`), { code: 'bad_response' }); }
  if (!j.ok) throw Object.assign(new Error('Drive bridge refused: ' + j.error + (j.message ? ' — ' + j.message : '')), { code: j.error });
  return j;
}
const ping = (cfg) => call(cfg, { action: 'ping' }, { timeoutMs: 30000 });
function put(cfg, { path, name, buf }) {
  return call(cfg, { action: 'put', path, name, sha256: crypto.createHash('sha256').update(buf).digest('hex'), data: buf.toString('base64') });
}
module.exports = { configured, ping, put };
