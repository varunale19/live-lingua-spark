import mongoose from "mongoose";

const meetingSchema = new mongoose.Schema(
  {
    meetingId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    name: {
      type: String,
      required: [true, "Meeting name is required"],
      trim: true,
    },
    description: {
      type: String,
      default: "",
    },
    meetingPasswordHash: {
      type: String,
      default: null,
    },
    isPasswordProtected: {
      type: Boolean,
      default: false,
    },
    hostId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    invitedParticipantIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    participantIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    externalInviteEmails: [
      {
        type: String,
        trim: true,
        lowercase: true,
      },
    ],
    status: {
      type: String,
      enum: ["scheduled", "upcoming", "live", "completed", "cancelled"],
      default: "upcoming",
    },
    scheduledAt: {
      type: Date,
      default: null,
      index: true,
    },
    expectedDuration: {
      type: Number,
      default: 30,
    },
    timezone: {
      type: String,
      default: "UTC",
    },
    startedAt: {
      type: Date,
      default: null,
    },
    endedAt: {
      type: Date,
      default: null,
    },
    duration: {
      type: Number,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    cancelledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    cancellationReason: {
      type: String,
      default: "",
      trim: true,
    },
    rescheduledAt: {
      type: Date,
      default: null,
    },
    rescheduleCount: {
      type: Number,
      default: 0,
    },
    previousScheduledAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

meetingSchema.index({ status: 1, scheduledAt: 1 });
meetingSchema.index({ hostId: 1, status: 1, scheduledAt: 1 });
meetingSchema.index({ participantIds: 1, status: 1 });
meetingSchema.index({ invitedParticipantIds: 1, status: 1 });

export const Meeting = mongoose.model("Meeting", meetingSchema);
