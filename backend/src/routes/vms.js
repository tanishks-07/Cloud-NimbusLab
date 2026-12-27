const express = require('express');
const VirtualMachine = require('../models/VirtualMachine');
const SYSTEM_CONFIG = require('../config/systemConfig');
const { authenticate, requireRole, ensureTenantAccess, isAdmin } = require('../middleware/auth');
const { ApiError } = require('../middleware/errorHandler');
const { requireFields } = require('../middleware/validate');
const {
  getVmByIdentifier,
  formatVm,
  createVM,
  startVM,
  stopVM,
  terminateVM,
  migrateVM,
} = require('../services/vmService');
const { captureUtilisationSnapshots } = require('../services/snapshotService');

const router = express.Router();

router.use(authenticate);

// GET /api/vms — List VMs (scoped to tenant unless admin)
router.get('/', async (req, res, next) => {
  try {
    const filter = {};
    if (!isAdmin(req.user)) {
      filter.tenant = req.user.tenant._id;
    } else if (req.query.tenantId) {
      filter.tenant = req.query.tenantId;
    }

    if (req.query.status && Object.values(SYSTEM_CONFIG.VM.STATES).includes(req.query.status)) {
      filter.status = req.query.status;
    }
    if (req.query.hostId) {
      filter.hostId = String(req.query.hostId).toUpperCase();
    }
    if (req.query.search) {
      const q = String(req.query.search).trim();
      filter.$or = [
        { name: { $regex: q, $options: 'i' } },
        { vmId: { $regex: q, $options: 'i' } },
        { osImage: { $regex: q, $options: 'i' } },
      ];
    }

    const vms = await VirtualMachine.find(filter).populate('tenant host').sort({ createdAt: -1 });
    res.json({
      success: true,
      count: vms.length,
      vms: vms.map(formatVm),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/vms/:id
router.get('/:id', async (req, res, next) => {
  try {
    const vm = await getVmByIdentifier(req.params.id);
    if (!ensureTenantAccess(req.user, vm.tenant)) {
      throw new ApiError(403, 'Forbidden: you cannot access another tenant\'s VM.');
    }
    res.json({ success: true, vm: formatVm(vm) });
  } catch (err) {
    next(err);
  }
});

// POST /api/vms — Provision a new VM using Best-Fit or First-Fit
router.post('/', async (req, res, next) => {
  try {
    requireFields(req.body, ['name', 'vcpu', 'ramGB', 'osImage']);

    let tenantId;
    if (isAdmin(req.user)) {
      tenantId = req.body.tenantId;
      if (!tenantId) {
        throw new ApiError(400, 'Admin must specify tenantId when provisioning a VM.');
      }
    } else {
      // Tenants can only provision VMs in their own tenant workspace
      tenantId = req.user.tenant._id;
    }

    const placementPolicy = isAdmin(req.user) ? req.body.placementPolicy || null : null;

    const vm = await createVM({
      name: req.body.name,
      tenantId,
      vcpu: req.body.vcpu,
      ramGB: req.body.ramGB,
      osImage: req.body.osImage,
      placementPolicy,
      actorEmail: req.user.email,
    });

    await captureUtilisationSnapshots().catch(() => {});

    res.status(201).json({
      success: true,
      vm,
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/vms/:id — Lifecycle action: start | stop | terminate
router.patch('/:id', async (req, res, next) => {
  try {
    const vm = await getVmByIdentifier(req.params.id);
    if (!ensureTenantAccess(req.user, vm.tenant)) {
      throw new ApiError(403, 'Forbidden: you cannot control another tenant\'s VM.');
    }

    const rawAction = String(req.body.action || req.body.status || '').toLowerCase().trim();
    let updatedVm;
    if (rawAction === 'start' || rawAction === 'running') {
      updatedVm = await startVM(vm, req.user.email);
    } else if (rawAction === 'stop' || rawAction === 'stopped') {
      updatedVm = await stopVM(vm, req.user.email);
    } else if (rawAction === 'terminate' || rawAction === 'terminated') {
      updatedVm = await terminateVM(vm, req.user.email);
    } else {
      throw new ApiError(400, 'Invalid lifecycle action. Allowed values: start, stop, terminate.');
    }

    await captureUtilisationSnapshots().catch(() => {});

    res.json({
      success: true,
      vm: updatedVm,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/vms/:id/migrate — Admin live migration to another active host
router.post('/:id/migrate', requireRole('admin'), async (req, res, next) => {
  try {
    requireFields(req.body, ['destinationHostId']);
    const vm = await getVmByIdentifier(req.params.id);
    const updatedVm = await migrateVM(vm, req.body.destinationHostId, req.user.email);
    await captureUtilisationSnapshots().catch(() => {});
    res.json({
      success: true,
      vm: updatedVm,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
