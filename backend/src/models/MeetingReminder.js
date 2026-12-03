import mongoose from "mongoose";

const meetingReminderSchema = new mongoose.Schema(
  {
    meetingRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Meeting",
      required: true,
      index: true,
    },
    meetingId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    recipientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    hostId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    scheduleVersion: {
      type: Number,
      default: 0,
    },
    scheduledFor: {
      type: Date,
      required: true,
    },
    remindAt: {
      type: Date,
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ["pending", "processing", "sent", "cancelled", "skipped", "failed"],
      default: "pending",
      index: true,
    },
    lockedAt: {
      type: Date,
      default: null,
    },
    lockedBy: {
      type: String,
      default: null,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    maxAttempts: {
      type: Number,
      default: 5,
    },
    lastAttemptAt: {
      type: Date,
      default: null,
    },
    nextRetryAt: {
      type: Date,
      default: null,
    },
    sentAt: {
      type: Date,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    skipReason: {
      type: String,
      default: "",
    },
    lastError: {
      type: String,
      default: "",
    },
    notificationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Notification",
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Fast lookup for due pending reminders across restarts and multiple instances
meetingReminderSchema.index({ status: 1, remindAt: 1, nextRetryAt: 1 });
// Fast lookup when cancelling or rescheduling a meeting's reminders
meetingReminderSchema.index({ meetingRef: 1, status: 1 });
// Guarantees at most one reminder per recipient per meeting schedule version
meetingReminderSchema.index(
  { meetingRef: 1, recipientId: 1, scheduleVersion: 1 },
  { unique: true }
);

export const MeetingReminder = mongoose.model("MeetingReminder", meetingReminderSchema);
