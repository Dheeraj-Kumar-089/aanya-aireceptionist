import { z } from "zod";
import { tool } from "@strands-agents/sdk";
import { routeDepartment } from "../services/routing.js";
import { notifySnsEmergency } from "../services/tier2Hooks.js";

/**
 * Plain framework-independent clinic tool functions (Phase 4).
 */
export function createPlainClinicTools(clinicService, sessionContext = {}) {
  async function findSlots({ department, date, symptom } = {}) {
    const resolvedDept =
      department || (symptom ? routeDepartment(symptom).department : undefined);
    const res = await clinicService.checkAvailability({
      department: resolvedDept,
      symptom,
      date: date || "today",
    });

    return {
      success: res.success,
      date: res.date,
      clinicClosed: Boolean(res.clinicClosed),
      nextOpenDate: res.nextOpenDate || null,
      message: res.message || null,
      routedDepartment: resolvedDept || null,
      availableSlots: (res.availableSlots || []).slice(0, 4).map((s) => ({
        slotId: s.slotId,
        doctorId: s.doctorId,
        doctorName: s.doctorName,
        department: s.department || s.specialty,
        startTime: s.startTime || s.slotTime,
        displayTime: s.displayTime,
        date: s.date,
      })),
    };
  }

  const norm = (v) =>
    String(v || "").toLowerCase().replace(/\./g, "").replace(/\s+/g, " ").trim();
  const normTime = (v) => {
    const s = norm(v);
    const iso = s.match(/t(\d{2}:\d{2})/);
    if (iso) return iso[1];
    const m = s.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/);
    if (!m) return s;
    let hh = Number(m[1]);
    const mm = m[2] || "00";
    if (m[3] === "pm" && hh < 12) hh += 12;
    if (m[3] === "am" && hh === 12) hh = 0;
    return `${String(hh).padStart(2, "0")}:${mm}`;
  };

  async function bookSlot({
    slotId,
    doctorId,
    doctorName,
    slotTime,
    displayTime,
    date,
    patientName,
    phone,
    age,
    symptomsSummary,
    language,
  }) {
    const finalPatientName = String(patientName || sessionContext.patientName || "").trim();
    if (!finalPatientName) {
      return {
        success: false,
        missingField: "patientName",
        error:
          "Caller name is missing. Ask ONLY for the caller's full name before calling bookSlot again. Do NOT re-ask for doctor or slot time.",
      };
    }

    let resolvedSlotId = slotId ? String(slotId).trim() : "";
    let resolvedDoctorId = doctorId;
    let resolvedStartTime = slotTime;

    const exactKey =
      /^[^#\s]+#\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/.test(resolvedSlotId);

    // Fallback: match doctor name/ID + display/ISO time against open DynamoDB slots
    if (!exactKey) {
      const [idPart, timePart] = resolvedSlotId.split("#");
      const docQ = norm(doctorName || doctorId || idPart);
      const timeQ = normTime(slotTime || displayTime || timePart);
      if (!docQ && !timeQ) {
        return {
          success: false,
          error:
            "Slot details missing. Call findSlots and pass the exact slotId (e.g. DOC-PRIYA#2026-12-21T11:30:00+05:30).",
        };
      }
      const dateFromPart = (slotTime || timePart || "").match(/\d{4}-\d{2}-\d{2}/)?.[0];
      const datesToTry = [...new Set([date, dateFromPart, "tomorrow", "today"].filter(Boolean))];

      let matched = null;
      for (const d of datesToTry) {
        const res = await clinicService.checkAvailability({ date: d });
        const pool = res.availableSlots || [];
        matched = pool.find((s) => {
          const docBase = norm(s.doctorName).replace(/^dr\s+/, "");
          const docOk =
            !docQ ||
            norm(s.doctorId) === docQ ||
            norm(s.doctorName).includes(docQ) ||
            (docBase && docQ.includes(docBase));
          const timeOk =
            !timeQ ||
            normTime(s.startTime || s.slotTime) === timeQ ||
            normTime(s.displayTime) === timeQ;
          return docOk && timeOk;
        });
        if (matched) break;
        if (res.nextOpenDate && !datesToTry.includes(res.nextOpenDate)) {
          datesToTry.push(res.nextOpenDate);
        }
      }

      if (matched) {
        resolvedSlotId = matched.slotId;
        resolvedDoctorId = matched.doctorId;
        resolvedStartTime = matched.startTime || matched.slotTime;
      } else {
        console.error("[bookSlot] no matching open slot", {
          callId: sessionContext.callId,
          slotId,
          doctorId,
          doctorName,
          slotTime,
          displayTime,
          date,
        });
        return {
          success: false,
          error:
            "Could not match an open slot. Call findSlots again and pass the exact slotId string (e.g. DOC-PRIYA#2026-12-21T11:30:00+05:30) copied verbatim.",
        };
      }
    }

    console.log("[bookSlot] attempt", {
      callId: sessionContext.callId,
      rawSlotId: slotId,
      resolvedSlotId,
      resolvedDoctorId,
      resolvedStartTime,
      hasPatientName: Boolean(finalPatientName),
    });

    const result = await clinicService.bookAppointment({
      slotId: resolvedSlotId,
      doctorId: resolvedDoctorId,
      slotTime: resolvedStartTime,
      patientName: finalPatientName,
      phone: phone || sessionContext.phone || "Not provided",
      age: age ?? sessionContext.age,
      symptomsSummary: symptomsSummary || sessionContext.symptoms || "Winter OPD consultation",
      language: language || sessionContext.language || "en-IN",
    });

    console.log("[bookSlot] result", {
      callId: sessionContext.callId,
      success: result.success,
      error: result.error || null,
      bookingId: result.booking?.bookingId || null,
    });

    if (!result.success) {
      return {
        success: false,
        slotTaken: /slot taken|already booked/i.test(result.error || ""),
        error: result.error,
      };
    }

    if (sessionContext) {
      sessionContext.bookingId = result.booking.bookingId;
    }

    return {
      success: true,
      booking: result.booking,
    };
  }

  async function escalateToStaff({ reason, symptoms, callerName } = {}) {
    const escalation = await clinicService.escalateEmergency({
      callId: sessionContext.callId,
      callerName: callerName || sessionContext.patientName,
      callerAge: sessionContext.age,
      phone: sessionContext.phone,
      symptoms: symptoms || sessionContext.symptoms || reason,
      reason: reason || "Escalated by receptionist",
      language: sessionContext.language || "en-IN",
    });

    void notifySnsEmergency(escalation.log);
    return escalation;
  }

  async function getWinterAdvisory() {
    const advisories = await clinicService.listAdvisories();
    return {
      success: true,
      advisories: (advisories || []).filter((a) => a.active !== false),
    };
  }

  return {
    findSlots,
    bookSlot,
    escalateToStaff,
    getWinterAdvisory,
  };
}

