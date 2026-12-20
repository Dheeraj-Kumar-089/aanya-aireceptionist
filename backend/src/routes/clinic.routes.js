import express from "express";
import {
  createBooking,
  createDemoBooking,
  getAdvisories,
  getBookings,
  getCallLogs,
  getDashboard,
  getDoctors,
  getEscalations,
  getSlots,
  handleAcknowledgeAlert,
  handleCallbackResolved,
  handleCallDisconnect,
  handleCleanupStaleCalls,
  handleEndCall,
  handleInternalReminder,
  streamEvents,
} from "../controllers/clinic.controller.js";
import { validateCreateBooking } from "../validator/clinic.validator.js";

const router = express.Router();

router.get("/doctors", getDoctors);
router.get("/slots", getSlots);
router.get("/bookings", getBookings);
router.post("/bookings", validateCreateBooking, createBooking);
router.post("/demo/book", createDemoBooking);
router.get("/escalations", getEscalations);
router.get("/call-logs", getCallLogs);
router.get("/advisories", getAdvisories);
router.get("/dashboard", getDashboard);
router.get("/events", streamEvents);
router.post("/alerts/:id/ack", handleAcknowledgeAlert);
router.post("/reminders/internal", handleInternalReminder);
router.post("/calls/cleanup-stale", handleCleanupStaleCalls);
router.post("/calls/:callId/end", handleEndCall);
router.post("/calls/:callId/disconnect", handleCallDisconnect);
router.post("/calls/:callId/callback-resolved", handleCallbackResolved);

export default router;
