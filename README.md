# FlexiWalls API

The Express and TypeScript service backs the [mobile app](https://github.com/sudeep-gorai-arch/App) and [website](https://github.com/sudeep-gorai-arch/webapp-trail). Prisma uses PostgreSQL for accounts, catalog metadata, downloads and purchases. Cloudflare R2 stores media.

## Local setup

Use Node 22.18 or newer and a dedicated development PostgreSQL database. Run `npm ci`. Create an untracked `.env` using [src/config/env.ts](src/config/env.ts) as the list of settings.

| Purpose | Settings |
| --- | --- |
| Database and sessions | DATABASE_URL, JWT_SECRET (at least 16 characters) |
| Browser access | CORS_ORIGIN (comma-separated web origins), PORT (defaults to 5000) |
| Google sign-in | GOOGLE_CLIENT_ID shared with the clients |
| Razorpay | RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET from the test environment |
| Media | R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, R2_PUBLIC_URL |
| Google Play | See [.env.google-play.example](.env.google-play.example) for the service account and product IDs |

Use isolated storage and provider test accounts for development. Keep private keys in the server environment.

```sh
npm run prisma:generate
npm run prisma:deploy
npm run db:seed
npm run dev
```

Run those database commands only against the intended development database. Seeding creates or updates ADMIN and USER roles. It leaves existing users alone and creates no sign-in accounts. Provision administrators separately. The health endpoint is `GET /api/health`.

## Client contract

Routes live under `/api`. See [the router](src/routes/index.ts) for the full list. Successful responses include `success` and `data`. Protected requests use an active bearer session.

| Route | Purpose |
| --- | --- |
| POST /auth/google | Verify a Google ID token and create or sign in the account |
| POST /auth/login | Sign in an existing local account |
| POST /auth/logout | End the current session |
| GET /wallpapers and GET /categories | Browse the catalog |
| GET /users/me and GET /favorites | Read the current profile and favorites |
| POST /downloads/preflight and POST /downloads/commit | Check and commit a download. Guest routes include /public after /downloads. |
| GET /subscriptions/plans | Public web catalog in rupees from [subscriptionPlans.ts](src/config/subscriptionPlans.ts) |
| POST /subscriptions/create-order | Create a one-time Razorpay order for a plan. The order amount is in paise. |
| POST /subscriptions/verify | Verify the order, signature and captured payment before granting access |
| GET /subscriptions/status | Read current entitlement |
| POST /subscriptions/google-play/verify | Verify a monthly, yearly or lifetime Android purchase |

## Validation

Run `npm run test:security` after generating Prisma Client. The web payment tests substitute local provider and database methods. Run `npm run build` to generate Prisma Client and compile TypeScript. Start compiled code with `npm start`.

See [QA_READINESS.md](QA_READINESS.md) for device cases and [SECURITY_MEDIA_MIGRATION.md](SECURITY_MEDIA_MIGRATION.md) for media storage guidance.
