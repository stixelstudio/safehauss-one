'use strict';
// Platform seam: the only place that differs between the Node server and Google Apps Script.
// Node: local disk + node:sqlite (src/platform-node.js). Apps Script: Drive + sql.js (gas/platform-gas.js).
// Interface: openDatabase(file), schemaSql(), blobPut(cfg, key, buf, mime) -> stored key, blobGet(cfg, key) -> Buffer|null, assetExists(rel)
let impl = null;
module.exports = {
  use(p) { impl = p; },
  get() { return impl || (impl = require('./platform-node')); },
};
