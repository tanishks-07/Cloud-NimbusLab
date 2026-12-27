const mongoose = require('mongoose');

const vmEventSchema = new mongoose.Schema(
  {
    eventId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    vm: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VirtualMachine',
      default: null,
    },
    vmId: {
      type: String,
      default: null,
      index: true,
    },
    vmName: {
      type: String,
      default: null,
    },
    tenant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tenant',
      default: null,
      index: true,
    },
    tenantName: {
      type: String,
      default: null,
    },
    eventType: {
      type: String,
      required: true,
      enum: [
        'VM_CREATED',
        'VM_STARTED',
        'VM_STOPPED',
        'VM_TERMINATED',
        'VM_MIGRATED',
        'PLACEMENT_FAILED',
        'MIGRATION_FAILED',
        'START_FAILED',
        'CONSOLIDATION_RUN',
        'HOST_POWERED_OFF',
        'HOST_POWERED_ON',
        'AUTO_SCALE_UP',
        'AUTO_SCALE_SKIPPED',
        'POLICY_CHANGED',
      ],
      index: true,
    },
    sourceHostId: {
      type: String,
      default: null,
    },
    destinationHostId: {
      type: String,
      default: null,
    },
    actorEmail: {
      type: String,
      default: 'system@nimbuslab.local',
    },
    details: {
      type: String,
      required: true,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  { timestamps: false }
);

vmEventSchema.index({ timestamp: -1 });
vmEventSchema.index({ tenant: 1, timestamp: -1 });

module.exports = mongoose.model('VMEvent', vmEventSchema);
