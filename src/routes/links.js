const express = require('express');
const { db } = require('../db');
const {
  generateShortCode,
  isValidCodeFormat,
  isReservedCode,
  validateUrl,
} = require('../validators');

const router = express.Router();

function formatLink(row) {
  const baseUrl = (process.env.BASE_URL || 'http://localhost:8080').replace(/\/+$/, '');
  return {
    code: row.code,
    originalUrl: row.original_url,
    shortUrl: `${baseUrl}/${row.code}`,
    clicks: row.clicks,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function createHttpError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

// POST /api/links — створити коротке посилання
router.post('/', async (req, res) => {
  if (!req.is('application/json') || !req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    throw createHttpError(400, 'INVALID_CONTENT_TYPE', 'Тіло запиту має бути JSON-об’єктом із заголовком Content-Type: application/json.');
  }

  const allowedKeys = new Set(['originalUrl', 'alias']);
  for (const key of Object.keys(req.body)) {
    if (!allowedKeys.has(key)) {
      throw createHttpError(400, 'UNKNOWN_FIELD', `Невідоме поле в тілі запиту: '${key}'.`);
    }
  }

  const { originalUrl, alias } = req.body;

  if (!validateUrl(originalUrl)) {
    throw createHttpError(400, 'INVALID_URL', 'Поле originalUrl має бути коректною HTTP або HTTPS адресою (до 2048 символів).');
  }

  if (alias !== undefined) {
    if (!isValidCodeFormat(alias)) {
      throw createHttpError(400, 'INVALID_ALIAS', 'Поле alias має містити від 4 до 20 символів: латинські літери, цифри, "-" або "_".');
    }
    if (isReservedCode(alias)) {
      throw createHttpError(409, 'RESERVED_ALIAS', `Код '${alias}' зарезервований системою.`);
    }

    try {
      const inserted = await db.one(
        `INSERT INTO links (code, original_url)
         VALUES ($1, $2)
         RETURNING code, original_url, clicks, created_at`,
        [alias, originalUrl]
      );
      return res
        .status(201)
        .location(`/api/links/${inserted.code}`)
        .json(formatLink(inserted));
    } catch (err) {
      if (err.code === '23505') {
        throw createHttpError(409, 'ALIAS_ALREADY_EXISTS', `Короткий код '${alias}' уже використовується.`);
      }
      throw err;
    }
  }

  // Автогенерація унікального 6-символьного коду з повторними спробами при колізії
  const maxAttempts = 5;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const generatedCode = generateShortCode(6);
    if (isReservedCode(generatedCode)) {
      continue;
    }

    try {
      const inserted = await db.one(
        `INSERT INTO links (code, original_url)
         VALUES ($1, $2)
         RETURNING code, original_url, clicks, created_at`,
        [generatedCode, originalUrl]
      );
      return res
        .status(201)
        .location(`/api/links/${inserted.code}`)
        .json(formatLink(inserted));
    } catch (err) {
      if (err.code === '23505') {
        continue;
      }
      throw err;
    }
  }

  throw createHttpError(500, 'CODE_GENERATION_FAILED', 'Не вдалося згенерувати унікальний короткий код.');
});

// GET /api/links — отримати всі посилання
router.get('/', async (req, res) => {
  const rows = await db.any(
    `SELECT code, original_url, clicks, created_at
     FROM links
     ORDER BY created_at DESC`
  );
  res.status(200).json(rows.map(formatLink));
});

// GET /api/links/:code — інформація про одне посилання
router.get('/:code', async (req, res) => {
  const { code } = req.params;
  if (!isValidCodeFormat(code)) {
    throw createHttpError(400, 'INVALID_CODE', 'Некоректний формат короткого коду.');
  }

  const row = await db.oneOrNone(
    `SELECT code, original_url, clicks, created_at
     FROM links
     WHERE code = $1`,
    [code]
  );

  if (!row) {
    throw createHttpError(404, 'LINK_NOT_FOUND', `Посилання з кодом '${code}' не знайдено.`);
  }

  res.status(200).json(formatLink(row));
});

// PATCH /api/links/:code — оновити цільову адресу
router.patch('/:code', async (req, res) => {
  const { code } = req.params;
  if (!isValidCodeFormat(code)) {
    throw createHttpError(400, 'INVALID_CODE', 'Некоректний формат короткого коду.');
  }

  if (!req.is('application/json') || !req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    throw createHttpError(400, 'INVALID_CONTENT_TYPE', 'Тіло запиту має бути JSON-об’єктом із заголовком Content-Type: application/json.');
  }

  const keys = Object.keys(req.body);
  if (keys.length !== 1 || keys[0] !== 'originalUrl') {
    throw createHttpError(400, 'INVALID_BODY', 'Для оновлення дозволено передавати лише поле originalUrl.');
  }

  const { originalUrl } = req.body;
  if (!validateUrl(originalUrl)) {
    throw createHttpError(400, 'INVALID_URL', 'Поле originalUrl має бути коректною HTTP або HTTPS адресою (до 2048 символів).');
  }

  const updated = await db.oneOrNone(
    `UPDATE links
     SET original_url = $1
     WHERE code = $2
     RETURNING code, original_url, clicks, created_at`,
    [originalUrl, code]
  );

  if (!updated) {
    throw createHttpError(404, 'LINK_NOT_FOUND', `Посилання з кодом '${code}' не знайдено.`);
  }

  res.status(200).json(formatLink(updated));
});

// DELETE /api/links/:code — видалити посилання
router.delete('/:code', async (req, res) => {
  const { code } = req.params;
  if (!isValidCodeFormat(code)) {
    throw createHttpError(400, 'INVALID_CODE', 'Некоректний формат короткого коду.');
  }

  const deletedCount = await db.result(
    'DELETE FROM links WHERE code = $1',
    [code],
    (r) => r.rowCount
  );

  if (deletedCount === 0) {
    throw createHttpError(404, 'LINK_NOT_FOUND', `Посилання з кодом '${code}' не знайдено.`);
  }

  res.status(204).send();
});

module.exports = router;