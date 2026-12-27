const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'nimbuslab-test-jwt-secret-key-2026';
process.env.ROLL_NO = '2500320101221';
process.env.ADMIN_EMAIL = 'admin@abes.ac.in';
process.env.ADMIN_PASSWORD = 'TestAdminPassword!1';
process.env.MONGODB_URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/nimbuslab_test';

const { connectDB, disconnectDB } = require('../src/config/db');
const { createApp } = require('../src/app');
const Host = require('../src/models/Host');
const Tenant = require('../src/models/Tenant');
const User = require('../src/models/User');
const VirtualMachine = require('../src/models/VirtualMachine');
const VMEvent = require('../src/models/VMEvent');
const UtilisationSnapshot = require('../src/models/UtilisationSnapshot');
const AutoScalingGroup = require('../src/models/AutoScalingGroup');
const SystemSetting = require('../src/models/SystemSetting');
const { seedHosts, seedAdminUser, seedPlacementSetting } = require('../src/services/seedService');
const { calculateVmBill } = require('../src/services/billingService');
const SYSTEM_CONFIG = require('../src/config/systemConfig');

let server;
let baseUrl;
let adminToken;
let tenantAToken;
let tenantBToken;
let tenantA;
let tenantB;

async function req(path, { method = 'GET', body = null, token = null } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, data: json };
}

async function resetClusterState() {
  await Promise.all([
    VirtualMachine.deleteMany({}),
    VMEvent.deleteMany({}),
    UtilisationSnapshot.deleteMany({}),
    AutoScalingGroup.deleteMany({}),
    SystemSetting.deleteMany({}),
    Host.deleteMany({}),
    Tenant.deleteMany({}),
    User.deleteMany({}),
  ]);
  await seedHosts();
  await seedPlacementSetting();
  await seedAdminUser();

  const loginRes = await req('/api/auth/login', {
    method: 'POST',
    body: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD },
  });
  assert.equal(loginRes.status, 200);
  adminToken = loginRes.data.token;

  const regA = await req('/api/auth/register', {
    method: 'POST',
    body: { name: 'Tenant Alpha', organizationName: 'Alpha Lab', department: 'CSE', email: 'alpha@abes.ac.in', password: 'Password123' },
  });
  assert.equal(regA.status, 201);
  tenantAToken = regA.data.token;
  tenantA = regA.data.user.tenant;

  const regB = await req('/api/auth/register', {
    method: 'POST',
    body: { name: 'Tenant Beta', organizationName: 'Beta Lab', department: 'IT', email: 'beta@abes.ac.in', password: 'Password123' },
  });
  assert.equal(regB.status, 201);
  tenantBToken = regB.data.token;
  tenantB = regB.data.user.tenant;
}

