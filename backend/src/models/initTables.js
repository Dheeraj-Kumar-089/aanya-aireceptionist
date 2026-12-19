import {
  CreateTableCommand,
  DescribeTableCommand,
  UpdateTimeToLiveCommand,
  waitUntilTableExists,
} from "@aws-sdk/client-dynamodb";
import { config } from "../config/config.js";
import { createDynamoClients } from "../config/db.js";
import { getTableDefinitions } from "./tableSchemas.js";
import path from "node:path";
import { pathToFileURL } from "node:url";
async function ensureTable(rawClient, definition) {
  const { TableName } = definition;
  try {
    await rawClient.send(new DescribeTableCommand({ TableName }));
    console.log(`[db:init] Table already exists: ${TableName}`);
    return;
  } catch (err) {
    if (err.name !== "ResourceNotFoundException") {
      throw err;
    }
  }

  await rawClient.send(new CreateTableCommand(definition));
  await waitUntilTableExists(
    { client: rawClient, maxWaitTime: 60 },
    { TableName }
  );
  console.log(`[db:init] Created table: ${TableName}`);
}

async function ensureCallLogsTtl(rawClient) {
  try {
    await rawClient.send(
      new UpdateTimeToLiveCommand({
        TableName: config.tables.callLogs,
        TimeToLiveSpecification: {
          Enabled: true,
          AttributeName: "ttl",
        },
      })
    );
    console.log(`[db:init] Enabled TTL on ${config.tables.callLogs} (attr: ttl)`);
  } catch (err) {
    // DynamoDB Local or already-enabled TTL may ignore/reject idempotently
    console.log(`[db:init] TTL check skipped/already active: ${err.name || err.message}`);
  }
}

export async function initTables() {
  const { rawClient } = createDynamoClients();
  try {
    for (const def of getTableDefinitions()) {
      await ensureTable(rawClient, def);
    }
    await ensureCallLogsTtl(rawClient);
  } finally {
    rawClient.destroy();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  initTables().catch((err) => {
    console.error("[db:init] Failed:", err);
    process.exit(1);
  });
}
