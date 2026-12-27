# NimbusLab

## 1. Project Overview

Simulated multi-tenant IaaS cloud console managing hosts, virtual machines, live migration, and usage billing.

---

## 2. System Parameters and Configuration

All infrastructure, placement, and billing constants are defined in **one central configuration file**:

- **Location:** [`backend/src/config/systemConfig.js`](backend/src/config/systemConfig.js)

| Category | Parameter | Value |
| --- | --- | --- |
| Physical Infrastructure | Number of Physical Hosts | `4` |
| Physical Infrastructure | Physical CPU Cores per Host | `16` cores (`64` total) |
| Physical Infrastructure | Physical RAM per Host | `32 GB` (`128 GB` total) |
| Overcommit Policy | CPU Overcommit Ratio | `1.5×` |
| Virtual Capacity | Virtual CPU Capacity per Host | `24 vCPU` (`96 vCPU` total) |
| Overcommit Policy | RAM Overcommit | **Disabled** (`32 GB` hard cap) |
| Placement | Default Policy | **Best-Fit** |
| Placement | Alternative Policy | **First-Fit** |
| Billing | CPU Rate | **₹3.00** per vCPU-hour |
| Billing | RAM Rate | **₹0.50** per GB-hour |
| OS Images | Supported Images | Ubuntu 24.04 LTS, Ubuntu 22.04 LTS, Debian 12, Windows Server 2022 |

> Every host seed, capacity validation, placement decision, and billing calculation imports directly from `systemConfig.js`. No parameters are duplicated.

---

## 3. Technical Architecture

![NimbusLab Architecture Diagram](docs/ARCHITECTURE_DIAGRAM.png)

*(Vector source also available at [`docs/ARCHITECTURE_DIAGRAM.svg`](docs/ARCHITECTURE_DIAGRAM.svg).)*

### Stack & Cloud Service Models

| Layer | Technology | Hosting Platform | Cloud Service Model |
| --- | --- | --- | --- |
| Frontend UI (Arctic Cloud) | React 18, Vite, Tailwind CSS, Recharts, Lucide React, Axios | Vercel Hobby | **PaaS / Static CDN** |
| Backend REST API | Node.js, Express.js, Mongoose, JWT, bcryptjs | Render Free Web Service | **PaaS** |
| Persistent Database | MongoDB (8 Collections, Atomic `findOneAndUpdate`) | MongoDB Atlas M0 Free | **DBaaS** |
| Simulated Workload Layer | 4 Hosts, Multi-Tenant VMs, Billing Meter, ASG | Application-Level Simulation | **Simulated IaaS** |

### Core Modules
- **Placement Engine (`placementService.js`):** Deterministic Best-Fit (minimizes normalized remaining CPU+RAM) and First-Fit algorithms with exact rejection diagnostics.
- **Atomic Host Manager (`hostService.js`):** Uses conditional `findOneAndUpdate` (`allocatedVcpu <= 24 - vcpu`, `usedRamGB <= 32 - ramGB`) to prevent oversubscription under concurrent load.
- **Interval Metering & Billing (`billingService.js`):** Computes billing exclusively from non-overlapping `runningPeriods` (`startedAt` → `endedAt || now`). Stopped time is never charged.
- **Bonus A (`consolidationService.js`):** Packs VMs onto fewer active hosts via real atomic migrations; powers off only hosts with zero assigned VMs; labels energy savings as estimates.
- **Bonus B (`autoScalingService.js`):** Template-based scale-up with CPU threshold, max VM count, and cooldown protection.
- **Bonus C (`snapshotService.js`):** Periodic persisted `UtilisationSnapshot` records rendered in an interactive CPU/RAM heatmap.

---

## 4. Proof of Zero Cost

NimbusLab runs exclusively on permanently free tiers with **no credit card, no paid trial, and no pay-as-you-go billing**:

| Service | Plan | Monthly Cost | Card Required? | Key Free-Tier Limits |
| --- | --- | --- | --- | --- |
| Vercel | Hobby | **₹0 / $0** | No | 100 GB bandwidth/mo, global CDN, automatic HTTPS |
| Render | Free Web Service | **₹0 / $0** | No | 750 free instance hrs/mo, auto-sleep on idle |
| MongoDB Atlas | M0 Free Shared | **₹0 / $0** | No | 512 MB storage, replica set, automated TLS |
| GitHub | Free | **₹0 / $0** | No | Unlimited public/private repos |
| **Total** | — | **₹0 / $0** | **No** | Zero-cost compliant |

> *Note:* Before submission, attach screenshots of each platform's active free-tier billing page showing `$0.00` usage (Vercel Hobby, Render Free, MongoDB Atlas M0).

---

## 5. Scaling to 800 Users — Bottlenecks and Elasticity

If NimbusLab scales from a hackathon demo to **800 concurrent ABES students and faculty**:

### Key Bottlenecks
1. **Render Free Cold Starts & Single CPU:** Single free-tier container sleeps after 15 minutes of inactivity and handles limited concurrent HTTP/bcrypt CPU load.
2. **MongoDB Atlas M0 Connections & Storage:** M0 caps concurrent connections (~500) and storage (`512 MB`); unbounded `UtilisationSnapshot` and `VMEvent` logs would eventually fill storage.
3. **Host Contention & Hotspots:** All concurrent VM requests serialize on conditional updates for the same 4 `Host` documents (`HOST-01..HOST-04`).
4. **Live Dashboard Polling:** 800 tabs polling `/api/dashboard/summary` every 30s generates ~27 req/s of repeated aggregation queries.

