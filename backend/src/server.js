require('dotenv').config();
const { connectDB } = require('./config/db');
const { createApp } = require('./app');
const { runSeed } = require('./services/seedService');
const { captureUtilisationSnapshots } = require('./services/snapshotService');
const SYSTEM_CONFIG = require('./config/systemConfig');

async function start() {
  if (!process.env.JWT_SECRET) {
    console.warn('[WARN] JWT_SECRET not set in env. Using development fallback — set JWT_SECRET in production!');
    process.env.JWT_SECRET = 'nimbuslab-local-dev-secret-change-in-production';
  }

  await connectDB();
  await runSeed();

  const app = createApp();
  const port = Number(process.env.PORT) || 5000;

  const server = app.listen(port, () => {
    console.log(`[NimbusLab] API listening on http://localhost:${port}`);
    console.log(`[NimbusLab] Health endpoint: http://localhost:${port}/health`);
  });

  // Periodic utilisation snapshot capture (Bonus C)
  const intervalMs = Number(process.env.SNAPSHOT_INTERVAL_MS) || SYSTEM_CONFIG.SNAPSHOT.DEFAULT_INTERVAL_MS;
  const snapshotTimer = setInterval(() => {
    captureUtilisationSnapshots().catch((err) => {
      console.error('[Snapshot] Failed to capture:', err.message);
    });
  }, intervalMs);

  const shutdown = () => {
    clearInterval(snapshotTimer);
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('[NimbusLab] Fatal startup error:', err);
  process.exit(1);
});
