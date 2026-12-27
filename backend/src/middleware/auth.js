const jwt = require('jsonwebtoken');
const User = require('../models/User');
const SYSTEM_CONFIG = require('../config/systemConfig');
const { ApiError } = require('./errorHandler');

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET environment variable is not configured.');
  }
  return secret;
}

function signToken(user) {
  const tenantId = user.tenant
    ? (user.tenant._id ? user.tenant._id.toString() : user.tenant.toString())
    : null;

  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
      tenantId,
      email: user.email,
    },
    getJwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      throw new ApiError(401, 'Authentication required. Provide a Bearer token.');
    }

    const token = authHeader.slice(7).trim();
    const payload = jwt.verify(token, getJwtSecret());

    const user = await User.findById(payload.sub).populate('tenant');
    if (!user) {
      throw new ApiError(401, 'User account no longer exists.');
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new ApiError(401, 'Authentication required.'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new ApiError(403, 'Forbidden: insufficient permissions for this action.'));
    }
    next();
  };
}

function isAdmin(user) {
  return Boolean(user && user.role === SYSTEM_CONFIG.ROLES.ADMIN);
}

function ensureTenantAccess(user, targetTenantObjectId) {
  if (isAdmin(user)) return true;
  if (!user || !user.tenant) return false;
  const userTenantId = user.tenant._id ? user.tenant._id.toString() : user.tenant.toString();
  const targetId = targetTenantObjectId && targetTenantObjectId._id
    ? targetTenantObjectId._id.toString()
    : String(targetTenantObjectId);
  return userTenantId === targetId;
}

module.exports = {
  signToken,
  authenticate,
  requireRole,
  isAdmin,
  ensureTenantAccess,
};
