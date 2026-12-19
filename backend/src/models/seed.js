import { PutCommand } from "@aws-sdk/lib-dynamodb";
import { config } from "../config/config.js";
import { createDynamoClients } from "../config/db.js";
import {
  SEED_ADVISORIES,
  SEED_DOCTORS,
  buildSeedBookings,
  buildSeedSlots,
} from "./seedData.js";
import path from "node:path";
import { pathToFileURL } from "node:url";

export async function seedDynamo() {
  const { rawClient, docClient } = createDynamoClients();
  try {
    for (const doctor of SEED_DOCTORS) {
      await docClient.send(
        new PutCommand({ TableName: config.tables.doctors, Item: doctor })
      );
    }

    const slots = buildSeedSlots();
    for (const slot of slots) {
      await docClient.send(
        new PutCommand({ TableName: config.tables.slots, Item: slot })
      );
    }

    for (const booking of buildSeedBookings()) {
      await docClient.send(
        new PutCommand({ TableName: config.tables.bookings, Item: booking })
      );
    }

    for (const advisory of SEED_ADVISORIES) {
      await docClient.send(
        new PutCommand({ TableName: config.tables.advisories, Item: advisory })
      );
    }

    console.log(
      `[db:seed] Seeded ${SEED_DOCTORS.length} doctors, ${slots.length} slots, ${SEED_ADVISORIES.length} advisories.`
    );
  } finally {
    rawClient.destroy();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  seedDynamo().catch((err) => {
    console.error("[db:seed] Failed:", err);
    process.exit(1);
  });
}
