import { DynamoDBClient, ListTablesCommand } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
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

export function createBedrockClient() {
  return new BedrockRuntimeClient({
    region: config.AWS_REGION,
    maxAttempts: 3,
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
