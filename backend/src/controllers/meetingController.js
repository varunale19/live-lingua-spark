import crypto from "crypto";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { Meeting } from "../models/Meeting.js";
import { MeetingParticipant } from "../models/MeetingParticipant.js";
import { User } from "../models/User.js";
import { Contact } from "../models/Contact.js";
import { createAndSendNotification } from "../services/notificationService.js";

function escapeRegex(text) {
  if (typeof text !== "string") return "";
  return text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, "\\$&");
}

function generateMeetingPassword() {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let password = "";
  const bytes = crypto.randomBytes(8);
  for (let i = 0; i < 8; i++) {
    password += chars[bytes[i] % chars.length];
  }
  return password;
}

function formatDate(d) {
  if (!d) return "";
  const dateObj = new Date(d);
  if (isNaN(dateObj.getTime())) return "";
  return dateObj.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function formatTime(d) {
  if (!d) return "—";
  const dateObj = new Date(d);
  if (isNaN(dateObj.getTime())) return "—";
  return dateObj.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true });
}

/**
 * Resolves participant inputs (User IDs, emails, contact IDs, names) to authenticated MongoDB User objects.
 */
async function resolveParticipants(hostUserId, participantsInput) {
  if (!Array.isArray(participantsInput) || participantsInput.length === 0) {
    return [];
  }

  const resolvedUserMap = new Map();

  for (const item of participantsInput) {
    if (!item) continue;

    if (typeof item === "string") {
      const val = item.trim();
      if (!val) continue;

      // 1. If valid MongoDB ObjectId
      if (mongoose.Types.ObjectId.isValid(val)) {
        const u = await User.findById(val);
        if (u) {
          resolvedUserMap.set(u._id.toString(), u);
          continue;
        }

        const c = await Contact.findById(val);
        if (c && c.email) {
          const uByEmail = await User.findOne({ email: c.email.toLowerCase().trim() });
          if (uByEmail) {
            resolvedUserMap.set(uByEmail._id.toString(), uByEmail);
            continue;
          }
        }
      }

      // 2. If email address
      if (val.includes("@")) {
        const u = await User.findOne({ email: val.toLowerCase().trim() });
        if (u) {
          resolvedUserMap.set(u._id.toString(), u);
          continue;
        }
      }

      // 3. If name / contact name
      const escaped = escapeRegex(val);
      const words = val.split(/\s+/).filter(Boolean).map(escapeRegex);

      // Build search regexes: full match, substring match, and word matches
      const nameRegexes = [
        new RegExp(`^${escaped}$`, "i"),
        new RegExp(escaped, "i"),
        ...words.map((w) => new RegExp(w, "i")),
      ];

      // Search host contacts first
      for (const rx of nameRegexes) {
        const contactMatches = await Contact.find({
          ownerId: hostUserId,
          $or: [
            { name: { $regex: rx } },
            { email: { $regex: rx } },
          ],
        });
        for (const c of contactMatches) {
          if (c.email) {
            const uByEmail = await User.findOne({ email: c.email.toLowerCase().trim() });
            if (uByEmail) resolvedUserMap.set(uByEmail._id.toString(), uByEmail);
          }
        }
      }

      // Search User collection directly by name or email
      for (const rx of nameRegexes) {
        const userMatches = await User.find({
          $or: [
            { name: { $regex: rx } },
            { email: { $regex: rx } },
          ],
        });
        for (const u of userMatches) {
          resolvedUserMap.set(u._id.toString(), u);
        }
      }
    } else if (typeof item === "object") {
      if (item.userId && mongoose.Types.ObjectId.isValid(item.userId)) {
        const u = await User.findById(item.userId);
        if (u) resolvedUserMap.set(u._id.toString(), u);
      } else if (item.id && mongoose.Types.ObjectId.isValid(item.id)) {
        const u = await User.findById(item.id);
        if (u) resolvedUserMap.set(u._id.toString(), u);
      } else if (item.contactId && mongoose.Types.ObjectId.isValid(item.contactId)) {
        const c = await Contact.findById(item.contactId);
        if (c && c.email) {
          const uByEmail = await User.findOne({ email: c.email.toLowerCase().trim() });
          if (uByEmail) resolvedUserMap.set(uByEmail._id.toString(), uByEmail);
        }
      } else if (item.email) {
        const u = await User.findOne({ email: item.email.toLowerCase().trim() });
        if (u) resolvedUserMap.set(u._id.toString(), u);
      } else if (item.name) {
        const escaped = escapeRegex(item.name);
        const userMatches = await User.find({ name: { $regex: new RegExp(escaped, "i") } });
        for (const u of userMatches) {
          resolvedUserMap.set(u._id.toString(), u);
        }
      }
    }
  }

  // Remove host user from recipient list
  resolvedUserMap.delete(hostUserId.toString());

  return Array.from(resolvedUserMap.values());
}

