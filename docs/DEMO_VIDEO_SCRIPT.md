# NimbusLab — 2–3 Minute Demo Video Script

**Target duration:** 2 minutes 40 seconds

## [0:00 – 0:25] Introduction & Architecture
- Open the **Arctic Cloud Login Page** and mention:
  - *"Hello, I am [Name], presenting NimbusLab — a simulated mini IaaS cloud console for ABES Engineering College under Cloud Hackathon 2026 Problem 1."*
  - Briefly show the architecture: **React + Vite + Tailwind (Vercel Hobby)** → **Node/Express REST API (Render Free)** → **MongoDB Atlas M0 Free**.
  - Open `/health` in a second tab to show live JSON (`status`, `roll_no`, `problem: 1`, real git `commit`).

## [0:25 – 0:55] Admin Command Center & Physical Hosts
- Sign in as Admin.
- Highlight KPI cards (4 hosts, 96 vCPU with 1.5× overcommit, 128 GB RAM with no overcommit), live host-wise allocation bar chart, VM status pie chart, and historical trend chart.
- Open **Physical Hosts** page showing `HOST-01` through `HOST-04`, CPU/RAM progress bars, and the **Best-Fit / First-Fit** policy toggle.

## [0:55 – 1:25] Provisioning & Placement Algorithms
- Go to **Provision VM**, show the 4 OS images (Ubuntu 24.04 LTS, Ubuntu 22.04 LTS, Debian 12, Windows Server 2022), sliders, live cost estimate (₹3/vCPU-hr + ₹0.50/GB-hr), and live host availability.
- Create a VM using **Best-Fit** and show the toast naming the chosen host.
- Attempt a VM with too much RAM (e.g., 32 GB when no host has 32 GB free) to demonstrate the exact rejection message (`No host has 32 GB free RAM.`).

## [1:25 – 1:55] Lifecycle, Live Migration & Tenant Isolation
- On **Virtual Machines**, click **Stop** → show host resources released and billing paused.
- Click **Start** → show VM restarts on previous host and billing resumes.
- Click **Live Migrate** on a running VM → move it to another active host and show atomic resource transfer in **Event Logs**.
- Briefly mention server-side tenant isolation (`403 Forbidden` if Tenant B tries to read Tenant A's VM or bill).

## [1:55 – 2:20] Billing & Bonus Features
- Open **Billing & Usage** → show exact running-period formula, CPU vs RAM chart, VM-wise table, CSV export, and metering event history.
- Open **Physical Hosts** → click **Consolidate Hosts** → show migrations, empty hosts marked `Powered Off`, and clearly labelled estimated power savings.
- Show **Auto-Scaling** (trigger evaluation, cooldown protection) and **Utilisation Map** (persisted MongoDB heatmap).

## [2:20 – 2:40] Wrap-Up
- Confirm zero-cost deployment (Vercel Hobby + Render Free + MongoDB Atlas M0) and that 18/18 automated backend tests passed.
- Thank the judges.
