const mongoose = require('mongoose');
const SYSTEM_CONFIG = require('../config/systemConfig');

const hostSchema = new mongoose.Schema(
  {
    hostId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    zone: {
      type: String,
      default: 'ABES-DC-A',
    },
    rack: {
      type: String,
      default: 'R1-U01',
    },
    physicalCpuCores: {
      type: Number,
      required: true,
      default: SYSTEM_CONFIG.HOST.PHYSICAL_CPU_CORES,
    },
    cpuOvercommitRatio: {
      type: Number,
      required: true,
      default: SYSTEM_CONFIG.HOST.CPU_OVERCOMMIT_RATIO,
    },
    virtualCpuCapacity: {
      type: Number,
      required: true,
      default: SYSTEM_CONFIG.HOST.VIRTUAL_CPU_CAPACITY,
    },
    allocatedVcpu: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      max: SYSTEM_CONFIG.HOST.VIRTUAL_CPU_CAPACITY,
    },
    totalRamGB: {
      type: Number,
      required: true,
      default: SYSTEM_CONFIG.HOST.RAM_GB,
    },
    usedRamGB: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      max: SYSTEM_CONFIG.HOST.RAM_GB,
    },
    status: {
      type: String,
      enum: ['Active', 'Powered Off', 'Maintenance'],
      default: 'Active',
    },
    lastUpdatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

hostSchema.virtual('availableVcpu').get(function () {
  return Math.max(0, this.virtualCpuCapacity - this.allocatedVcpu);
});

hostSchema.virtual('availableRamGB').get(function () {
  return Math.max(0, this.totalRamGB - this.usedRamGB);
});

hostSchema.virtual('cpuUtilisationPct').get(function () {
  if (!this.virtualCpuCapacity) return 0;
  return Number(((this.allocatedVcpu / this.virtualCpuCapacity) * 100).toFixed(2));
});

hostSchema.virtual('ramUtilisationPct').get(function () {
  if (!this.totalRamGB) return 0;
  return Number(((this.usedRamGB / this.totalRamGB) * 100).toFixed(2));
});

module.exports = mongoose.model('Host', hostSchema);
