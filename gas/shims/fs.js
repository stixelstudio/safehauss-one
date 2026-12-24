'use strict';
// Apps Script has no file system. Anything that reaches here is a Node-only path (local staging filing, backups).
const no = (n) => () => { throw new Error('fs.' + n + ' is not available on Apps Script'); };
module.exports = { existsSync: () => false, readFileSync: no('readFileSync'), writeFileSync: no('writeFileSync'), mkdirSync: no('mkdirSync'), statSync: no('statSync') };
