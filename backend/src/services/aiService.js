import { randomUUID } from "node:crypto";
import { ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { config } from "../config/config.js";
import { createBedrockClient } from "../config/db.js";
import { buildAanyaSystemPrompt } from "./aanyaPrompt.js";
import { EMERGENCY_CONTACTS, detectRedFlags } from "./safetyTriage.js";

const TOOL_CONFIG = {
  tools: [
    {
      toolSpec: {
        name: "check_availability",
        description:
          "Check available doctor consultation slots for a date (YYYY-MM-DD or 'today') and optional specialty.",
        inputSchema: {
          json: {
            type: "object",
            properties: {
              date: { type: "string" },
              specialty: { type: "string" },
            },
          },
        },
      },
    },
    {
      toolSpec: {
        name: "book_appointment",
        description:
          "Book a confirmed consultation slot after the caller confirms patient details and slot time.",
        inputSchema: {
          json: {
            type: "object",
            properties: {
              patientName: { type: "string" },
              age: { type: "number" },
              phone: { type: "string" },
              doctorId: { type: "string" },
              slotTime: { type: "string" },
              symptoms: { type: "string" },
            },
            required: ["patientName", "doctorId", "slotTime"],
          },
        },
      },
    },
    {
      toolSpec: {
        name: "escalate_emergency",
        description:
          "Immediately escalate a medical emergency (chest pain, trouble breathing, unconsciousness, severe bleeding).",
        inputSchema: {
          json: {
            type: "object",
            properties: {
              callerName: { type: "string" },
              symptoms: { type: "string" },
              reason: { type: "string" },
            },
            required: ["reason"],
          },
        },
      },
    },
    {
      toolSpec: {
        name: "log_call",
        description: "Save a brief summary of the call to CallLogs.",
        inputSchema: {
          json: {
            type: "object",
            properties: {
              callerName: { type: "string" },
              symptoms: { type: "string" },
              summary: { type: "string" },
              bookingId: { type: "string" },
            },
            required: ["summary"],
          },
        },
      },
    },
  ],
};

function createSessionStore() {
  const sessions = new Map();
  return {
    get(sessionId) {
      if (!sessions.has(sessionId)) {
        sessions.set(sessionId, {
          callId: sessionId,
          messages: [],
          offeredSlots: [],
          patientName: null,
          age: null,
          phone: null,
          symptoms: null,
          bookingId: null,
        });
      }
      return sessions.get(sessionId);
    },
  };
}

export function createAiService(clinicService) {
  const sessions = createSessionStore();

  async function executeTool(name, input, session) {
    switch (name) {
      case "check_availability":
        return clinicService.checkAvailability(input);
      case "book_appointment":
        return clinicService.bookAppointment(input);
      case "escalate_emergency":
        return clinicService.escalateEmergency({
          callId: session.callId,
          callerName: input.callerName || session.patientName,
          callerAge: session.age,
          phone: session.phone,
          symptoms: input.symptoms || session.symptoms,
          reason: input.reason,
        });
      case "log_call":
        return clinicService.logCall({
          callId: session.callId,
          callerName: input.callerName || session.patientName,
          callerAge: session.age,
          phone: session.phone,
          symptoms: input.symptoms || session.symptoms,
          summary: input.summary,
          bookingId: input.bookingId || session.bookingId,
          transcript: session.messages,
        });
      default:
        return { error: `Unknown tool: ${name}` };
    }
  }

  async function handleMockTurn(session, message) {
    const toolCalls = [];
    const text = message.trim();

    const nameMatch = text.match(/\b(?:i am|i'm|my name is|this is)\s+([a-zA-Z]{2,20})/i);
    if (nameMatch) session.patientName = nameMatch[1];

    const ageMatch = text.match(/\b(\d{2})\s*(?:years?|yrs?|old)\b/i);
    if (ageMatch) session.age = Number(ageMatch[1]);

    const phoneMatch = text.match(/\b(\d{10})\b/);
    if (phoneMatch) session.phone = phoneMatch[1];

    const hasSymptoms = /\b(fever|cough|cold|chills|flu|throat|headache|breathing|weakness)\b/i.test(text);
    if (hasSymptoms) {
      session.symptoms = session.symptoms ? `${session.symptoms}; ${text}` : text;
    }

    const wantsSlotOrBooking = /\b(book|appointment|slot|doctor|see a doctor|visit|morning|afternoon|yes|confirm|first|second|11:30|2:30|10:30|4:00|5:00)\b/i.test(
      text
    );

    if (session.offeredSlots.length > 0 && !session.bookingId) {
      const lower = text.toLowerCase();
      let chosen = null;
      for (const slot of session.offeredSlots) {
        if (lower.includes(slot.displayTime.toLowerCase())) {
          chosen = slot;
          break;
        }
      }
      if (!chosen && /\b(yes|confirm|book it|first|1st|that works|okay|ok)\b/i.test(lower)) {
        chosen = session.offeredSlots[0];
      } else if (!chosen && /\b(second|2nd|later|afternoon)\b/i.test(lower) && session.offeredSlots[1]) {
        chosen = session.offeredSlots[1];
      }

      if (chosen) {
        const callerName = session.patientName || "Ramesh";
        const bookingResult = await clinicService.bookAppointment({
          patientName: callerName,
          age: session.age,
          phone: session.phone || "9800000000",
          doctorId: chosen.doctorId,
          slotTime: chosen.slotTime,
          symptoms: session.symptoms || "Winter fever and cough",
        });
        toolCalls.push({ tool: "book_appointment", result: bookingResult });

        if (bookingResult.success) {
          session.bookingId = bookingResult.booking.bookingId;
          await clinicService.logCall({
            callId: session.callId,
            callerName,
            callerAge: session.age,
            phone: session.phone || "9800000000",
            symptoms: session.symptoms || "Winter fever and cough",
            summary: `Booked ${chosen.doctorName} at ${chosen.displayTime} (${bookingResult.booking.bookingId}).`,
            bookingId: bookingResult.booking.bookingId,
            transcript: session.messages,
          });
          toolCalls.push({ tool: "log_call", result: { success: true } });

          return {
            reply: `I have confirmed your appointment with ${chosen.doctorName} today at ${chosen.displayTime}, and your booking reference is ${bookingResult.booking.bookingId}. Please stay warm and carry a list of any regular medicines you take.`,
            toolCalls,
            booking: bookingResult.booking,
            escalated: false,
          };
        }
      }
    }

    if (hasSymptoms || wantsSlotOrBooking) {
      const specialty = /\b(asthma|copd|wheez|lung|pulmon)\b/i.test(text)
        ? "Pulmonology"
        : "General Medicine";
      const availability = await clinicService.checkAvailability({
        date: "today",
        specialty,
      });
      toolCalls.push({ tool: "check_availability", result: availability });

      const topTwo = availability.availableSlots.slice(0, 2);
      session.offeredSlots = topTwo;

      if (topTwo.length === 0) {
        return {
          reply:
            "I checked our schedule for today, and all slots are currently full. Would you like me to check tomorrow morning instead?",
          toolCalls,
          escalated: false,
        };
      }

      const slotSummary = topTwo
        .map((s) => `${s.displayTime} with ${s.doctorName}`)
        .join(" or ");
      const prefix = hasSymptoms
        ? "I am sorry you are feeling unwell in this cold weather."
        : "I would be glad to help with an appointment.";
      const askName = session.patientName
        ? `Which slot would you prefer: ${slotSummary}?`
        : `We have openings today at ${slotSummary}—may I know your name and which time suits you?`;

      return {
        reply: `${prefix} ${askName}`,
        toolCalls,
        escalated: false,
      };
    }

    return {
      reply:
        "Hello, this is Aanya at City Hospital Winter Care Desk. How are you feeling today, and how can I help you?",
      toolCalls,
      escalated: false,
    };
  }

  async function handleBedrockTurn(session) {
    const bedrock = createBedrockClient();
    const conversation = session.messages.map((m) => ({
      role: m.role,
      content: [{ text: m.text }],
    }));

    const toolCalls = [];
    let finalText = "";
    let booking = null;
    let escalated = false;

    for (let step = 0; step < 5; step += 1) {
      const resp = await bedrock.send(
        new ConverseCommand({
          modelId: config.BEDROCK_MODEL_ID,
          system: [{ text: buildAanyaSystemPrompt() }],
          messages: conversation,
          toolConfig: TOOL_CONFIG,
          inferenceConfig: { maxTokens: 250, temperature: 0.3 },
        })
      );

      const assistantContent = resp.output?.message?.content || [];
      conversation.push({ role: "assistant", content: assistantContent });

      const toolUses = assistantContent.filter((c) => c.toolUse);
      if (toolUses.length === 0) {
        finalText = assistantContent
          .filter((c) => c.text)
          .map((c) => c.text)
          .join(" ")
          .trim();
        break;
      }

      const toolResults = [];
      for (const block of toolUses) {
        const { toolUseId, name, input } = block.toolUse;
        const result = await executeTool(name, input || {}, session);
        toolCalls.push({ tool: name, input, result });
        if (name === "book_appointment" && result.success) booking = result.booking;
        if (name === "escalate_emergency") escalated = true;
        toolResults.push({
          toolResult: {
            toolUseId,
            content: [{ json: result }],
          },
        });
      }
      conversation.push({ role: "user", content: toolResults });
    }

    return {
      reply:
        finalText ||
        "I am sorry, could you please repeat that so I can assist you properly?",
      toolCalls,
      booking,
      escalated,
    };
  }

  async function processChat({ sessionId, message }) {
    const sid = sessionId || `CALL-${randomUUID().slice(0, 8).toUpperCase()}`;
    const session = sessions.get(sid);
    const cleanMessage = String(message || "").trim();

    session.messages.push({ role: "user", text: cleanMessage });

    const triage = detectRedFlags(cleanMessage);
    if (triage.isEmergency) {
      const escalation = await clinicService.escalateEmergency({
        callId: session.callId,
        callerName: session.patientName || "Caller",
        callerAge: session.age,
        phone: session.phone,
        symptoms: cleanMessage,
        reason: `Red-flag symptoms: ${triage.matchedTriggers.join(", ")}`,
      });
      const reply = `Please do not wait for an OPD appointment. Call our 24/7 Emergency helpline at ${EMERGENCY_CONTACTS.emergencyHelpline}, Ambulance at ${EMERGENCY_CONTACTS.ambulanceDispatch}, or National Emergency ${EMERGENCY_CONTACTS.nationalEmergency} right away, and I am escalating your call to our clinical desk now.`;
      session.messages.push({ role: "assistant", text: reply });
      await clinicService.logCall({
        callId: session.callId,
        transcript: session.messages,
        isEmergency: true,
        summary: `Emergency escalation triggered (${triage.matchedTriggers.join(", ")}).`,
      });
      return {
        sessionId: sid,
        provider: config.AI_PROVIDER,
        reply,
        escalated: true,
        emergencyContacts: EMERGENCY_CONTACTS,
        toolCalls: [{ tool: "escalate_emergency", result: escalation }],
      };
    }

    const result =
      config.AI_PROVIDER === "bedrock"
        ? await handleBedrockTurn(session)
        : await handleMockTurn(session, cleanMessage);

    session.messages.push({ role: "assistant", text: result.reply });

    return {
      sessionId: sid,
      provider: config.AI_PROVIDER,
      ...result,
    };
  }

  return { processChat };
}
