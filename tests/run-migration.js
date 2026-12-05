/* Runs tests/migration.test.js with no manual setup and nothing left running.
 * Extracts the two old versions it needs (v5 = 5d64e76, previous release = f7f52cf) with `git archive` into a
 * temporary folder, serves them and this repository from this process (127.0.0.1:8765 / 8766 / 8767), runs the
 * suite in a fresh headless browser, then stops the servers and deletes the folder. All data lives in that
 * throwaway browser profile — no real Forge data is read or written.
 *   node tests/run-migration.js */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { spawn, execSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-migration-'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.md': 'text/markdown' };
const extract = (rev, dir) => { fs.mkdirSync(dir); execSync(`git archive ${rev} | tar -x -C "${dir}"`, { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'], shell: '/bin/sh' }); return dir; };
const roots = { 8765: ROOT, 8766: extract('5d64e76', path.join(TMP, 'v5')), 8767: extract('f7f52cf', path.join(TMP, 'prev')) };
const servers = Object.entries(roots).map(([port, root]) =>
  http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.normalize(path.join(root, p));
    if (!file.startsWith(root)) return res.writeHead(403).end();
    fs.readFile(file, (err, buf) => {
      if (err) return res.writeHead(404).end('not found');
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(buf);
    });
  }).listen(+port, '127.0.0.1')
);
const done = (code) => { servers.forEach((s) => s.close()); fs.rmSync(TMP, { recursive: true, force: true }); process.exit(code); };
const child = spawn(process.execPath, [path.join(__dirname, 'migration.test.js')], {
  stdio: 'inherit',
  env: Object.assign({}, process.env, { URL: 'http://localhost:8765/', OLD_URL: 'http://localhost:8766/', PREV_URL: 'http://localhost:8767/' }),
});
const timer = setTimeout(() => child.kill('SIGKILL'), 300e3);
child.on('exit', (code) => { clearTimeout(timer); done(code == null ? 1 : code); });
process.on('SIGINT', () => { child.kill('SIGKILL'); done(130); });
