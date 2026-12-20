import { clinicService } from "../services/clinicRuntime.js";
import { eventBus } from "../services/eventBus.js";
import { config } from "../config/config.js";

export async function getDoctors(_req, res, next) {
  try {
    const doctors = await clinicService.listDoctors();
    return res.status(200).json({ success: true, doctors });
  } catch (err) {
    return next(err);
  }
}

export async function getSlots(req, res, next) {
  try {
    const { doctorId, department, date } = req.query;
    const slots = await clinicService.listSlots({ doctorId, department, date });
    return res.status(200).json({ success: true, slots });
  } catch (err) {
    return next(err);
  }
}

export async function getBookings(req, res, next) {
  try {
    const { date } = req.query;
    const bookings = await clinicService.listBookings({ date });
    return res.status(200).json({ success: true, bookings });
  } catch (err) {
    return next(err);
  }
}

export async function createBooking(req, res, next) {
  try {
    const result = await clinicService.bookAppointment(req.body);
    if (!result.success) {
      return res.status(409).json(result);
    }
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function lookupBookings(req, res, next) {
  try {
    const { bookingId, phone, patientName } = req.query;
    const bookings = await clinicService.findBookings({
      bookingId,
      phone,
      patientName,
    });
    return res.status(200).json({ success: true, bookings });
  } catch (err) {
    return next(err);
  }
}

export async function cancelBookingRoute(req, res, next) {
  try {
    const { bookingId } = req.params;
    const { reason } = req.body || {};
    const result = await clinicService.cancelAppointment({ bookingId, reason });
    if (!result.success) {
      return res.status(result.notFound ? 404 : 409).json(result);
    }
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function rescheduleBookingRoute(req, res, next) {
  try {
    const { bookingId } = req.params;
    const result = await clinicService.rescheduleAppointment({
      ...(req.body || {}),
      bookingId,
    });
    if (!result.success) {
      return res.status(result.notFound ? 404 : 409).json(result);
    }
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function createDemoBooking(req, res, next) {
  try {
    const result = await clinicService.bookDemoAppointment(req.body || {});
    if (!result.success) {
      return res.status(409).json(result);
    }
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function getEscalations(_req, res, next) {
  try {
    const logs = await clinicService.listCallLogs({ outcome: "EMERGENCY" });
    return res.status(200).json({
      success: true,
      escalations: logs.filter((c) => c.isEmergency || c.outcome === "EMERGENCY"),
    });
  } catch (err) {
    return next(err);
  }
}

export async function getCallLogs(_req, res, next) {
  try {
    const callLogs = await clinicService.listCallLogs();
    return res.status(200).json({ success: true, callLogs });
  } catch (err) {
    return next(err);
  }
}

export async function getAdvisories(_req, res, next) {
  try {
    const advisories = await clinicService.listAdvisories();
    return res.status(200).json({ success: true, advisories });
  } catch (err) {
    return next(err);
  }
}

export async function getDashboard(_req, res, next) {
  try {
    const dashboard = await clinicService.getDashboardData();
    return res.status(200).json({ success: true, ...dashboard });
  } catch (err) {
    return next(err);
  }
}

export async function handleCallDisconnect(req, res, next) {
  try {
    const { callId } = req.params;
    const { reason } = req.body || {};
    const result = await clinicService.markCallDisconnected({ callId, reason });
    return res.status(200).json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
}

export async function handleCallbackResolved(req, res, next) {
  try {
    const { callId } = req.params;
    const result = await clinicService.acknowledgeCallback(callId);
    if (!result.success) return res.status(404).json(result);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function handleEndCall(req, res, next) {
  try {
    const { callId } = req.params;
    const result = await clinicService.endCall(callId);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function handleCleanupStaleCalls(req, res, next) {
  try {
    const { maxAgeMinutes = 0 } = req.body || {};
    const result = await clinicService.cleanupStaleCalls({ maxAgeMinutes });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function handleAcknowledgeAlert(req, res, next) {
  try {
    const { id } = req.params;
    const result = await clinicService.acknowledgeAlert(id);
    if (!result.success) return res.status(404).json(result);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function handleInternalReminder(req, res, next) {
  try {
    if (
      config.WEBHOOK_SECRET &&
      req.headers["x-webhook-secret"] !== config.WEBHOOK_SECRET
    ) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }
    const payload = req.body || {};
    const event = eventBus.emitEvent("booking_reminder", payload);
    return res.status(200).json({ success: true, event });
  } catch (err) {
    return next(err);
  }
}

export async function streamEvents(req, res, next) {
  try {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const snapshot = await clinicService.getDashboardData();
    res.write(
      `event: snapshot\ndata: ${JSON.stringify({
        type: "snapshot",
        timestamp: new Date().toISOString(),
        payload: snapshot,
      })}\n\n`
    );

    const unsubscribe = eventBus.subscribe((evt) => {
      res.write(`event: ${evt.type}\ndata: ${JSON.stringify(evt)}\n\n`);
    });

    const heartbeat = setInterval(() => {
      res.write(`: heartbeat ${Date.now()}\n\n`);
    }, 20000);

    req.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
      res.end();
    });
  } catch (err) {
    return next(err);
  }
}
