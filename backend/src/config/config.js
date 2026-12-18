import dotenv from "dotenv";
dotenv.config();

if (!process.env.PORT) {
  throw new Error("PORT is not defined in environment variables");
}

if (!process.env.AWS_REGION) {
  throw new Error("AWS_REGION is not defined in environment variables");
}

if (!process.env.STORAGE_MODE) {
  throw new Error("STORAGE_MODE is not defined in environment variables");
}

if (!process.env.AI_PROVIDER) {
  throw new Error("AI_PROVIDER is not defined in environment variables");
}

if (!process.env.BEDROCK_MODEL_ID) {
  throw new Error("BEDROCK_MODEL_ID is not defined in environment variables");
}

const prefix = process.env.TABLE_PREFIX ?? "Aanya_";

export const config = {
  PORT: Number(process.env.PORT || 3000),
  NODE_ENV: process.env.NODE_ENV || "development",
  AWS_REGION: process.env.AWS_REGION.trim(),
  DYNAMODB_ENDPOINT: (process.env.DYNAMODB_ENDPOINT || "").trim(),
  STORAGE_MODE: process.env.STORAGE_MODE.trim().toLowerCase(),
  AI_PROVIDER: process.env.AI_PROVIDER.trim().toLowerCase(),
  AGENT_MODE: (process.env.AGENT_MODE || "converse").trim().toLowerCase(),
  BEDROCK_MODEL_ID: process.env.BEDROCK_MODEL_ID.trim(),
  GUARDRAIL_ID: (process.env.GUARDRAIL_ID || "").trim(),
  SNS_ALERT_TOPIC_ARN: (process.env.SNS_ALERT_TOPIC_ARN || "").trim(),
  CORS_ORIGINS: (process.env.CORS_ORIGIN || "http://localhost:5173")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean),
  TABLE_PREFIX: prefix,
  tables: {
    doctors: `${prefix}Doctors`,
    slots: `${prefix}Slots`,
    bookings: `${prefix}Bookings`,
    callLogs: `${prefix}CallLogs`,
    advisories: `${prefix}Advisories`,
  },
};