/**
 * Strands SDK ZodTool wrappers calling the exact same plain tool functions.
 */
export function buildStrandsTools(plainTools, { onToolCall } = {}) {
  const wrap = (name, fn) => async (input) => {
    await onToolCall?.({ phase: "start", name, input });
    const result = await fn(input);
    await onToolCall?.({ phase: "end", name, input, result });
    return result;
  };

  return [
    tool({
      name: "findSlots",
      description:
        "Find available doctor consultation slots from DynamoDB by department ('General Medicine' or 'Pulmonology') and optional date ('today', 'tomorrow', or YYYY-MM-DD).",
      inputSchema: z.object({
        slotId: z
          .string()
          .optional()
          .describe("Exact slotId copied verbatim from findSlots, e.g. 'DOC-PRIYA#2026-12-21T11:30:00+05:30'."),
        doctorId: z.string().optional(),
        doctorName: z.string().optional(),
        slotTime: z.string().optional(),
        displayTime: z.string().optional(),
        date: z.string().optional(),
        patientName: z.string(),
        phone: z.string().optional(),
        age: z.number().optional(),
        symptomsSummary: z.string().optional(),
        language: z.string().optional(),
      }),
      callback: wrap("findSlots", plainTools.findSlots),
    }),
    tool({
      name: "bookSlot",
      description:
        "Atomically book an available slot after collecting patientName, phone, brief symptomsSummary, and caller confirmation.",
      inputSchema: z.object({
        slotId: z.string(),
        patientName: z.string(),
        phone: z.string().optional(),
        age: z.number().optional(),
        symptomsSummary: z.string().optional(),
        language: z.string().optional(),
      }),
      callback: wrap("bookSlot", plainTools.bookSlot),
    }),
    tool({
      name: "escalateToStaff",
      description:
        "Immediately escalate urgent medical symptoms or emergency requests to clinic staff.",
      inputSchema: z.object({
        reason: z.string(),
        symptoms: z.string().optional(),
        callerName: z.string().optional(),
      }),
      callback: wrap("escalateToStaff", plainTools.escalateToStaff),
    }),
    tool({
      name: "getWinterAdvisory",
      description: "Fetch clinic winter health and fog safety advisories.",
      inputSchema: z.object({}),
      callback: wrap("getWinterAdvisory", plainTools.getWinterAdvisory),
    }),
  ];
}

/**
 * Bedrock Converse API toolConfig calling the exact same plain tool functions.
 */
export const BEDROCK_TOOL_CONFIG = {
  tools: [
    {
      toolSpec: {
        name: "findSlots",
        description:
          "Find available doctor consultation slots by department ('General Medicine' or 'Pulmonology'), optional symptom, and optional date ('today', 'tomorrow', or YYYY-MM-DD).",
        inputSchema: {
          json: {
          type: "object",
          properties: {
            slotId: {
              type: "string",
              description:
                "Exact slotId copied verbatim from findSlots (e.g. 'DOC-PRIYA#2026-12-21T11:30:00+05:30').",
            },
            doctorId: { type: "string" },
            doctorName: { type: "string" },
            slotTime: { type: "string" },
            displayTime: { type: "string" },
            date: { type: "string" },
            patientName: { type: "string" },
            phone: { type: "string" },
            age: { type: "number" },
            symptomsSummary: { type: "string" },
            language: { type: "string" },
          },
          required: ["patientName"],
        },
        },
      },
    },
    {
      toolSpec: {
        name: "bookSlot",
        description:
          "Atomically book a confirmed consultation slot after collecting patientName, phone, symptomsSummary, and slot confirmation.",
        inputSchema: {
          json: {
            type: "object",
            properties: {
              slotId: { type: "string" },
              patientName: { type: "string" },
              phone: { type: "string" },
              age: { type: "number" },
              symptomsSummary: { type: "string" },
              language: { type: "string" },
            },
            required: ["slotId", "patientName"],
          },
        },
      },
    },
    {
      toolSpec: {
        name: "escalateToStaff",
        description:
          "Immediately escalate urgent medical symptoms or emergency situations to clinic staff.",
        inputSchema: {
          json: {
            type: "object",
            properties: {
              reason: { type: "string" },
              symptoms: { type: "string" },
              callerName: { type: "string" },
            },
            required: ["reason"],
          },
        },
      },
    },
    {
      toolSpec: {
        name: "getWinterAdvisory",
        description: "Get active winter care and fog safety advisories.",
        inputSchema: {
          json: {
            type: "object",
            properties: {},
          },
        },
      },
    },
  ],
};