describe('NimbusLab — Complete 18-Scenario Automated Verification', () => {
  before(async () => {
    await connectDB(process.env.MONGODB_URI);
    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
  });

  beforeEach(async () => {
    await resetClusterState();
  });

  it('1. Health endpoint returns exact required JSON structure', async () => {
    const res = await req('/health');
    assert.equal(res.status, 200);
    assert.equal(res.data.status, 'ok');
    assert.equal(res.data.roll_no, '2500320101221');
    assert.equal(res.data.problem, 1);
    assert.equal(typeof res.data.commit, 'string');
    assert.ok(res.data.commit.length > 0);
  });

  it('2. Duplicate host prevention keeps exactly 4 physical hosts', async () => {
    await seedHosts();
    await seedHosts();
    const res = await req('/api/hosts', { token: adminToken });
    assert.equal(res.status, 200);
    assert.equal(res.data.hosts.length, SYSTEM_CONFIG.HOST.COUNT);
    assert.equal(res.data.hosts.length, 4);
  });

  it('3. Successful VM creation allocates host resources and starts metering', async () => {
    const res = await req('/api/vms', {
      method: 'POST',
      token: tenantAToken,
      body: { name: 'ubuntu-web-01', vcpu: 4, ramGB: 8, osImage: 'Ubuntu 24.04 LTS' },
    });
    assert.equal(res.status, 201);
    assert.equal(res.data.vm.status, 'Running');
    assert.equal(res.data.vm.hostId, 'HOST-01');
    assert.equal(res.data.vm.runningPeriods.length, 1);

    const hostsRes = await req('/api/hosts', { token: adminToken });
    const h1 = hostsRes.data.hosts.find((h) => h.hostId === 'HOST-01');
    assert.equal(h1.allocatedVcpu, 4);
    assert.equal(h1.usedRamGB, 8);
    assert.equal(h1.availableVcpu, 20);
    assert.equal(h1.availableRamGB, 24);
  });

  it('4. CPU capacity rejection returns clear error message', async () => {
    // Fill all 4 hosts with 20 vCPU each (4 remaining per host)
    for (let i = 1; i <= 4; i += 1) {
      const r = await req('/api/vms', {
        method: 'POST',
        token: adminToken,
        body: { name: `cpu-fill-${i}`, tenantId: tenantA._id, vcpu: 20, ramGB: 8, osImage: 'Debian 12' },
      });
      assert.equal(r.status, 201);
    }

    // Request 8 vCPU, 4 GB RAM (RAM fits everywhere, CPU fits nowhere!)
    const fail = await req('/api/vms', {
      method: 'POST',
      token: adminToken,
      body: { name: 'too-much-cpu', tenantId: tenantA._id, vcpu: 8, ramGB: 4, osImage: 'Ubuntu 22.04 LTS' },
    });
    assert.equal(fail.status, 409);
    assert.match(fail.data.error, /vCPU/i);
  });

  it('5. RAM capacity rejection returns exact free RAM error message', async () => {
    // Fill all 4 hosts with 24 GB RAM each (8 GB free per host, 16 vCPU free per host)
    for (let i = 1; i <= 4; i += 1) {
      const r = await req('/api/vms', {
        method: 'POST',
        token: adminToken,
        body: { name: `ram-fill-${i}`, tenantId: tenantA._id, vcpu: 4, ramGB: 24, osImage: 'Ubuntu 24.04 LTS' },
      });
      assert.equal(r.status, 201);
    }

    const fail = await req('/api/vms', {
      method: 'POST',
      token: adminToken,
      body: { name: 'too-much-ram', tenantId: tenantA._id, vcpu: 2, ramGB: 12, osImage: 'Debian 12' },
    });
    assert.equal(fail.status, 409);
    assert.equal(fail.data.error, 'No host has 12 GB free RAM.');
  });

  it('6. Best-Fit placement chooses host with least remaining suitable capacity', async () => {
    // Pre-allocate HOST-01: 4 vCPU, 8 GB RAM (free: 20/24)
    // Pre-allocate HOST-02: 16 vCPU, 20 GB RAM (free: 8/12) -> Tighter fit!
    await Host.updateOne({ hostId: 'HOST-01' }, { $set: { allocatedVcpu: 4, usedRamGB: 8 } });
    await Host.updateOne({ hostId: 'HOST-02' }, { $set: { allocatedVcpu: 16, usedRamGB: 20 } });
    await Host.updateOne({ hostId: 'HOST-03' }, { $set: { allocatedVcpu: 0, usedRamGB: 0 } });
    await Host.updateOne({ hostId: 'HOST-04' }, { $set: { allocatedVcpu: 0, usedRamGB: 0 } });

    const r = await req('/api/vms', {
      method: 'POST',
      token: adminToken,
      body: {
        name: 'best-fit-vm',
        tenantId: tenantA._id,
        vcpu: 4,
        ramGB: 8,
        osImage: 'Ubuntu 24.04 LTS',
        placementPolicy: 'Best-Fit',
      },
    });
    assert.equal(r.status, 201);
    assert.equal(r.data.vm.hostId, 'HOST-02');
    assert.equal(r.data.vm.placementPolicyUsed, 'Best-Fit');
  });

  it('7. First-Fit placement chooses first eligible active host by order', async () => {
    await Host.updateOne({ hostId: 'HOST-01' }, { $set: { allocatedVcpu: 4, usedRamGB: 8 } });
    await Host.updateOne({ hostId: 'HOST-02' }, { $set: { allocatedVcpu: 16, usedRamGB: 20 } });

    const r = await req('/api/vms', {
      method: 'POST',
      token: adminToken,
      body: {
        name: 'first-fit-vm',
        tenantId: tenantA._id,
        vcpu: 4,
        ramGB: 8,
        osImage: 'Debian 12',
        placementPolicy: 'First-Fit',
      },
    });
    assert.equal(r.status, 201);
    assert.equal(r.data.vm.hostId, 'HOST-01');
    assert.equal(r.data.vm.placementPolicyUsed, 'First-Fit');
  });

  it('8. VM stop releases CPU/RAM and keeps host assignment saved', async () => {
    const createRes = await req('/api/vms', {
      method: 'POST',
      token: tenantAToken,
      body: { name: 'stop-test', vcpu: 6, ramGB: 12, osImage: 'Ubuntu 24.04 LTS' },
    });
    const vmId = createRes.data.vm._id;

    const stopRes = await req(`/api/vms/${vmId}`, {
      method: 'PATCH',
      token: tenantAToken,
      body: { action: 'stop' },
    });
    assert.equal(stopRes.status, 200);
    assert.equal(stopRes.data.vm.status, 'Stopped');
    assert.equal(stopRes.data.vm.hostId, 'HOST-01');
    assert.ok(stopRes.data.vm.runningPeriods[0].endedAt);

    const h1 = (await req('/api/hosts', { token: adminToken })).data.hosts.find((h) => h.hostId === 'HOST-01');
    assert.equal(h1.allocatedVcpu, 0);
    assert.equal(h1.usedRamGB, 0);
  });

  it('9. VM restart prefers previous host and falls back when full', async () => {
    const vmRes = await req('/api/vms', {
      method: 'POST',
      token: tenantAToken,
      body: { name: 'restart-vm', vcpu: 4, ramGB: 8, osImage: 'Ubuntu 24.04 LTS' },
    });
    const vmId = vmRes.data.vm._id;
    await req(`/api/vms/${vmId}`, { method: 'PATCH', token: tenantAToken, body: { action: 'stop' } });

    // Restart with HOST-01 free -> returns to HOST-01
    const r1 = await req(`/api/vms/${vmId}`, { method: 'PATCH', token: tenantAToken, body: { action: 'start' } });
    assert.equal(r1.status, 200);
    assert.equal(r1.data.vm.hostId, 'HOST-01');

    // Stop again, fill HOST-01 so it can't fit, restart -> moves automatically to another host!
    await req(`/api/vms/${vmId}`, { method: 'PATCH', token: tenantAToken, body: { action: 'stop' } });
    await req('/api/vms', {
      method: 'POST',
      token: adminToken,
      body: { name: 'blocker', tenantId: tenantB._id, vcpu: 22, ramGB: 28, osImage: 'Ubuntu 24.04 LTS' },
    });
    const r2 = await req(`/api/vms/${vmId}`, { method: 'PATCH', token: tenantAToken, body: { action: 'start' } });
    assert.equal(r2.status, 200);
    assert.notEqual(r2.data.vm.hostId, 'HOST-01');
  });

  it('10. VM restart rejected cleanly when cluster capacity is unavailable', async () => {
    const vmRes = await req('/api/vms', {
      method: 'POST',
      token: tenantAToken,
      body: { name: 'no-room-vm', vcpu: 8, ramGB: 16, osImage: 'Windows Server 2022' },
    });
    const vmId = vmRes.data.vm._id;
    await req(`/api/vms/${vmId}`, { method: 'PATCH', token: tenantAToken, body: { action: 'stop' } });

    // Occupy all 4 hosts with 20 GB RAM each (12 GB free per host < 16 GB needed)
    for (let i = 1; i <= 4; i += 1) {
      await req('/api/vms', {
        method: 'POST',
        token: adminToken,
        body: { name: `hog-${i}`, tenantId: tenantB._id, vcpu: 4, ramGB: 20, osImage: 'Debian 12' },
      });
    }

    const fail = await req(`/api/vms/${vmId}`, { method: 'PATCH', token: tenantAToken, body: { action: 'start' } });
    assert.equal(fail.status, 409);
    assert.match(fail.data.error, /16 GB free RAM/i);
  });

  it('11. Successful live migration transfers resources atomically', async () => {
    const vmRes = await req('/api/vms', {
      method: 'POST',
      token: adminToken,
      body: { name: 'mig-vm', tenantId: tenantA._id, vcpu: 6, ramGB: 10, osImage: 'Ubuntu 24.04 LTS' },
    });
    const vmId = vmRes.data.vm._id;
    assert.equal(vmRes.data.vm.hostId, 'HOST-01');

    const migRes = await req(`/api/vms/${vmId}/migrate`, {
      method: 'POST',
      token: adminToken,
      body: { destinationHostId: 'HOST-03' },
    });
    assert.equal(migRes.status, 200);
    assert.equal(migRes.data.vm.hostId, 'HOST-03');

    const hosts = (await req('/api/hosts', { token: adminToken })).data.hosts;
    const h1 = hosts.find((h) => h.hostId === 'HOST-01');
    const h3 = hosts.find((h) => h.hostId === 'HOST-03');
    assert.equal(h1.allocatedVcpu, 0);
    assert.equal(h1.usedRamGB, 0);
    assert.equal(h3.allocatedVcpu, 6);
    assert.equal(h3.usedRamGB, 10);
  });

  it('12. Failed live migration (insufficient capacity & stopped VM)', async () => {
    const vmRes = await req('/api/vms', {
      method: 'POST',
      token: adminToken,
      body: { name: 'big-mig', tenantId: tenantA._id, vcpu: 8, ramGB: 16, osImage: 'Ubuntu 24.04 LTS' },
    });
    const vmId = vmRes.data.vm._id;
    await Host.updateOne({ hostId: 'HOST-02' }, { $set: { allocatedVcpu: 20, usedRamGB: 24 } });

    const failCap = await req(`/api/vms/${vmId}/migrate`, {
      method: 'POST',
      token: adminToken,
      body: { destinationHostId: 'HOST-02' },
    });
    assert.equal(failCap.status, 409);

    // Stop VM and try live migrating -> must reject!
    await req(`/api/vms/${vmId}`, { method: 'PATCH', token: adminToken, body: { action: 'stop' } });
    const failStopped = await req(`/api/vms/${vmId}/migrate`, {
      method: 'POST',
      token: adminToken,
      body: { destinationHostId: 'HOST-04' },
    });
    assert.equal(failStopped.status, 400);
  });

  it('13. Tenant isolation blocks cross-tenant VM, lifecycle, and billing access', async () => {
    const vmA = await req('/api/vms', {
      method: 'POST',
      token: tenantAToken,
      body: { name: 'secret-alpha-vm', vcpu: 2, ramGB: 4, osImage: 'Debian 12' },
    });
    const vmAId = vmA.data.vm._id;

    // Tenant B cannot list Tenant A's VM
    const listB = await req('/api/vms', { token: tenantBToken });
    assert.equal(listB.data.vms.length, 0);

    // Tenant B cannot inspect, stop, or read Tenant A's bill
    const getB = await req(`/api/vms/${vmAId}`, { token: tenantBToken });
    assert.equal(getB.status, 403);

    const stopB = await req(`/api/vms/${vmAId}`, { method: 'PATCH', token: tenantBToken, body: { action: 'stop' } });
    assert.equal(stopB.status, 403);

    const billB = await req(`/api/tenants/${tenantA._id}/bill`, { token: tenantBToken });
    assert.equal(billB.status, 403);

    // Tenant A CAN read own bill
    const billA = await req(`/api/tenants/${tenantA._id}/bill`, { token: tenantAToken });
    assert.equal(billA.status, 200);
    assert.equal(billA.data.tenant.tenantId, tenantA.tenantId);
  });

  it('14. Multiple start/stop cycles billed accurately (stopped time excluded)', async () => {
    const base = new Date('2026-12-01T00:00:00.000Z').getTime();
    const hr = 3600 * 1000;
    const mockVm = {
      _id: 'mock1',
      vmId: 'VM-BILL01',
      name: 'billing-cycle-vm',
      status: 'Stopped',
      vcpu: 4,
      ramGB: 8,
      osImage: 'Ubuntu 24.04 LTS',
      hostId: 'HOST-01',
      // Cycle 1: 2 hours running; Gap: 5 hours stopped; Cycle 2: 1 hour running -> Total 3 running hours
      runningPeriods: [
        { startedAt: new Date(base), endedAt: new Date(base + 2 * hr) },
        { startedAt: new Date(base + 7 * hr), endedAt: new Date(base + 8 * hr) },
      ],
    };

    const bill = calculateVmBill(mockVm, { toDate: new Date(base + 24 * hr) });
    // CPU: 4 * 3 * ₹3 = ₹36
    // RAM: 8 * 3 * ₹0.50 = ₹12
    // Total = ₹48
    assert.equal(bill.runningHours, 3);
    assert.equal(bill.runningCycles, 2);
    assert.equal(bill.cpuCost, 36);
    assert.equal(bill.ramCost, 12);
    assert.equal(bill.totalCost, 48);
  });

  it('15. VM termination releases resources and retains historical billing', async () => {
    const vmRes = await req('/api/vms', {
      method: 'POST',
      token: tenantAToken,
      body: { name: 'term-vm', vcpu: 4, ramGB: 8, osImage: 'Ubuntu 24.04 LTS' },
    });
    const vmId = vmRes.data.vm._id;

    // Backdate start by 2 hours directly in MongoDB to verify retained billing
    await VirtualMachine.updateOne(
      { _id: vmId },
      { $set: { 'runningPeriods.0.startedAt': new Date(Date.now() - 2 * 3600 * 1000) } }
    );

    const termRes = await req(`/api/vms/${vmId}`, {
      method: 'PATCH',
      token: tenantAToken,
      body: { action: 'terminate' },
    });
    assert.equal(termRes.status, 200);
    assert.equal(termRes.data.vm.status, 'Terminated');

    const h1 = (await req('/api/hosts', { token: adminToken })).data.hosts.find((h) => h.hostId === 'HOST-01');
    assert.equal(h1.allocatedVcpu, 0);
    assert.equal(h1.usedRamGB, 0);

    const bill = await req(`/api/tenants/${tenantA._id}/bill`, { token: tenantAToken });
    assert.equal(bill.status, 200);
    assert.ok(bill.data.totalCost > 30, `Expected retained bill > ₹30, got ${bill.data.totalCost}`);
  });

  it('16. Database persistence survives reconnect/restart', async () => {
    const vmRes = await req('/api/vms', {
      method: 'POST',
      token: tenantAToken,
      body: { name: 'persist-vm', vcpu: 2, ramGB: 4, osImage: 'Debian 12' },
    });
    assert.equal(vmRes.status, 201);

    await disconnectDB();
    await connectDB(process.env.MONGODB_URI);

    const found = await VirtualMachine.findById(vmRes.data.vm._id);
    assert.ok(found);
    assert.equal(found.name, 'persist-vm');
    assert.equal(found.status, 'Running');
  });

  it('17. Auto-scaling respects CPU threshold, max VM count, and cooldown', async () => {
    const asgRes = await req('/api/autoscaling', {
      method: 'POST',
      token: adminToken,
      body: {
        name: 'Test ASG',
        tenantId: tenantA._id,
        template: { namePrefix: 'asg-worker', vcpu: 2, ramGB: 4, osImage: 'Ubuntu 24.04 LTS' },
        cpuThresholdPct: 60,
        maxVmCount: 2,
        cooldownSeconds: 60,
      },
    });
    assert.equal(asgRes.status, 201);
    const asgId = asgRes.data.group._id;

    // Below threshold -> no scale
    const below = await req(`/api/autoscaling/${asgId}/evaluate`, {
      method: 'POST',
      token: adminToken,
      body: { simulatedCpuPct: 40 },
    });
    assert.equal(below.data.scaled, false);

    // Above threshold -> scales UP!
    const up = await req(`/api/autoscaling/${asgId}/evaluate`, {
      method: 'POST',
      token: adminToken,
      body: { simulatedCpuPct: 85 },
    });
    assert.equal(up.data.scaled, true);
    assert.equal(up.data.activeVmCount, 1);

    // Immediately above threshold again -> blocked by cooldown!
    const cool = await req(`/api/autoscaling/${asgId}/evaluate`, {
      method: 'POST',
      token: adminToken,
      body: { simulatedCpuPct: 90 },
    });
    assert.equal(cool.data.scaled, false);
    assert.equal(cool.data.inCooldown, true);
  });

  it('18. Host consolidation packs VMs safely and powers off only empty hosts', async () => {
    // Spread two small VMs across HOST-01 and HOST-02 manually
    const h1 = await Host.findOne({ hostId: 'HOST-01' });
    const h2 = await Host.findOne({ hostId: 'HOST-02' });

    await Host.updateOne({ _id: h1._id }, { $set: { allocatedVcpu: 4, usedRamGB: 8 } });
    await Host.updateOne({ _id: h2._id }, { $set: { allocatedVcpu: 2, usedRamGB: 4 } });

    await VirtualMachine.create({
      vmId: 'VM-CONS1',
      name: 'cons-vm-1',
      tenant: tenantA._id,
      host: h1._id,
      hostId: h1.hostId,
      hostName: h1.name,
      vcpu: 4,
      ramGB: 8,
      osImage: 'Ubuntu 24.04 LTS',
      status: 'Running',
      runningPeriods: [{ startedAt: new Date(), endedAt: null }],
    });
    await VirtualMachine.create({
      vmId: 'VM-CONS2',
      name: 'cons-vm-2',
      tenant: tenantA._id,
      host: h2._id,
      hostId: h2.hostId,
      hostName: h2.name,
      vcpu: 2,
      ramGB: 4,
      osImage: 'Debian 12',
      status: 'Running',
      runningPeriods: [{ startedAt: new Date(), endedAt: null }],
    });

    const consRes = await req('/api/hosts/consolidate', { method: 'POST', token: adminToken });
    assert.equal(consRes.status, 200);
    assert.ok(consRes.data.result.migrationsCount >= 1);
    assert.ok(consRes.data.result.poweredOffHosts.length >= 2);
    assert.equal(consRes.data.result.energySavingsEstimate.isEstimate, true);

    // Verify NO powered-off host has any assigned VMs or allocated resources
    for (const host of consRes.data.hosts) {
      if (host.status === 'Powered Off') {
        assert.equal(host.allocatedVcpu, 0);
        assert.equal(host.usedRamGB, 0);
        assert.equal(host.runningVmCount, 0);
        assert.equal(host.stoppedVmCount, 0);
      }
    }
  });

  it('19. CORS allows production and tanishk-singh Vercel preview origins, blocks others, sets CORP cross-origin', async () => {
    const allowedOrigins = [
      'https://cloud-nimbuslab.vercel.app',
      'https://cloud-nimbuslab-tanishk-singh.vercel.app',
      'https://cloud-nimbuslab-git-main-tanishk-singh.vercel.app',
      'https://cloud-nimbuslab-pztxmdefu-tanishk-singh.vercel.app',
    ];

    for (const origin of allowedOrigins) {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'OPTIONS',
        headers: {
          Origin: origin,
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'Content-Type, Authorization',
        },
      });
      assert.equal(res.status, 204, `Expected 204 preflight for ${origin}`);
      assert.equal(res.headers.get('access-control-allow-origin'), origin);
      assert.equal(res.headers.get('cross-origin-resource-policy'), 'cross-origin');
    }

    const blockedOrigins = [
      'https://cloud-nimbuslab-attacker.vercel.app',
      'https://evil.example.com',
    ];
    for (const origin of blockedOrigins) {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'OPTIONS',
        headers: {
          Origin: origin,
          'Access-Control-Request-Method': 'POST',
        },
      });
      assert.equal(res.headers.get('access-control-allow-origin'), null, `Expected blocked origin ${origin}`);
    }
  });

  it('20. Login JWT stores clean tenantId ObjectId string even when tenant is populated', async () => {
    const jwt = require('jsonwebtoken');
    const loginRes = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'alpha@abes.ac.in', password: 'Password123' },
    });
    assert.equal(loginRes.status, 200);
    const decoded = jwt.verify(loginRes.data.token, process.env.JWT_SECRET);
    assert.equal(decoded.tenantId, tenantA._id);
    assert.match(decoded.tenantId, /^[0-9a-f]{24}$/);

    const meRes = await req('/api/auth/me', { token: loginRes.data.token });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.user.email, 'alpha@abes.ac.in');
  });
});
