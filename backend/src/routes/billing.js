const express = require('express');
const VMEvent = require('../models/VMEvent');
const { authenticate, isAdmin } = require('../middleware/auth');
const { calculateAllTenantsBillingSummary, calculateTenantBill } = require('../services/billingService');

const router = express.Router();

router.use(authenticate);

// GET /api/billing/summary — Admin gets all tenants; Tenant gets own summary
router.get('/summary', async (req, res, next) => {
  try {
    const filter = {
      from: req.query.from,
      to: req.query.to,
      period: req.query.period,
    };

    if (isAdmin(req.user)) {
      const summary = await calculateAllTenantsBillingSummary(filter);
      return res.json({ success: true, role: 'admin', ...summary });
    }

    const tenantBill = await calculateTenantBill(req.user.tenant._id, filter);
    return res.json({
      success: true,
      role: 'tenant',
      currency: tenantBill.currency,
      currencySymbol: tenantBill.currencySymbol,
      rates: tenantBill.rates,
      totals: {
        cpuCost: tenantBill.cpuCost,
        ramCost: tenantBill.ramCost,
        totalCost: tenantBill.totalCost,
        totalRunningHours: tenantBill.totalRunningHours,
      },
      tenants: [tenantBill],
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/billing/history — Billing-relevant lifecycle events
router.get('/history', async (req, res, next) => {
  try {
    const filter = {
      eventType: { $in: ['VM_CREATED', 'VM_STARTED', 'VM_STOPPED', 'VM_TERMINATED'] },
    };
    if (!isAdmin(req.user)) {
      filter.tenant = req.user.tenant._id;
    }

    const events = await VMEvent.find(filter).sort({ timestamp: -1 }).limit(100);
    res.json({ success: true, events });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
