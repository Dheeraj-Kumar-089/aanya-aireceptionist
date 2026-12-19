import { DynamoDBClient, ListTablesCommand } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { PollyClient } from "@aws-sdk/client-polly";
import { TranscribeStreamingClient } from "@aws-sdk/client-transcribe-streaming";
import { config } from "./config.js";

export function createDynamoClients() {
  const clientConfig = {
    region: config.AWS_REGION,
    maxAttempts: 5,
  };

  if (config.DYNAMODB_ENDPOINT) {
    clientConfig.endpoint = config.DYNAMODB_ENDPOINT;
    if (!process.env.AWS_ACCESS_KEY_ID) {
      clientConfig.credentials = {
        accessKeyId: "local",
        secretAccessKey: "local",
      };
    }
  }

  const rawClient = new DynamoDBClient(clientConfig);
  const docClient = DynamoDBDocumentClient.from(rawClient, {
    marshallOptions: {
      removeUndefinedValues: true,
      convertEmptyValues: false,
      allowImpreciseNumbers: false,
    },
    unmarshallOptions: {
      wrapNumbers: false,
    },
  });

  return { rawClient, docClient };
}

export function getAiAwsClientConfig(sourceConfig = config) {
  const region = sourceConfig.AI_AWS_REGION || sourceConfig.AWS_REGION;
  if (sourceConfig.AI_AWS_ACCESS_KEY_ID && sourceConfig.AI_AWS_SECRET_ACCESS_KEY) {
    return {
      region,
      credentials: {
        accessKeyId: sourceConfig.AI_AWS_ACCESS_KEY_ID,
        secretAccessKey: sourceConfig.AI_AWS_SECRET_ACCESS_KEY,
        ...(sourceConfig.AI_AWS_SESSION_TOKEN
          ? { sessionToken: sourceConfig.AI_AWS_SESSION_TOKEN }
          : {}),
      },
    };
  }
  return { region };
}

export function createBedrockClient() {
  return new BedrockRuntimeClient({
    ...getAiAwsClientConfig(),
    maxAttempts: 3,
  });
}

export function createPollyClient() {
  return new PollyClient({
    region: config.AWS_REGION,
    maxAttempts: 2,
  });
}

export function createTranscribeClient() {
  return new TranscribeStreamingClient({
    ...getAiAwsClientConfig(),
    maxAttempts: 2,
  });
}

const connectDB = async () => {
  if (config.STORAGE_MODE !== "dynamodb") {
    console.log("Storage mode: in-memory");
    return;
  }

  const { rawClient } = createDynamoClients();
  try {
    await rawClient.send(new ListTablesCommand({ Limit: 1 }));
    const target = config.DYNAMODB_ENDPOINT || `AWS (${config.AWS_REGION})`;
    console.log(`DynamoDB connected (${target})`);
  } finally {
    rawClient.destroy();
  }
};

export default connectDB;
