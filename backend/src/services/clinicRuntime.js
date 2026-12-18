import { clinicDao } from "../dao/clinic.dao.js";
import { createClinicService } from "./clinicService.js";
import { createAiService } from "./aiService.js";
import { createTtsService } from "./ttsService.js";
import { createVoiceService } from "./voiceService.js";

export const clinicService = createClinicService(clinicDao);
export const aiService = createAiService(clinicService);
export const ttsService = createTtsService();
export const voiceService = createVoiceService({
  clinicService,
  aiService,
  ttsService,
});
