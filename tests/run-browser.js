/* Runs every browser suite over real HTTP (service worker, offline cache and image loading need it).
 * Serves the repo from this process on 127.0.0.1:8765, runs each suite against it, then stops.
 *   node tests/run-browser.js            # all browser suites except migration (needs an old-version worktree)
 *   node tests/run-browser.js body-ui    # just one */
const http = require('http'), fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const PORT = +process.env.PORT || 8765;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.md': 'text/markdown', '.txt': 'text/plain' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT)) return res.writeHead(403).end();
  fs.readFile(file, (err, buf) => {
    if (err) return res.writeHead(404).end('not found');
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : buf);
  });
});
// migration.test.js needs a worktree of an older version on :8766 and runs separately (see README).
const suites = process.argv.slice(2).length ? process.argv.slice(2) : ['e2e', 'features', 'settypes', 'food', 'diary', 'scan', 'v6', 'offline', 'customize', 'body-ui', 'plan-ui', 'progression-ui', 'techniques-ui', 'tech-edits-ui', 'describe-ui', 'biometrics-ui', 'exercise-how-ui', 'intel-ui', 'intel-visual-ui', 'session-ui', 'search-ui', 'widget-ui'];
server.listen(PORT, '127.0.0.1', async () => {
  const results = [];
  for (const s of suites) {
    const code = await new Promise((resolve) => {
      const child = spawn(process.execPath, [path.join(__dirname, s + '.test.js')], { env: Object.assign({}, process.env, { URL: `http://localhost:${PORT}/`, REAL_SERVER: '1' }), stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      child.stdout.on('data', (d) => (out += d));
      child.stderr.on('data', (d) => (out += d));
      const timer = setTimeout(() => child.kill('SIGKILL'), 240e3);
      child.on('close', (c) => {
        clearTimeout(timer);
        const pass = (out.match(/✓/g) || []).length;
        const fails = out.split('\n').filter((l) => /FAIL|Error|failed/.test(l) && !/0 failed/.test(l));
        results.push({ s, code: c, pass, fails });
        console.log(`\n=== ${s}: exit ${c} · ${pass} checks passed`);
        fails.slice(0, 15).forEach((l) => console.log('   ' + l.slice(0, 240)));
        resolve(c);
      });
    });
  }
  server.close();
  const bad = results.filter((r) => r.code !== 0);
  console.log(`\n${results.length - bad.length}/${results.length} suites passed${bad.length ? ' — failing: ' + bad.map((r) => r.s).join(', ') : ''}`);
  process.exit(bad.length ? 1 : 0);
});
