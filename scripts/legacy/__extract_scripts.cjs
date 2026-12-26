const fs = require('fs');
const path = require('path');
const root = __dirname;
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)];
console.log('scripts=' + scripts.length + ' lengths=' + scripts.map(s => s[2].length).join(','));
fs.writeFileSync(path.join(root, '__check_main.mjs'), scripts[1][2]);
fs.writeFileSync(path.join(root, '__check_inline.js'), scripts[0][2]);
