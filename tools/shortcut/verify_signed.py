"""Independently verify a signed Forge Health Sync shortcut before publishing it.

    python3 -I tools/shortcut/verify_signed.py shortcuts/Forge-Health-Sync.shortcut \
        tools/shortcut/Forge-Health-Sync.unsigned.shortcut --lzfse /path/to/lzfse

Checks (profile-0 Apple Encrypted Archive = signed, not encrypted):
  1. Certificate chain: leaf -> Apple System Integration CA 4 -> Apple Root CA - G3, each signature valid, and the
     root's SHA-256 fingerprint equals the one Apple publishes (support.apple.com/en-ie/121728).
  2. The ECDSA-P256 signature over the archive prologue verifies with the leaf certificate's key.
  3. The HMAC chain (root header -> cluster header -> segment data) recomputes exactly, so the signature covers
     every byte of the payload.
  4. The payload decompresses (LZFSE, Apple's reference `lzfse` tool) to the stated size and matches its SHA-256.
  5. The Apple Archive holds exactly one file, Shortcut.wflow, and it equals the unsigned source in every key and
     value except WFWorkflowClientVersion (stamped by Apple's signing tool).
  6. Only api.github.com is contacted, no scripting / open-URL / run-shortcut actions, and nothing token-like.
Needs: Python `cryptography`; an `lzfse` binary for step 4-6 (github.com/lzfse/lzfse, `make`).
Format notes follow the open-source libNeoAppleArchive (github.com/0xilis/libshortcutsign).
"""
import argparse, hashlib, hmac, os, plistlib, re, struct, subprocess, sys, tempfile

from cryptography import x509
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

APPLE_ROOT_G3_SHA256 = '63343ABFB89A6A03EBB57E9B3F5FA7BE7C4F5C756F3017B3A8C488C3653E9179'
ALLOWED_DIFFERENCES = {'/WFWorkflowClientVersion'}
results = []


