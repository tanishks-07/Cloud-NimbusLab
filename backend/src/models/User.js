const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const SYSTEM_CONFIG = require('../config/systemConfig');

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: [SYSTEM_CONFIG.ROLES.ADMIN, SYSTEM_CONFIG.ROLES.TENANT],
      default: SYSTEM_CONFIG.ROLES.TENANT,
    },
    tenant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      default: null,
    },
  },
  { timestamps: true }
);

userSchema.methods.comparePassword = async function comparePassword(plainPassword) {
  return bcrypt.compare(plainPassword, this.passwordHash);
};

userSchema.statics.hashPassword = async function hashPassword(plainPassword) {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(plainPassword, salt);
};

userSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    role: this.role,
    tenant: this.tenant,
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.model('User', userSchema);
