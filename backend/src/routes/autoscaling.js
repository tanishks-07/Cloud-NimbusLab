const express = require('express');
const AutoScalingGroup = require('../models/AutoScalingGroup');
const VirtualMachine = require('../models/VirtualMachine');
const SYSTEM_CONFIG = require('../config/systemConfig');
const { authenticate, requireRole } = require('../middleware/auth');
const { ApiError } = require('../middleware/errorHandler');
const {
  createAutoScalingGroup,
  evaluateAutoScalingGroup,
  computeGroupCpuUtilisation,
} = require('../services/autoScalingService');

const router = express.Router();

router.use(authenticate, requireRole('admin'));

// GET /api/autoscaling
router.get('/', async (req, res, next) => {
  try {
    const groups = await AutoScalingGroup.find().populate('tenant').sort({ createdAt: -1 });
    const enriched = await Promise.all(
      groups.map(async (g) => {
        const [activeVmCount, currentCpuPct] = await Promise.all([
          VirtualMachine.countDocuments({
            autoScalingGroup: g._id,
            status: { $in: [SYSTEM_CONFIG.VM.STATES.RUNNING, SYSTEM_CONFIG.VM.STATES.STOPPED] },
          }),
          computeGroupCpuUtilisation(g),
        ]);
        const cooldownRemainingSeconds = g.lastScaledAt
          ? Math.max(0, Math.ceil(g.cooldownSeconds - (Date.now() - new Date(g.lastScaledAt).getTime()) / 1000))
          : 0;
        return {
          ...g.toObject(),
          activeVmCount,
          currentCpuPct,
          cooldownRemainingSeconds,
        };
      })
    );
    res.json({ success: true, groups: enriched });
  } catch (err) {
    next(err);
  }
});

// POST /api/autoscaling
router.post('/', async (req, res, next) => {
  try {
    const group = await createAutoScalingGroup(req.body);
    res.status(201).json({ success: true, group });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/autoscaling/:id
router.patch('/:id', async (req, res, next) => {
  try {
    const group = await AutoScalingGroup.findById(req.params.id);
    if (!group) throw new ApiError(404, 'Auto-scaling group not found.');

    if (req.body.name !== undefined) group.name = String(req.body.name).trim();
    if (req.body.cpuThresholdPct !== undefined) group.cpuThresholdPct = Number(req.body.cpuThresholdPct);
    if (req.body.maxVmCount !== undefined) group.maxVmCount = Number(req.body.maxVmCount);
    if (req.body.cooldownSeconds !== undefined) group.cooldownSeconds = Number(req.body.cooldownSeconds);
    if (req.body.enabled !== undefined) group.enabled = Boolean(req.body.enabled);

    await group.save();
    const populated = await AutoScalingGroup.findById(group._id).populate('tenant');
    res.json({ success: true, group: populated });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/autoscaling/:id
router.delete('/:id', async (req, res, next) => {
  try {
    const deleted = await AutoScalingGroup.findByIdAndDelete(req.params.id);
    if (!deleted) throw new ApiError(404, 'Auto-scaling group not found.');
    res.json({ success: true, message: 'Auto-scaling group deleted.' });
  } catch (err) {
    next(err);
  }
});

// POST /api/autoscaling/:id/evaluate
router.post('/:id/evaluate', async (req, res, next) => {
  try {
    const simulatedCpuPct =
      req.body && req.body.simulatedCpuPct !== undefined && req.body.simulatedCpuPct !== ''
        ? Number(req.body.simulatedCpuPct)
        : null;
    const outcome = await evaluateAutoScalingGroup(req.params.id, {
      actorEmail: req.user.email,
      simulatedCpuPct,
    });
    res.json({ success: true, ...outcome });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
