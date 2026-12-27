const mongoose = require('mongoose');

const utilisationSnapshotSchema = new mongoose.Schema(
  {
    host: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Host',
      required: true,
      index: true,
    },
    hostId: {
      type: String,
      required: true,
      index: true,
    },
    hostName: {
      type: String,
      required: true,
    },
    allocatedVcpu: {
      type: Number,
      required: true,
    },
    virtualCpuCapacity: {
      type: Number,
      required: true,
    },
    usedRamGB: {
      type: Number,
      required: true,
    },
    totalRamGB: {
      type: Number,
      required: true,
    },
    cpuUtilisationPct: {
      type: Number,
      required: true,
    },
    ramUtilisationPct: {
      type: Number,
      required: true,
    },
    hostStatus: {
      type: String,
      required: true,
    },
    runningVmCount: {
      type: Number,
      default: 0,
    },
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  { timestamps: false }
);

utilisationSnapshotSchema.index({ hostId: 1, timestamp: -1 });

module.exports = mongoose.model('UtilisationSnapshot', utilisationSnapshotSchema);
