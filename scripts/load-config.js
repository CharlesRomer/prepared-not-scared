// Loads site/funnel/config.js (a browser file that sets window.PNS_CONFIG) into Node.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
module.exports = function loadConfig() {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'site', 'funnel', 'config.js'), 'utf8'), sandbox);
  return JSON.parse(JSON.stringify(sandbox.window.PNS_CONFIG)); // plain objects (not the vm realm's)
};
