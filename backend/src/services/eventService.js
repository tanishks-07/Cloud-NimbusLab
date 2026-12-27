const crypto = require('crypto');
const VMEvent = require('../models/VMEvent');

function generateEventId() {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `EVT-${stamp}-${rand}`;
}

async function logEvent({
  vm = null,
  vmId = null,
  vmName = null,
  tenant = null,
  tenantName = null,
  eventType,
  sourceHostId = null,
  destinationHostId = null,
  actorEmail = 'system@nimbuslab.local',
  details,
  metadata = {},
}) {
  return VMEvent.create({
    eventId: generateEventId(),
    vm: vm && vm._id ? vm._id : vm,
    vmId: vmId || (vm && vm.vmId) || null,
    vmName: vmName || (vm && vm.name) || null,
    tenant: tenant && tenant._id ? tenant._id : tenant,
    tenantName: tenantName || (tenant && tenant.name) || null,
    eventType,
    sourceHostId,
    destinationHostId,
    actorEmail,
    details,
    metadata,
    timestamp: new Date(),
  });
}

module.exports = { logEvent };
