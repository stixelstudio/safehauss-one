// Deployment config. On GitHub Pages the pages talk to the Google Apps Script web app below.
// Run locally (npm start) they talk to the Node server on the same origin.
// The /exec URL is not a secret: every request is still checked by the server (host code, link tokens).
window.SH_CONFIG = /\.github\.io$/.test(location.hostname)
  ? { api: 'https://script.google.com/macros/s/AKfycbwe5SetlyfUuZVcMLYZDOONUNhMwH1XuqMVwrxfNkPh75920fF7hduu24EsCfyExB-I/exec' }
  : {};
