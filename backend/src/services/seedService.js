const Host = require('../models/Host');
const User = require('../models/User');
const Tenant = require('../models/Tenant');
const VirtualMachine = require('../models/VirtualMachine');
const SystemSetting = require('../models/SystemSetting');
const UtilisationSnapshot = require('../models/UtilisationSnapshot');
const AutoScalingGroup = require('../models/AutoScalingGroup');
const SYSTEM_CONFIG = require('../config/systemConfig');
const { allocateHostCapacity } = require('./hostService');
const { logEvent } = require('./eventService');
const { captureUtilisationSnapshots } = require('./snapshotService');

/**
 * Safely seeds the 4 physical hosts from central systemConfig without creating duplicates.
 */
async function seedHosts() {
  for (const spec of SYSTEM_CONFIG.HOST.HOSTS_SPEC) {
    await Host.findOneAndUpdate(
      { hostId: spec.hostId },
      {
        $setOnInsert: {
          hostId: spec.hostId,
          name: spec.name,
          zone: spec.zone,
          rack: spec.rack,
          physicalCpuCores: SYSTEM_CONFIG.HOST.PHYSICAL_CPU_CORES,
          cpuOvercommitRatio: SYSTEM_CONFIG.HOST.CPU_OVERCOMMIT_RATIO,
          virtualCpuCapacity: SYSTEM_CONFIG.HOST.VIRTUAL_CPU_CAPACITY,
          allocatedVcpu: 0,
          totalRamGB: SYSTEM_CONFIG.HOST.RAM_GB,
          usedRamGB: 0,
          status: 'Active',
          lastUpdatedAt: new Date(),
        },
      },
      { upsert: true, new: true }
    );
  }
}

async function seedPlacementSetting() {
  await SystemSetting.findOneAndUpdate(
    { key: 'cluster_config' },
    {
      $setOnInsert: {
        key: 'cluster_config',
        placementPolicy: SYSTEM_CONFIG.PLACEMENT.DEFAULT_POLICY,
        updatedBy: 'system',
      },
    },
    { upsert: true }
  );
}

async function seedAdminUser() {
  const email = (process.env.ADMIN_EMAIL || 'admin@abes.ac.in').toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD || 'Admin@Nimbus2026';
  const name = process.env.ADMIN_NAME || 'NimbusLab Admin';

  const existing = await User.findOne({ email });
  if (existing) return existing;

  const passwordHash = await User.hashPassword(password);
  const admin = await User.create({
    name,
    email,
    passwordHash,
    role: SYSTEM_CONFIG.ROLES.ADMIN,
    tenant: null,
  });
  console.log(`[SEED] Initialized admin account: ${email}`);
  return admin;
}

