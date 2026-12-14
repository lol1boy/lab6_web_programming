require('dotenv').config();
const app = require('./app');
const { db } = require('./db');

const PORT = Number(process.env.PORT) || 8080;

async function start() {
  try {
    await db.one('SELECT 1 AS connected');
    console.log('Connected to PostgreSQL successfully');
  } catch (err) {
    console.warn('Warning: PostgreSQL is not reachable at startup:', err.message);
  }

  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`Swagger UI available at http://localhost:${PORT}/docs`);
  });
}

start();