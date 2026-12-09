# GOOD BINGO

The Expo client lives in `frontend/`; the Express, MongoDB, and Socket.IO service lives in `backend/`.

## Local setup

1. Install Node.js 20+ and MongoDB. MongoDB must run as a replica set because stake deductions and payouts use transactions. For a local MongoDB installation, start `mongod --replSet rs0 --dbpath C:\data\db` (create the data directory first), then run `mongosh --eval "rs.initiate()"` once.
2. In `backend/`, copy `.env.example` to `.env`, set different long random values for `JWT_SECRET` and `SUPER_ADMIN_ACCESS_KEY`, then run `npm install` and `npm run dev`. Keep the access key only in the backend environment; never put it in a frontend `EXPO_PUBLIC_` variable.
3. In `frontend/`, copy `.env.example` to `.env`. Set `EXPO_PUBLIC_API_URL` to `http://<LAN-IP>:4000/api` and `EXPO_PUBLIC_SOCKET_URL` to `http://<LAN-IP>:4000` when using a physical device. Set a distinct demo username/Telegram ID per test player. Run `npm install`.
4. From the project root, run `npm run start` and open the app in Expo Go. Allow incoming connections to port 4000 through the computer firewall.

Root shortcuts: `npm run backend:dev`, `npm run backend:start`, `npm run lint`, `npm run typecheck`, and `npm run backend:test`.

The independent Next.js Super Admin dashboard is in `super-admin/`; see [`super-admin/README.md`](super-admin/README.md) for setup, deployment, and backend capability limits. The Expo app's legacy admin screens are being retained until the replacement dashboard is fully verified.

Configure `SUPER_ADMIN_ACCESS_KEY` in `backend/.env` for initial Super Admin sign-in. From the dashboard, create named admin accounts with individual credentials and module permissions. Demo sign-in and the demo wallet are for local development only. Production deployment requires verified Telegram Web App authentication, HTTPS, and real payment/wallet integration; do not use demo balances for money.

## Deploy Expo web to Vercel

The Expo player web app is exported as a static single-page app. Vercel can build it whether the Vercel project's **Root Directory** is the repository root or `frontend/`:

- At the repository root, `vercel.json` installs from `frontend/package-lock.json`, runs `npm run web:build`, and publishes `frontend/dist`.
- With Root Directory set to `frontend`, `frontend/vercel.json` runs `npm run build:web` and publishes `dist`.

In Vercel, use the matching Root Directory, leave the build/output settings on **Override** off so the checked-in config is used, and redeploy after pushing these config changes. For Production and Preview environments, set `EXPO_PUBLIC_API_URL` to the public backend API URL ending in `/api` and `EXPO_PUBLIC_SOCKET_URL` to the backend's public HTTPS/WSS origin. The backend must allow the deployed web origin in its CORS configuration. These `EXPO_PUBLIC_` values are compiled into the web bundle, so redeploy after changing them; do not set admin keys or other secrets as public variables.

Verify the production export locally with `npm run web:build` (from the repository root) or `npm run build:web` (from `frontend/`). The output is `frontend/dist/` or `dist/`, respectively. The SPA rewrite is required so Expo Router paths load on direct navigation and refresh.

## Render staging

The app's player button currently uses demo authentication. To test it against Render, create a **separate staging backend service** and database; do not enable demo sign-in on the live production service or point staging at its database. Set `NODE_ENV=staging` and `ENABLE_DEMO_AUTH=true` on that staging service. Production mode always rejects demo sign-in, even if the flag is mistakenly enabled. Set `DEMO_STARTING_BALANCE` to a test-only amount.

Set the Expo client's `EXPO_PUBLIC_API_URL` to the staging service URL ending in `/api` (and `EXPO_PUBLIC_SOCKET_URL` to the same host without `/api`), then restart/rebuild the client so the public environment variables are included. For example:

```env
EXPO_PUBLIC_API_URL=https://<your-staging-service>.onrender.com/api
EXPO_PUBLIC_SOCKET_URL=https://<your-staging-service>.onrender.com
```

The existing production URL will continue to show “Demo sign-in is disabled” by design. Do not use this staging flow or its demo wallet for real users or payments.
