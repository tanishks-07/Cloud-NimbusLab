# NimbusLab — Database Schema Documentation

All persistent data is stored in **MongoDB** (Atlas M0 Free in production, local `mongod` during testing). Zero permanent state is stored in browser `localStorage` or backend memory.

## Collections Overview

### 1. `users`
- `name` (`String`, required)
- `email` (`String`, required, unique, lowercase)
- `passwordHash` (`String`, required, `select: false`, bcrypt salt 10)
- `role` (`'admin' | 'tenant'`, default `'tenant'`)
- `tenant` (`ObjectId -> Tenant | null`)
- `timestamps`: `createdAt`, `updatedAt`

### 2. `tenants`
- `tenantId` (`String`, unique, e.g., `TNT-CSE-01`)
- `name` (`String`, required)
- `department` (`String`, default `'CSE'`)
- `contactEmail` (`String`, required, unique)
- `status` (`'Active' | 'Suspended'`, default `'Active'`)
- Index: `{ status: 1 }`

### 3. `hosts` (Exactly 4 Seeded Hosts)
- `hostId` (`String`, unique: `HOST-01`..`HOST-04`)
- `name` (`String`, unique: `nimbus-node-01`..`04`)
- `zone`, `rack` (`String`)
- `physicalCpuCores` (`Number`, `16` from `systemConfig`)
- `cpuOvercommitRatio` (`Number`, `1.5` from `systemConfig`)
- `virtualCpuCapacity` (`Number`, `24` from `systemConfig`)
- `allocatedVcpu` (`Number`, `min: 0, max: 24`)
- `totalRamGB` (`Number`, `32` from `systemConfig`)
- `usedRamGB` (`Number`, `min: 0, max: 32`)
- `status` (`'Active' | 'Powered Off' | 'Maintenance'`)
- `lastUpdatedAt` (`Date`)

Virtuals computed dynamically: `availableVcpu`, `availableRamGB`, `cpuUtilisationPct`, `ramUtilisationPct`.

### 4. `virtualmachines`
- `vmId` (`String`, unique, e.g., `VM-A1B2C3`)
- `name` (`String`, required)
- `tenant` (`ObjectId -> Tenant`, indexed)
- `host` (`ObjectId -> Host | null`, indexed)
- `hostId`, `hostName` (`String | null`)
- `vcpu` (`Number`, `1..24`)
- `ramGB` (`Number`, `1..32`)
- `osImage` (`String`) & `osImageId` (`String`)
- `status` (`'Running' | 'Stopped' | 'Terminated'`, indexed)
- `placementPolicyUsed` (`'Best-Fit' | 'First-Fit'`)
- `runningPeriods` (`[{ startedAt: Date, endedAt: Date | null }]`) — authoritative billing intervals
- `autoScalingGroup` (`ObjectId -> AutoScalingGroup | null`)
- `terminatedAt` (`Date | null`)
- Compound indexes: `{ tenant: 1, status: 1 }`, `{ host: 1, status: 1 }`

### 5. `vmevents`
- `eventId` (`String`, unique, e.g., `EVT-...`)
- `vm`, `vmId`, `vmName`
- `tenant`, `tenantName`
- `eventType`: `VM_CREATED`, `VM_STARTED`, `VM_STOPPED`, `VM_TERMINATED`, `VM_MIGRATED`, `PLACEMENT_FAILED`, `MIGRATION_FAILED`, `START_FAILED`, `CONSOLIDATION_RUN`, `HOST_POWERED_OFF`, `HOST_POWERED_ON`, `AUTO_SCALE_UP`, `AUTO_SCALE_SKIPPED`, `POLICY_CHANGED`
- `sourceHostId`, `destinationHostId`
- `actorEmail`, `details`, `metadata`, `timestamp`
- Indexes: `{ timestamp: -1 }`, `{ tenant: 1, timestamp: -1 }`

### 6. `utilisationsnapshots` (Bonus C)
- `host` (`ObjectId -> Host`), `hostId`, `hostName`
- `allocatedVcpu`, `virtualCpuCapacity`, `usedRamGB`, `totalRamGB`
- `cpuUtilisationPct`, `ramUtilisationPct`
- `hostStatus`, `runningVmCount`, `timestamp`
- Index: `{ hostId: 1, timestamp: -1 }`

### 7. `autoscalinggroups` (Bonus B)
- `groupId` (`String`, unique)
- `name` (`String`), `tenant` (`ObjectId -> Tenant`)
- `template`: `{ namePrefix, vcpu, ramGB, osImage }`
- `cpuThresholdPct` (`10..100`), `maxVmCount` (`1..20`), `cooldownSeconds` (`>=10`)
- `enabled`, `lastScaledAt`, `lastEvaluatedAt`, `totalScaleEvents`

### 8. `systemsettings`
- `key` (`String`, unique, `'cluster_config'`)
- `placementPolicy` (`'Best-Fit' | 'First-Fit'`)
- `updatedBy` (`String`)
