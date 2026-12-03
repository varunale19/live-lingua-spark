import os from "os";
import crypto from "crypto";
import mongoose from "mongoose";
import { Meeting } from "../models/Meeting.js";
import { MeetingParticipant } from "../models/MeetingParticipant.js";
import { MeetingReminder } from "../models/MeetingReminder.js";
import { Notification } from "../models/Notification.js";
import { User } from "../models/User.js";
import { createAndSendNotification } from "./notificationService.js";

const INSTANCE_ID = `${os.hostname()}-${process.pid}-${crypto.randomBytes(4).toString("hex")}`;
const POLL_INTERVAL_MS = 5000; // Check due reminders every 5 seconds
const STALE_LOCK_MS = 60000; // Reclaim crashed workers after 60 seconds
const UPCOMING_WINDOW_MS = 30 * 60 * 1000; // Promote "scheduled" -> "upcoming" 30 min before start
const REMINDER_LEAD_MS = 5 * 60 * 1000; // 5 minutes before scheduled start

let pollTimer = null;
let isTickRunning = false;
let schedulerContext = {
  io: null,
  roomsMap: null,
};

/**
 * Formats a UTC Date cleanly in the given IANA timezone (falling back to UTC).
 */
export function formatDateTimeInTimezone(dateInput, timezone = "UTC") {
  if (!dateInput) return "";
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "";

  const tz = typeof timezone === "string" && timezone.trim() ? timezone.trim() : "UTC";
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZoneName: "short",
    }).format(d);
  } catch {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZoneName: "short",
    }).format(d);
  }
}

/**
 * Computes the exact UTC remindAt timestamp for a scheduled meeting.
 * Always ensures reminders are NOT due immediately at creation time.
 */
export function computeRemindAt(scheduledAt, now = new Date()) {
  const startMs = new Date(scheduledAt).getTime();
  const nowMs = now.getTime();
  const fiveMinBeforeMs = startMs - REMINDER_LEAD_MS;

  // Normal case: scheduled > 5 minutes in future -> exact T - 5 minutes
  if (fiveMinBeforeMs > nowMs) {
    return new Date(fiveMinBeforeMs);
  }

  // Edge case: scheduled between 45s and 5m from now -> delay briefly so it never fires at creation
  const msUntilStart = startMs - nowMs;
  if (msUntilStart > 45 * 1000) {
    const delayMs = Math.min(30 * 1000, Math.floor(msUntilStart / 2));
    return new Date(nowMs + delayMs);
  }

  return null;
}

/**
 * Creates persistent pending MeetingReminder records for host + invited participants.
 */
export async function scheduleRemindersForMeeting(meeting, extraRecipientIds = []) {
  if (!meeting || !meeting.scheduledAt) return [];
  if (meeting.status === "cancelled" || meeting.status === "completed") return [];

  const remindAt = computeRemindAt(meeting.scheduledAt);
  if (!remindAt) {
    console.log(
      `[ReminderScheduler] Skipping reminder creation for ${meeting.meetingId} (too close to start time)`
    );
    return [];
  }

  const recipientSet = new Set();
  if (meeting.hostId) {
    recipientSet.add(String(meeting.hostId._id || meeting.hostId));
  }
  if (Array.isArray(meeting.invitedParticipantIds)) {
    for (const id of meeting.invitedParticipantIds) {
      if (id) recipientSet.add(String(id._id || id));
    }
  }
  if (Array.isArray(extraRecipientIds)) {
    for (const id of extraRecipientIds) {
      if (id) recipientSet.add(String(id._id || id));
    }
  }

  // Exclude anyone who has already joined the meeting
  const joinedRecords = await MeetingParticipant.find({
    meetingId: meeting.meetingId,
    hasJoined: true,
  }).select("userId");
  const joinedSet = new Set(joinedRecords.map((r) => String(r.userId)));

  const scheduleVersion = meeting.rescheduleCount || 0;
  const hostId = meeting.hostId._id || meeting.hostId;
  const createdReminders = [];

  for (const recipientId of recipientSet) {
    if (joinedSet.has(recipientId)) continue;

    try {
      const reminder = await MeetingReminder.findOneAndUpdate(
        {
          meetingRef: meeting._id,
          recipientId,
          scheduleVersion,
        },
        {
          $setOnInsert: {
            meetingRef: meeting._id,
            meetingId: meeting.meetingId,
            recipientId,
            hostId,
            scheduleVersion,
            scheduledFor: meeting.scheduledAt,
            remindAt,
            status: "pending",
            attempts: 0,
          },
        },
        { upsert: true, new: true }
      );
      createdReminders.push(reminder);
    } catch (err) {
      if (err?.code !== 11000) {
        console.error(
          `[ReminderScheduler] Failed to create reminder for user=${recipientId}, meeting=${meeting.meetingId}:`,
          err
        );
        throw err;
      }
    }
  }

  console.log(
    `[ReminderScheduler] Scheduled ${createdReminders.length} reminder(s) for meeting ${meeting.meetingId} (v${scheduleVersion}) at ${remindAt.toISOString()}`
  );
  return createdReminders;
}

