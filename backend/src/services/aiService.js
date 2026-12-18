import { randomUUID } from "node:crypto";
import { ConverseCommand, ConverseStreamCommand } from "@aws-sdk/client-bedrock-runtime";
import { config } from "../config/config.js";
import { createBedrockClient } from "../config/db.js";
import { buildAanyaSystemPrompt } from "./aanyaPrompt.js";
import { EMERGENCY_CONTACTS, detectLanguage, detectRedFlags } from "./safetyTriage.js";

const TOOL_CONFIG = {
  tools: [
    {
      toolSpec: {
        name: "check_availability",
        description:
          "Check available doctor consultation slots for Aanya Winter Care Clinic on a date ('today', 'tomorrow', or YYYY-MM-DD), department/specialty, doctorName, or symptom.",
        inputSchema: {
          json: {
            type: "object",
            properties: {
              date: { type: "string" },
              specialty: { type: "string" },
              department: { type: "string" },
              doctorName: { type: "string" },
              symptom: { type: "string" },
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
          "Immediately escalate a medical emergency (chest pain, trouble breathing, unconsciousness, severe bleeding) or direct ambulance request.",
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
        description: "Save a brief summary and doctor pre-visit intake note to CallLogs.",
        inputSchema: {
          json: {
            type: "object",
            properties: {
              callerName: { type: "string" },
              symptoms: { type: "string" },
              summary: { type: "string" },
              doctorBrief: { type: "string" },
              bookingId: { type: "string" },
            },
            required: ["summary"],
          },
        },
      },
    },
  ],
};

function sanitizeSpokenText(text = "") {
  return String(text || "")
    .replace(/\*\*/g, "")
    .replace(/[`#]/g, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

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
          language: "en-IN",
        });
      }
      return sessions.get(sessionId);
    },
    has(sessionId) {
      return sessions.has(sessionId);
    },
  };
}

function extractCallerDetails(session, text) {
  const enName = text.match(
    /\b(?:i am|i'm|my name is|this is|name is)\s+([a-zA-Z]{2,20})/i
  );
  const hiRomanName = text.match(
    /\b(?:mera naam|naam)\s+([a-zA-Z]{2,20})(?:\s+hai)?/i
  );
  const hiDevanagariName = text.match(/(?:मेरा नाम|नाम)\s+([^\s,।!?]{2,20})/);

  if (enName) session.patientName = enName[1];
  else if (hiRomanName) session.patientName = hiRomanName[1];
  else if (hiDevanagariName) session.patientName = hiDevanagariName[1];

  const ageMatch =
    text.match(/\b(\d{1,3})\s*(?:years?|yrs?|old|saal|साल)\b/i) ||
    text.match(/\b(?:umar|age|उम्र)\s*(?:is|hai|:)?\s*(\d{1,3})\b/i) ||
    text.match(/,\s*(\d{2})\b/);
  if (ageMatch) session.age = Number(ageMatch[1]);

  const phoneMatch = text.match(/\b(\d{10})\b/);
  if (phoneMatch) session.phone = phoneMatch[1];
}

export function createAiService(
  clinicService,
  { bedrockClientFactory = createBedrockClient } = {}
) {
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
          language: session.language,
        });
      case "log_call":
        return clinicService.logCall({
          callId: session.callId,
          callerName: input.callerName || session.patientName,
          callerAge: session.age,
          phone: session.phone,
          symptoms: input.symptoms || session.symptoms,
          summary: input.summary,
          doctorBrief: input.doctorBrief,
          bookingId: input.bookingId || session.bookingId,
          transcript: session.messages,
          language: session.language,
        });
      default:
        return { error: `Unknown tool: ${name}` };
    }
  }

  async function handleMockTurn(session, message, { onToolStart } = {}) {
    const toolCalls = [];
    const text = message.trim();
    const isHindi = session.language === "hi-IN";

    extractCallerDetails(session, text);

    const isHumanRequest =
      /\b(human|person|reception|receptionist|staff|transfer|baat karwao|insaan)\b|रिसेप्शन|इंसान|बात कराओ/i.test(
        text
      );
    if (isHumanRequest) {
      return {
        reply: isHindi
          ? `बिल्कुल, मैं यहाँ से कॉल ट्रांसफर नहीं कर सकती, लेकिन आप हमारे रिसेप्शन डेस्क नंबर ${EMERGENCY_CONTACTS.receptionDesk} पर सोमवार से शनिवार, सुबह 10:30 से शाम 6 बजे तक सीधे बात कर सकते हैं।`
          : `Of course—I cannot transfer calls directly from here, but you can reach our front desk staff at ${EMERGENCY_CONTACTS.receptionDesk} Monday to Saturday, 10:30 AM to 6:00 PM IST.`,
        toolCalls,
        escalated: false,
      };
    }

    const isOutOfScope =
      /\b(medicine|tablet|dawai|dosage|dose|diagnose|diagnosis|prescription|insurance|cashless|icu|admission|surgery)\b|दवाई|दवा|इलाज|बीमा/i.test(
        text
      );
    if (isOutOfScope) {
      return {
        reply: isHindi
          ? `मैं दवाई, डायग्नोसिस या बीमा की जानकारी नहीं दे सकती। कृपया सहायता के लिए हमारे रिसेप्शन नंबर ${EMERGENCY_CONTACTS.receptionDesk} पर कॉल करें, या अगर आप डॉक्टर से अपॉइंटमेंट चाहते हैं तो बताइए।`
          : `I cannot provide medical diagnoses, medication advice, or insurance details—please call our reception desk at ${EMERGENCY_CONTACTS.receptionDesk}, or let me know if you would like to book a doctor visit.`,
        toolCalls,
        escalated: false,
      };
    }

    const hasSymptoms =
      /\b(fever|bukhar|cough|khansi|cold|zukam|jukam|chills|flu|viral|throat|headache|weakness|kamzori|asthma|copd|wheez|congestion)\b|बुखार|खांसी|जुकाम|दमा|कमज़ोरी/i.test(
        text
      );
    if (hasSymptoms) {
      session.symptoms = session.symptoms ? `${session.symptoms}; ${text}` : text;
    }

    const preferredDate = /\b(tomorrow|kal)\b|कल/i.test(text)
      ? "tomorrow"
      : "today";

    const wantsSlotOrBooking =
      /\b(book|appointment|slot|doctor|see a doctor|visit|morning|afternoon|yes|confirm|first|second|pehla|doosra|dusra|haan|ha|theek|ok|okay|kar do|milna|11:30|2:30|10:30|4:00|5:00)\b|अपॉइंटमेंट|डॉक्टर|स्लॉट|हाँ|हां|पहला|दूसरा|बुक|मिलना/i.test(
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
      if (
        !chosen &&
        /\b(yes|confirm|book it|book|first|1st|pehla|haan|ha|theek|that works|okay|ok|kar do)\b|हाँ|हां|पहला|बुक|ठीक/i.test(
          lower
        )
      ) {
        chosen = session.offeredSlots[0];
      } else if (
        !chosen &&
        /\b(second|2nd|doosra|dusra|later|afternoon|shaam)\b|दूसरा|बाद/i.test(lower) &&
        session.offeredSlots[1]
      ) {
        chosen = session.offeredSlots[1];
      }

      if (chosen) {
        await onToolStart?.("book_appointment");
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
            doctorBrief: bookingResult.booking.doctorBrief,
            bookingId: bookingResult.booking.bookingId,
            transcript: session.messages,
            language: session.language,
          });
          toolCalls.push({ tool: "log_call", result: { success: true } });

          return {
            reply: isHindi
              ? `आपका अपॉइंटमेंट ${chosen.doctorName} के साथ आज ${chosen.displayTime} बजे कन्फर्म हो गया है, और आपका बुकिंग नंबर ${bookingResult.booking.bookingId} है। कृपया गर्म कपड़े पहनकर आएं और अपनी नियमित दवाइयों की सूची साथ लाएं।`
              : `I have confirmed your appointment with ${chosen.doctorName} on ${chosen.date} at ${chosen.displayTime}, and your booking reference is ${bookingResult.booking.bookingId}. Please stay warm and carry a list of any regular medicines you take.`,
            toolCalls,
            booking: bookingResult.booking,
            escalated: false,
          };
        }
      }
    }

    if (hasSymptoms || wantsSlotOrBooking) {
      await onToolStart?.("check_availability");
      const availability = await clinicService.checkAvailability({
        date: preferredDate,
        symptom: session.symptoms || text,
      });
      toolCalls.push({ tool: "check_availability", result: availability });

      if (availability.clinicClosed) {
        return {
          reply: isHindi
            ? `रविवार को ओपीडी बंद रहती है। क्या मैं सोमवार ${availability.nextOpenDate} के लिए सुबह का स्लॉट देख लूँ?`
            : `Our OPD is closed on Sundays, and clinic hours are Monday to Saturday, 10:30 AM to 6:00 PM IST. Would you like me to check slots for ${availability.nextOpenDate} instead?`,
          toolCalls,
          escalated: false,
        };
      }

      const topTwo = availability.availableSlots.slice(0, 2);
      session.offeredSlots = topTwo;

      if (topTwo.length === 0) {
        return {
          reply: isHindi
            ? "आज के सभी स्लॉट भर चुके हैं। क्या मैं कल सुबह के लिए समय देख लूँ?"
            : "I checked our schedule for today, and all slots are currently full. Would you like me to check tomorrow morning instead?",
          toolCalls,
          escalated: false,
        };
      }

      const slotSummary = topTwo
        .map((s) => `${s.displayTime} (${s.doctorName})`)
        .join(isHindi ? " या " : " or ");

      if (isHindi) {
        const prefix = hasSymptoms
          ? "इस ठंड के मौसम में आपकी तबीयत खराब होने का सुनकर मुझे दुख हुआ।"
          : "मैं अपॉइंटमेंट बुक करने में आपकी मदद कर सकती हूँ।";
        const askSlot = session.patientName
          ? `हमारे पास आज ${slotSummary} का समय उपलब्ध है—आप कौन सा समय कन्फर्म करना चाहेंगे?`
          : `आज ${slotSummary} का समय खाली है—कृपया अपना नाम और पसंदीदा समय बताएं?`;
        return {
          reply: `${prefix} ${askSlot}`,
          toolCalls,
          escalated: false,
        };
      }

      const prefix = hasSymptoms
        ? "I am sorry you are feeling unwell in this cold weather."
        : "I would be glad to help with an appointment.";
      const askName = session.patientName
        ? `We have openings at ${slotSummary}—which slot would you like me to confirm?`
        : `We have openings at ${slotSummary}—may I know your name and which time suits you?`;

      return {
        reply: `${prefix} ${askName}`,
        toolCalls,
        escalated: false,
      };
    }

    return {
      reply: isHindi
        ? "नमस्ते, मैं अन्या विंटर केयर क्लिनिक से बोल रही हूँ। आज आपकी क्या तबीयत है और मैं आपकी कैसे मदद कर सकती हूँ?"
        : "Hello, this is Aanya at City Hospital Winter Care Desk. How are you feeling today, and how can I help you?",
      toolCalls,
      escalated: false,
    };
  }

  async function streamBedrockTurn(session, { onToolStart, onSentence } = {}) {
    const bedrock = bedrockClientFactory();
    const conversation = session.messages.map((m) => ({
      role: m.role,
      content: [{ text: m.text }],
    }));

    const toolCalls = [];
    let finalText = "";
    let booking = null;
    let escalated = false;

    for (let step = 0; step < 5; step += 1) {
      let respStream;
      try {
        const streamCmd = new ConverseStreamCommand({
          modelId: config.BEDROCK_MODEL_ID,
          system: [{ text: buildAanyaSystemPrompt() }],
          messages: conversation,
          toolConfig: TOOL_CONFIG,
          inferenceConfig: { maxTokens: 250, temperature: 0.3 },
        });
        respStream = await bedrock.send(streamCmd);
      } catch (err) {
        // Fallback to non-streaming ConverseCommand if a model/mock doesn't support ConverseStream
        const fallbackResp = await bedrock.send(
          new ConverseCommand({
            modelId: config.BEDROCK_MODEL_ID,
            system: [{ text: buildAanyaSystemPrompt() }],
            messages: conversation,
            toolConfig: TOOL_CONFIG,
            inferenceConfig: { maxTokens: 250, temperature: 0.3 },
          })
        );
        const assistantContent = fallbackResp.output?.message?.content || [];
        conversation.push({ role: "assistant", content: assistantContent });
        const toolUses = assistantContent.filter((c) => c.toolUse);
        if (toolUses.length === 0) {
          finalText = sanitizeSpokenText(
            assistantContent
              .filter((c) => c.text)
              .map((c) => c.text)
              .join(" ")
          );
          if (finalText) await onSentence?.(finalText);
          break;
        }
        const toolResults = [];
        for (const block of toolUses) {
          const { toolUseId, name, input } = block.toolUse;
          await onToolStart?.(name);
          const result = await executeTool(name, input || {}, session);
          toolCalls.push({ tool: name, input, result });
          if (name === "book_appointment" && result.success) booking = result.booking;
          if (name === "escalate_emergency") escalated = true;
          toolResults.push({ toolResult: { toolUseId, content: [{ json: result }] } });
        }
        conversation.push({ role: "user", content: toolResults });
        continue;
      }

      const contentBlocks = [];
      const activeToolBuffers = new Map();
      let sentenceBuffer = "";
      let stepText = "";

      for await (const event of respStream.stream || []) {
        if (event.contentBlockStart?.start?.toolUse) {
          const idx = event.contentBlockStart.contentBlockIndex;
          const { toolUseId, name } = event.contentBlockStart.start.toolUse;
          activeToolBuffers.set(idx, { toolUseId, name, inputJson: "" });
          await onToolStart?.(name);
        } else if (event.contentBlockDelta?.delta?.text) {
          const deltaText = event.contentBlockDelta.delta.text;
          stepText += deltaText;
          sentenceBuffer += deltaText;

          const boundaryMatch = sentenceBuffer.match(/^([\s\S]*?[.!?।])(\s+[\s\S]*)?$/);
          if (boundaryMatch) {
            const completeSentence = sanitizeSpokenText(boundaryMatch[1]);
            sentenceBuffer = boundaryMatch[2] || "";
            if (completeSentence) {
              await onSentence?.(completeSentence);
            }
          }
        } else if (event.contentBlockDelta?.delta?.toolUse) {
          const idx = event.contentBlockDelta.contentBlockIndex;
          const buf = activeToolBuffers.get(idx);
          if (buf) {
            buf.inputJson += event.contentBlockDelta.delta.toolUse.input || "";
          }
        } else if (event.contentBlockStop) {
          const idx = event.contentBlockStop.contentBlockIndex;
          const buf = activeToolBuffers.get(idx);
          if (buf) {
            let parsedInput = {};
            try {
              parsedInput = buf.inputJson ? JSON.parse(buf.inputJson) : {};
            } catch {
              parsedInput = {};
            }
            contentBlocks.push({
              toolUse: {
                toolUseId: buf.toolUseId,
                name: buf.name,
                input: parsedInput,
              },
            });
            activeToolBuffers.delete(idx);
          }
        }
      }

      if (stepText.trim()) {
        contentBlocks.unshift({ text: stepText });
      }
      if (sentenceBuffer.trim()) {
        const trailing = sanitizeSpokenText(sentenceBuffer);
        if (trailing) await onSentence?.(trailing);
      }

      conversation.push({ role: "assistant", content: contentBlocks });

      const toolUses = contentBlocks.filter((c) => c.toolUse);
      if (toolUses.length === 0) {
        finalText = sanitizeSpokenText(stepText);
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

  async function processChat({
    sessionId,
    message,
    language,
    sttMs = 0,
    onToolStart,
    onSentence,
  }) {
    const sid = sessionId || `CALL-${randomUUID().slice(0, 8).toUpperCase()}`;
    const session = sessions.get(sid);
    const cleanMessage = String(message || "").trim();

    extractCallerDetails(session, cleanMessage);

    const detectedLang =
      language && language !== "auto" ? language : detectLanguage(cleanMessage);
    session.language = detectedLang;
    session.messages.push({ role: "user", text: cleanMessage });

    clinicService.upsertActiveCall({
      callId: session.callId,
      callerName: session.patientName || "Caller",
      language: session.language,
      status: "ACTIVE",
      lastUtterance: cleanMessage,
      stage: session.offeredSlots.length ? "slot_selection" : "intake",
    });

    const llmStart = performance.now();
    const triage = detectRedFlags(cleanMessage, session.language);

    if (triage.isEmergency) {
      const escalation = await clinicService.escalateEmergency({
        callId: session.callId,
        callerName: session.patientName || "Caller",
        callerAge: session.age,
        phone: session.phone,
        symptoms: cleanMessage,
        reason: `${triage.category}: ${triage.matchedTriggers.join(", ")}`,
        language: session.language,
      });

      const reply = triage.reply;
      session.messages.push({ role: "assistant", text: reply });
      await clinicService.logCall({
        callId: session.callId,
        callerName: session.patientName || "Caller",
        callerAge: session.age,
        phone: session.phone,
        symptoms: cleanMessage,
        transcript: session.messages,
        isEmergency: true,
        language: session.language,
        summary: `Emergency escalation triggered (${triage.matchedTriggers.join(", ")}).`,
      });

      const llmMs = Math.max(1, Math.round(performance.now() - llmStart));
      return {
        sessionId: sid,
        provider: config.AI_PROVIDER,
        language: session.language,
        reply,
        escalated: true,
        emergencyContacts: EMERGENCY_CONTACTS,
        toolCalls: [{ tool: "escalate_emergency", result: escalation }],
        safetyCheck: {
          status: "emergency",
          category: triage.category,
          matchedTriggers: triage.matchedTriggers,
        },
        telemetry: { sttMs, llmMs, ttsMs: 0 },
      };
    }

    const result =
      config.AI_PROVIDER === "bedrock"
        ? await streamBedrockTurn(session, { onToolStart, onSentence })
        : await handleMockTurn(session, cleanMessage, { onToolStart });

    const llmMs = Math.max(1, Math.round(performance.now() - llmStart));
    const cleanReply = sanitizeSpokenText(result.reply);
    session.messages.push({ role: "assistant", text: cleanReply });

    if (result.booking || result.escalated) {
      clinicService.upsertActiveCall({
        callId: session.callId,
        callerName: session.patientName || result.booking?.patientName || "Caller",
        language: session.language,
        status: result.escalated ? "ESCALATED" : "COMPLETED",
        stage: result.escalated ? "escalated" : "booked",
      });
    }

    return {
      sessionId: sid,
      provider: config.AI_PROVIDER,
      language: session.language,
      ...result,
      reply: cleanReply,
      safetyCheck: {
        status: result.escalated ? "emergency" : "clear",
        category: result.escalated ? "medical_emergency" : null,
        matchedTriggers: [],
      },
      telemetry: { sttMs, llmMs, ttsMs: 0 },
    };
  }

  return { processChat };
}
