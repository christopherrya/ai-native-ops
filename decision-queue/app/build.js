'use strict';
// Builds "Decision Queue.app" into dist/, unsigned except for the ad-hoc
// signature macOS on Apple silicon needs before it will launch anything.
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const { packager } = require('@electron/packager');

const ROOT = path.join(__dirname, '..');

function buildSigner() {
  const outDir = path.join(__dirname, 'native', 'build');
  fs.mkdirSync(outDir, { recursive: true });
  const bin = path.join(outDir, 'dq-signer');
  execFileSync('/usr/bin/xcrun', ['swiftc', '-O', '-o', bin, path.join(__dirname, 'native', 'dq-signer.swift')], { stdio: 'inherit' });
  return bin;
}

async function main() {
  const signerBin = buildSigner();
  const electronVersion = require(path.join(ROOT, 'node_modules', 'electron', 'package.json')).version;
  const out = path.join(ROOT, 'dist');
  fs.rmSync(path.join(out, 'Decision Queue-darwin-' + process.arch), { recursive: true, force: true });
  const [dir] = await packager({
    dir: __dirname,
    out,
    name: 'Decision Queue',
    executableName: 'Decision Queue',
    appBundleId: 'com.decisionqueue.app',
    appCategoryType: 'public.app-category.productivity',
    platform: 'darwin',
    arch: process.arch,
    electronVersion,
    // Packager also looks for an Icon Composer ".icon" file and warns when there
    // is none. That warning is harmless: icon.icns is used, and it lands in the
    // app as Contents/Resources/electron.icns.
    icon: path.join(__dirname, 'icons', 'icon.icns'),
    ignore: [/make-icons\.js$/, /build\.js$/, /install\.sh$/, /icons\/icon\.png$/, /native\//],
    extraResource: [signerBin],
    protocols: [{ name: 'Decision Queue', schemes: ['decision-queue'] }],
    extendInfo: { LSUIElement: false, NSHumanReadableCopyright: 'MIT License' },
    overwrite: true,
    prune: false,
    asar: true,
  });
  const appPath = path.join(dir, 'Decision Queue.app');
  execFileSync('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', appPath], { stdio: 'inherit' });
  console.log(appPath);
}

main().catch((e) => { console.error(e); process.exit(1); });
