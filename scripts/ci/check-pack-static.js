#!/usr/bin/env node
/**
 * @file scripts/ci/check-pack-static.js
 * @description Validate npm pack contents statically. Does not call servers or upstream services.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..', '..');
const requiredEntries = [
  'package.json',
  'src/server.js',
  'src/server-helpers/assets.js',
  'src/views/layout.ejs',
  'public/styles/site-pages.css',
  'public/styles/shared-feedback.css',
  'public/js/generated/admin.bundle.js',
  'public/js/generated/chat.bundle.js',
  'public/js/generated/notification.bundle.js',
  'scripts/build-css.js',
  'scripts/build-js.js',
];
const forbiddenPatterns = [
  /^\.env$/,
  /^\.env\.(?!example$).+/,
  /^node_modules\//,
  /^logs\//,
  /^data\//,
  /^backups\//,
  /^public\/uploads\/characters\/(?!\.gitkeep$)/,
  /(?:^|\/)\.git(?:\/|$)/,
  /\.log$/,
];

function fail(message) {
  console.error(`FAIL ${message}`);
  process.exitCode = 1;
}

function ok(message) {
  console.log(`OK   ${message}`);
}

let packJson;
try {
  const output = execFileSync('npm', ['pack', '--dry-run', '--json'], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  packJson = JSON.parse(output)[0];
} catch (error) {
  console.error(error.stdout || error.stderr || error.message);
  fail('npm pack --dry-run --json failed');
}

const files = new Set((packJson?.files || []).map((entry) => entry.path));
if (!files.size) fail('npm pack dry-run returned no files');
else ok(`npm pack dry-run listed ${files.size} files`);

for (const entry of requiredEntries) {
  if (!files.has(entry)) fail(`pack missing required entry: ${entry}`);
  else ok(`pack includes required entry: ${entry}`);
}

for (const entry of files) {
  for (const pattern of forbiddenPatterns) {
    if (pattern.test(entry)) fail(`pack includes forbidden entry: ${entry}`);
  }
}
ok('forbidden pack entry scan completed');

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
if (packJson?.version !== pkg.version)
  fail(`pack version ${packJson?.version} does not match package.json ${pkg.version}`);
else ok(`pack version matches package.json: ${pkg.version}`);

if (process.exitCode) process.exit(process.exitCode);