export async function createMeeting(req, res) {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }

    const { name, description, participants = [] } = req.body;
    if (!name || !name.trim()) {
      res.status(400).json({ success: false, message: "Meeting name is required" });
      return;
    }

    const randomCode = Math.floor(100000000 + Math.random() * 900000000).toString();
    const meetingId = `${randomCode.slice(0, 3)}-${randomCode.slice(3, 6)}-${randomCode.slice(6)}`;

    // Generate secure random meeting password and hash it
    const plainPassword = generateMeetingPassword();
    const salt = await bcrypt.genSalt(10);
    const meetingPasswordHash = await bcrypt.hash(plainPassword, salt);

    // Resolve participant user records
    console.log(`[Meeting] Creator: ${req.user._id} (${req.user.name})`);
    console.log(`[Meeting] Raw participants input:`, participants);

    const resolvedUsers = await resolveParticipants(req.user._id, participants);
    console.log(`[Meeting] Resolved ${resolvedUsers.length} participant(s):`, resolvedUsers.map((u) => `${u._id} (${u.name} - ${u.email})`));
    console.log(`[NOTIFY-1] Meeting created: pending persistence for ${name.trim()}`);
    for (const invitedUser of resolvedUsers) {
      console.log(`[NOTIFY-2] Invited participant resolved: ${invitedUser._id} (${invitedUser.name})`);
    }

    const invitedParticipantIds = resolvedUsers.map((u) => u._id);
    const allParticipantIds = [req.user._id, ...invitedParticipantIds];

    const newMeeting = await Meeting.create({
      meetingId,
      name: name.trim(),
      description: (description || "").trim(),
      meetingPasswordHash,
      hostId: req.user._id,
      invitedParticipantIds,
      participantIds: allParticipantIds,
      status: "upcoming",
      startedAt: null,
      endedAt: null,
      duration: null,
    });

    // Create participant entry for Host
    await MeetingParticipant.findOneAndUpdate(
      { userId: req.user._id, meetingId },
      {
        userId: req.user._id,
        meetingId,
        listeningLanguage: req.user.listeningLanguage || "Telugu",
      },
      { upsert: true, setDefaultsOnInsert: true }
    );

    // Handle invited participants: save records and dispatch real-time notifications
    const io = req.app.get("io");
    console.log(`[NOTIFY-5] Target user IDs: ${resolvedUsers.map((u) => u._id.toString()).join(",") || "none"}`);
    for (const pUser of resolvedUsers) {
      await MeetingParticipant.findOneAndUpdate(
        { userId: pUser._id, meetingId },
        {
          userId: pUser._id,
          meetingId,
          listeningLanguage: pUser.listeningLanguage || "Telugu",
        },
        { upsert: true, setDefaultsOnInsert: true }
      );
      console.log(`[NOTIFY-6] Target room: user:${pUser._id.toString()}`);

      console.log(`[Notification] Creating notification for: ${pUser._id} (${pUser.name}) from host: ${req.user._id}`);
      await createAndSendNotification(io, {
        recipientId: pUser._id,
        senderId: req.user._id,
        type: "MEETING_SCHEDULED",
        title: "New Meeting Scheduled",
        message: `TEST MEETING NOTIFICATION - ${new Date().toISOString()} | ${req.user.name || "Host"} scheduled "${newMeeting.name}" with you.`,
        meetingId: newMeeting._id,
        meetingCode: newMeeting.meetingId,
        scheduledAt: newMeeting.startedAt || newMeeting.createdAt,
      });
    }

    // Return plain-text password ONCE to authenticated host
    res.status(201).json({
      success: true,
      meeting: {
        id: newMeeting._id.toString(),
        meetingId: newMeeting.meetingId,
        password: plainPassword,
        name: newMeeting.name,
        description: newMeeting.description,
        status: newMeeting.status,
        meetingLink: `${process.env.FRONTEND_URL || "http://localhost:8080"}/room?id=${newMeeting.meetingId}`,
        listeningLanguage: req.user.listeningLanguage || "Telugu",
        invitedParticipantsCount: resolvedUsers.length,
      },
    });
  } catch (error) {
    console.error("Error creating meeting:", error);
    res.status(500).json({ success: false, message: "Error creating meeting" });
  }
}

