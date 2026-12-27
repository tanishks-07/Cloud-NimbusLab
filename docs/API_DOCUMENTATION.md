# NimbusLab — REST API Documentation

Base URL (local): `http://localhost:5000`
Authentication: `Authorization: Bearer <JWT_TOKEN>` (required on all `/api/*` endpoints except `/api/auth/login` and `/api/auth/register`).

## 1. Health Check
### `GET /health`
```json
{
  "status": "ok",
  "roll_no": "YOUR_ROLL_NUMBER",
  "problem": 1,
  "commit": "abc1234"
}
```

## 2. Authentication
- `POST /api/auth/register` — Body: `{ name, email, password, organizationName, department }` → `201 { success, token, user }`
- `POST /api/auth/login` — Body: `{ email, password }` → `200 { success, token, user }`
- `GET /api/auth/me` — → `200 { success, user }`

## 3. Hosts & Placement Policy
- `GET /api/hosts` — Returns cluster summary and all 4 hosts with `allocatedVcpu`, `availableVcpu`, `usedRamGB`, `availableRamGB`, `cpuUtilisationPct`, `ramUtilisationPct`, `status`.
- `GET /api/hosts/:id` — Lookup by Mongo `_id` or `HOST-01`.
- `PATCH /api/hosts/:id/power` *(Admin)* — Body: `{ status: "Active" | "Powered Off" | "Maintenance" }`. Rejects `409` if assigned VMs remain.
- `POST /api/hosts/consolidate` *(Admin, Bonus A)* — Runs real migrations to drain lightly loaded hosts and powers off empty hosts.
- `GET /api/settings` — Returns active placement policy, OS images, and read-only system configuration.
- `PATCH /api/settings/placement-policy` *(Admin)* — Body: `{ policy: "Best-Fit" | "First-Fit" }`.

## 4. Virtual Machines
- `GET /api/vms?status=&hostId=&search=` — Tenants see only own VMs; Admins see all.
- `GET /api/vms/:id` — Tenant isolation enforced (`403` on cross-tenant access).
- `POST /api/vms` — Body: `{ name, vcpu, ramGB, osImage, tenantId? (admin), placementPolicy? (admin) }`.
  - Returns `201` with assigned `hostId` and `placementPolicyUsed`.
  - Returns `409` with exact reason (e.g., `"No host has 12 GB free RAM."`).
- `PATCH /api/vms/:id` — Body: `{ action: "start" | "stop" | "terminate" }`.
  - `stop` releases CPU/RAM, pauses billing, retains previous host assignment.
  - `start` prefers previous host; otherwise re-places using active policy; rejects `409` if full.
  - `terminate` releases CPU/RAM (if running), closes billing period, retains history.
- `POST /api/vms/:id/migrate` *(Admin)* — Body: `{ destinationHostId }`.
  - Only `Running` VMs allowed (`400` otherwise).
  - Atomic reserve → reassign → release flow prevents double allocation.

## 5. Tenants & Billing
- `GET /api/tenants` — Admin gets all tenants; Tenant gets own tenant.
- `POST /api/tenants` *(Admin)* — Body: `{ name, department, contactEmail }`.
- `GET /api/tenants/:id/bill?period=24h|7d|30d` — Strictly isolated (`403` for other tenants).
  - Returns `{ tenant, rates, totalRunningHours, cpuCost, ramCost, totalCost, vms: [...] }`.
- `GET /api/billing/summary?period=` — Role-scoped billing summary.
- `GET /api/billing/history` — Metering lifecycle events.

## 6. Event Logs
- `GET /api/events?eventType=&vmId=&search=&limit=` — Tenant-scoped audit logs.

## 7. Auto-Scaling (Bonus B, Admin)
- `GET /api/autoscaling`
- `POST /api/autoscaling` — Body: `{ name, tenantId, template: { namePrefix, vcpu, ramGB, osImage }, cpuThresholdPct, maxVmCount, cooldownSeconds }`
- `PATCH /api/autoscaling/:id`
- `DELETE /api/autoscaling/:id`
- `POST /api/autoscaling/:id/evaluate` — Optional `{ simulatedCpuPct }` for deterministic testing.

## 8. Utilisation History (Bonus C, Admin)
- `GET /api/utilisation?hostId=ALL|HOST-01..04&range=1h|6h|24h|7d`
- `POST /api/utilisation/snapshot`