/**
 * Cancels all pending/processing reminders for a meeting (e.g. on cancellation or reschedule).
 */
export async function cancelRemindersForMeeting(meetingRefId, reason = "meeting_cancelled") {
  if (!meetingRefId) return 0;
  const res = await MeetingReminder.updateMany(
    {
      meetingRef: meetingRefId,
      status: { $in: ["pending", "processing"] },
    },
    {
      $set: {
        status: "cancelled",
        cancelledAt: new Date(),
        skipReason: reason,
        lockedAt: null,
        lockedBy: null,
      },
    }
  );
  console.log(
    `[ReminderScheduler] Cancelled ${res.modifiedCount || 0} pending reminder(s) for meetingRef=${meetingRefId} (${reason})`
  );
  return res.modifiedCount || 0;
}

/**
 * Marks a specific user's pending reminders for a meeting as skipped because they already joined.
 */
export async function markUserJoinedForReminders(meetingRefId, userId) {
  if (!meetingRefId || !userId) return;
  await MeetingReminder.updateMany(
    {
      meetingRef: meetingRefId,
      recipientId: userId,
      status: "pending",
    },
    {
      $set: {
        status: "skipped",
        skipReason: "already_joined",
        cancelledAt: new Date(),
      },
    }
  );
}

/**
 * Cancels stale reminders and schedules fresh ones after a meeting reschedule.
 */
export async function rescheduleRemindersForMeeting(meeting) {
  await cancelRemindersForMeeting(meeting._id, "meeting_rescheduled");
  return await scheduleRemindersForMeeting(meeting);
}

/**
 * Checks whether a user is currently active in the live socket room.
 */
function isUserCurrentlyInRoom(meetingId, userId) {
  const roomsMap = schedulerContext.roomsMap;
  if (!roomsMap || !meetingId || !userId) return false;
  const participants = roomsMap.get(meetingId);
  if (!Array.isArray(participants)) return false;
  return participants.some((p) => String(p.userId) === String(userId));
}

/**
 * Processes a single atomically claimed reminder record.
 */
