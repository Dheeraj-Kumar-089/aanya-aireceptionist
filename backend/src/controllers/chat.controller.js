import { clinicDao } from "../dao/clinic.dao.js";
import { createClinicService } from "../services/clinicService.js";
import { createAiService } from "../services/aiService.js";

const clinicService = createClinicService(clinicDao);
const aiService = createAiService(clinicService);

export async function handleChat(req, res, next) {
  try {
    const { sessionId, message } = req.body;
    const response = await aiService.processChat({ sessionId, message });
    return res.status(200).json(response);
  } catch (err) {
    return next(err);
  }
}

