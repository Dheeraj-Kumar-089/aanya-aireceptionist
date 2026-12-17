# Aanya

This repository contains the Lively Life React/TypeScript frontend and the
existing Aanya receptionist backend. The frontend uses Supabase directly; it
is not currently connected to the Aanya backend. The backend's routes and
business logic are unchanged and use AWS DynamoDB for storage.

## Frontend: Lively Life

Requirements: Node.js and pnpm 9 or later.

```sh
cd frontend
cp .env.example .env.local
# Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local.
pnpm install --frozen-lockfile
pnpm dev
```

Vite starts on port 8080. To create a production build, run `pnpm build` from
`frontend/`. See [`frontend/README.md`](frontend/README.md) for more detail.

## Backend: Aanya receptionist

The backend uses AWS DynamoDB via the AWS SDK v3. It does not use a SQL
connection string or require an RDS instance. From the repository root, copy
the example configuration and start DynamoDB Local:

```sh
cp backend/.env.example backend/.env
docker compose up -d
```

The example selects in-memory storage. To use the local DynamoDB instance,
set `STORAGE_MODE=dynamodb` and keep
`DYNAMODB_ENDPOINT=http://localhost:8000` in `backend/.env`. Then run:

```sh
cd backend
npm install
npm run db:init
npm run db:seed # Optional starter data
npm run dev
```

### Connect to a fresh AWS DynamoDB setup

1. Configure AWS credentials outside the repository (for example with
   `aws configure`) or use an attached IAM role. Set `AWS_REGION` in
   `backend/.env` to the region for the new tables.
2. Set `STORAGE_MODE=dynamodb`, leave `DYNAMODB_ENDPOINT` empty to use the
   real AWS endpoint, and choose a `TABLE_PREFIX` (default: `Aanya_`).
3. From `backend/`, run `npm run db:init`. This creates any missing
   on-demand tables: `Aanya_Doctors`, `Aanya_Slots`, `Aanya_Bookings`,
   `Aanya_CallLogs`, and `Aanya_Advisories` with the selected prefix.
   The AWS identity needs permission to list, describe, and create the
   tables. Run `npm run db:seed` only if starter data is wanted.

See [`backend/README.md`](backend/README.md) for further setup details.
`docker-compose.yml` provides DynamoDB Local for development.

## Secrets

Use the checked-in `.env.example` files as templates. Keep real `.env` and
`.env.local` files, API keys, and AWS credentials out of Git; use AWS profiles
or IAM roles rather than storing AWS credentials in the repository.