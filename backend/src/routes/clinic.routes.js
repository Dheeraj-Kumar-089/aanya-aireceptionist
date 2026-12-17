import express from "express";
import {
  createBooking,
  getAdvisories,
  getBookings,
  getCallLogs,
  getDashboard,
  getDoctors,
  getEscalations,
  getSlots,
} from "../controllers/clinic.controller.js";
import { validateCreateBooking } from "../validator/clinic.validator.js";

const router = express.Router();

router.get("/doctors", getDoctors);
router.get("/slots", getSlots);
router.get("/bookings", getBookings);
router.post("/bookings", validateCreateBooking, createBooking);
router.get("/escalations", getEscalations);
router.get("/call-logs", getCallLogs);
router.get("/advisories", getAdvisories);
router.get("/dashboard", getDashboard);

export default router;
