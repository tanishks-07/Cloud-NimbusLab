const express = require('express');
const crypto = require('crypto');
const Tenant = require('../models/Tenant');
const VirtualMachine = require('../models/VirtualMachine');
const SYSTEM_CONFIG = require('../config/systemConfig');
const { authenticate, requireRole, ensureTenantAccess, isAdmin } = require('../middleware/auth');
const { ApiError } = require('../middleware/errorHandler');
const { requireFields, isValidEmail } = require('../middleware/validate');
const { calculateTenantBill, resolveTenant } = require('../services/billingService');

const router = express.Router();

router.use(authenticate);

// GET /api/tenants — Admin lists all tenants; Tenant sees only own record
router.get('/', async (req, res, next) => {
  try {
    const filter = isAdmin(req.user) ? {} : { _id: req.user.tenant._id };
    const tenants = await Tenant.find(filter).sort({ name: 1 });

    const enriched = await Promise.all(
      tenants.map(async (t) => {
        const [vms, bill] = await Promise.all([
          VirtualMachine.find({ tenant: t._id }).select('status vcpu ramGB'),
          calculateTenantBill(t),
        ]);
        return {
          _id: t._id,
          tenantId: t.tenantId,
          name: t.name,
          department: t.department,
          contactEmail: t.contactEmail,
          status: t.status,
          createdAt: t.createdAt,
          vmCounts: {
            total: vms.length,
            running: vms.filter((v) => v.status === SYSTEM_CONFIG.VM.STATES.RUNNING).length,
            stopped: vms.filter((v) => v.status === SYSTEM_CONFIG.VM.STATES.STOPPED).length,
            terminated: vms.filter((v) => v.status === SYSTEM_CONFIG.VM.STATES.TERMINATED).length,
          },
          allocatedVcpu: vms
            .filter((v) => v.status === SYSTEM_CONFIG.VM.STATES.RUNNING)
            .reduce((s, v) => s + v.vcpu, 0),
          usedRamGB: vms
            .filter((v) => v.status === SYSTEM_CONFIG.VM.STATES.RUNNING)
            .reduce((s, v) => s + v.ramGB, 0),
          estimatedBill: bill.totalCost,
        };
      })
    );

    res.json({ success: true, tenants: enriched });
  } catch (err) {
    next(err);
  }
});

// POST /api/tenants — Admin creates a tenant
router.post('/', requireRole('admin'), async (req, res, next) => {
  try {
    requireFields(req.body, ['name', 'contactEmail']);
    const email = String(req.body.contactEmail).toLowerCase().trim();
    if (!isValidEmail(email)) {
      throw new ApiError(400, 'Please enter a valid contact email.');
    }

    const tenant = await Tenant.create({
      tenantId: `TNT-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      name: String(req.body.name).trim(),
      department: String(req.body.department || 'CSE').trim(),
      contactEmail: email,
      status: 'Active',
    });

    res.status(201).json({ success: true, tenant });
  } catch (err) {
    next(err);
  }
});

// GET /api/tenants/:id/bill — Required endpoint! Strictly enforces tenant isolation.
router.get('/:id/bill', async (req, res, next) => {
  try {
    const tenant = await resolveTenant(req.params.id);
    if (!ensureTenantAccess(req.user, tenant._id)) {
      throw new ApiError(403, 'Forbidden: you can only view billing data for your own tenant.');
    }

    const bill = await calculateTenantBill(tenant, {
      from: req.query.from,
      to: req.query.to,
      period: req.query.period,
    });

    res.json({
      success: true,
      ...bill,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/tenants/:id
router.get('/:id', async (req, res, next) => {
  try {
    const tenant = await resolveTenant(req.params.id);
    if (!ensureTenantAccess(req.user, tenant._id)) {
      throw new ApiError(403, 'Forbidden: you can only view your own tenant details.');
    }
    const vms = await VirtualMachine.find({ tenant: tenant._id }).sort({ createdAt: -1 });
    res.json({ success: true, tenant, vms });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
