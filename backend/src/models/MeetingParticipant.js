import mongoose from "mongoose";

const meetingParticipantSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    meetingId: {
      type: String,
      required: true,
    },
    listeningLanguage: {
      type: String,
      required: true,
      default: "Telugu",
    },
    role: {
      type: String,
      enum: ["host", "participant"],
      default: "participant",
    },
    invitationStatus: {
      type: String,
      enum: ["host", "invited", "joined", "declined"],
      default: "invited",
    },
    hasJoined: {
      type: Boolean,
      default: false,
    },
    invitedAt: {
      type: Date,
      default: Date.now,
    },
    joinedAt: {
      type: Date,
      default: null,
    },
    leftAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

meetingParticipantSchema.index({ meetingId: 1, userId: 1 }, { unique: true });
meetingParticipantSchema.index({ userId: 1, hasJoined: 1 });

export const MeetingParticipant = mongoose.model("MeetingParticipant", meetingParticipantSchema);
