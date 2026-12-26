// Ekstrak blok <script type="module"> dari index.html lalu cek sintaksnya.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const html = fs.readFileSync('web-ui/index.html', 'utf8');
const matches = [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)];
if (matches.length === 0) {
  console.log('Tidak ada blok module di index.html (mungkin sudah dipecah ke file).');
  process.exit(0);
}
let ok = 0;
matches.forEach((m, i) => {
  const file = `D:/temp/opencode/_inline_module_${i}.mjs`;
  fs.writeFileSync(file, m[1]);
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    ok += 1;
    console.log(`blok ${i}: OK (${m[1].length} byte)`);
  } catch (err) {
    console.log(`blok ${i}: GAGAL`);
    console.log(String(err.stderr || err.message).slice(0, 2000));
  }
});
console.log(`${ok}/${matches.length} blok module lolos cek sintaks`);
