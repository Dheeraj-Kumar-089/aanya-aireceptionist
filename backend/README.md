# Backend setup

The backend uses AWS DynamoDB through the AWS SDK v3. It does not use a SQL
database connection string. DynamoDB table names are derived from
`TABLE_PREFIX` in `.env`, and `npm run db:init` creates any missing tables.

## Local development

1. Copy `.env.example` to `.env`.
2. Start DynamoDB Local with `docker compose up -d` from the repository root.
3. Keep `DYNAMODB_ENDPOINT=http://localhost:8000` and
   `STORAGE_MODE=dynamodb` in `.env`.
4. From `backend/`, run `npm install`, `npm run db:init`, optionally
   `npm run db:seed`, then `npm run dev`.

The checked-in example defaults to in-memory storage; change
`STORAGE_MODE` to `dynamodb` to use the local tables.

## Connect to a fresh AWS DynamoDB setup

1. Create or select an AWS account and region, then configure credentials
   outside the repository (for example, with `aws configure`) or use an
   attached IAM role. Do not put access keys or other credentials in `.env`
   or commit them.
2. Set `AWS_REGION` to the region containing the tables.
3. Set `DYNAMODB_ENDPOINT` to an empty value so the AWS SDK uses the real AWS
   endpoint, and set `STORAGE_MODE=dynamodb`.
4. Set `TABLE_PREFIX` to the desired table-name prefix. The default prefix
   `Aanya_` creates `Aanya_Doctors`, `Aanya_Slots`, `Aanya_Bookings`,
   `Aanya_CallLogs`, and `Aanya_Advisories`.
5. From `backend/`, run `npm run db:init` with an identity that can list,
   describe, and create the required DynamoDB tables. The command creates
   missing tables using on-demand billing. Run `npm run db:seed` only if
   starter data is wanted.

The application configuration is in `src/config/config.js`; the DynamoDB
client and endpoint handling are in `src/config/db.js`. The existing table
definitions are in `src/models/tableSchemas.js`. No backend business logic or
routes need to change to point the app at another AWS region or table prefix.
