import crypto from "crypto";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { Meeting } from "../models/Meeting.js";
import { MeetingParticipant } from "../models/MeetingParticipant.js";
import { MeetingReminder } from "../models/MeetingReminder.js";
import { User } from "../models/User.js";
import { Contact } from "../models/Contact.js";
import { tryNormalizeLanguage } from "../config/languages.js";
import { createAndSendNotification } from "../services/notificationService.js";
import {
  scheduleRemindersForMeeting,
  cancelRemindersForMeeting,
  rescheduleRemindersForMeeting,
  markUserJoinedForReminders,
  formatDateTimeInTimezone,
} from "../services/reminderScheduler.js";

const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:8080";

function escapeRegex(text) {
  if (typeof text !== "string") return "";
  return text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, "\\$&");
}

function generateSecureMeetingCode() {
  const randomCode = crypto.randomInt(100000000, 1000000000).toString();
  return `${randomCode.slice(0, 3)}-${randomCode.slice(3, 6)}-${randomCode.slice(6)}`;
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

function normalizeLanguageInput(lang, fallback = "Telugu") {
  if (!lang || typeof lang !== "string") return fallback;
  const trimmed = lang.trim();
  if (!trimmed) return fallback;
  const matched = tryNormalizeLanguage(trimmed);
  return matched ? matched.name : trimmed;
}

function formatDate(d, timezone = "UTC") {
  if (!d) return "";
  const dateObj = new Date(d);
  if (isNaN(dateObj.getTime())) return "";
  try {
    return dateObj.toLocaleDateString("en-US", {
      timeZone: timezone || "UTC",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return dateObj.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }
}

function formatTime(d, timezone = "UTC") {
  if (!d) return "—";
  const dateObj = new Date(d);
  if (isNaN(dateObj.getTime())) return "—";
  try {
    return dateObj.toLocaleTimeString("en-US", {
      timeZone: timezone || "UTC",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return dateObj.toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  }
}

function buildMeetingLink(meetingId) {
  return `${FRONTEND_URL}/room?id=${meetingId}`;
}

/**
 * Resolves participant inputs (User IDs, emails, contact IDs, names, or { identifier, listeningLanguage } objects)
 * to authenticated MongoDB User records + desired listening languages, and tracks unregistered external emails.
 */
async function resolveParticipants(hostUserId, participantsInput) {
  if (!Array.isArray(participantsInput) || participantsInput.length === 0) {
    return { resolvedParticipants: [], externalEmails: [] };
  }

  // Map userId -> { user, listeningLanguage }
  const resolvedMap = new Map();
  const externalEmailSet = new Set();

  // Preload host contacts to pick up contact-specific preferredLanguage when not explicitly overridden
  const hostContacts = await Contact.find({ ownerId: hostUserId });
  const contactLangByEmail = new Map();
  for (const c of hostContacts) {
    if (c.email && (c.preferredLanguage || c.preferredListeningLanguage)) {
      contactLangByEmail.set(
        c.email.toLowerCase().trim(),
        c.preferredLanguage || c.preferredListeningLanguage
      );
    }
  }

  const addResolved = (userDoc, explicitLang = null) => {
    if (!userDoc) return;
    const uid = userDoc._id.toString();
    if (uid === String(hostUserId)) return;

    const emailKey = userDoc.email ? userDoc.email.toLowerCase().trim() : "";
    const contactDefault = emailKey ? contactLangByEmail.get(emailKey) : null;
    const finalLang = normalizeLanguageInput(
      explicitLang || contactDefault || userDoc.listeningLanguage || "Telugu"
    );

    const existing = resolvedMap.get(uid);
    resolvedMap.set(uid, {
      user: userDoc,
      listeningLanguage: explicitLang
        ? finalLang
        : existing?.listeningLanguage || finalLang,
    });
  };

  for (const item of participantsInput) {
    if (!item) continue;

    let identifier = "";
    let explicitLang = null;

    if (typeof item === "string") {
      identifier = item.trim();
    } else if (typeof item === "object") {
      explicitLang = item.listeningLanguage || item.preferredLanguage || null;

      if (item.userId && mongoose.Types.ObjectId.isValid(item.userId)) {
        const u = await User.findById(item.userId);
        if (u) {
          addResolved(u, explicitLang);
          continue;
        }
      }
      if (item.id && mongoose.Types.ObjectId.isValid(item.id)) {
        const u = await User.findById(item.id);
        if (u) {
          addResolved(u, explicitLang);
          continue;
        }
        const c = await Contact.findById(item.id);
        if (c && c.email) {
          const uByEmail = await User.findOne({ email: c.email.toLowerCase().trim() });
          if (uByEmail) {
            addResolved(uByEmail, explicitLang || c.preferredLanguage);
          } else {
            externalEmailSet.add(c.email.toLowerCase().trim());
          }
          continue;
        }
      }
      if (item.contactId && mongoose.Types.ObjectId.isValid(item.contactId)) {
        const c = await Contact.findById(item.contactId);
        if (c && c.email) {
          const uByEmail = await User.findOne({ email: c.email.toLowerCase().trim() });
          if (uByEmail) {
            addResolved(uByEmail, explicitLang || c.preferredLanguage);
          } else {
            externalEmailSet.add(c.email.toLowerCase().trim());
          }
          continue;
        }
      }
      identifier = (item.email || item.identifier || item.name || "").trim();
    }

    if (!identifier) continue;

    // 1. Valid ObjectId string
    if (mongoose.Types.ObjectId.isValid(identifier)) {
      const u = await User.findById(identifier);
      if (u) {
        addResolved(u, explicitLang);
        continue;
      }
      const c = await Contact.findById(identifier);
      if (c && c.email) {
        const uByEmail = await User.findOne({ email: c.email.toLowerCase().trim() });
        if (uByEmail) {
          addResolved(uByEmail, explicitLang || c.preferredLanguage);
        } else {
          externalEmailSet.add(c.email.toLowerCase().trim());
        }
        continue;
      }
    }

    // 2. Email address lookup
    if (identifier.includes("@")) {
      const cleanEmail = identifier.toLowerCase().trim();
      const u = await User.findOne({ email: cleanEmail });
      if (u) {
        addResolved(u, explicitLang);
      } else {
        externalEmailSet.add(cleanEmail);
      }
      continue;
    }

    // 3. Name / contact name lookup
    const escaped = escapeRegex(identifier);
    const exactRx = new RegExp(`^${escaped}$`, "i");
    const partialRx = new RegExp(escaped, "i");

    let foundMatch = false;

    const contactMatches = await Contact.find({
      ownerId: hostUserId,
      $or: [{ name: { $regex: exactRx } }, { name: { $regex: partialRx } }],
    });
    for (const c of contactMatches) {
      if (c.email) {
        const uByEmail = await User.findOne({ email: c.email.toLowerCase().trim() });
        if (uByEmail) {
          addResolved(uByEmail, explicitLang || c.preferredLanguage);
          foundMatch = true;
        }
      }
    }

    if (!foundMatch) {
      const userMatches = await User.find({
        $or: [{ name: { $regex: exactRx } }, { name: { $regex: partialRx } }],
      }).limit(5);
      for (const u of userMatches) {
        addResolved(u, explicitLang);
      }
    }
  }

  return {
    resolvedParticipants: Array.from(resolvedMap.values()),
    externalEmails: Array.from(externalEmailSet),
  };
}

export async function createMeeting(req, res) {
  let createdMeetingId = null;
  let createdMeetingCode = null;

  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }

    const {
      name,
      description,
      participants = [],
      scheduledAt = null,
      expectedDuration = 30,
      timezone = "UTC",
      password = "",
      requirePassword,
      autoGeneratePassword = false,
      hostListeningLanguage = null,
    } = req.body;

    if (!name || !name.trim()) {
      res.status(400).json({ success: false, message: "Meeting name is required" });
      return;
    }

    // Validate scheduledAt if supplied
    let parsedScheduledAt = null;
    if (scheduledAt !== null && scheduledAt !== undefined && scheduledAt !== "") {
      parsedScheduledAt = new Date(scheduledAt);
      if (Number.isNaN(parsedScheduledAt.getTime())) {
        return res.status(400).json({
          success: false,
          message: "Invalid scheduled date or time.",
        });
      }
      if (parsedScheduledAt.getTime() <= Date.now()) {
        return res.status(400).json({
          success: false,
          message: "Scheduled date and time must be in the future.",
        });
      }
    }

    // Validate expected duration
    const parsedDuration = Number(expectedDuration);
    if (!Number.isFinite(parsedDuration) || parsedDuration < 5 || parsedDuration > 720) {
      return res.status(400).json({
        success: false,
        message: "Expected duration must be between 5 and 720 minutes.",
      });
    }
    const cleanDuration = Math.round(parsedDuration);
    const cleanTimezone = typeof timezone === "string" && timezone.trim() ? timezone.trim() : "UTC";

    // Handle optional meeting password securely (never store plain text)
    let plainPassword = null;
    let meetingPasswordHash = null;
    let isPasswordProtected = false;

    const trimmedCustomPass = typeof password === "string" ? password.trim() : "";
    if (trimmedCustomPass) {
      if (trimmedCustomPass.length < 4) {
        return res.status(400).json({
          success: false,
          message: "Meeting password must be at least 4 characters long.",
        });
      }
      plainPassword = trimmedCustomPass;
      const salt = await bcrypt.genSalt(10);
      meetingPasswordHash = await bcrypt.hash(plainPassword, salt);
      isPasswordProtected = true;
    } else if (
      requirePassword === true ||
      autoGeneratePassword === true ||
      (!parsedScheduledAt && requirePassword !== false)
    ) {
      // Preserve instant-meeting auto-password when created via CreateMeetingModal,
      // and support auto-generate toggle for scheduled meetings
      plainPassword = generateMeetingPassword();
      const salt = await bcrypt.genSalt(10);
      meetingPasswordHash = await bcrypt.hash(plainPassword, salt);
      isPasswordProtected = true;
    }

    // Ensure unique meeting code
    let meetingId = generateSecureMeetingCode();
    let collision = await Meeting.findOne({ meetingId }).select("_id");
    if (collision) {
      meetingId = generateSecureMeetingCode();
    }

    const { resolvedParticipants, externalEmails } = await resolveParticipants(
      req.user._id,
      participants
    );

    const invitedParticipantIds = resolvedParticipants.map((p) => p.user._id);
    const allParticipantIds = [req.user._id, ...invitedParticipantIds];

    // Lifecycle: future scheduled meeting starts as "scheduled" (or "upcoming" if <= 30 min away)
    let initialStatus = "upcoming";
    if (parsedScheduledAt) {
      const msUntilStart = parsedScheduledAt.getTime() - Date.now();
      initialStatus = msUntilStart <= 30 * 60 * 1000 ? "upcoming" : "scheduled";
    }

    const newMeeting = await Meeting.create({
      meetingId,
      name: name.trim(),
      description: (description || "").trim(),
      meetingPasswordHash,
      isPasswordProtected,
      hostId: req.user._id,
      invitedParticipantIds,
      participantIds: allParticipantIds,
      externalInviteEmails: externalEmails,
      status: initialStatus,
      scheduledAt: parsedScheduledAt,
      expectedDuration: cleanDuration,
      timezone: cleanTimezone,
      startedAt: null,
      endedAt: null,
      duration: null,
    });

    createdMeetingId = newMeeting._id;
    createdMeetingCode = newMeeting.meetingId;

    const hostLang = normalizeLanguageInput(
      hostListeningLanguage || req.user.listeningLanguage || "Telugu"
    );

    // Create participant entry for Host (NOT joined yet until they actually open the room)
    await MeetingParticipant.findOneAndUpdate(
      { userId: req.user._id, meetingId },
      {
        $set: {
          userId: req.user._id,
          meetingId,
          listeningLanguage: hostLang,
          role: "host",
          invitationStatus: "host",
          hasJoined: false,
          joinedAt: null,
          leftAt: null,
        },
      },
      { upsert: true, setDefaultsOnInsert: true }
    );

    // Create participant entries for invited participants with their individual listening languages
    for (const entry of resolvedParticipants) {
      await MeetingParticipant.findOneAndUpdate(
        { userId: entry.user._id, meetingId },
        {
          $set: {
            userId: entry.user._id,
            meetingId,
            listeningLanguage: entry.listeningLanguage,
            role: "participant",
            invitationStatus: "invited",
            hasJoined: false,
            joinedAt: null,
            leftAt: null,
          },
        },
        { upsert: true, setDefaultsOnInsert: true }
      );
    }

    // Create persistent 5-minute reminders in MongoDB if scheduled for a future time
    // (Must NOT send the reminder immediately!)
    if (parsedScheduledAt) {
      await scheduleRemindersForMeeting(newMeeting);
    }

    // Send immediate INVITATION notification to invited participants (showing scheduled date & time)
    const io = req.app.get("io");
    const hostDisplayName = req.user.name || "Host";
    const formattedWhen = parsedScheduledAt
      ? formatDateTimeInTimezone(parsedScheduledAt, cleanTimezone)
      : null;

    for (const entry of resolvedParticipants) {
      const pUser = entry.user;
      const inviteMessage = parsedScheduledAt
        ? `${hostDisplayName} invited you to "${newMeeting.name}" on ${formattedWhen} (${cleanDuration} min). Meeting ID: ${newMeeting.meetingId}.`
        : `${hostDisplayName} invited you to join "${newMeeting.name}". Meeting ID: ${newMeeting.meetingId}.`;

      await createAndSendNotification(io, {
        recipientId: pUser._id,
        senderId: req.user._id,
        type: "MEETING_INVITATION",
        title: parsedScheduledAt ? "Meeting Invitation" : "Live Meeting Invitation",
        message: inviteMessage,
        meetingId: newMeeting._id,
        meetingCode: newMeeting.meetingId,
        scheduledAt: newMeeting.scheduledAt || newMeeting.createdAt,
        metadata: {
          hostName: hostDisplayName,
          meetingName: newMeeting.name,
          durationMinutes: cleanDuration,
          hasPassword: isPasswordProtected,
          timezone: cleanTimezone,
          listeningLanguage: entry.listeningLanguage,
          joinUrl: buildMeetingLink(newMeeting.meetingId),
        },
      });
    }

    // Return plain-text password ONCE to authenticated host (if password protected)
    res.status(201).json({
      success: true,
      meeting: {
        id: newMeeting._id.toString(),
        meetingId: newMeeting.meetingId,
        password: plainPassword,
        isPasswordProtected,
        name: newMeeting.name,
        description: newMeeting.description,
        status: newMeeting.status,
        scheduledAt: newMeeting.scheduledAt ? newMeeting.scheduledAt.toISOString() : null,
        expectedDuration: newMeeting.expectedDuration,
        timezone: newMeeting.timezone,
        meetingLink: buildMeetingLink(newMeeting.meetingId),
        listeningLanguage: hostLang,
        invitedParticipantsCount: resolvedParticipants.length,
        externalInviteEmails: externalEmails,
      },
    });
  } catch (error) {
    console.error("Error creating meeting:", error);
    // Compensating rollback so we never leave a meeting without its reminders/participants
    if (createdMeetingId || createdMeetingCode) {
      try {
        if (createdMeetingId) {
          await Meeting.deleteOne({ _id: createdMeetingId });
          await MeetingReminder.deleteMany({ meetingRef: createdMeetingId });
        }
        if (createdMeetingCode) {
          await MeetingParticipant.deleteMany({ meetingId: createdMeetingCode });
        }
      } catch (rollbackErr) {
        console.error("Error rolling back failed meeting creation:", rollbackErr);
      }
    }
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
      scheduledAt: meeting.scheduledAt ? meeting.scheduledAt.toISOString() : null,
      expectedDuration: meeting.expectedDuration || 30,
      isPasswordProtected: Boolean(meeting.meetingPasswordHash),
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

    const isHost = String(meeting.hostId) === String(userId);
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

    // Meeting becomes live ONLY when host or authorized/verified participant actually joins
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

    const userLang = normalizeLanguageInput(
      listeningLanguage || participant?.listeningLanguage || req.user?.listeningLanguage || "Telugu"
    );

    if (participant) {
      participant.listeningLanguage = userLang;
      participant.hasJoined = true;
      participant.invitationStatus = isHost ? "host" : "joined";
      participant.joinedAt = new Date();
      participant.leftAt = null;
      await participant.save();
    } else {
      participant = await MeetingParticipant.create({
        userId,
        meetingId: cleanMeetingId,
        listeningLanguage: userLang,
        role: isHost ? "host" : "participant",
        invitationStatus: isHost ? "host" : "joined",
        hasJoined: true,
        joinedAt: new Date(),
        leftAt: null,
      });
    }

    // Ensure a participant who has already joined does NOT receive the 5-min reminder
    await markUserJoinedForReminders(meeting._id, userId);

    res.json({
      success: true,
      meetingId: cleanMeetingId,
      listeningLanguage: participant.listeningLanguage,
      status: meeting.status,
      isAuthorized: true,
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
    const meeting = await Meeting.findOne({ meetingId: cleanId }).populate(
      "hostId",
      "name email profilePicture"
    );

    if (!meeting) {
      return res.status(404).json({ success: false, message: "Meeting not found" });
    }

    const currentUserId = req.user ? String(req.user._id) : null;
    const meetingHostId = meeting.hostId ? String(meeting.hostId._id || meeting.hostId) : null;
    const isHost = Boolean(currentUserId && meetingHostId && currentUserId === meetingHostId);
    const isAuthorized = isUserAuthorizedForMeeting(meeting, currentUserId);
    const isPasswordProtected = Boolean(meeting.meetingPasswordHash);

    // Optional password verification passed via header or query for guests opening link
    let passwordVerified = false;
    const suppliedPassword =
      req.headers["x-meeting-password"] ||
      (typeof req.query?.password === "string" ? req.query.password : "");
    if (isPasswordProtected && !isAuthorized && suppliedPassword) {
      passwordVerified = await bcrypt.compare(suppliedPassword.trim(), meeting.meetingPasswordHash);
    }

    const canViewPrivateDetails = !isPasswordProtected || isAuthorized || passwordVerified;

    if (!canViewPrivateDetails) {
      return res.json({
        success: true,
        role: "GUEST",
        isHost: false,
        isAuthorized: false,
        requiresPassword: true,
        meeting: {
          meetingId: meeting.meetingId,
          name: meeting.name,
          status: meeting.status,
          hostName: meeting.hostId?.name || "Host",
          scheduledAt: meeting.scheduledAt ? meeting.scheduledAt.toISOString() : null,
          expectedDuration: meeting.expectedDuration || 30,
          isPasswordProtected: true,
        },
      });
    }

    // Fetch participant list (only when authorized/verified)
    const dbParticipants = await MeetingParticipant.find({ meetingId: cleanId }).populate(
      "userId",
      "name email profilePicture"
    );

    const participantsList = dbParticipants.map((p) => ({
      userId: p.userId?._id?.toString() || p.userId?.toString(),
      name: p.userId?.name || "Participant",
      email: p.userId?.email || "",
      listeningLanguage: p.listeningLanguage || "Telugu",
      role: p.role || "participant",
      invitationStatus: p.invitationStatus || "invited",
      hasJoined: Boolean(p.hasJoined),
      joinedAt: p.joinedAt ? p.joinedAt.toISOString() : null,
    }));

    return res.json({
      success: true,
      role: isHost ? "HOST" : isAuthorized ? "PARTICIPANT" : "GUEST",
      isHost,
      isAuthorized: isAuthorized || passwordVerified,
      requiresPassword: false,
      meeting: {
        id: meeting._id.toString(),
        meetingId: meeting.meetingId,
        name: meeting.name,
        description: meeting.description,
        status: meeting.status,
        hostName: meeting.hostId?.name || "Host",
        hostEmail: meeting.hostId?.email || "",
        scheduledAt: meeting.scheduledAt ? meeting.scheduledAt.toISOString() : null,
        expectedDuration: meeting.expectedDuration || 30,
        timezone: meeting.timezone || "UTC",
        isPasswordProtected,
        meetingLink: buildMeetingLink(meeting.meetingId),
        startedAt: meeting.startedAt ? meeting.startedAt.toISOString() : null,
        endedAt: meeting.endedAt ? meeting.endedAt.toISOString() : null,
        cancelledAt: meeting.cancelledAt ? meeting.cancelledAt.toISOString() : null,
        rescheduledAt: meeting.rescheduledAt ? meeting.rescheduledAt.toISOString() : null,
        createdAt: meeting.createdAt ? meeting.createdAt.toISOString() : null,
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
      if (meeting && meeting.status !== "completed" && meeting.status !== "cancelled") {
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
        await cancelRemindersForMeeting(meeting._id, "meeting_completed");
      }
    }
    res.json({ success: true });
  } catch (error) {
    console.error("Error ending meeting:", error);
    res.status(500).json({ success: false, message: "Error ending meeting" });
  }
}

export async function rescheduleMeeting(req, res) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const rawId = req.params?.meetingId || req.body?.meetingId;
    if (!rawId || !rawId.trim()) {
      return res.status(400).json({ success: false, message: "Meeting ID is required." });
    }

    const cleanId = rawId.trim();
    const meeting = await Meeting.findOne({ meetingId: cleanId });
    if (!meeting) {
      return res.status(404).json({ success: false, message: "Meeting not found." });
    }

    if (String(meeting.hostId) !== String(req.user._id)) {
      return res.status(403).json({
        success: false,
        message: "Only the meeting host can reschedule this meeting.",
      });
    }

    if (meeting.status === "completed" || meeting.status === "cancelled") {
      return res.status(400).json({
        success: false,
        message: `Cannot reschedule a ${meeting.status} meeting.`,
      });
    }

    if (meeting.status === "live") {
      return res.status(400).json({
        success: false,
        message: "Cannot reschedule a meeting that is currently live.",
      });
    }

    const { scheduledAt, expectedDuration, timezone, name, description, passwordAction, password } = req.body;

    if (!scheduledAt) {
      return res.status(400).json({ success: false, message: "New scheduled date and time are required." });
    }

    const newScheduledAt = new Date(scheduledAt);
    if (Number.isNaN(newScheduledAt.getTime())) {
      return res.status(400).json({ success: false, message: "Invalid scheduled date or time." });
    }

    if (newScheduledAt.getTime() <= Date.now()) {
      return res.status(400).json({
        success: false,
        message: "Rescheduled date and time must be in the future.",
      });
    }

    if (expectedDuration !== undefined) {
      const parsedDuration = Number(expectedDuration);
      if (!Number.isFinite(parsedDuration) || parsedDuration < 5 || parsedDuration > 720) {
        return res.status(400).json({
          success: false,
          message: "Expected duration must be between 5 and 720 minutes.",
        });
      }
      meeting.expectedDuration = Math.round(parsedDuration);
    }

    if (typeof timezone === "string" && timezone.trim()) {
      meeting.timezone = timezone.trim();
    }
    if (typeof name === "string" && name.trim()) {
      meeting.name = name.trim();
    }
    if (typeof description === "string") {
      meeting.description = description.trim();
    }

    // Optional password updates during reschedule
    let newPlainPassword = null;
    if (passwordAction === "remove") {
      meeting.meetingPasswordHash = null;
      meeting.isPasswordProtected = false;
    } else if (passwordAction === "auto") {
      newPlainPassword = generateMeetingPassword();
      const salt = await bcrypt.genSalt(10);
      meeting.meetingPasswordHash = await bcrypt.hash(newPlainPassword, salt);
      meeting.isPasswordProtected = true;
    } else if (passwordAction === "custom" && typeof password === "string" && password.trim()) {
      if (password.trim().length < 4) {
        return res.status(400).json({
          success: false,
          message: "Meeting password must be at least 4 characters long.",
        });
      }
      newPlainPassword = password.trim();
      const salt = await bcrypt.genSalt(10);
      meeting.meetingPasswordHash = await bcrypt.hash(newPlainPassword, salt);
      meeting.isPasswordProtected = true;
    }

    meeting.previousScheduledAt = meeting.scheduledAt;
    meeting.scheduledAt = newScheduledAt;
    meeting.rescheduledAt = new Date();
    meeting.rescheduleCount = (meeting.rescheduleCount || 0) + 1;

    const msUntilStart = newScheduledAt.getTime() - Date.now();
    meeting.status = msUntilStart <= 30 * 60 * 1000 ? "upcoming" : "scheduled";

    await meeting.save();

    // Cancel old pending reminders and create new reminders for the updated time
    await rescheduleRemindersForMeeting(meeting);

    // Notify invited participants about the reschedule
    const io = req.app.get("io");
    const hostDisplayName = req.user.name || "Host";
    const formattedWhen = formatDateTimeInTimezone(
      meeting.scheduledAt,
      meeting.timezone || "UTC"
    );

    const participantRecords = await MeetingParticipant.find({ meetingId: cleanId });
    for (const p of participantRecords) {
      if (String(p.userId) === String(req.user._id)) continue;
      await createAndSendNotification(io, {
        recipientId: p.userId,
        senderId: req.user._id,
        type: "MEETING_RESCHEDULED",
        title: "Meeting Rescheduled",
        message: `${hostDisplayName} rescheduled "${meeting.name}" to ${formattedWhen} (${meeting.expectedDuration || 30} min).`,
        meetingId: meeting._id,
        meetingCode: meeting.meetingId,
        scheduledAt: meeting.scheduledAt,
        metadata: {
          hostName: hostDisplayName,
          meetingName: meeting.name,
          durationMinutes: meeting.expectedDuration || 30,
          hasPassword: Boolean(meeting.meetingPasswordHash),
          timezone: meeting.timezone || "UTC",
          joinUrl: buildMeetingLink(meeting.meetingId),
        },
      });
    }

    return res.json({
      success: true,
      message: "Meeting rescheduled and reminders updated.",
      meeting: {
        id: meeting._id.toString(),
        meetingId: meeting.meetingId,
        name: meeting.name,
        description: meeting.description,
        status: meeting.status,
        scheduledAt: meeting.scheduledAt.toISOString(),
        expectedDuration: meeting.expectedDuration,
        timezone: meeting.timezone,
        isPasswordProtected: Boolean(meeting.meetingPasswordHash),
        password: newPlainPassword,
        rescheduledAt: meeting.rescheduledAt.toISOString(),
        rescheduleCount: meeting.rescheduleCount,
        meetingLink: buildMeetingLink(meeting.meetingId),
      },
    });
  } catch (error) {
    console.error("Error rescheduling meeting:", error);
    return res.status(500).json({ success: false, message: "Error rescheduling meeting" });
  }
}

export async function cancelMeeting(req, res) {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }

    const { meetingId, reason = "" } = req.body;
    if (!meetingId) {
      res.status(400).json({ success: false, message: "Meeting ID required" });
      return;
    }

    const cleanId = meetingId.trim();
    const meeting = await Meeting.findOne({ meetingId: cleanId });
    if (!meeting) {
      return res.status(404).json({ success: false, message: "Meeting not found" });
    }

    if (String(meeting.hostId) !== String(req.user._id)) {
      return res.status(403).json({
        success: false,
        message: "Only the meeting host can cancel this meeting",
      });
    }

    if (meeting.status === "completed") {
      return res.status(400).json({
        success: false,
        message: "Completed meetings cannot be cancelled.",
      });
    }

    if (meeting.status !== "cancelled") {
      meeting.status = "cancelled";
      meeting.cancelledAt = new Date();
      meeting.cancelledBy = req.user._id;
      meeting.cancellationReason = typeof reason === "string" ? reason.trim() : "";
      await meeting.save();

      // Cancel all pending 5-minute reminders immediately
      await cancelRemindersForMeeting(meeting._id, "meeting_cancelled");

      const io = req.app.get("io");
      const participants = await MeetingParticipant.find({ meetingId: cleanId });

      for (const p of participants) {
        if (String(p.userId) === String(req.user._id)) continue;
        await createAndSendNotification(io, {
          recipientId: p.userId,
          senderId: req.user._id,
          type: "MEETING_CANCELLED",
          title: "Meeting Cancelled",
          message: `The meeting "${meeting.name}" scheduled for ${
            meeting.scheduledAt
              ? formatDateTimeInTimezone(meeting.scheduledAt, meeting.timezone || "UTC")
              : "upcoming session"
          } has been cancelled by the host.`,
          meetingId: meeting._id,
          meetingCode: meeting.meetingId,
          scheduledAt: meeting.scheduledAt || null,
        });
      }

      if (io) {
        io.to(cleanId).emit("meeting-cancelled", {
          meetingId: cleanId,
          message: "This meeting has been cancelled by the host.",
        });
      }
    }

    return res.json({
      success: true,
      message: "Meeting cancelled and pending reminders cleared.",
    });
  } catch (error) {
    console.error("Error cancelling meeting:", error);
    res.status(500).json({ success: false, message: "Error cancelling meeting" });
  }
}

export async function deleteMeeting(req, res) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const cleanId = (req.params?.meetingId || req.body?.meetingId || "").trim();
    if (!cleanId) {
      return res.status(400).json({ success: false, message: "Meeting ID required" });
    }

    const meeting = await Meeting.findOne({ meetingId: cleanId });
    if (!meeting) {
      return res.status(404).json({ success: false, message: "Meeting not found" });
    }

    if (String(meeting.hostId) !== String(req.user._id)) {
      return res.status(403).json({
        success: false,
        message: "Only the meeting host can delete this meeting",
      });
    }

    await cancelRemindersForMeeting(meeting._id, "meeting_deleted");
    await MeetingReminder.deleteMany({ meetingRef: meeting._id });
    await MeetingParticipant.deleteMany({ meetingId: cleanId });
    await Meeting.deleteOne({ _id: meeting._id });

    return res.json({ success: true, message: "Meeting deleted permanently." });
  } catch (error) {
    console.error("Error deleting meeting:", error);
    return res.status(500).json({ success: false, message: "Error deleting meeting" });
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
      .sort({ scheduledAt: -1, createdAt: -1 });

    const nowTime = Date.now();

    const formattedMeetings = await Promise.all(
      meetings.map(async (m) => {
        const dbParticipants = await MeetingParticipant.find({ meetingId: m.meetingId }).populate(
          "userId",
          "name email profilePicture"
        );

        let status = m.status || "upcoming";
        if (
          status === "scheduled" &&
          m.scheduledAt &&
          m.scheduledAt.getTime() - nowTime <= 30 * 60 * 1000
        ) {
          status = "upcoming";
        }

        const tz = m.timezone || "UTC";
        let dateDisplay = formatDate(m.scheduledAt || m.createdAt, tz);
        let timeDisplay = m.scheduledAt ? formatTime(m.scheduledAt, tz) : "—";
        let durationDisplay = m.expectedDuration ? `${m.expectedDuration} min` : "—";
        let durationLabel = m.expectedDuration ? "Expected" : "";
        let elapsedMinutes = 0;

        if (status === "live") {
          const startObj = m.startedAt || m.createdAt;
          dateDisplay = formatDate(startObj, tz);
          timeDisplay = `Started ${formatTime(startObj, tz)}`;
          elapsedMinutes = Math.max(1, Math.floor((nowTime - new Date(startObj).getTime()) / (1000 * 60)));
          durationDisplay = `Elapsed: ${elapsedMinutes} min`;
          durationLabel = "Live";
        } else if (status === "completed") {
          const startObj = m.startedAt || m.createdAt;
          const endObj = m.endedAt || m.updatedAt || new Date();
          dateDisplay = formatDate(endObj, tz);
          timeDisplay = `Ended ${formatTime(endObj, tz)}`;

          let actualMin = m.duration;
          if (!actualMin && startObj && endObj) {
            actualMin = Math.max(
              1,
              Math.round((new Date(endObj).getTime() - new Date(startObj).getTime()) / (1000 * 60))
            );
          }
          durationDisplay = `${actualMin || 1} min`;
          durationLabel = "Actual";
        } else if (status === "cancelled") {
          const refDate = m.scheduledAt || m.cancelledAt || m.createdAt;
          dateDisplay = formatDate(refDate, tz);
          timeDisplay = m.scheduledAt ? formatTime(m.scheduledAt, tz) : "Cancelled";
          durationDisplay = m.expectedDuration ? `${m.expectedDuration} min` : "—";
          durationLabel = "Cancelled";
        } else {
          // Scheduled or Upcoming
          if (m.scheduledAt) {
            dateDisplay = formatDate(m.scheduledAt, tz);
            timeDisplay = formatTime(m.scheduledAt, tz);
            durationDisplay = `${m.expectedDuration || 30} min`;
            durationLabel = "Expected";
          } else {
            dateDisplay = formatDate(m.createdAt, tz);
            timeDisplay = "Instant";
            durationDisplay = m.expectedDuration ? `${m.expectedDuration} min` : "—";
            durationLabel = m.expectedDuration ? "Expected" : "";
          }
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
            role: p.role || "participant",
            invitationStatus: p.invitationStatus || "invited",
            hasJoined: Boolean(p.hasJoined),
            joinedAt: p.joinedAt ? p.joinedAt.toISOString() : null,
          };
        });

        return {
          id: m._id.toString(),
          meetingId: m.meetingId,
          name: m.name,
          description: m.description,
          status,
          date: dateDisplay,
          time: timeDisplay,
          duration: durationDisplay,
          durationLabel,
          elapsedMinutes,
          scheduledAt: m.scheduledAt ? m.scheduledAt.toISOString() : null,
          expectedDuration: m.expectedDuration || 30,
          timezone: tz,
          isPasswordProtected: Boolean(m.meetingPasswordHash),
          meetingLink: buildMeetingLink(m.meetingId),
          startedAt: m.startedAt ? m.startedAt.toISOString() : null,
          endedAt: m.endedAt ? m.endedAt.toISOString() : null,
          cancelledAt: m.cancelledAt ? m.cancelledAt.toISOString() : null,
          rescheduledAt: m.rescheduledAt ? m.rescheduledAt.toISOString() : null,
          rescheduleCount: m.rescheduleCount || 0,
          createdAt: m.createdAt ? m.createdAt.toISOString() : null,
          participants: participantsList,
          externalInviteEmails: m.externalInviteEmails || [],
          hostId: m.hostId?._id?.toString() || m.hostId?.toString() || null,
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
