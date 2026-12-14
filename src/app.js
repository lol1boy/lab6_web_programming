const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yaml');
const { db } = require('./db');
const linksRouter = require('./routes/links');
const { isValidCodeFormat } = require('./validators');

const app = express();

// 1. Парсер JSON
app.use(express.json());

// Перехоплення синтаксичних помилок невалідного JSON
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Некоректний синтаксис JSON у тілі запиту.',
      },
    });
  }
  return next(err);
});

// 2. Swagger UI із єдиного джерела правди — openapi.yaml
const openapiPath = path.join(__dirname, '..', 'openapi.yaml');
const openapiSpec = YAML.parse(fs.readFileSync(openapiPath, 'utf8'));
app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapiSpec));

// 3. Health check (перевірка сервера і бази даних)
app.get('/api/health', async (req, res) => {
  const timestamp = new Date().toISOString();
  try {
    await db.one('SELECT 1 AS ok');
    return res.status(200).json({
      status: 'ok',
      database: 'connected',
      timestamp,
    });
  } catch {
    return res.status(503).json({
      status: 'error',
      database: 'disconnected',
      timestamp,
    });
  }
});

// 4. CRUD та статистика посилань
app.use('/api/links', linksRouter);

// 5. Публічний маршрут перенаправлення за коротким кодом
app.get('/:code', async (req, res) => {
  const { code } = req.params;
  if (!isValidCodeFormat(code)) {
    return res.status(400).json({
      error: {
        code: 'INVALID_CODE',
        message: 'Некоректний формат короткого коду.',
      },
    });
  }

  const updated = await db.oneOrNone(
    `UPDATE links
     SET clicks = clicks + 1
     WHERE code = $1
     RETURNING original_url`,
    [code]
  );

  if (!updated) {
    return res.status(404).json({
      error: {
        code: 'LINK_NOT_FOUND',
        message: `Посилання з кодом '${code}' не знайдено.`,
      },
    });
  }

  res.set('Cache-Control', 'no-store');
  return res.redirect(302, updated.original_url);
});

// 6. Обробка неіснуючих маршрутів
app.use((req, res) => {
  res.status(404).json({
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: `Маршрут ${req.method} ${req.originalUrl} не існує.`,
    },
  });
});

// 7. Централізований обробник помилок
app.use((err, req, res, next) => {
  if (err.status) {
    return res.status(err.status).json({
      error: {
        code: err.code || 'REQUEST_ERROR',
        message: err.message,
      },
    });
  }

  console.error('Unhandled error:', err);
  return res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Внутрішня помилка сервера або бази даних.',
    },
  });
});

module.exports = app;