export function isUserAuthorizedForMeeting(meeting, userId) {
  if (!meeting || !userId) return false;
  const uid = String(userId._id || userId);
  const hostId = meeting.hostId ? String(meeting.hostId._id || meeting.hostId) : null;
  if (hostId && hostId === uid) return true;

  if (Array.isArray(meeting.invitedParticipantIds)) {
    if (meeting.invitedParticipantIds.some((p) => String(p._id || p) === uid)) {
      return true;
    }
  }

  if (Array.isArray(meeting.participantIds)) {
    if (meeting.participantIds.some((p) => String(p._id || p) === uid)) {
      return true;
    }
  }

  return false;
}

export async function verifyMeeting(req, res) {
  try {
    const { meetingId, password } = req.body;
    if (!meetingId || !meetingId.trim()) {
      return res.status(400).json({ success: false, message: "Meeting ID is required." });
    }

    const cleanMeetingId = meetingId.trim();
    const meeting = await Meeting.findOne({ meetingId: cleanMeetingId });

    if (!meeting) {
      return res.status(404).json({ success: false, message: "Meeting not found." });
    }

    if (meeting.status === "completed" || meeting.status === "cancelled") {
      return res.status(400).json({ success: false, message: `This meeting is ${meeting.status}.` });
    }

    const currentUserId = req.user ? req.user._id : null;
    const isAuthorized = isUserAuthorizedForMeeting(meeting, currentUserId);

    // If meeting is password protected and user is NOT an authorized host/invited participant
    if (meeting.meetingPasswordHash && !isAuthorized) {
      if (!password || !password.trim()) {
        return res.status(401).json({
          success: false,
          requiresPassword: true,
          message: "Meeting password is required.",
        });
      }

      const isMatch = await bcrypt.compare(password.trim(), meeting.meetingPasswordHash);
      if (!isMatch) {
        return res.status(401).json({
          success: false,
          requiresPassword: true,
          message: "Incorrect meeting password.",
        });
      }
    }

    return res.json({
      success: true,
      meetingId: cleanMeetingId,
      name: meeting.name,
      status: meeting.status,
      isAuthorized,
      isInvited: Boolean(isAuthorized && String(meeting.hostId) !== String(currentUserId)),
      message: "Meeting credentials verified.",
    });
  } catch (error) {
    console.error("Error verifying meeting:", error);
    return res.status(500).json({ success: false, message: "Error verifying meeting" });
  }
}

export async function joinMeeting(req, res) {
  try {
    const { meetingId, password, listeningLanguage } = req.body;
    if (!meetingId) {
      res.status(400).json({ success: false, message: "Meeting ID is required" });
      return;
    }

    const cleanMeetingId = meetingId.trim();
    const meeting = await Meeting.findOne({ meetingId: cleanMeetingId });
    if (!meeting) {
      return res.status(404).json({ success: false, message: "Meeting not found." });
    }

    if (meeting.status === "completed" || meeting.status === "cancelled") {
      return res.status(400).json({ success: false, message: `This meeting is ${meeting.status}.` });
    }

    const userId = req.user ? req.user._id : null;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Authentication required to join meetings." });
    }

    const isAuthorized = isUserAuthorizedForMeeting(meeting, userId);

    // If meeting has password and user is NOT an authorized host/invited participant
    if (meeting.meetingPasswordHash && !isAuthorized) {
      if (!password || !password.trim()) {
        return res.status(401).json({
          success: false,
          requiresPassword: true,
          message: "Meeting password is required.",
        });
      }
      const isMatch = await bcrypt.compare(password.trim(), meeting.meetingPasswordHash);
      if (!isMatch) {
        return res.status(401).json({
          success: false,
          requiresPassword: true,
          message: "Incorrect meeting password.",
        });
      }
    }

    if (meeting.status === "upcoming" || meeting.status === "scheduled") {
      meeting.status = "live";
      if (!meeting.startedAt) {
        meeting.startedAt = new Date();
      }
    }

    // Add user to participantIds if not already tracked
    if (!meeting.participantIds.some((p) => String(p) === String(userId))) {
      meeting.participantIds.push(userId);
    }
    await meeting.save();

    let participant = await MeetingParticipant.findOne({
      userId,
      meetingId: cleanMeetingId,
    });

    const userLang = listeningLanguage || (req.user ? req.user.listeningLanguage : "Telugu") || "Telugu";

    if (participant) {
      participant.listeningLanguage = userLang;
      participant.joinedAt = new Date();
      await participant.save();
    } else {
      participant = await MeetingParticipant.create({
        userId,
        meetingId: cleanMeetingId,
        listeningLanguage: userLang,
        joinedAt: new Date(),
      });
    }

    res.json({
      success: true,
      meetingId: cleanMeetingId,
      listeningLanguage: participant.listeningLanguage,
      status: meeting ? meeting.status : "live",
      isAuthorized,
      message: "Ready to join. Speak naturally in any language.",
    });
  } catch (error) {
    console.error("Error joining meeting:", error);
    res.status(500).json({ success: false, message: "Error joining meeting" });
  }
}