### Elasticity & Mitigation Plan
1. **Stateless Horizontal API Scaling:** JWT auth keeps the Express backend stateless, allowing multiple replicas behind a load balancer.
2. **Database Indexing, TTL & Pooling:** Compound indexes (`{ tenant: 1, status: 1 }`, `{ hostId: 1, timestamp: -1 }`), capped retention (`MAX_RETENTION_COUNT = 2000`), and MongoDB TTL indexes for old snapshots.
3. **Caching & Real-Time Push:** Introduce Redis/Upstash caching for `/api/dashboard/summary` and switch dashboard polling to Server-Sent Events (SSE) or WebSockets.
4. **Queue-Based Provisioning & ASG Workers:** Decouple provisioning, consolidation, and auto-scaling evaluation into background queue workers to smooth burst traffic during lab exams.

---

## 6. Setup and API

### Local Setup

```bash
# 1. Backend
cd backend
cp .env.example .env      # Fill in MONGODB_URI, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, ROLL_NO
npm install
npm run dev               # Runs on http://localhost:5000

# 2. Frontend (new terminal)
cd frontend
cp .env.example .env      # Set VITE_API_URL=http://localhost:5000
npm install
npm run dev               # Runs on http://localhost:5173

# 3. Run 18-scenario automated test suite (with local MongoDB running)
cd backend
npm test
```

See [`backend/.env.example`](backend/.env.example) and [`frontend/.env.example`](frontend/.env.example) for required environment variable names.

### REST API Endpoints

Full request/response documentation is in [`docs/API_DOCUMENTATION.md`](docs/API_DOCUMENTATION.md).

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Returns `{ status: "ok", roll_no, problem: 1, commit }` |
| `POST` | `/api/auth/register` | Public | Register tenant user + isolated tenant workspace |
| `POST` | `/api/auth/login` | Public | Login (admin or tenant) and receive JWT |
| `GET` | `/api/auth/me` | Auth | Current authenticated user profile |
| `GET` | `/api/dashboard/summary` | Auth | Role-aware KPIs, charts, events, host health |
| `GET` | `/api/hosts` | Auth | List all 4 physical hosts with live metrics |
| `GET` | `/api/hosts/:id` | Auth | Get single host details |
| `PATCH` | `/api/hosts/:id/power` | Admin | Set host `Active`, `Powered Off`, or `Maintenance` |
| `POST` | `/api/hosts/consolidate` | Admin | **Bonus A:** Consolidate VMs & power off empty hosts |
| `GET` | `/api/settings` | Auth | Central config metadata & active placement policy |
| `PATCH` | `/api/settings/placement-policy` | Admin | Switch between `Best-Fit` and `First-Fit` |
| `GET` | `/api/tenants` | Auth | All tenants (Admin) or own tenant (Tenant) |
| `POST` | `/api/tenants` | Admin | Create tenant |
| `GET` | `/api/tenants/:id/bill` | Auth (Isolated) | Exact usage-based bill for tenant |
| `GET` | `/api/vms` | Auth (Isolated) | List VMs with search/status/host filters |
| `GET` | `/api/vms/:id` | Auth (Isolated) | VM detail & metered usage |
| `POST` | `/api/vms` | Auth | Provision VM (Best-Fit / First-Fit placement) |
| `PATCH` | `/api/vms/:id` | Auth (Isolated) | Lifecycle action: `start`, `stop`, or `terminate` |
| `POST` | `/api/vms/:id/migrate` | Admin | Atomic live migration to another active host |
| `GET` | `/api/events` | Auth (Isolated) | Audit log with filters |
| `GET` | `/api/billing/summary` | Auth (Isolated) | Billing totals & VM-wise breakdown |
| `GET` | `/api/billing/history` | Auth (Isolated) | Metering lifecycle event history |
| `GET/POST` | `/api/autoscaling` | Admin | **Bonus B:** List or create auto-scaling groups |
| `PATCH/DELETE` | `/api/autoscaling/:id` | Admin | Update or delete auto-scaling group |
| `POST` | `/api/autoscaling/:id/evaluate` | Admin | Evaluate threshold & scale up (enforces cooldown) |
| `GET` | `/api/utilisation` | Admin | **Bonus C:** Historical host utilisation snapshots |
| `POST` | `/api/utilisation/snapshot` | Admin | Capture immediate utilisation snapshot |

---

## 7. Important Links

> Replace placeholders below once deployed and pushed to your own GitHub repository.

- **Frontend URL (Vercel Hobby):** `[PENDING DEPLOYMENT]`
- **Backend Health URL (Render Free):** `[PENDING DEPLOYMENT — /health]`
- **GitHub Repository:** `[PENDING REPOSITORY URL]`
- **Demo Video (2–3 min):** `[PENDING VIDEO URL]`

---

## 8. Declaration

I declare that **NimbusLab** was developed as my college submission for **Cloud Hackathon 2026 — Problem 1 (ABES Engineering College)**, with all architectural decisions, system parameters, placement algorithms, billing formulas, and testing verified by me.

**AI Tools Used:** Antigravity (AI coding assistant) was used to assist with scaffolding, modular code generation, UI layout, automated test creation, and documentation drafts. All generated code, database schemas, and test outputs were reviewed and verified locally.

- **Student Name:** `[YOUR_NAME]`
- **Roll Number:** `[YOUR_ROLL_NUMBER]`
- **Section / Branch:** `[YOUR_SECTION]`

---

### Additional Documentation
- [`docs/DATABASE_SCHEMA.md`](docs/DATABASE_SCHEMA.md)
- [`docs/API_DOCUMENTATION.md`](docs/API_DOCUMENTATION.md)
- [`docs/DEPLOYMENT_GUIDE.md`](docs/DEPLOYMENT_GUIDE.md)
- [`docs/TESTING_REPORT.md`](docs/TESTING_REPORT.md)
- [`docs/DEMO_VIDEO_SCRIPT.md`](docs/DEMO_VIDEO_SCRIPT.md)
