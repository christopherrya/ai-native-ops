'use strict';
// The page you sign on. The main page is a React build in public/ (source in
// web/), and signing happens only on public/sign.html, a plain page with no
// npm code.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { tempHome } = require('./helpers');

tempHome();
const { createServer } = require('../server');
const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const WEB = path.join(ROOT, 'web');

let server, port;
function get(p) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: p, headers: { Host: `localhost:${port}` } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks), headers: res.headers }));
    }).on('error', reject);
  });
}
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const built = (ext) => fs.readdirSync(PUBLIC).filter((f) => f.startsWith('app-') && f.endsWith(ext));
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
}
const SRC = walk(path.join(WEB, 'src')).filter((f) => /\.(tsx?|css)$/.test(f));

test.before(async () => { server = await createServer({ port: 0 }); port = server.address().port; });
test.after(() => server.close());

test('no logo images: the signing page has a plain text wordmark', async () => {
  const html = read(PUBLIC, 'sign.html');
  assert.match(html, /<p class="wordmark">Decision Queue<\/p>/);
  assert.doesNotMatch(html, /<img/);
  assert.deepEqual(fs.readdirSync(PUBLIC).filter((f) => f.endsWith('.svg')), []);
  const page = await get('/sign.html');
  assert.equal(page.status, 200);
  assert.match(page.headers['content-security-policy'], /default-src 'self'/);
});

test('colors are mapped to the shadcn variable names, one accent, one font', async () => {
  const css = read(WEB, 'src', 'index.css');
  const tokens = {
    '--background': '#FFFFFF', '--foreground': '#0A0014', '--muted-foreground': '#63606B', '--border': '#E5E2E8',
    '--primary': '#4F46E5', '--primary-foreground': '#FFFFFF', '--ring': '#4F46E5',
  };
  for (const [name, value] of Object.entries(tokens)) assert.match(css, new RegExp(name + ':\\s*' + value + ';'), name);
  // Neutral grays for everything but the accent.
  assert.match(css, /--muted:\s*#F5F5F6;/);
  assert.match(css, /--accent:\s*#F5F5F6;/);
  // One font: the system font.
  assert.match(css, /--font-sans: -apple-system, BlinkMacSystemFont/);
  assert.doesNotMatch(css, /Proxima|Inter\b|@font-face/);
  // The build carries the tokens through.
  const out = (await get('/' + built('.css')[0])).body.toString();
  assert.match(out, /--primary:\s*#4f46e5/i);
});

test('no inline code, and nothing is loaded from another site', async () => {
  for (const page of ['index.html', 'sign.html']) {
    const html = read(PUBLIC, page);
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i, page + ': inline script');
    assert.doesNotMatch(html, /<style|\sstyle=|\son[a-z]+=/i, page + ': inline style or handler');
    const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
    for (const ref of refs) {
      if (ref === '/') continue;
      assert.match(ref, /^\/[\w.-]+$/, page + ': local file ' + ref);
      assert.equal((await get(ref)).status, 200, ref);
    }
  }
  assert.deepEqual([...read(PUBLIC, 'index.html').matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]).sort(), ['/' + built('.css')[0], '/' + built('.js')[0]].sort());
  for (const f of ['sign.js', 'sign.css']) {
    assert.doesNotMatch(read(PUBLIC, f), /@import|url\(\s*['"]?(https?:|\/\/)|innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/, f);
  }
  for (const f of SRC) assert.doesNotMatch(read(f), /dangerouslySetInnerHTML|innerHTML|\beval\(|new Function|https?:\/\/(?!localhost)/, f);
  for (const f of built('.css')) assert.doesNotMatch(read(PUBLIC, f), /@import|url\(\s*['"]?(https?:|\/\/)/, f);
  const page = await get('/');
  assert.match(page.headers['content-security-policy'], /script-src 'self'/);
  assert.match(page.headers['content-security-policy'], /style-src 'self'/);
});

test('the shortcuts and card parts are all still there', () => {
  const queue = read(WEB, 'src', 'lib', 'queue.ts');
  for (const key of ["'j'", "'k'", "'s'", "'v'", "'n'", "'e'", "'Enter'", '[1-4]']) assert.ok(queue.includes(key), 'shortcut ' + key);
  const app = read(WEB, 'src', 'App.tsx');
  assert.ok(app.includes("'Escape'"), 'escape leaves a text box');
  assert.ok(app.includes("e.key === 'Enter'"), 'enter signs in the review');
  const card = read(WEB, 'src', 'components', 'DecisionCard.tsx');
  for (const part of ['Evidence ↗', 'Exact text', 'to send it', 'Recommended', "agent's own session", 'Blocks ']) assert.ok(card.includes(part), part);
  const sign = read(PUBLIC, 'sign.js');
  for (const part of ["userVerification: 'required'", "rpId: 'localhost'", "residentKey: 'preferred'"]) assert.ok(sign.includes(part), part);
});

test('dark mode follows the system, wide screens get two columns, motion can be turned off', () => {
  const css = read(WEB, 'src', 'index.css');
  assert.match(css, /@media \(prefers-color-scheme: dark\) \{\s*:root \{/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(read(PUBLIC, 'sign.css'), /@media \(prefers-color-scheme: dark\)/);
  assert.match(read(WEB, 'src', 'App.tsx'), /min-\[1100px\]:grid-cols-\[minmax\(0,1fr\)_380px\]/);
  // Components take colors from tokens; literal hex colors live only in index.css.
  for (const f of SRC.filter((x) => x.endsWith('.tsx'))) assert.doesNotMatch(read(f), /#[0-9a-fA-F]{3,6}\b/, f);
  // No gradients, glows or shadows. One exception: the wash behind the sample view.
  const wash = /\/\* Sample view only[\s\S]*?\*\/\s*\.sample-wash \{[^}]*\}/;
  assert.match(css, wash);
  for (const f of SRC) assert.doesNotMatch(read(f).replace(wash, ''), /gradient|shadow-(?:sm|md|lg|xl|2xl)|drop-shadow|blur-/, f);
});

test('only the plain signing page calls the passkey API', () => {
  assert.match(read(PUBLIC, 'sign.js'), /navigator\.credentials\.get/);
  for (const f of SRC) assert.doesNotMatch(read(f), /navigator\.credentials|PublicKeyCredential/, f);
  for (const f of built('.js')) assert.doesNotMatch(read(PUBLIC, f), /navigator\.credentials/, f);
  // The signing page takes its job only from the URL fragment, and clears it.
  const sign = read(PUBLIC, 'sign.js');
  assert.ok(sign.includes('/^#job=([A-Za-z0-9_-]+)$/'));
  assert.ok(sign.includes("history.replaceState(null, '', location.pathname)"));
});

test('the build in public/ is the one the source makes', () => {
  // public/ is committed so the server needs no build step. Each file Vite
  // copies from web/public must match its source.
  for (const f of fs.readdirSync(path.join(WEB, 'public'))) {
    assert.equal(read(PUBLIC, f), read(WEB, 'public', f), f + ' is stale: run npm run build');
  }
  assert.equal(built('.js').length, 1, 'one app bundle');
  assert.equal(built('.css').length, 1, 'one stylesheet');
});
