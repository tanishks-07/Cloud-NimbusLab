const express = require('express');
const UtilisationSnapshot = require('../models/UtilisationSnapshot');
const { authenticate, requireRole } = require('../middleware/auth');
const { captureUtilisationSnapshots } = require('../services/snapshotService');

const router = express.Router();

router.use(authenticate, requireRole('admin'));

// GET /api/utilisation — Historical host utilisation snapshots with time & host filters
router.get('/', async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.hostId && req.query.hostId !== 'ALL') {
      filter.hostId = String(req.query.hostId).toUpperCase();
    }

    const range = String(req.query.range || '24h').toLowerCase();
    const now = Date.now();
    if (range === '1h') filter.timestamp = { $gte: new Date(now - 3600 * 1000) };
    else if (range === '6h') filter.timestamp = { $gte: new Date(now - 6 * 3600 * 1000) };
    else if (range === '24h') filter.timestamp = { $gte: new Date(now - 24 * 3600 * 1000) };
    else if (range === '7d') filter.timestamp = { $gte: new Date(now - 7 * 24 * 3600 * 1000) };

    const limit = Math.min(500, Math.max(10, Number(req.query.limit) || 200));
    const snapshots = await UtilisationSnapshot.find(filter).sort({ timestamp: 1 }).limit(limit);

    res.json({
      success: true,
      count: snapshots.length,
      snapshots,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/utilisation/snapshot — Capture a fresh utilisation snapshot immediately
router.post('/snapshot', async (req, res, next) => {
  try {
    const docs = await captureUtilisationSnapshots();
    res.status(201).json({
      success: true,
      capturedCount: docs.length,
      snapshots: docs,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
