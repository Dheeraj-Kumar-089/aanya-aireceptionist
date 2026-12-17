import {
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
  paginateScan,
} from "@aws-sdk/lib-dynamodb";
import { config } from "../config/config.js";
import { createDynamoClients } from "../config/db.js";
import {
  SEED_ADVISORIES,
  SEED_DOCTORS,
  buildSeedBookings,
  buildSeedSlots,
} from "../models/seedData.js";

async function scanAll(docClient, TableName) {
  const items = [];
  for await (const page of paginateScan({ client: docClient }, { TableName })) {
    if (page.Items) items.push(...page.Items);
  }
  return items;
}

export function createDynamoDao() {
  const { docClient } = createDynamoClients();
  const t = config.tables;

  return {
    mode: "dynamodb",
    async listDoctors() {
      return scanAll(docClient, t.doctors);
    },
    async getDoctor(doctorId) {
      const { Item } = await docClient.send(
        new GetCommand({ TableName: t.doctors, Key: { doctorId } })
      );
      return Item || null;
    },
    async listSlots({ doctorId, date } = {}) {
      if (doctorId) {
        const params = {
          TableName: t.slots,
          KeyConditionExpression: date
            ? "doctorId = :doctorId AND begins_with(slotTime, :date)"
            : "doctorId = :doctorId",
          ExpressionAttributeValues: date
            ? { ":doctorId": doctorId, ":date": date }
            : { ":doctorId": doctorId },
        };
        const { Items } = await docClient.send(new QueryCommand(params));
        return Items || [];
      }
      const all = await scanAll(docClient, t.slots);
      return date ? all.filter((s) => s.date === date) : all;
    },
    async bookSlotAndSaveBooking({ doctorId, slotTime, booking }) {
      try {
        await docClient.send(
          new UpdateCommand({
            TableName: t.slots,
            Key: { doctorId, slotTime },
            UpdateExpression: "SET #status = :booked, bookingId = :bookingId",
            ConditionExpression: "#status = :available",
            ExpressionAttributeNames: { "#status": "status" },
            ExpressionAttributeValues: {
              ":booked": "BOOKED",
              ":available": "AVAILABLE",
              ":bookingId": booking.bookingId,
            },
          })
        );
      } catch (err) {
        if (err.name === "ConditionalCheckFailedException") {
          return { ok: false, reason: "Slot is already booked or does not exist." };
        }
        throw err;
      }

      try {
        await docClient.send(
          new PutCommand({ TableName: t.bookings, Item: booking })
        );
      } catch (err) {
        await docClient.send(
          new UpdateCommand({
            TableName: t.slots,
            Key: { doctorId, slotTime },
            UpdateExpression: "SET #status = :available, bookingId = :nullVal",
            ExpressionAttributeNames: { "#status": "status" },
            ExpressionAttributeValues: {
              ":available": "AVAILABLE",
              ":nullVal": null,
            },
          })
        );
        throw err;
      }

      return { ok: true, booking };
    },
    async listBookings() {
      const items = await scanAll(docClient, t.bookings);
      return items.sort((a, b) =>
        (b.createdAt || "").localeCompare(a.createdAt || "")
      );
    },
    async saveCallLog(logEntry) {
      await docClient.send(
        new PutCommand({ TableName: t.callLogs, Item: logEntry })
      );
      return logEntry;
    },
    async getCallLog(callId) {
      const { Item } = await docClient.send(
        new GetCommand({ TableName: t.callLogs, Key: { callId } })
      );
      return Item || null;
    },
    async listCallLogs() {
      const items = await scanAll(docClient, t.callLogs);
      return items.sort((a, b) =>
        (b.updatedAt || b.createdAt || "").localeCompare(
          a.updatedAt || a.createdAt || ""
        )
      );
    },
    async listAdvisories() {
      return scanAll(docClient, t.advisories);
    },
  };
}

export function createMemoryDao() {
  const doctors = structuredClone(SEED_DOCTORS);
  const slots = buildSeedSlots();
  const bookings = buildSeedBookings();
  const callLogs = [];
  const advisories = structuredClone(SEED_ADVISORIES);

  return {
    mode: "memory",
    async listDoctors() {
      return structuredClone(doctors);
    },
    async getDoctor(doctorId) {
      return structuredClone(
        doctors.find((d) => d.doctorId === doctorId) || null
      );
    },
    async listSlots({ doctorId, date } = {}) {
      return structuredClone(
        slots.filter(
          (s) =>
            (!doctorId || s.doctorId === doctorId) &&
            (!date || s.date === date)
        )
      );
    },
    async bookSlotAndSaveBooking({ doctorId, slotTime, booking }) {
      const slot = slots.find(
        (s) => s.doctorId === doctorId && s.slotTime === slotTime
      );
      if (!slot || slot.status !== "AVAILABLE") {
        return { ok: false, reason: "Slot is already booked or does not exist." };
      }
      slot.status = "BOOKED";
      slot.bookingId = booking.bookingId;
      const saved = structuredClone(booking);
      bookings.push(saved);
      return { ok: true, booking: saved };
    },
    async listBookings() {
      return structuredClone(bookings).sort((a, b) =>
        (b.createdAt || "").localeCompare(a.createdAt || "")
      );
    },
    async saveCallLog(logEntry) {
      const idx = callLogs.findIndex((c) => c.callId === logEntry.callId);
      const copy = structuredClone(logEntry);
      if (idx >= 0) callLogs[idx] = copy;
      else callLogs.push(copy);
      return structuredClone(copy);
    },
    async getCallLog(callId) {
      return structuredClone(
        callLogs.find((c) => c.callId === callId) || null
      );
    },
    async listCallLogs() {
      return structuredClone(callLogs).sort((a, b) =>
        (b.updatedAt || b.createdAt || "").localeCompare(
          a.updatedAt || a.createdAt || ""
        )
      );
    },
    async listAdvisories() {
      return structuredClone(advisories);
    },
  };
}

export const clinicDao =
  config.STORAGE_MODE === "dynamodb" ? createDynamoDao() : createMemoryDao();
