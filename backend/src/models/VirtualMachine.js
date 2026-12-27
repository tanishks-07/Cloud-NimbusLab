const mongoose = require('mongoose');
const SYSTEM_CONFIG = require('../config/systemConfig');

const runningPeriodSchema = new mongoose.Schema(
  {
    startedAt: { type: Date, required: true },
    endedAt: { type: Date, default: null },
  },
  { _id: false }
);

const virtualMachineSchema = new mongoose.Schema(
  {
    vmId: {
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
    host: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Host',
      default: null,
      index: true,
    },
    hostId: {
      type: String,
      default: null,
    },
    hostName: {
      type: String,
      default: null,
    },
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
    osImage: {
      type: String,
      required: true,
      trim: true,
    },
    osImageId: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: [
        SYSTEM_CONFIG.VM.STATES.RUNNING,
        SYSTEM_CONFIG.VM.STATES.STOPPED,
        SYSTEM_CONFIG.VM.STATES.TERMINATED,
      ],
      default: SYSTEM_CONFIG.VM.STATES.RUNNING,
      index: true,
    },
    placementPolicyUsed: {
      type: String,
      enum: SYSTEM_CONFIG.PLACEMENT.SUPPORTED_POLICIES,
      default: SYSTEM_CONFIG.PLACEMENT.DEFAULT_POLICY,
    },
    // Non-overlapping metered running intervals (source of truth for billing)
    runningPeriods: {
      type: [runningPeriodSchema],
      default: [],
    },
    autoScalingGroup: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AutoScalingGroup',
      default: null,
    },
    terminatedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

virtualMachineSchema.index({ tenant: 1, status: 1 });
virtualMachineSchema.index({ host: 1, status: 1 });

module.exports = mongoose.model('VirtualMachine', virtualMachineSchema);
