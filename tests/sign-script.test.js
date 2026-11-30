/* tools/shortcut/sign-on-mac.sh, run on Linux with stand-ins for the macOS-only commands.
 *   node tests/sign-script.test.js
 * Proves the script's own logic (branch, downloads, checksum, cross-check, messages, output location).
 * It can NOT prove Apple's `shortcuts sign` — that needs a real Mac signed into iCloud. */
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const SCRIPT = path.join(ROOT, 'tools', 'shortcut', 'sign-on-mac.sh');
let fails = 0, passes = 0;
const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('  FAIL:', msg); } };

const src = fs.readFileSync(SCRIPT, 'utf8');
console.log('Script content');
ok(/BRANCH="\$\{FORGE_BRANCH:-claude\/forge-renpho-adaptive-training-82zd02\}"/.test(src), 'defaults to the feature branch');
ok(!/\/main\//.test(src) && !/heads\/main/.test(src), 'never downloads from main');
ok(/raw\.githubusercontent\.com\/Sdrucker6637\/Workoutsite\/refs\/heads\/claude\/forge-renpho-adaptive-training-82zd02\/tools\/shortcut\/sign-on-mac\.sh \| sh/.test(src), 'header shows the one-line command for this branch');
ok(/shortcuts sign --mode anyone/.test(src), "signs with Apple's own tool");
ok(!/(read|ask).*(apple ?id|password)/i.test(src.replace(/never asks for, reads or stores your\s*\n?#?\s*Apple ID or password/i, '')) && !/security |keychain|osascript|defaults read/i.test(src), 'never prompts for, reads or stores Apple ID credentials');

/** Fake Mac: stub commands on PATH; curl serves files from the repo for the expected branch URL. */
function fakeMac(opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fakemac-'));
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  const home = path.join(dir, 'home');
  fs.mkdirSync(path.join(home, 'Desktop'), { recursive: true });
  const w = (name, body) => fs.writeFileSync(path.join(bin, name), '#!/bin/sh\n' + body + '\n', { mode: 0o755 });
  w('uname', `echo ${opts.os || 'Darwin'}`);
  const prefix = 'https://raw.githubusercontent.com/Sdrucker6637/Workoutsite/refs/heads/claude/forge-renpho-adaptive-training-82zd02/tools/shortcut/';
  w('curl', `url=""; out=""; while [ $# -gt 0 ]; do case "$1" in -o) out="$2"; shift 2;; -*) shift;; *) url="$1"; shift;; esac; done
echo "$url" >> "${dir}/requested"
case "$url" in ${prefix}*) f="${path.join(ROOT, 'tools', 'shortcut')}/\${url#${prefix}}";; *) exit 22;; esac
[ -f "$f" ] || exit 22
cp "$f" "$out"
${opts.corrupt ? 'case "$out" in *.unsigned.shortcut) echo garbage >> "$out";; esac' : ''}`);
  w('shasum', 'shift 2; sha256sum "$@"');
  w('plutil', `python3 -I -c 'import plistlib,sys; plistlib.load(open(sys.argv[1],"rb"))' "$2"`);
  w('open', `echo "open $*" >> "${dir}/opened"`);
  w('shortcuts', opts.noICloud
    ? `echo 'ERROR: Unrecognized attribute string flag' >&2; echo 'Error: In order to do this, you must be signed into iCloud.' >&2; exit 1`
    : `in=""; outp=""; while [ $# -gt 0 ]; do case "$1" in --input) in="$2"; shift 2;; --output) outp="$2"; shift 2;; *) shift;; esac; done; { printf 'AEA1'; cat "$in"; } > "$outp"; echo "signed $in" >> "${dir}/signed"`);
  // Without Node: a PATH that holds the shell tools but no `node` (it isn't in /usr/bin or /bin here).
  const env = { PATH: `${bin}:${opts.noNode ? '/usr/bin:/bin' : process.env.PATH}`, HOME: home };
  if (opts.noNode && spawnSync('sh', ['-c', 'command -v node'], { env }).status === 0) throw new Error('test setup: node found on the reduced PATH');
  const r = spawnSync('sh', [SCRIPT], { env, encoding: 'utf8' });
  const read = (f) => (fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), 'utf8') : '');
  return { r, out: r.stdout + r.stderr, home, dir, requested: read('requested'), opened: read('opened'), signed: read('signed') };
}

console.log('Success path');
{
  const m = fakeMac();
  const signedFile = path.join(m.home, 'Desktop', 'Forge-Health-Sync.shortcut');
  ok(m.r.status === 0, 'exits 0: ' + m.out.slice(-300));
  ok(fs.existsSync(signedFile) && fs.readFileSync(signedFile).slice(0, 4).toString() === 'AEA1', 'signed file written to ~/Desktop/Forge-Health-Sync.shortcut');
  ok(/claude\/forge-renpho-adaptive-training-82zd02\/tools\/shortcut\/Forge-Health-Sync\.unsigned\.shortcut/.test(m.requested) && !/\/main\//.test(m.requested), 'downloads from the feature branch only');
  ok(/Rebuilt from tools\/shortcut\/build\.js — identical/.test(m.out), 'rebuilds from source with Node and confirms it is identical');
  ok(/open -R .*Forge-Health-Sync\.shortcut/.test(m.opened), 'reveals the file in Finder for AirDrop');
  ok(/AirDrop/.test(m.out) && /Add Shortcut/.test(m.out), 'tells you how to get it onto the iPhone');
}
console.log('Without Node.js');
{
  const m = fakeMac({ noNode: true });
  ok(m.r.status === 0 && /skipped \(optional/.test(m.out), 'Node is optional: checksum-verified file is still signed');
}
console.log('Mac not signed into iCloud');
{
  const m = fakeMac({ noICloud: true });
  ok(m.r.status !== 0 && /isn’t signed into iCloud|isn't signed into iCloud/.test(m.out) && /System Settings/.test(m.out), 'clear instruction to sign in via System Settings');
  ok(!fs.existsSync(path.join(m.home, 'Desktop', 'Forge-Health-Sync.shortcut')), 'no file produced');
  ok(!/Unrecognized attribute/.test(m.out), "Apple's harmless warning lines are hidden on this path");
}
console.log('Corrupted download');
{
  const m = fakeMac({ corrupt: true });
  ok(m.r.status !== 0 && /Checksum mismatch/.test(m.out) && !m.signed, 'checksum mismatch → stops before signing');
}
console.log('Not a Mac');
{
  const m = fakeMac({ os: 'Linux' });
  ok(m.r.status !== 0 && /has to run on a Mac/.test(m.out), 'refuses to run elsewhere');
}

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
