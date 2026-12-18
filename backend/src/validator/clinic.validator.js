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
  const { patientName, slotId, doctorId, slotTime } = req.body || {};
  const errors = [];
  if (!patientName || !String(patientName).trim()) errors.push("patientName is required");
  if (!slotId && (!doctorId || !slotTime)) {
    errors.push("Either slotId or both doctorId and slotTime are required");
  }

  if (errors.length > 0) {
    return res.status(400).json({
      success: false,
      message: "Validation error",
      errors,
    });
  }
  return next();
}
