'use strict';

function maskApiKey(apiKey = '') {
  const raw = String(apiKey || '').trim();
  if (!raw) {
    return '';
  }
  if (raw.length <= 8) {
    return `${raw.slice(0, 2)}***${raw.slice(-2)}`;
  }
  return `${raw.slice(0, 4)}***${raw.slice(-4)}`;
}

function normalizeBaseUrl(baseUrl = '') {
  return String(baseUrl || '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/v1$/i, '');
}

function pickDefaultModel(models = []) {
  if (!Array.isArray(models) || models.length === 0) {
    return '';
  }

  const preferredPatterns = ['claude-sonnet', 'gpt-5', 'claude', 'gemini', 'grok', 'glm', 'qwen'];

  for (const pattern of preferredPatterns) {
    const matched = models.find((model) =>
      String(model || '')
        .toLowerCase()
        .includes(pattern)
    );
    if (matched) {
      return matched;
    }
  }

  return models[0];
}

function buildModelOptions(models = []) {
  return models
    .map((modelId) => {
      const id = String(modelId || '').trim();
      if (!id) {
        return null;
      }
      const displayName = id
        .split('/')
        .pop()
        .replace(/[-_]+/g, ' ')
        .replace(/\b\w/g, (char) => char.toUpperCase());
      return {
        id,
        label: displayName || id,
        searchText: `${displayName} ${id}`.toLowerCase(),
      };
    })
    .filter(Boolean);
}

function resolveProviderModels(provider = {}) {
  const legacyModels = [
    provider.standard_model,
    provider.jailbreak_model,
    provider.force_jailbreak_model,
    provider.compression_model,
    provider.model,
  ]
    .map((item) => String(item || '').trim())
    .filter(Boolean);
  const uniqueLegacyModels = [...new Set(legacyModels)];
  const raw = provider.available_models_json;
  if (!raw) {
    return uniqueLegacyModels;
  }

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return uniqueLegacyModels;
    }
    const parsedModels = parsed.map((item) => String(item || '').trim()).filter(Boolean);
    return parsedModels.length ? [...new Set(parsedModels)] : uniqueLegacyModels;
  } catch (_error) {
    return uniqueLegacyModels;
  }
}

function ensurePositiveInteger(value, fallback) {
  const normalized = Number(value);
  if (!Number.isFinite(normalized) || normalized <= 0) {
    return fallback;
  }
  return Math.floor(normalized);
}

function ensureNonNegativeNumber(value, fallback = 0) {
  const normalized = Number(value);
  if (!Number.isFinite(normalized) || normalized < 0) {
    return fallback;
  }
  return normalized;
}

function validateContextWindow(maxContextTokens, trimContextTokens) {
  if (trimContextTokens >= maxContextTokens) {
    throw new Error(
      'CONTEXT_WINDOW_INVALID: trim_context_tokens must be smaller than max_context_tokens'
    );
  }
}

module.exports = {
  maskApiKey,
  normalizeBaseUrl,
  pickDefaultModel,
  buildModelOptions,
  resolveProviderModels,
  ensurePositiveInteger,
  ensureNonNegativeNumber,
  validateContextWindow,
};
