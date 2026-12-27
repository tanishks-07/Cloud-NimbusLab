const express = require('express');
const { execSync } = require('child_process');
const SYSTEM_CONFIG = require('../config/systemConfig');

const router = express.Router();

let cachedCommit = null;
function resolveGitCommit() {
  if (cachedCommit) return cachedCommit;
  const envCommit = process.env.RENDER_GIT_COMMIT || process.env.VERCEL_GIT_COMMIT_SHA || process.env.GIT_COMMIT;
  if (envCommit && String(envCommit).trim()) {
    cachedCommit = String(envCommit).trim().slice(0, 7);
    return cachedCommit;
  }
  try {
    cachedCommit = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    cachedCommit = 'uncommitted';
  }
  return cachedCommit;
}

router.get('/', (req, res) => {
  res.json({
    status: 'ok',
    roll_no: process.env.ROLL_NO || 'YOUR_ROLL_NUMBER',
    problem: SYSTEM_CONFIG.PROBLEM_NUMBER,
    commit: resolveGitCommit(),
  });
});

module.exports = router;