async function processClaimedReminder(reminder) {
  try {
    const meeting = await Meeting.findById(reminder.meetingRef).populate("hostId", "name email");

    if (!meeting) {
      await MeetingReminder.updateOne(
        { _id: reminder._id },
        {
          $set: {
            status: "cancelled",
            cancelledAt: new Date(),
            skipReason: "meeting_not_found",
            lockedAt: null,
          },
        }
      );
      return;
    }

    if (meeting.status === "cancelled" || meeting.status === "completed") {
      await MeetingReminder.updateOne(
        { _id: reminder._id },
        {
          $set: {
            status: "cancelled",
            cancelledAt: new Date(),
            skipReason: `meeting_${meeting.status}`,
            lockedAt: null,
          },
        }
      );
      return;
    }

    // Check schedule version mismatch (stale reschedule reminder)
    if ((meeting.rescheduleCount || 0) !== (reminder.scheduleVersion || 0)) {
      await MeetingReminder.updateOne(
        { _id: reminder._id },
        {
          $set: {
            status: "cancelled",
            cancelledAt: new Date(),
            skipReason: "stale_schedule_version",
            lockedAt: null,
          },
        }
      );
      return;
    }

    // Never send reminders to users who have already joined the meeting
    const participantRecord = await MeetingParticipant.findOne({
      meetingId: meeting.meetingId,
      userId: reminder.recipientId,
    });

    if ((participantRecord && participantRecord.hasJoined) || isUserCurrentlyInRoom(meeting.meetingId, reminder.recipientId)) {
      await MeetingReminder.updateOne(
        { _id: reminder._id },
        {
          $set: {
            status: "skipped",
            cancelledAt: new Date(),
            skipReason: "already_joined",
            lockedAt: null,
          },
        }
      );
      console.log(
        `[ReminderScheduler] Skipped reminder ${reminder._id} for user=${reminder.recipientId} (already joined ${meeting.meetingId})`
      );
      return;
    }

    // Idempotency guard: ensure no duplicate Notification was already saved for this schedule
    const existingNotif = await Notification.findOne({
      recipientId: reminder.recipientId,
      meetingId: meeting._id,
      type: "MEETING_REMINDER",
      scheduledAt: meeting.scheduledAt,
    });

    if (existingNotif) {
      await MeetingReminder.updateOne(
        { _id: reminder._id },
        {
          $set: {
            status: "sent",
            sentAt: existingNotif.createdAt || new Date(),
            notificationId: existingNotif._id,
            lockedAt: null,
          },
        }
      );
      return;
    }

    const hostUser = meeting.hostId && typeof meeting.hostId === "object"
      ? meeting.hostId
      : await User.findById(reminder.hostId).select("name email");
    const hostName = hostUser?.name || "Host";

    const msLeft = meeting.scheduledAt ? meeting.scheduledAt.getTime() - Date.now() : 0;
    const minsLeft = Math.max(1, Math.round(msLeft / 60000));
    const leadPhrase =
      minsLeft >= 4 && minsLeft <= 6
        ? "starts in 5 minutes"
        : minsLeft > 1
        ? `starts in ${minsLeft} minutes`
        : "starts in less than a minute";

    const formattedWhen = formatDateTimeInTimezone(
      meeting.scheduledAt,
      meeting.timezone || "UTC"
    );
    const passwordNote = meeting.meetingPasswordHash
      ? " Password protected — enter the meeting password to join."
      : "";

    const message = `Your meeting ${meeting.name} ${leadPhrase} (${formattedWhen}). Host: ${hostName}. Meeting ID: ${meeting.meetingId}.${passwordNote}`;

    const sentNotification = await createAndSendNotification(schedulerContext.io, {
      recipientId: reminder.recipientId,
      senderId: reminder.hostId,
      type: "MEETING_REMINDER",
      title: `Reminder: ${meeting.name} ${leadPhrase}`,
      message,
      meetingId: meeting._id,
      meetingCode: meeting.meetingId,
      scheduledAt: meeting.scheduledAt,
      allowSelf: true, // Host must also receive the 5-minute reminder
      metadata: {
        hostName,
        meetingName: meeting.name,
        durationMinutes: meeting.expectedDuration || 30,
        hasPassword: Boolean(meeting.meetingPasswordHash),
        timezone: meeting.timezone || "UTC",
        joinUrl: `${process.env.FRONTEND_URL || "http://localhost:8080"}/room?id=${meeting.meetingId}`,
      },
    });

    if (!sentNotification) {
      throw new Error("Notification creation returned null");
    }

    await MeetingReminder.updateOne(
      { _id: reminder._id },
      {
        $set: {
          status: "sent",
          sentAt: new Date(),
          notificationId: sentNotification.id,
          lockedAt: null,
          lastError: "",
        },
      }
    );

    console.log(
      `[ReminderScheduler] Delivered 5-min reminder for meeting=${meeting.meetingId} to recipient=${reminder.recipientId}`
    );
  } catch (err) {
    console.error(`[ReminderScheduler] Error processing reminder ${reminder._id}:`, err);

    const hasRetriesLeft = (reminder.attempts || 1) < (reminder.maxAttempts || 5);
    const backoffMs = Math.min(60000, 5000 * Math.pow(2, Math.max(0, (reminder.attempts || 1) - 1)));

    await MeetingReminder.updateOne(
      { _id: reminder._id },
      {
        $set: {
          status: hasRetriesLeft ? "pending" : "failed",
          nextRetryAt: hasRetriesLeft ? new Date(Date.now() + backoffMs) : null,
          lastError: err?.message || "Unknown processing error",
          lockedAt: null,
          lockedBy: null,
        },
      }
    );
  }
}

