import { Router } from "express";
import {
  createMeeting,
  verifyMeeting,
  joinMeeting,
  endMeeting,
  cancelMeeting,
  getMyMeetings,
  getRoomInfo,
} from "../controllers/meetingController.js";
import { authMiddleware } from "../middleware/authMiddleware.js";

const router = Router();

// Verification endpoint (no auth required for initial meeting validation)
router.post("/verify", verifyMeeting);

// All other endpoints require authentication
router.use(authMiddleware);

router.post("/create", createMeeting);
router.post("/join", joinMeeting);
router.post("/end", endMeeting);
router.post("/cancel", cancelMeeting);
router.get("/room-info/:meetingId", getRoomInfo);
router.get("/", getMyMeetings);

export default router;
