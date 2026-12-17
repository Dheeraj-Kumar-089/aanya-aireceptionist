export function validateChatRequest(req, res, next) {
  const { message } = req.body || {};
  if (!message || !String(message).trim()) {
    return res.status(400).json({
      success: false,
      message: "Validation error: message is required.",
    });
  }
  return next();
}

export function validateCreateBooking(req, res, next) {
  const { patientName, doctorId, slotTime } = req.body || {};
  const errors = [];
  if (!patientName || !String(patientName).trim()) errors.push("patientName is required");
  if (!doctorId || !String(doctorId).trim()) errors.push("doctorId is required");
  if (!slotTime || !String(slotTime).trim()) errors.push("slotTime is required");

  if (errors.length > 0) {
    return res.status(400).json({
      success: false,
      message: "Validation error",
      errors,
    });
  }
  return next();
}
