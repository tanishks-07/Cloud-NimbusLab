# NimbusLab — Zero-Cost Deployment Guide

All three cloud services use **permanently free tiers** with **no credit card required**.

## Step 1 — Database: MongoDB Atlas M0 Free
1. Sign up at https://www.mongodb.com/cloud/atlas (free account, no card).
2. Create a new **M0 Free** cluster (select nearest region, e.g., Mumbai `ap-south-1`).
3. Under **Database Access**, create a database user with username & strong password.
4. Under **Network Access**, allow access from Render (`0.0.0.0/0` for hackathon free tier).
5. Copy the connection string: `mongodb+srv://<user>:<pass>@<cluster>.mongodb.net/nimbuslab?retryWrites=true&w=majority`.

## Step 2 — Backend: Render Free Web Service
1. Push `NimbusLab` to a GitHub repository (only when ready and approved).
2. Sign in to https://render.com and click **New → Web Service**.
3. Connect the GitHub repository and configure:
   - **Root Directory:** `backend`
   - **Runtime:** `Node`
   - **Plan:** `Free`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/health`
4. Add environment variables from `backend/.env.example`:
   - `NODE_ENV=production`
   - `PORT=5000`
   - `ROLL_NO=<your_abes_roll_no>`
   - `MONGODB_URI=<atlas_m0_uri>`
   - `JWT_SECRET=<random_32_plus_char_secret>`
   - `ADMIN_NAME=NimbusLab Admin`
   - `ADMIN_EMAIL=<your_admin_email>`
   - `ADMIN_PASSWORD=<strong_admin_password>`
   - `SEED_DEMO_DATA=true`
   - `CORS_ORIGIN=https://<your-vercel-app>.vercel.app`
5. Deploy and verify `https://<your-render-app>.onrender.com/health` returns JSON with `status: "ok"`.

## Step 3 — Frontend: Vercel Hobby
1. Sign in to https://vercel.com and click **Add New → Project**.
2. Import the same GitHub repository.
3. Configure:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Add Environment Variable:
   - `VITE_API_URL=https://<your-render-app>.onrender.com`
5. Deploy! `frontend/vercel.json` automatically configures SPA fallback rewrites for React Router.
6. Update `CORS_ORIGIN` on Render with your final Vercel URL if needed.

## Zero-Cost Proof Checklist
Before final submission, take screenshots showing:
- MongoDB Atlas cluster tier = **M0 Free**
- Render service plan = **Free**
- Vercel project plan = **Hobby ($0/mo)**
