const express = require('express');
const SYSTEM_CONFIG = require('../config/systemConfig');
const { authenticate, requireRole } = require('../middleware/auth');
const { getPlacementPolicy, setPlacementPolicy } = require('../services/placementService');
const { logEvent } = require('../services/eventService');

const router = express.Router();

// GET /api/settings — Public config metadata for UI (requires auth)
router.get('/', authenticate, async (req, res, next) => {
  try {
    const placementPolicy = await getPlacementPolicy();
    res.json({
      success: true,
      placementPolicy,
      supportedPolicies: SYSTEM_CONFIG.PLACEMENT.SUPPORTED_POLICIES,
      systemConfig: {
        projectName: SYSTEM_CONFIG.PROJECT_NAME,
        organization: SYSTEM_CONFIG.ORGANIZATION,
        host: {
          count: SYSTEM_CONFIG.HOST.COUNT,
          physicalCpuCores: SYSTEM_CONFIG.HOST.PHYSICAL_CPU_CORES,
          ramGB: SYSTEM_CONFIG.HOST.RAM_GB,
          cpuOvercommitRatio: SYSTEM_CONFIG.HOST.CPU_OVERCOMMIT_RATIO,
          virtualCpuCapacity: SYSTEM_CONFIG.HOST.VIRTUAL_CPU_CAPACITY,
          ramOvercommitEnabled: SYSTEM_CONFIG.HOST.RAM_OVERCOMMIT_ENABLED,
        },
        billing: {
          currency: SYSTEM_CONFIG.BILLING.CURRENCY,
          currencySymbol: SYSTEM_CONFIG.BILLING.CURRENCY_SYMBOL,
          cpuRatePerVcpuHour: SYSTEM_CONFIG.BILLING.CPU_RATE_PER_VCPU_HOUR,
          ramRatePerGbHour: SYSTEM_CONFIG.BILLING.RAM_RATE_PER_GB_HOUR,
        },
        osImages: SYSTEM_CONFIG.VM.OS_IMAGES,
      },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/settings/placement-policy — Admin switches Best-Fit / First-Fit
router.patch('/placement-policy', authenticate, requireRole('admin'), async (req, res, next) => {
  try {
    const { policy } = req.body;
    const prev = await getPlacementPolicy();
    const updated = await setPlacementPolicy(policy, req.user.email);

    await logEvent({
      eventType: 'POLICY_CHANGED',
      actorEmail: req.user.email,
      details: `Cluster placement policy changed from ${prev} to ${updated}.`,
    });

    res.json({
      success: true,
      placementPolicy: updated,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
