# Frontend setup

This frontend is the Lively Life React/TypeScript application from the
provided archive. It uses Vite and Supabase directly; it is not currently
connected to the Aanya DynamoDB backend.

1. Copy `.env.example` to `.env.local` and fill in the team's Supabase project
   URL and publishable key. Do not commit `.env.local`.
2. Install dependencies with `pnpm install --frozen-lockfile`.
3. Start the development server with `pnpm dev` (Vite listens on port 8080).

The existing backend and its DynamoDB setup are documented in
[`../backend/README.md`](../backend/README.md).
