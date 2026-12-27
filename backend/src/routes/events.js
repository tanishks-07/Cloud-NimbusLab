const express = require('express');
const VMEvent = require('../models/VMEvent');
const { authenticate, isAdmin } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

// GET /api/events — Scoped to tenant unless admin
router.get('/', async (req, res, next) => {
  try {
    const filter = {};
    if (!isAdmin(req.user)) {
      filter.tenant = req.user.tenant._id;
    } else if (req.query.tenantId) {
      filter.tenant = req.query.tenantId;
    }

    if (req.query.eventType) {
      filter.eventType = req.query.eventType;
    }
    if (req.query.vmId) {
      filter.vmId = String(req.query.vmId).toUpperCase();
    }
    if (req.query.search) {
      const q = String(req.query.search).trim();
      filter.$or = [
        { eventId: { $regex: q, $options: 'i' } },
        { details: { $regex: q, $options: 'i' } },
        { vmId: { $regex: q, $options: 'i' } },
        { vmName: { $regex: q, $options: 'i' } },
      ];
    }

    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
    const events = await VMEvent.find(filter).sort({ timestamp: -1 }).limit(limit);

    res.json({
      success: true,
      count: events.length,
      events,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
