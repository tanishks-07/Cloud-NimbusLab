const express = require('express');
const crypto = require('crypto');
const User = require('../models/User');
const Tenant = require('../models/Tenant');
const SYSTEM_CONFIG = require('../config/systemConfig');
const { ApiError } = require('../middleware/errorHandler');
const { authenticate, signToken } = require('../middleware/auth');
const { requireFields, isValidEmail } = require('../middleware/validate');

const router = express.Router();

function generateTenantId() {
  return `TNT-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

// POST /api/auth/register — Registers a new Tenant user + isolated Tenant organization
router.post('/register', async (req, res, next) => {
  try {
    requireFields(req.body, ['name', 'email', 'password']);
    const name = String(req.body.name).trim();
    const email = String(req.body.email).toLowerCase().trim();
    const password = String(req.body.password);
    const organizationName = String(req.body.organizationName || `${name} Workspace`).trim();
    const department = String(req.body.department || 'CSE').trim();

    if (!isValidEmail(email)) {
      throw new ApiError(400, 'Please enter a valid email address.');
    }
    if (password.length < 6) {
      throw new ApiError(400, 'Password must be at least 6 characters long.');
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      throw new ApiError(409, 'An account with this email already exists.');
    }

    let tenant = await Tenant.findOne({ contactEmail: email });
    if (!tenant) {
      tenant = await Tenant.create({
        tenantId: generateTenantId(),
        name: organizationName,
        department,
        contactEmail: email,
        status: 'Active',
      });
    }

    const passwordHash = await User.hashPassword(password);
    const user = await User.create({
      name,
      email,
      passwordHash,
      role: SYSTEM_CONFIG.ROLES.TENANT,
      tenant: tenant._id,
    });

    const token = signToken(user);
    const populatedUser = await User.findById(user._id).populate('tenant');

    res.status(201).json({
      success: true,
      token,
      user: populatedUser.toSafeJSON(),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/login
router.post('/login', async (req, res, next) => {
  try {
    requireFields(req.body, ['email', 'password']);
    const email = String(req.body.email).toLowerCase().trim();
    const password = String(req.body.password);

    const user = await User.findOne({ email }).select('+passwordHash').populate('tenant');
    if (!user) {
      throw new ApiError(401, 'Invalid email or password.');
    }

    const valid = await user.comparePassword(password);
    if (!valid) {
      throw new ApiError(401, 'Invalid email or password.');
    }

    const token = signToken(user);
    res.json({
      success: true,
      token,
      user: user.toSafeJSON(),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/me
router.get('/me', authenticate, (req, res) => {
  res.json({
    success: true,
    user: req.user.toSafeJSON(),
  });
});

module.exports = router;
