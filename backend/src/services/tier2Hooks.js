import { config } from "../config/config.js";

async function postWebhook(url, payload) {
  if (!url) return { skipped: true };
  try {
    const headers = { "Content-Type": "application/json" };
    if (config.WEBHOOK_SECRET) {
      headers["x-webhook-secret"] = config.WEBHOOK_SECRET;
    }
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(4000),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    console.warn("[tier2] Webhook error:", err?.message || err);
    return { ok: false, error: err?.message || "Webhook failed" };
  }
}

export async function notifySnsEmergency(alertPayload) {
  return postWebhook(config.SNS_WEBHOOK_URL, {
    eventType: "emergency_alert",
    ...alertPayload,
  });
}

export async function scheduleBookingReminder(booking) {
  return postWebhook(config.SCHEDULER_WEBHOOK_URL, {
    eventType: "schedule_reminder",
    bookingId: booking.bookingId,
    patientName: booking.patientName,
    doctorName: booking.doctorName,
    startTime: booking.startTime || booking.slotTime,
    language: booking.language || "en-IN",
  });
}

export async function translateSymptomToEnglish(text, language = "en-IN") {
  if (!text || language === "en-IN" || !config.TRANSLATE_WEBHOOK_URL) {
    return { originalText: text || "", translatedText: null };
  }
  const res = await postWebhook(config.TRANSLATE_WEBHOOK_URL, {
    text,
    sourceLanguage: "hi",
    targetLanguage: "en",
  });
  return {
    originalText: text,
    translatedText: res?.ok ? res.data?.translatedText || null : null,
  };
}
