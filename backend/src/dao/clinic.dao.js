import {
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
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

const CACHE_TTL_MS = 60_000;
const CALL_LOG_TTL_SECONDS = 7 * 24 * 60 * 60;
const CALL_OUTCOMES = ["IN_PROGRESS", "BOOKED", "EMERGENCY", "INFO", "DROPPED"];

function createTtlCache(ttlMs = CACHE_TTL_MS) {
  const store = new Map();
  return {
    async getOrLoad(key, loader) {
      const hit = store.get(key);
      if (hit && hit.expiresAt > Date.now()) {
        return structuredClone(hit.value);
      }
      const value = await loader();
      store.set(key, { value, expiresAt: Date.now() + ttlMs });
      return structuredClone(value);
    },
    invalidate(key) {
      if (key) store.delete(key);
      else store.clear();
    },
  };
}

function getDateWindowIST(days = 5) {
  const dates = [];
  const base = Date.now();
  for (let i = -1; i < days; i += 1) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(base + i * 86400000));
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    dates.push(`${map.year}-${map.month}-${map.day}`);
  }
  return dates;
}

function defaultTtlEpoch() {
  return Math.floor(Date.now() / 1000) + CALL_LOG_TTL_SECONDS;
}

async function scanStaticTable(docClient, TableName) {
  const items = [];
  for await (const page of paginateScan({ client: docClient }, { TableName })) {
    if (page.Items) items.push(...page.Items);
  }
  return items;
}

export function createDynamoDao() {
  const { docClient } = createDynamoClients();
  const t = config.tables;
  const cache = createTtlCache();

  async function listDoctors() {
    return cache.getOrLoad("doctors", () => scanStaticTable(docClient, t.doctors));
  }

  async function getDoctor(doctorId) {
    const all = await listDoctors();
    const cachedHit = all.find((d) => d.doctorId === doctorId);
    if (cachedHit) return cachedHit;

    const { Item } = await docClient.send(
      new GetCommand({ TableName: t.doctors, Key: { doctorId } })
    );
    return Item || null;
  }

  async function listSlots({ doctorId, department, date } = {}) {
    const slotProjection =
      "slotId, doctorId, doctorName, department, specialty, startTime, slotTime, #date, displayTime, #status, bookingId, demo";
    const exprNames = { "#date": "date", "#status": "status" };

    if (doctorId) {
      const { Items } = await docClient.send(
        new QueryCommand({
          TableName: t.slots,
          IndexName: "doctorId-startTime-index",
          KeyConditionExpression: date
            ? "doctorId = :doctorId AND begins_with(startTime, :date)"
            : "doctorId = :doctorId",
          ExpressionAttributeNames: exprNames,
          ExpressionAttributeValues: date
            ? { ":doctorId": doctorId, ":date": date }
            : { ":doctorId": doctorId },
          ProjectionExpression: slotProjection,
        })
      );
      return Items || [];
    }

    if (department) {
      const { Items } = await docClient.send(
        new QueryCommand({
          TableName: t.slots,
          IndexName: "department-startTime-index",
          KeyConditionExpression: date
            ? "department = :department AND begins_with(startTime, :date)"
            : "department = :department",
          ExpressionAttributeNames: exprNames,
          ExpressionAttributeValues: date
            ? { ":department": department, ":date": date }
            : { ":department": department },
          ProjectionExpression: slotProjection,
        })
      );
      return Items || [];
    }

    // Fan-out by cached doctors via GSI so we never full-scan Slots
    const doctors = await listDoctors();
    const lists = await Promise.all(
      doctors.map((d) => listSlots({ doctorId: d.doctorId, date }))
    );
    return lists.flat();
  }

  async function bookSlotAndSaveBooking({ slotId, doctorId, slotTime, booking }) {
    const targetSlotId = slotId || (doctorId && slotTime ? `${doctorId}#${slotTime}` : null);
    if (!targetSlotId) {
      return { ok: false, reason: "slotId is required." };
    }

    try {
      await docClient.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: t.slots,
                Key: { slotId: targetSlotId },
                UpdateExpression: "SET #status = :booked, bookingId = :bookingId",
                ConditionExpression: "#status = :available",
                ExpressionAttributeNames: { "#status": "status" },
                ExpressionAttributeValues: {
                  ":booked": "BOOKED",
                  ":available": "AVAILABLE",
                  ":bookingId": booking.bookingId,
                },
              },
            },
            {
              Put: {
                TableName: t.bookings,
                Item: booking,
                ConditionExpression: "attribute_not_exists(bookingId)",
              },
            },
          ],
        })
      );
      return { ok: true, booking };
    } catch (err) {
      console.error("[bookSlotAndSaveBooking] tx failed", {
        targetSlotId,
        name: err.name,
        message: err.message,
        reasons: err.CancellationReasons,
      });
      if (
        err.name === "TransactionCanceledException" ||
        err.name === "ConditionalCheckFailedException"
      ) {
        return { ok: false, reason: "slot taken" };
      }
      throw err;
    }
  }

  async function listBookings({ date } = {}) {
    const dates = date ? [date] : getDateWindowIST(5);
    const results = await Promise.all(
      dates.map((d) =>
        docClient.send(
          new QueryCommand({
            TableName: t.bookings,
            IndexName: "date-createdAt-index",
            KeyConditionExpression: "#date = :date",
            ExpressionAttributeNames: { "#date": "date" },
            ExpressionAttributeValues: { ":date": d },
            ScanIndexForward: false,
          })
        )
      )
    );
    return results
      .flatMap((r) => r.Items || [])
      .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  }

  async function saveCallLog(logEntry) {
    const item = {
      outcome: "IN_PROGRESS",
      startedAt: logEntry.createdAt || new Date().toISOString(),
      acknowledged: false,
      ttl: defaultTtlEpoch(),
      demo: true,
      ...logEntry,
    };
    await docClient.send(new PutCommand({ TableName: t.callLogs, Item: item }));
    return item;
  }

  async function getCallLog(callId) {
    const { Item } = await docClient.send(
      new GetCommand({ TableName: t.callLogs, Key: { callId } })
    );
    return Item || null;
  }

  async function listCallLogs({ outcome } = {}) {
    const outcomes = outcome ? [outcome] : CALL_OUTCOMES;
    const results = await Promise.all(
      outcomes.map((o) =>
        docClient.send(
          new QueryCommand({
            TableName: t.callLogs,
            IndexName: "outcome-startedAt-index",
            KeyConditionExpression: "outcome = :outcome",
            ExpressionAttributeValues: { ":outcome": o },
            ScanIndexForward: false,
            Limit: 50,
          })
        )
      )
    );
    return results
      .flatMap((r) => r.Items || [])
      .sort((a, b) =>
        (b.updatedAt || b.startedAt || b.createdAt || "").localeCompare(
          a.updatedAt || a.startedAt || a.createdAt || ""
        )
      );
  }

  async function listAdvisories() {
    return cache.getOrLoad("advisories", () =>
      scanStaticTable(docClient, t.advisories)
    );
  }

  return {
    mode: "dynamodb",
    invalidateCache: cache.invalidate,
    listDoctors,
    getDoctor,
    listSlots,
    bookSlotAndSaveBooking,
    listBookings,
    saveCallLog,
    getCallLog,
    listCallLogs,
    listAdvisories,
  };
}

