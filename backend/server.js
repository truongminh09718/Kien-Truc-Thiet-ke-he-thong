require('./src/config/env');
const app = require('./src/app');
const { getDb, initDatabase, closeDb } = require('./src/config/database');
const { seedDatabase } = require('./src/seed/seedData');

const PORT = process.env.PORT || 5000;

// Initialize database schema & auto-seed if fewer than 45 cars exist
try {
  const db = getDb();
  initDatabase(db);
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM cars').get();
  if (!countRow || countRow.cnt < 40) {
    seedDatabase(db);
  }
  console.log('[Mucardi Backend] Database connected and schema initialized successfully.');
} catch (err) {
  console.error('[Mucardi Backend] Failed to connect to database:', err);
  process.exit(1);
}

// Start HTTP server
const server = app.listen(PORT, () => {
  console.log(`[FastCar Backend] Server running on http://localhost:${PORT}`);
  console.log(`[FastCar Backend] Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`[FastCar Backend] Health check: http://localhost:${PORT}/api/health`);
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.log(`[Mucardi Notice] Cổng ${PORT} đã có Server đang chạy sẵn! Bạn có thể mở ngay: http://localhost:${PORT}`);
    process.exit(0);
  } else {
    console.error('[FastCar Backend] Server error:', err);
    process.exit(1);
  }
});

// Graceful shutdown handling
function gracefulShutdown(signal) {
  console.log(`\n[FastCar Backend] Received ${signal}. Starting graceful shutdown...`);
  server.close(() => {
    console.log('[FastCar Backend] HTTP server closed.');
    try {
      closeDb();
      console.log('[FastCar Backend] Database connection closed.');
    } catch (err) {
      console.error('[FastCar Backend] Error closing database:', err);
    }
    process.exit(0);
  });

  // Force close if graceful shutdown hangs
  setTimeout(() => {
    console.error('[FastCar Backend] Could not close connections in time, forcefully shutting down.');
    process.exit(1);
  }, 5000);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

module.exports = server;
