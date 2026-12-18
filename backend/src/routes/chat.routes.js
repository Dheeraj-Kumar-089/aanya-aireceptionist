import express from "express";
import { handleChat } from "../controllers/chat.controller.js";
import { validateChatRequest } from "../validator/clinic.validator.js";

const router = express.Router();

router.post("/", validateChatRequest, handleChat);

export default router;