export function createMemoryDao() {
  const doctors = structuredClone(SEED_DOCTORS);
  const slots = buildSeedSlots();
  const bookings = buildSeedBookings();
  const callLogs = [];
  const advisories = structuredClone(SEED_ADVISORIES);
  const cache = createTtlCache();

  return {
    mode: "memory",
    invalidateCache: cache.invalidate,
    async listDoctors() {
      return cache.getOrLoad("doctors", async () => structuredClone(doctors));
    },
    async getDoctor(doctorId) {
      const docs = await this.listDoctors();
      return docs.find((d) => d.doctorId === doctorId) || null;
    },
    async listSlots({ doctorId, department, date } = {}) {
      return structuredClone(
        slots.filter(
          (s) =>
            (!doctorId || s.doctorId === doctorId) &&
            (!department || s.department === department) &&
            (!date || s.date === date)
        )
      );
    },
    async bookSlotAndSaveBooking({ slotId, doctorId, slotTime, booking }) {
      const targetSlotId = slotId || (doctorId && slotTime ? `${doctorId}#${slotTime}` : null);
      const slot = slots.find(
        (s) =>
          (targetSlotId && s.slotId === targetSlotId) ||
          (doctorId && slotTime && s.doctorId === doctorId && (s.startTime === slotTime || s.slotTime === slotTime))
      );
      if (!slot || slot.status !== "AVAILABLE") {
        return { ok: false, reason: "slot taken" };
      }
      slot.status = "BOOKED";
      slot.bookingId = booking.bookingId;
      const saved = structuredClone(booking);
      bookings.push(saved);
      return { ok: true, booking: saved };
    },
    async listBookings({ date } = {}) {
      return structuredClone(
        date ? bookings.filter((b) => b.date === date) : bookings
      ).sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    },
    async saveCallLog(logEntry) {
      const copy = structuredClone({
        outcome: "IN_PROGRESS",
        startedAt: logEntry.createdAt || new Date().toISOString(),
        acknowledged: false,
        ttl: defaultTtlEpoch(),
        demo: true,
        ...logEntry,
      });
      const idx = callLogs.findIndex((c) => c.callId === copy.callId);
      if (idx >= 0) callLogs[idx] = copy;
      else callLogs.push(copy);
      return structuredClone(copy);
    },
    async getCallLog(callId) {
      return structuredClone(
        callLogs.find((c) => c.callId === callId) || null
      );
    },
    async listCallLogs({ outcome } = {}) {
      return structuredClone(
        outcome ? callLogs.filter((c) => c.outcome === outcome) : callLogs
      ).sort((a, b) =>
        (b.updatedAt || b.startedAt || b.createdAt || "").localeCompare(
          a.updatedAt || a.startedAt || a.createdAt || ""
        )
      );
    },
    async listAdvisories() {
      return cache.getOrLoad("advisories", async () => structuredClone(advisories));
    },
  };
}

export const clinicDao =
  config.STORAGE_MODE === "dynamodb" ? createDynamoDao() : createMemoryDao();
