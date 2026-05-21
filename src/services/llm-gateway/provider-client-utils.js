'use strict';

const { normalizeTextContent } = require('./content-utils');

function extractStreamDeltaParts(data) {
  const choice = data?.choices?.[0] || {};
  const delta = choice.delta || choice.message || {};
  const contentCandidates = [delta.content, delta.text, choice.text, data?.text];
  const reasoningCandidates = [
    delta.reasoning_content,
    delta.reasoning,
    delta.reasoning_text,
    choice.reasoning_content,
    choice.reasoning,
    data?.reasoning_content,
    data?.reasoning,
  ];

  let content = '';
  let reasoning = '';

  for (const candidate of contentCandidates) {
    const text = normalizeTextContent(candidate);
    if (text) {
      content = text;
      break;
    }
  }

  for (const candidate of reasoningCandidates) {
    const text = normalizeTextContent(candidate);
    if (text) {
      reasoning = text;
      break;
    }
  }

  return { content, reasoning };
}

function normalizeProviderError(error, timeoutMs = 60000) {
  const rawMessage = String(error?.message || error || '').trim();
  if (!rawMessage) {
    return new Error('AI provider request failed');
  }

  if (rawMessage === 'PROVIDER_REQUEST_ABORTED') {
    return new Error('AI provider request aborted by downstream client');
  }

  if (rawMessage === 'PROVIDER_REQUEST_TIMEOUT' || /timeout/i.test(rawMessage)) {
    return new Error(`AI provider request timeout after ${timeoutMs}ms`);
  }

  if (error?.name === 'AbortError') {
    return new Error(`AI provider request timeout after ${timeoutMs}ms`);
  }

  return error instanceof Error ? error : new Error(rawMessage);
}

async function readProviderErrorBody(response) {
  try {
    return await response.text();
  } catch (_) {
    return '';
  }
}

function getProviderModelId(provider, modelMode = 'standard') {
  if (provider?.selected_model_id) {
    return String(provider.selected_model_id || '').trim();
  }
  if (modelMode && typeof modelMode === 'object') {
    const explicitModelId = String(
      modelMode.modelId || modelMode.model_id || modelMode.id || ''
    ).trim();
    if (explicitModelId) {
      return explicitModelId;
    }
  }
  const normalizedMode = String(modelMode || 'standard').trim();
  if (normalizedMode === 'force_jailbreak') {
    return String(
      provider.force_jailbreak_model ||
        provider.jailbreak_model ||
        provider.standard_model ||
        provider.model ||
        ''
    ).trim();
  }
  if (normalizedMode === 'jailbreak') {
    return String(
      provider.jailbreak_model || provider.standard_model || provider.model || ''
    ).trim();
  }
  if (normalizedMode === 'compression') {
    return String(
      provider.compression_model || provider.standard_model || provider.model || ''
    ).trim();
  }
  return String(provider.standard_model || provider.model || '').trim();
}

module.exports = {
  extractStreamDeltaParts,
  normalizeProviderError,
  readProviderErrorBody,
  getProviderModelId,
};
