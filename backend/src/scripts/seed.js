require('dotenv').config();
const { connectDB, disconnectDB } = require('../config/db');
const { runSeed } = require('../services/seedService');

async function main() {
  await connectDB();
  await runSeed({ includeDemo: true });
  await disconnectDB();
  console.log('[SEED] Done.');
}

main().catch((err) => {
  console.error('[SEED] Failed:', err);
  process.exit(1);
});
