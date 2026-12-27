/**
 * NimbusLab — Central System Configuration (Single Source of Truth)
 *
 * Official Cloud Hackathon 2026 — Problem 1 Parameters (ABES Engineering College).
 * Every resource calculation, capacity validation, placement decision,
 * host seed, and billing computation MUST reference this file.
 * Do NOT duplicate these constants elsewhere in the codebase.
 */

const HOST_COUNT = 4;
const PHYSICAL_CPU_CORES = 16;
const RAM_GB_PER_HOST = 32;
const CPU_OVERCOMMIT_RATIO = 1.5;
const VIRTUAL_CPU_CAPACITY = Math.floor(PHYSICAL_CPU_CORES * CPU_OVERCOMMIT_RATIO); // 24 vCPU

const SYSTEM_CONFIG = Object.freeze({
  PROJECT_NAME: 'NimbusLab',
  ORGANIZATION: 'ABES Engineering College',
  PROBLEM_NUMBER: 1,

  HOST: Object.freeze({
    COUNT: HOST_COUNT,
    PHYSICAL_CPU_CORES,
    RAM_GB: RAM_GB_PER_HOST,
    CPU_OVERCOMMIT_RATIO,
    VIRTUAL_CPU_CAPACITY, // 24 vCPU per host
    RAM_OVERCOMMIT_ENABLED: false,
    // Estimated power draw per host (simulation only — clearly labelled as estimate)
    ESTIMATED_IDLE_WATTS: 180,
    ESTIMATED_MAX_WATTS: 420,
    ELECTRICITY_RATE_INR_PER_KWH: 8.5,
    HOSTS_SPEC: Object.freeze([
      { hostId: 'HOST-01', name: 'nimbus-node-01', zone: 'ABES-DC-A', rack: 'R1-U01' },
      { hostId: 'HOST-02', name: 'nimbus-node-02', zone: 'ABES-DC-A', rack: 'R1-U02' },
      { hostId: 'HOST-03', name: 'nimbus-node-03', zone: 'ABES-DC-B', rack: 'R2-U01' },
      { hostId: 'HOST-04', name: 'nimbus-node-04', zone: 'ABES-DC-B', rack: 'R2-U02' },
    ]),
  }),

  CLUSTER: Object.freeze({
    TOTAL_PHYSICAL_CORES: HOST_COUNT * PHYSICAL_CPU_CORES, // 64
    TOTAL_VIRTUAL_CPU: HOST_COUNT * VIRTUAL_CPU_CAPACITY, // 96 vCPU
    TOTAL_RAM_GB: HOST_COUNT * RAM_GB_PER_HOST, // 128 GB
  }),

  PLACEMENT: Object.freeze({
    DEFAULT_POLICY: 'Best-Fit',
    SUPPORTED_POLICIES: Object.freeze(['Best-Fit', 'First-Fit']),
  }),

  BILLING: Object.freeze({
    CURRENCY: 'INR',
    CURRENCY_SYMBOL: '₹',
    CPU_RATE_PER_VCPU_HOUR: 3, // ₹3 per vCPU-hour
    RAM_RATE_PER_GB_HOUR: 0.5, // ₹0.50 per GB-hour
    MS_PER_HOUR: 3600000,
  }),

  VM: Object.freeze({
    MIN_VCPU: 1,
    MAX_VCPU: VIRTUAL_CPU_CAPACITY,
    MIN_RAM_GB: 1,
    MAX_RAM_GB: RAM_GB_PER_HOST,
    STATES: Object.freeze({
      RUNNING: 'Running',
      STOPPED: 'Stopped',
      TERMINATED: 'Terminated',
    }),
    OS_IMAGES: Object.freeze([
      {
        id: 'ubuntu-24.04-lts',
        name: 'Ubuntu 24.04 LTS',
        family: 'Linux',
        vendor: 'Canonical',
        architecture: 'x86_64',
        minRamGB: 1,
        minVcpu: 1,
        description: 'Noble Numbat — Long-term support Linux server image.',
      },
      {
        id: 'ubuntu-22.04-lts',
        name: 'Ubuntu 22.04 LTS',
        family: 'Linux',
        vendor: 'Canonical',
        architecture: 'x86_64',
        minRamGB: 1,
        minVcpu: 1,
        description: 'Jammy Jellyfish — Stable LTS server image for general workloads.',
      },
      {
        id: 'debian-12',
        name: 'Debian 12',
        family: 'Linux',
        vendor: 'Debian',
        architecture: 'x86_64',
        minRamGB: 1,
        minVcpu: 1,
        description: 'Bookworm — Lightweight, rock-solid open-source server OS.',
      },
      {
        id: 'windows-server-2022',
        name: 'Windows Server 2022',
        family: 'Windows',
        vendor: 'Microsoft',
        architecture: 'x86_64',
        minRamGB: 2,
        minVcpu: 2,
        description: 'Datacenter edition server OS for enterprise lab workloads.',
      },
    ]),
  }),

  AUTO_SCALING: Object.freeze({
    MIN_CPU_THRESHOLD: 10,
    MAX_CPU_THRESHOLD: 100,
    DEFAULT_COOLDOWN_SECONDS: 60,
    MIN_COOLDOWN_SECONDS: 10,
    MAX_GROUP_SIZE: 20,
  }),

  ROLES: Object.freeze({
    ADMIN: 'admin',
    TENANT: 'tenant',
  }),

  SNAPSHOT: Object.freeze({
    DEFAULT_INTERVAL_MS: 60000,
    MAX_RETENTION_COUNT: 2000,
  }),
});

module.exports = SYSTEM_CONFIG;