export async function getRoomInfo(req, res) {
  try {
    const { meetingId } = req.params;
    if (!meetingId) {
      return res.status(400).json({ success: false, message: "Meeting ID is required" });
    }

    const cleanId = meetingId.trim();
    const meeting = await Meeting.findOne({ meetingId: cleanId }).populate("hostId", "name email profilePicture");

    if (!meeting) {
      return res.status(404).json({ success: false, message: "Meeting not found" });
    }

    const currentUserId = req.user ? String(req.user._id) : null;
    const meetingHostId = meeting.hostId ? String(meeting.hostId._id || meeting.hostId) : null;
    const isHost = Boolean(currentUserId && meetingHostId && currentUserId === meetingHostId);
    const isAuthorized = isUserAuthorizedForMeeting(meeting, currentUserId);

    // Fetch participant list
    const dbParticipants = await MeetingParticipant.find({ meetingId: cleanId }).populate(
      "userId",
      "name email profilePicture"
    );

    const participantsList = dbParticipants.map((p) => ({
      userId: p.userId?._id?.toString() || p.userId?.toString(),
      name: p.userId?.name || "Participant",
      email: p.userId?.email || "",
      listeningLanguage: p.listeningLanguage || "Telugu",
      joinedAt: p.joinedAt ? p.joinedAt.toISOString() : null,
    }));

    return res.json({
      success: true,
      role: isHost ? "HOST" : isAuthorized ? "PARTICIPANT" : "GUEST",
      isHost,
      isAuthorized,
      requiresPassword: Boolean(meeting.meetingPasswordHash && !isAuthorized),
      meeting: {
        meetingId: meeting.meetingId,
        name: meeting.name,
        description: meeting.description,
        status: meeting.status,
        hostName: meeting.hostId?.name || "Host",
        hostEmail: meeting.hostId?.email || "",
        startedAt: meeting.startedAt,
        endedAt: meeting.endedAt,
        createdAt: meeting.createdAt,
        duration: meeting.duration,
        participants: participantsList,
      },
    });
  } catch (error) {
    console.error("Error fetching room info:", error);
    res.status(500).json({ success: false, message: "Error fetching room info" });
  }
}

export async function endMeeting(req, res) {
  try {
    const { meetingId } = req.body;
    if (meetingId) {
      const meeting = await Meeting.findOne({ meetingId: meetingId.trim() });
      if (meeting && meeting.status !== "completed") {
        if (req.user && String(meeting.hostId) !== String(req.user._id)) {
          return res.status(403).json({ success: false, message: "Only the meeting host can end the meeting" });
        }
        const endedTime = new Date();
        meeting.status = "completed";
        meeting.endedAt = endedTime;

        if (!meeting.startedAt) {
          meeting.startedAt = meeting.createdAt || endedTime;
        }

        const diffMs = Math.max(0, endedTime.getTime() - meeting.startedAt.getTime());
        const calculatedDurationMin = Math.max(1, Math.round(diffMs / (1000 * 60)));
        meeting.duration = calculatedDurationMin;

        await meeting.save();
      }
    }
    res.json({ success: true });
  } catch (error) {
    console.error("Error ending meeting:", error);
    res.status(500).json({ success: false, message: "Error ending meeting" });
  }
}

export async function cancelMeeting(req, res) {
  try {
    const { meetingId } = req.body;
    if (!meetingId) {
      res.status(400).json({ success: false, message: "Meeting ID required" });
      return;
    }

    const cleanId = meetingId.trim();
    const meeting = await Meeting.findOne({ meetingId: cleanId });
    if (meeting) {
      if (req.user && String(meeting.hostId) !== String(req.user._id)) {
        return res.status(403).json({ success: false, message: "Only the meeting host can delete or cancel this meeting" });
      }

      const io = req.app.get("io");
      const participants = await MeetingParticipant.find({ meetingId: cleanId });

      for (const p of participants) {
        if (String(p.userId) === String(req.user._id)) continue;
        await createAndSendNotification(io, {
          recipientId: p.userId,
          senderId: req.user._id,
          type: "MEETING_CANCELLED",
          title: "Meeting Cancelled",
          message: `The meeting "${meeting.name}" has been cancelled by the host.`,
          meetingId: meeting._id,
          meetingCode: meeting.meetingId,
        });
      }

      await Meeting.deleteOne({ meetingId: cleanId });
      await MeetingParticipant.deleteMany({ meetingId: cleanId });
    }

    return res.json({ success: true, message: "Meeting permanently deleted" });
  } catch (error) {
    console.error("Error cancelling/deleting meeting:", error);
    res.status(500).json({ success: false, message: "Error deleting meeting" });
  }
}

