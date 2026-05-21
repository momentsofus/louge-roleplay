#!/usr/bin/env node
/**
 * @file scripts/ci/check-static-assets.js
 * @description Static asset CI guard for Louge. Read-only, no server calls.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..', '..');
const requiredAssets = [
  'public/styles/site-pages.css',
  'public/styles/shared-feedback.css',
  'public/js/generated/admin.bundle.js',
  'public/js/generated/chat.bundle.js',
  'public/js/generated/notification.bundle.js',
  'public/js/layout-bootstrap.js',
  'public/js/profile-page.js',
  'public/js/register-page.js',
];

function _rel(file) {
  return path.relative(root, file).replace(/\\/g, '/');
}

function fail(message) {
  console.error(`FAIL ${message}`);
  process.exitCode = 1;
}

function ok(message) {
  console.log(`OK   ${message}`);
}

function git(args) {
  try {
    return execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch (_) {
    return '';
  }
}

for (const asset of requiredAssets) {
  const absolute = path.join(root, asset);
  if (!fs.existsSync(absolute)) {
    fail(`required asset missing: ${asset}`);
    continue;
  }
  const stat = fs.statSync(absolute);
  if (!stat.isFile() || stat.size <= 0) fail(`required asset is empty or not a file: ${asset}`);
  else ok(`asset exists: ${asset}`);
}

const viewDir = path.join(root, 'src/views');
const viewFiles = fs
  .readdirSync(viewDir)
  .filter((name) => name.endsWith('.ejs'))
  .map((name) => path.join(viewDir, name));
const viewsText = viewFiles.map((file) => fs.readFileSync(file, 'utf8')).join('\n');

for (const asset of requiredAssets) {
  const assetPath = `/${asset}`;
  if (
    !viewsText.includes(`assetUrl('${assetPath}')`) &&
    !viewsText.includes(`assetUrl("${assetPath}")`)
  ) {
    // Not every asset is referenced directly in EJS; generated bundles and key entrypoints should be.
    if (
      /generated|site-pages|shared-feedback|layout-bootstrap|profile-page|register-page/.test(asset)
    ) {
      fail(`asset is not referenced through assetUrl in src/views: ${assetPath}`);
    }
  } else {
    ok(`assetUrl reference found: ${assetPath}`);
  }
}

const manualVersionMatches = viewsText.match(/\?v=/g) || [];
if (manualVersionMatches.length) {
  fail('manual ?v= found in EJS views; use assetUrl()/assetVersion() instead');
} else {
  ok('no manual ?v= in EJS views');
}

const assetsHelperPath = path.join(root, 'src/server-helpers/assets.js');
const helper = fs.existsSync(assetsHelperPath) ? fs.readFileSync(assetsHelperPath, 'utf8') : '';
for (const token of [
  'function assetUrl',
  'function assetVersion',
  'buildFileFingerprint',
  'config.assetVersion',
]) {
  if (!helper.includes(token)) fail(`assets helper missing token: ${token}`);
  else ok(`assets helper token found: ${token}`);
}

const changed = git(['diff', '--name-only', '--cached'])
  .split('\n')
  .filter(Boolean)
  .concat(git(['diff', '--name-only']).split('\n').filter(Boolean));
const uniqueChanged = [...new Set(changed)];
const changedSourceAssets = uniqueChanged.filter((file) =>
  /^(public\/styles\/site-pages\/|public\/styles\/site-pages\.src\.css|public\/js\/chat\/|public\/js\/admin\/)/.test(
    file
  )
);

if (changedSourceAssets.length) {
  const changedBuiltAssets = uniqueChanged.filter((file) =>
    /^(public\/styles\/site-pages\.css|public\/js\/generated\/.*\.bundle\.js)$/.test(file)
  );
  if (!changedBuiltAssets.length) {
    console.log(
      'WARN source asset files changed but generated bundle/css not detected in local working tree:'
    );
    changedSourceAssets.forEach((file) => {
      console.log(`WARN - ${file}`);
    });
    console.log('WARN CI build job will run npm run build and fail if generated output is stale.');
  }
}

if (process.exitCode) process.exit(process.exitCode);
