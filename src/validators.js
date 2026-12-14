const crypto = require('node:crypto');

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const CODE_REGEX = /^[A-Za-z0-9_-]{4,20}$/;
const RESERVED_CODES = new Set(['api', 'docs', 'health', 'swagger', 'favicon.ico']);

function generateShortCode(length = 6) {
  let result = '';
  for (let i = 0; i < length; i += 1) {
    result += ALPHABET[crypto.randomInt(0, ALPHABET.length)];
  }
  return result;
}

function isValidCodeFormat(code) {
  return typeof code === 'string' && CODE_REGEX.test(code);
}

function isReservedCode(code) {
  return RESERVED_CODES.has(code.toLowerCase());
}

function validateUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0 || rawUrl.length > 2048) {
    return false;
  }

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  generateShortCode,
  isValidCodeFormat,
  isReservedCode,
  validateUrl,
};