export async function getMyMeetings(req, res) {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }

    // Cross-reference user's participation records
    const userParticipants = await MeetingParticipant.find({ userId: req.user._id });
    const participatedMeetingCodes = userParticipants.map((p) => p.meetingId);

    // Find all meetings where current user is Host OR listed in participantIds / invitedParticipantIds OR has a MeetingParticipant record
    const meetings = await Meeting.find({
      $or: [
        { hostId: req.user._id },
        { participantIds: req.user._id },
        { invitedParticipantIds: req.user._id },
        { meetingId: { $in: participatedMeetingCodes } },
      ],
    })
      .populate("hostId", "name email profilePicture")
      .sort({ createdAt: -1 });

    const nowTime = Date.now();

    const formattedMeetings = await Promise.all(
      meetings.map(async (m) => {
        const dbParticipants = await MeetingParticipant.find({ meetingId: m.meetingId }).populate(
          "userId",
          "name email profilePicture"
        );

        let status = m.status || "upcoming";
        if (status === "scheduled") status = "upcoming";

        let dateDisplay = formatDate(m.createdAt);
        let timeDisplay = "—";
        let durationDisplay = "—";
        let durationLabel = "";
        let elapsedMinutes = 0;

        if (status === "live") {
          const startObj = m.startedAt || m.createdAt;
          dateDisplay = formatDate(startObj);
          timeDisplay = `Started ${formatTime(startObj)}`;
          elapsedMinutes = Math.max(1, Math.floor((nowTime - new Date(startObj).getTime()) / (1000 * 60)));
          durationDisplay = `Elapsed: ${elapsedMinutes} min`;
          durationLabel = "Live";
        } else if (status === "completed") {
          const startObj = m.startedAt || m.createdAt;
          const endObj = m.endedAt || m.updatedAt || new Date();
          dateDisplay = formatDate(endObj);
          timeDisplay = `Ended ${formatTime(endObj)}`;

          let actualMin = m.duration;
          if (!actualMin && startObj && endObj) {
            actualMin = Math.max(1, Math.round((new Date(endObj).getTime() - new Date(startObj).getTime()) / (1000 * 60)));
          }
          durationDisplay = `${actualMin || 1} min`;
          durationLabel = "Actual";
        } else {
          // Upcoming
          dateDisplay = formatDate(m.createdAt);
          timeDisplay = "—";
          durationDisplay = "—";
          durationLabel = "";
        }

        const isHost = String(m.hostId?._id || m.hostId) === String(req.user._id);
        const hostName = m.hostId?.name || "Host";
        const hostEmail = m.hostId?.email || "";

        const participantsList = dbParticipants.map((p) => {
          const u = p.userId;
          const userName = u?.name || "Participant";
          return {
            id: u?._id?.toString() || p.userId?.toString(),
            name: userName.toLowerCase(),
            displayName: userName,
            email: u?.email || "",
            listeningLanguage: p.listeningLanguage || "Telugu",
            profilePicture: u?.profilePicture || "",
          };
        });

        return {
          id: m._id.toString(),
          meetingId: m.meetingId,
          name: m.name,
          description: m.description,
          status: status,
          date: dateDisplay,
          time: timeDisplay,
          duration: durationDisplay,
          durationLabel: durationLabel,
          elapsedMinutes: elapsedMinutes,
          startedAt: m.startedAt ? m.startedAt.toISOString() : null,
          endedAt: m.endedAt ? m.endedAt.toISOString() : null,
          createdAt: m.createdAt ? m.createdAt.toISOString() : null,
          participants: participantsList,
          hostName,
          hostEmail,
          isHost,
          role: isHost ? "Host" : "Participant",
        };
      })
    );

    res.json({
      success: true,
      meetings: formattedMeetings,
    });
  } catch (error) {
    console.error("Error fetching meetings:", error);
    res.status(500).json({ success: false, message: "Error fetching meetings" });
  }
}