def check(ok, label):
    results.append((bool(ok), label))
    print(('  PASS  ' if ok else '  FAIL  ') + label)
    return ok


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('signed')
    ap.add_argument('unsigned')
    ap.add_argument('--lzfse', help='path to Apple\'s reference lzfse binary')
    a = ap.parse_args()
    b = open(a.signed, 'rb').read()
    print(f'{a.signed}: {len(b)} bytes, sha256 {hashlib.sha256(b).hexdigest()}')

    # ── layout ──
    check(b[:4] == b'AEA1', 'Apple Encrypted Archive (AEA1)')
    profile = int.from_bytes(b[4:7], 'little')
    check(profile == 0, f'profile 0: signed, not encrypted (got {profile})')
    auth_len = struct.unpack_from('<I', b, 8)[0]
    o = 12
    auth = b[o:o + auth_len]; o += auth_len
    o_sig = o; sig_field = b[o:o + 128]; o += 128
    seed = b[o:o + 32]; o += 32
    salt = b[o:o + 32]; o += 32
    root_mac = b[o:o + 32]; o += 32
    root = b[o:o + 48]; o += 48
    c0_mac = b[o:o + 32]; o += 32
    o_clusters = o
    orig_size, _enc, _seg, segs_per, comp, cksum = struct.unpack_from('<QQIIBB', root, 0)

    # ── 1. certificate chain ──
    chain = [x509.load_der_x509_certificate(c) for c in plistlib.loads(auth)['SigningCertificateChain']]
    check(len(chain) == 3, 'three certificates in the chain')
    for child, parent in zip(chain, chain[1:]):
        try:
            parent.public_key().verify(child.signature, child.tbs_certificate_bytes, ec.ECDSA(child.signature_hash_algorithm))
            ok = child.issuer == parent.subject
        except InvalidSignature:
            ok = False
        check(ok, f'"{child.subject.rfc4514_string()}" is signed by "{parent.subject.rfc4514_string()}"')
    root_fp = chain[-1].fingerprint(hashes.SHA256()).hex().upper()
    check(root_fp == APPLE_ROOT_G3_SHA256, f'root is Apple Root CA - G3 (fingerprint {root_fp[:16]}…)')
    bc = chain[0].extensions.get_extension_for_class(x509.BasicConstraints).value
    ku = chain[0].extensions.get_extension_for_class(x509.KeyUsage).value
    check(not bc.ca and ku.digital_signature, 'leaf certificate is a non-CA signing certificate')
    print(f'        leaf valid {chain[0].not_valid_before_utc:%Y-%m-%d} → {chain[0].not_valid_after_utc:%Y-%m-%d}')

    # ── 2. archive signature ──
    leaf = chain[0].public_key()
    der_len = sig_field[1] + 2 if sig_field[0] == 0x30 else 0
    zeroed = b[:o_sig] + bytes(128) + b[o_sig + 128:]
    try:
        leaf.verify(sig_field[:der_len], zeroed[:o_clusters], ec.ECDSA(hashes.SHA256()))
        sig_ok = all(x == 0 for x in sig_field[der_len:])
    except (InvalidSignature, ValueError):
        sig_ok = False
    check(sig_ok, 'ECDSA-P256 signature over the archive prologue verifies with the leaf key')

    # ── 3. HMAC chain ──
    pub = leaf.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    hk = lambda key, info, s=None: HKDF(algorithm=hashes.SHA256(), length=32, salt=s, info=info).derive(key)
    mac = lambda key, d1, d2=b'': hmac.new(key, d2 + d1 + struct.pack('<Q', len(d2)), hashlib.sha256).digest()
    main_key = hk(seed, b'AEA_AMK' + bytes(4) + pub, salt)
    check(mac(hk(main_key, b'AEA_RHEK'), root, c0_mac + auth) == root_mac, 'root-header HMAC')
    ck_len = {0: 0, 1: 8, 2: 32}[cksum]
    hdr_len = (8 + ck_len) * segs_per
    seg_hdrs = b[o:o + hdr_len]; o += hdr_len
    cl_macs = b[o:o + 32 * (1 + segs_per)]; o += 32 * (1 + segs_per)
    ck = hk(main_key, b'AEA_CK' + struct.pack('<I', 0))
    check(mac(hk(ck, b'AEA_CHEK'), seg_hdrs, cl_macs) == c0_mac, 'cluster-header HMAC')
    segments = []
    for i in range(segs_per):
        so, sc = struct.unpack_from('<II', seg_hdrs, (8 + ck_len) * i)
        if not sc:
            break
        data = b[o:o + sc]; o += sc
        sh = seg_hdrs[(8 + ck_len) * i + 8:(8 + ck_len) * (i + 1)]
        check(mac(hk(ck, b'AEA_SK' + struct.pack('<I', i)), data) == cl_macs[32 * (1 + i):32 * (2 + i)], f'segment {i} HMAC')
        segments.append((so, sc, sh, data))
    check(o == len(b), f'every byte accounted for ({o} of {len(b)})')

    # ── 4–6. payload ──
    if not a.lzfse:
        print('  SKIP  payload comparison (pass --lzfse to decompress)')
    else:
        with tempfile.TemporaryDirectory() as td:
            inner = b''
            for i, (so, sc, sh, data) in enumerate(segments):
                if so == sc:
                    inner += data
                    continue
                ci, co = os.path.join(td, f's{i}'), os.path.join(td, f'o{i}')
                open(ci, 'wb').write(data)
                subprocess.run([a.lzfse, '-decode', '-i', ci, '-o', co], check=True)
                plain = open(co, 'rb').read()
                check(len(plain) == so and hashlib.sha256(plain).digest() == sh, f'segment {i} decompresses to its stated size and SHA-256')
                inner += plain
        check(len(inner) == orig_size, f'payload size {len(inner)} = {orig_size}')
        entries, off = [], 0
        while off < len(inner):
            hsize = struct.unpack_from('<H', inner, off + 4)[0]
            p, end, fields, blobs = off + 6, off + hsize, {}, []
            while p < end:
                key, t = inner[p:p + 3].decode(), chr(inner[p + 3]); p += 4
                if t == '*': fields[key] = True
                elif t in '1248': fields[key] = int.from_bytes(inner[p:p + int(t)], 'little'); p += int(t)
                elif t == 'P': n = struct.unpack_from('<H', inner, p)[0]; fields[key] = inner[p + 2:p + 2 + n].decode(); p += 2 + n
                elif t in 'ABC': w = {'A': 2, 'B': 4, 'C': 8}[t]; blobs.append((key, int.from_bytes(inner[p:p + w], 'little'))); p += w
                elif t in 'ST': p += {'S': 8, 'T': 12}[t]
                elif t == 'F': p += 4
                else: raise SystemExit(f'unknown Apple Archive field type {t!r}')
            off = end
            for key, size in blobs:
                fields['_' + key] = inner[off:off + size]; off += size
            entries.append(fields)
        files = [e for e in entries if e.get('TYP') == ord('F')]
        check(len(entries) == 2 and len(files) == 1 and files[0].get('PAT') == 'Shortcut.wflow', 'archive holds exactly one file: Shortcut.wflow')
        signed_wf = plistlib.loads(files[0]['_DAT'])
        original = plistlib.load(open(a.unsigned, 'rb'))
        diffs = []

        def walk(x, y, p):
            if type(x) is not type(y):
                diffs.append(p); return
            if isinstance(x, dict):
                for k in set(x) | set(y):
                    if k not in x or k not in y: diffs.append(p + '/' + k)
                    else: walk(x[k], y[k], p + '/' + k)
            elif isinstance(x, list):
                if len(x) != len(y): diffs.append(p)
                for i, (u, v) in enumerate(zip(x, y)): walk(u, v, f'{p}[{i}]')
            elif x != y:
                diffs.append(p)
        walk(original, signed_wf, '')
        check(len(signed_wf['WFWorkflowActions']) == len(original['WFWorkflowActions']), f"same number of actions ({len(signed_wf['WFWorkflowActions'])})")
        check(set(diffs) <= ALLOWED_DIFFERENCES, 'identical to the unsigned source except ' + ', '.join(sorted(ALLOWED_DIFFERENCES)) + (f' — UNEXPECTED: {sorted(set(diffs) - ALLOWED_DIFFERENCES)}' if set(diffs) - ALLOWED_DIFFERENCES else ''))
        strings = []

        def collect(x):
            if isinstance(x, dict): [collect(v) for v in x.values()]
            elif isinstance(x, list): [collect(v) for v in x]
            elif isinstance(x, str): strings.append(x)
        collect(signed_wf)
        hosts = {re.sub(r'^[a-z]+://', '', u).split('/')[0] for s in strings for u in re.findall(r'[a-z][a-z0-9+.-]*://[^\s"<>]*', s, re.I)}
        check(hosts == {'api.github.com'}, f'only contacts api.github.com ({sorted(hosts)})')
        ids = {x['WFWorkflowActionIdentifier'] for x in signed_wf['WFWorkflowActions']}
        check(not [i for i in ids if re.search(r'javascript|ssh|shell|openurl|runworkflow|runshortcut', i)], 'no scripting, open-URL or run-shortcut actions')
        check(not [s for s in strings if re.search(r'ghp_|gho_|ghu_|ghs_|ghr_|github_pat_|bearer\s+[A-Za-z0-9]{8}', s, re.I)], 'no token-like strings')
    failed = [l for ok, l in results if not ok]
    print(f'\n{len(results) - len(failed)} passed, {len(failed)} failed')
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