async function seedDemoData() {
  const vmCount = await VirtualMachine.countDocuments();
  const tenantCount = await Tenant.countDocuments();
  if (vmCount > 0 || tenantCount > 0) return;

  console.log('[SEED] Seeding sample ABES tenants, VMs, and historical utilisation snapshots...');

  const demoTenants = [
    { tenantId: 'TNT-CSE-01', name: 'ABES AI & ML Lab', department: 'CSE-AIML', contactEmail: 'aiml.lab@abes.ac.in' },
    { tenantId: 'TNT-CSE-02', name: 'Cloud Systems Group', department: 'CSE', contactEmail: 'cloud.group@abes.ac.in' },
    { tenantId: 'TNT-IT-03', name: 'Web Engineering Cell', department: 'IT', contactEmail: 'web.cell@abes.ac.in' },
  ];

  const createdTenants = [];
  for (const t of demoTenants) {
    const doc = await Tenant.create(t);
    createdTenants.push(doc);
    const demoPassHash = await User.hashPassword('Tenant@123');
    await User.create({
      name: `${t.name} Lead`,
      email: t.contactEmail,
      passwordHash: demoPassHash,
      role: SYSTEM_CONFIG.ROLES.TENANT,
      tenant: doc._id,
    });
  }

  const hosts = await Host.find().sort({ hostId: 1 });
  const now = Date.now();
  const hour = 3600 * 1000;

  const demoVms = [
    { vmId: 'VM-DEMO01', name: 'pytorch-trainer-01', tenant: createdTenants[0], host: hosts[0], vcpu: 8, ramGB: 12, osImage: 'Ubuntu 24.04 LTS', osImageId: 'ubuntu-24.04-lts', status: 'Running', hoursAgo: 18 },
    { vmId: 'VM-DEMO02', name: 'mlflow-registry', tenant: createdTenants[0], host: hosts[0], vcpu: 4, ramGB: 8, osImage: 'Ubuntu 22.04 LTS', osImageId: 'ubuntu-22.04-lts', status: 'Running', hoursAgo: 14 },
    { vmId: 'VM-DEMO03', name: 'k8s-control-lab', tenant: createdTenants[1], host: hosts[1], vcpu: 6, ramGB: 10, osImage: 'Debian 12', osImageId: 'debian-12', status: 'Running', hoursAgo: 26 },
    { vmId: 'VM-DEMO04', name: 'prometheus-monitor', tenant: createdTenants[1], host: hosts[1], vcpu: 4, ramGB: 6, osImage: 'Ubuntu 24.04 LTS', osImageId: 'ubuntu-24.04-lts', status: 'Running', hoursAgo: 11 },
    { vmId: 'VM-DEMO05', name: 'portal-backend-vm', tenant: createdTenants[2], host: hosts[2], vcpu: 4, ramGB: 8, osImage: 'Windows Server 2022', osImageId: 'windows-server-2022', status: 'Running', hoursAgo: 9 },
    { vmId: 'VM-DEMO06', name: 'staging-db-node', tenant: createdTenants[2], host: hosts[2], vcpu: 2, ramGB: 4, osImage: 'Debian 12', osImageId: 'debian-12', status: 'Stopped', hoursAgo: 20, stoppedHoursAgo: 4 },
  ];

  for (const spec of demoVms) {
    const startedAt = new Date(now - spec.hoursAgo * hour);
    const periods =
      spec.status === 'Running'
        ? [{ startedAt, endedAt: null }]
        : [{ startedAt, endedAt: new Date(now - spec.stoppedHoursAgo * hour) }];

    if (spec.status === 'Running') {
      await allocateHostCapacity(spec.host._id, spec.vcpu, spec.ramGB);
    }

    const vm = await VirtualMachine.create({
      vmId: spec.vmId,
      name: spec.name,
      tenant: spec.tenant._id,
      host: spec.host._id,
      hostId: spec.host.hostId,
      hostName: spec.host.name,
      vcpu: spec.vcpu,
      ramGB: spec.ramGB,
      osImage: spec.osImage,
      osImageId: spec.osImageId,
      status: spec.status,
      placementPolicyUsed: SYSTEM_CONFIG.PLACEMENT.DEFAULT_POLICY,
      runningPeriods: periods,
    });

    await logEvent({
      vm,
      tenant: spec.tenant._id,
      tenantName: spec.tenant.name,
      eventType: 'VM_CREATED',
      destinationHostId: spec.host.hostId,
      actorEmail: 'seed@abes.ac.in',
      details: `Provisioned demo VM "${vm.name}" (${vm.vcpu} vCPU, ${vm.ramGB} GB RAM) on ${spec.host.hostId}.`,
    });

    if (spec.status === 'Stopped') {
      await logEvent({
        vm,
        tenant: spec.tenant._id,
        tenantName: spec.tenant.name,
        eventType: 'VM_STOPPED',
        sourceHostId: spec.host.hostId,
        actorEmail: spec.tenant.contactEmail,
        details: `Stopped demo VM "${vm.name}" and released resources from ${spec.host.hostId}.`,
      });
    }
  }

  // Seed one sample Auto-Scaling Group
  await AutoScalingGroup.create({
    groupId: 'ASG-WEB1',
    name: 'Web Cell Auto-Scaler',
    tenant: createdTenants[2]._id,
    template: {
      namePrefix: 'web-worker',
      vcpu: 2,
      ramGB: 4,
      osImage: 'Ubuntu 24.04 LTS',
    },
    cpuThresholdPct: 70,
    maxVmCount: 4,
    cooldownSeconds: 60,
    enabled: true,
  });

  // Seed 12 hourly historical snapshots per host so the heatmap & trend chart start with persisted points
  const updatedHosts = await Host.find().sort({ hostId: 1 });
  const snapshots = [];
  for (let i = 11; i >= 1; i -= 1) {
    const ts = new Date(now - i * hour);
    for (const h of updatedHosts) {
      const factor = 0.6 + 0.35 * Math.sin((12 - i) * 0.65 + Number(h.hostId.slice(-1)));
      const simVcpu = h.allocatedVcpu > 0 ? Math.min(h.virtualCpuCapacity, Math.max(0, Math.round(h.allocatedVcpu * factor))) : 0;
      const simRam = h.usedRamGB > 0 ? Math.min(h.totalRamGB, Math.max(0, Math.round(h.usedRamGB * factor))) : 0;
      snapshots.push({
        host: h._id,
        hostId: h.hostId,
        hostName: h.name,
        allocatedVcpu: simVcpu,
        virtualCpuCapacity: h.virtualCpuCapacity,
        usedRamGB: simRam,
        totalRamGB: h.totalRamGB,
        cpuUtilisationPct: Number(((simVcpu / h.virtualCpuCapacity) * 100).toFixed(2)),
        ramUtilisationPct: Number(((simRam / h.totalRamGB) * 100).toFixed(2)),
        hostStatus: h.status,
        runningVmCount: simVcpu > 0 ? Math.max(1, Math.round(simVcpu / 4)) : 0,
        timestamp: ts,
      });
    }
  }
  await UtilisationSnapshot.insertMany(snapshots);
  await captureUtilisationSnapshots();
  console.log('[SEED] Demo data seeded successfully.');
}

async function runSeed({ includeDemo = process.env.SEED_DEMO_DATA === 'true' } = {}) {
  await seedHosts();
  await seedPlacementSetting();
  await seedAdminUser();
  if (includeDemo) {
    await seedDemoData();
  }
}

module.exports = { runSeed, seedHosts, seedAdminUser, seedPlacementSetting, seedDemoData };
