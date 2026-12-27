const mongoose = require('mongoose');
const SYSTEM_CONFIG = require('../config/systemConfig');

const tenantSchema = new mongoose.Schema(
  {
    tenantId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    department: {
      type: String,
      default: 'CSE',
      trim: true,
      maxlength: 80,
    },
    contactEmail: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['Active', 'Suspended'],
      default: 'Active',
    },
  },
  { timestamps: true }
);

tenantSchema.index({ status: 1 });

module.exports = mongoose.model('Tenant', tenantSchema);