/**
 * Executes a single polling cycle:
 * 1. Promotes "scheduled" meetings entering the 30-min pre-start window to "upcoming".
 * 2. Recovers any stale "processing" locks from crashed workers.
 * 3. Atomically claims and processes all due reminders.
 */
export async function runReminderSchedulerTick() {
  if (isTickRunning) return;
  if (mongoose.connection.readyState !== 1) return;
  isTickRunning = true;

  try {
    const now = new Date();

    // 1. Lifecycle transition: scheduled -> upcoming within 30 minutes of start time
    const upcomingThreshold = new Date(now.getTime() + UPCOMING_WINDOW_MS);
    await Meeting.updateMany(
      {
        status: "scheduled",
        scheduledAt: { $ne: null, $lte: upcomingThreshold },
      },
      {
        $set: { status: "upcoming" },
      }
    );

    // 2. Reclaim stale locks left behind by crashed server processes
    const staleThreshold = new Date(now.getTime() - STALE_LOCK_MS);
    await MeetingReminder.updateMany(
      {
        status: "processing",
        lockedAt: { $lte: staleThreshold },
      },
      {
        $set: {
          status: "pending",
          lockedAt: null,
          lockedBy: null,
        },
      }
    );

    // 3. Atomically claim and process due reminders one by one
    let processedCount = 0;
    while (processedCount < 50) {
      const claimed = await MeetingReminder.findOneAndUpdate(
        {
          status: "pending",
          remindAt: { $lte: now },
          $or: [{ nextRetryAt: null }, { nextRetryAt: { $lte: now } }],
        },
        {
          $set: {
            status: "processing",
            lockedAt: now,
            lockedBy: INSTANCE_ID,
            lastAttemptAt: now,
          },
          $inc: { attempts: 1 },
        },
        {
          sort: { remindAt: 1 },
          new: true,
        }
      );

      if (!claimed) break;

      await processClaimedReminder(claimed);
      processedCount++;
    }
  } catch (err) {
    console.error("[ReminderScheduler] Tick error:", err);
  } finally {
    isTickRunning = false;
  }
}

/**
 * Starts the persistent MongoDB-backed reminder scheduler.
 */
export function startReminderScheduler({ io, roomsMap }) {
  schedulerContext.io = io;
  schedulerContext.roomsMap = roomsMap;

  if (pollTimer) {
    clearInterval(pollTimer);
  }

  console.log(
    `⏰ [ReminderScheduler] Started (instance=${INSTANCE_ID}, interval=${POLL_INTERVAL_MS}ms)`
  );

  // Run immediately once on startup (or as soon as MongoDB connects) so missed reminders fire right away
  if (mongoose.connection.readyState === 1) {
    runReminderSchedulerTick().catch((err) =>
      console.error("[ReminderScheduler] Startup tick error:", err)
    );
  } else {
    mongoose.connection.once("open", () => {
      runReminderSchedulerTick().catch((err) =>
        console.error("[ReminderScheduler] Post-connect startup tick error:", err)
      );
    });
  }

  pollTimer = setInterval(() => {
    runReminderSchedulerTick().catch((err) =>
      console.error("[ReminderScheduler] Scheduled tick error:", err)
    );
  }, POLL_INTERVAL_MS);

  return pollTimer;
}

export function stopReminderScheduler() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
    console.log("⏰ [ReminderScheduler] Stopped");
  }
}
