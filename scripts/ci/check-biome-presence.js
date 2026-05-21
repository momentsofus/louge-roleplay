#!/usr/bin/env node
/**
 * @file scripts/ci/check-biome-presence.js
 * @description CI guard: only run Biome when project config and dependency are present.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const pkgPath = path.join(root, 'package.json');
const configFiles = ['biome.json', 'biome.jsonc'].map((name) => path.join(root, name));

function fail(message) {
  console.error(`FAIL ${message}`);
  process.exit(1);
}

function ok(message) {
  console.log(`OK   ${message}`);
}

if (!fs.existsSync(pkgPath)) fail('package.json missing');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

const configPath = configFiles.find((file) => fs.existsSync(file));
if (!configPath) fail('Biome config missing: expected biome.json or biome.jsonc');
ok(`Biome config found: ${path.relative(root, configPath)}`);

const version = pkg.devDependencies?.['@biomejs/biome'] || pkg.dependencies?.['@biomejs/biome'];
if (!version) fail('@biomejs/biome dependency missing from package.json');
ok(`@biomejs/biome dependency declared: ${version}`);

const scripts = pkg.scripts || {};
const hasUsableScript = ['check', 'lint', 'format:check'].some((name) =>
  /\bbiome\b/.test(String(scripts[name] || ''))
);
if (!hasUsableScript) fail('No package script references Biome; expected check/lint/format:check');
ok('Biome package script found');
