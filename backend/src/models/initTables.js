import {
  CreateTableCommand,
  DescribeTableCommand,
  waitUntilTableExists,
} from "@aws-sdk/client-dynamodb";
import { createDynamoClients } from "../config/db.js";
import { getTableDefinitions } from "./tableSchemas.js";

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

export async function initTables() {
  const { rawClient } = createDynamoClients();
  try {
    for (const def of getTableDefinitions()) {
      await ensureTable(rawClient, def);
    }
  } finally {
    rawClient.destroy();
  }
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}`) {
  initTables().catch((err) => {
    console.error("[db:init] Failed:", err);
    process.exit(1);
  });
}
