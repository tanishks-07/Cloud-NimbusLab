# NimbusLab — Testing & Verification Report

## Environment
- **Date:** 2026-12-27
- **Node.js:** v26.10.0
- **Database:** Isolated local `mongod` (port `27018`, DB `nimbuslab_test`)
- **Runner:** Node.js built-in test runner (`node --test tests/nimbuslab.test.js`)
- **Frontend Build:** Vite 6.4.6 (`npm run build`)

## Summary
- **Backend Automated Tests:** **18 / 18 passed** (0 failed, 0 skipped, duration: `5.48s`)
- **Frontend Production Build:** **Passed** (`2073 modules transformed`, built in `1.75s`)
- **Architecture Diagram PNG:** Generated & visually verified (`1600×960`, uncropped)

## Verified Test Scenarios

| # | Scenario | Status |
| --- | --- | --- |
| 1 | `GET /health` returns exact required JSON (`status`, `roll_no`, `problem`, `commit`) | PASS |
| 2 | Duplicate host prevention keeps exactly 4 physical hosts | PASS |
| 3 | Successful VM creation allocates host resources & starts metering | PASS |
| 4 | CPU capacity rejection returns clear error message | PASS |
| 5 | RAM capacity rejection returns exact `"No host has 12 GB free RAM."` | PASS |
| 6 | Best-Fit placement chooses host with least remaining suitable capacity | PASS |
| 7 | First-Fit placement chooses first eligible active host | PASS |
| 8 | VM stop releases CPU/RAM & retains previous host assignment | PASS |
| 9 | VM restart prefers previous host & falls back when full | PASS |
| 10 | VM restart rejected cleanly when cluster capacity is unavailable | PASS |
| 11 | Successful live migration transfers resources atomically | PASS |
| 12 | Failed live migration (insufficient capacity & stopped VM rejected) | PASS |
| 13 | Tenant isolation blocks cross-tenant VM, lifecycle & billing access (`403`) | PASS |
| 14 | Multiple start/stop cycles billed accurately (stopped time excluded) | PASS |
| 15 | VM termination releases resources & retains historical billing | PASS |
| 16 | Database persistence survives MongoDB disconnect/reconnect | PASS |
| 17 | Auto-scaling respects CPU threshold, max VM count & cooldown | PASS |
| 18 | Host consolidation packs VMs safely & powers off only empty hosts | PASS |

## Bug Caught & Fixed During Testing
During the initial test run (17/18 passed), Test 18 caught a real subtle bug:
- **Root Cause:** Mongoose `ObjectId` exposes a self-referencing `._id` getter (`objectId._id === objectId`), so checks like `vmOrId && vmOrId._id` treated raw `ObjectId` arguments as populated documents where `vm.status` was `undefined`.
- **Fix:** Updated document-detection checks in `vmService.js` (`vmOrId.vmId`), `billingService.js` (`tenantIdOrObj.tenantId`), and passed `step.vm._id.toString()` in `consolidationService.js`.
- **Re-run Result:** **18/18 passed.**
