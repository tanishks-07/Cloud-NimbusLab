const mongoose = require('mongoose');
const SYSTEM_CONFIG = require('../config/systemConfig');

const systemSettingSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
    },
    placementPolicy: {
      type: String,
      enum: SYSTEM_CONFIG.PLACEMENT.SUPPORTED_POLICIES,
      default: SYSTEM_CONFIG.PLACEMENT.DEFAULT_POLICY,
    },
    updatedBy: {
      type: String,
      default: 'system',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('SystemSetting', systemSettingSchema);
