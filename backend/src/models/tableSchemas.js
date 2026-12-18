import { config } from "../config/config.js";

export function getTableDefinitions() {
  return [
    {
      TableName: config.tables.doctors,
      KeySchema: [{ AttributeName: "doctorId", KeyType: "HASH" }],
      AttributeDefinitions: [{ AttributeName: "doctorId", AttributeType: "S" }],
      BillingMode: "PAY_PER_REQUEST",
    },
    {
      TableName: config.tables.slots,
      KeySchema: [{ AttributeName: "slotId", KeyType: "HASH" }],
      AttributeDefinitions: [
        { AttributeName: "slotId", AttributeType: "S" },
        { AttributeName: "doctorId", AttributeType: "S" },
        { AttributeName: "department", AttributeType: "S" },
        { AttributeName: "startTime", AttributeType: "S" },
      ],
      GlobalSecondaryIndexes: [
        {
          IndexName: "doctorId-startTime-index",
          KeySchema: [
            { AttributeName: "doctorId", KeyType: "HASH" },
            { AttributeName: "startTime", KeyType: "RANGE" },
          ],
          Projection: { ProjectionType: "ALL" },
        },
        {
          IndexName: "department-startTime-index",
          KeySchema: [
            { AttributeName: "department", KeyType: "HASH" },
            { AttributeName: "startTime", KeyType: "RANGE" },
          ],
          Projection: { ProjectionType: "ALL" },
        },
      ],
      BillingMode: "PAY_PER_REQUEST",
    },
    {
      TableName: config.tables.bookings,
      KeySchema: [{ AttributeName: "bookingId", KeyType: "HASH" }],
      AttributeDefinitions: [
        { AttributeName: "bookingId", AttributeType: "S" },
        { AttributeName: "date", AttributeType: "S" },
        { AttributeName: "createdAt", AttributeType: "S" },
      ],
      GlobalSecondaryIndexes: [
        {
          IndexName: "date-createdAt-index",
          KeySchema: [
            { AttributeName: "date", KeyType: "HASH" },
            { AttributeName: "createdAt", KeyType: "RANGE" },
          ],
          Projection: { ProjectionType: "ALL" },
        },
      ],
      BillingMode: "PAY_PER_REQUEST",
    },
    {
      TableName: config.tables.callLogs,
      KeySchema: [{ AttributeName: "callId", KeyType: "HASH" }],
      AttributeDefinitions: [
        { AttributeName: "callId", AttributeType: "S" },
        { AttributeName: "outcome", AttributeType: "S" },
        { AttributeName: "startedAt", AttributeType: "S" },
      ],
      GlobalSecondaryIndexes: [
        {
          IndexName: "outcome-startedAt-index",
          KeySchema: [
            { AttributeName: "outcome", KeyType: "HASH" },
            { AttributeName: "startedAt", KeyType: "RANGE" },
          ],
          Projection: { ProjectionType: "ALL" },
        },
      ],
      BillingMode: "PAY_PER_REQUEST",
    },
    {
      TableName: config.tables.advisories,
      KeySchema: [{ AttributeName: "advisoryId", KeyType: "HASH" }],
      AttributeDefinitions: [{ AttributeName: "advisoryId", AttributeType: "S" }],
      BillingMode: "PAY_PER_REQUEST",
    },
  ];
}
