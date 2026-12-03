import mongoose from "mongoose";

const notificationSchema = new mongoose.Schema(
  {
    recipientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    type: {
      type: String,
      enum: [
        "MEETING_SCHEDULED",
        "MEETING_INVITATION",
        "MEETING_CANCELLED",
        "MEETING_UPDATED",
        "MEETING_RESCHEDULED",
        "MEETING_REMINDER",
        "CONTACT_REQUEST",
      ],
      default: "MEETING_SCHEDULED",
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    meetingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Meeting",
      default: null,
    },
    meetingCode: {
      type: String,
      trim: true,
      default: "",
    },
    scheduledAt: {
      type: Date,
      default: null,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    read: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for querying user notifications ordered by date
notificationSchema.index({ recipientId: 1, read: 1, createdAt: -1 });
notificationSchema.index({ recipientId: 1, meetingId: 1, type: 1 });

export const Notification = mongoose.model("Notification", notificationSchema);
