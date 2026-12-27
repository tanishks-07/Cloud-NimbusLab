const mongoose = require('mongoose');
const SYSTEM_CONFIG = require('../config/systemConfig');

const autoScalingGroupSchema = new mongoose.Schema(
  {
    groupId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    tenant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      required: true,
      index: true,
    },
    template: {
      namePrefix: { type: String, required: true, trim: true, maxlength: 40 },
      vcpu: {
        type: Number,
        required: true,
        min: SYSTEM_CONFIG.VM.MIN_VCPU,
        max: SYSTEM_CONFIG.VM.MAX_VCPU,
      },
      ramGB: {
        type: Number,
        required: true,
        min: SYSTEM_CONFIG.VM.MIN_RAM_GB,
        max: SYSTEM_CONFIG.VM.MAX_RAM_GB,
      },
      osImage: { type: String, required: true },
    },
    cpuThresholdPct: {
      type: Number,
      required: true,
      min: SYSTEM_CONFIG.AUTO_SCALING.MIN_CPU_THRESHOLD,
      max: SYSTEM_CONFIG.AUTO_SCALING.MAX_CPU_THRESHOLD,
      default: 70,
    },
    maxVmCount: {
      type: Number,
      required: true,
      min: 1,
      max: SYSTEM_CONFIG.AUTO_SCALING.MAX_GROUP_SIZE,
      default: 4,
    },
    cooldownSeconds: {
      type: Number,
      required: true,
      min: SYSTEM_CONFIG.AUTO_SCALING.MIN_COOLDOWN_SECONDS,
      default: SYSTEM_CONFIG.AUTO_SCALING.DEFAULT_COOLDOWN_SECONDS,
    },
    enabled: {
      type: Boolean,
      default: true,
    },
    lastScaledAt: {
      type: Date,
      default: null,
    },
    lastEvaluatedAt: {
      type: Date,
      default: null,
    },
    totalScaleEvents: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('AutoScalingGroup', autoScalingGroupSchema);
