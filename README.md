# Aanya

The repository contains an Aanya receptionist backend and the Lively Life
frontend extracted from `lively-life-main (1).zip`.

## Frontend

The frontend is a React/TypeScript Vite application under `frontend/`. Follow
[`frontend/README.md`](frontend/README.md) to configure its Supabase project
and run it locally.

## Backend

The backend is under `backend/` and uses AWS DynamoDB. Follow
[`backend/README.md`](backend/README.md) for local DynamoDB and AWS setup,
including the environment variables and table initialization command.

`docker-compose.yml` provides DynamoDB Local for backend development. The
Lively Life frontend currently uses Supabase directly and is not wired to the
Aanya backend.

Never commit `.env` files, API keys, or credentials. Use the checked-in
`.env.example` templates as configuration references.