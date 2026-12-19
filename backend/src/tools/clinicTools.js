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

  async function bookSlot({
    slotId,
    doctorId,
    slotTime,
    patientName,
    phone,
    age,
    symptomsSummary,
    language,
  }) {
    const result = await clinicService.bookAppointment({
      slotId,
      doctorId,
      slotTime,
      patientName: patientName || sessionContext.patientName,
      phone: phone || sessionContext.phone || "Not provided",
      age: age ?? sessionContext.age,
      symptomsSummary: symptomsSummary || sessionContext.symptoms || "Winter OPD consultation",
      language: language || sessionContext.language || "en-IN",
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
        department: z.string().optional(),
        date: z.string().optional(),
        symptom: z.string().optional(),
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
              department: { type: "string" },
              date: { type: "string" },
              symptom: { type: "string" },
            },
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
