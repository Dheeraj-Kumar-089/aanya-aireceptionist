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
      KeySchema: [
        { AttributeName: "doctorId", KeyType: "HASH" },
        { AttributeName: "slotTime", KeyType: "RANGE" },
      ],
      AttributeDefinitions: [
        { AttributeName: "doctorId", AttributeType: "S" },
        { AttributeName: "slotTime", AttributeType: "S" },
      ],
      BillingMode: "PAY_PER_REQUEST",
    },
    {
      TableName: config.tables.bookings,
      KeySchema: [{ AttributeName: "bookingId", KeyType: "HASH" }],
      AttributeDefinitions: [{ AttributeName: "bookingId", AttributeType: "S" }],
      BillingMode: "PAY_PER_REQUEST",
    },
    {
      TableName: config.tables.callLogs,
      KeySchema: [{ AttributeName: "callId", KeyType: "HASH" }],
      AttributeDefinitions: [{ AttributeName: "callId", AttributeType: "S" }],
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
