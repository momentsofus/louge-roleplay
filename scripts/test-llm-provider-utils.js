#!/usr/bin/env node
'use strict';

const assert = require('assert/strict');
const { normalizeBaseUrl } = require('../src/services/llm-provider/utils');

const cases = [
  ['https://api.example.com', 'https://api.example.com'],
  ['https://api.example.com/', 'https://api.example.com'],
  ['https://api.example.com//', 'https://api.example.com'],
  ['https://api.example.com/v1', 'https://api.example.com'],
  ['https://api.example.com/v1/', 'https://api.example.com'],
  [' https://api.example.com/V1/ ', 'https://api.example.com'],
  ['https://api.example.com/openai/v1', 'https://api.example.com/openai'],
];

for (const [input, expected] of cases) {
  assert.equal(normalizeBaseUrl(input), expected, `normalizeBaseUrl(${input})`);
}

console.log('normalizeBaseUrl tests passed');
