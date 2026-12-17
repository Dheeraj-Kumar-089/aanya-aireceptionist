import { clinicDao } from "../dao/clinic.dao.js";
import { createClinicService } from "../services/clinicService.js";

const clinicService = createClinicService(clinicDao);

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
    const { doctorId, date } = req.query;
    const slots = await clinicService.listSlots({ doctorId, date });
    return res.status(200).json({ success: true, slots });
  } catch (err) {
    return next(err);
  }
}

export async function getBookings(_req, res, next) {
  try {
    const bookings = await clinicService.listBookings();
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

export async function getEscalations(_req, res, next) {
  try {
    const logs = await clinicService.listCallLogs();
    return res.status(200).json({
      success: true,
      escalations: logs.filter((c) => c.isEmergency),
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
