import { Notification } from "../models/Notification.js";
import { User } from "../models/User.js";

/**
 * Creates a notification in the database and emits it in real-time to the recipient via Socket.IO
 * 
 * @param {import("socket.io").Server} io - Socket.IO server instance
 * @param {Object} params - Notification parameters
 * @param {string|mongoose.Types.ObjectId} params.recipientId - Recipient user ID
 * @param {string|mongoose.Types.ObjectId} params.senderId - Sender user ID
 * @param {string} [params.type="MEETING_SCHEDULED"] - Type of notification
 * @param {string} params.title - Notification title
 * @param {string} params.message - Notification message
 * @param {string|mongoose.Types.ObjectId} [params.meetingId=null] - Linked meeting ID
 * @param {string} [params.meetingCode=""] - Readable meeting code (e.g. 123-456-789)
 * @param {Date|null} [params.scheduledAt=null] - Meeting scheduled time
 * @returns {Promise<Object>} Created and populated notification document
 */
export async function createAndSendNotification(io, {
  recipientId,
  senderId,
  type = "MEETING_SCHEDULED",
  title,
  message,
  meetingId = null,
  meetingCode = "",
  scheduledAt = null,
  metadata = {},
  allowSelf = false,
}) {
  try {
    if (!recipientId || !senderId || !title || !message) {
      console.warn("[NotificationService] Missing required parameters for notification creation");
      return null;
    }

    // Never send notification to self unless explicitly permitted (e.g. meeting reminder to host)
    if (!allowSelf && String(recipientId) === String(senderId)) {
      return null;
    }

    console.log(`[NOTIFY-1] Notification dispatch started (${type})`);
    console.log(`[NOTIFY-2] Recipient resolved: ${String(recipientId)}`);

    const notification = await Notification.create({
      recipientId,
      senderId,
      type,
      title: title.trim(),
      message: message.trim(),
      meetingId: meetingId || null,
      meetingCode: meetingCode || "",
      scheduledAt: scheduledAt || null,
      metadata: metadata || {},
      read: false,
    });

    console.log(`[NOTIFY-3] Notification created: ${notification._id}`);
    console.log(`[NOTIFY-4] Notification saved: ${notification._id}`);
    console.log(`[NOTIFY-5] Target user ID: ${String(recipientId)}`);

    const populated = await Notification.findById(notification._id)
      .populate("senderId", "name email profilePicture")
      .populate("recipientId", "name email");

    const formattedNotification = {
      id: populated._id.toString(),
      recipientId: populated.recipientId?._id?.toString() || populated.recipientId?.toString(),
      sender: {
        id: populated.senderId?._id?.toString() || populated.senderId?.toString(),
        name: populated.senderId?.name || "Host",
        email: populated.senderId?.email || "",
        profilePicture: populated.senderId?.profilePicture || "",
      },
      type: populated.type,
      title: populated.title,
      message: populated.message,
      meetingId: populated.meetingId?.toString() || null,
      meetingCode: populated.meetingCode || "",
      scheduledAt: populated.scheduledAt ? populated.scheduledAt.toISOString() : null,
      metadata: populated.metadata || {},
      read: populated.read,
      createdAt: populated.createdAt.toISOString(),
      updatedAt: populated.updatedAt.toISOString(),
    };

    // Emit real-time event to recipient's private room
    if (io) {
      const recipientRoom = `user:${recipientId.toString()}`;
      const roomSockets = io.sockets?.adapter?.rooms?.get(recipientRoom);
      const socketCount = roomSockets ? roomSockets.size : 0;
      console.log(`[NOTIFY-6] Target room: ${recipientRoom}`);
      console.log(`[NOTIFY-7] Number of sockets in target room: ${socketCount}`);
      io.to(recipientRoom).emit("notification:new", formattedNotification);
      console.log(`[NOTIFY-8] notification:new emitted`);
    } else {
      console.error(`[NOTIFY-6] Target room unavailable: Socket.IO instance missing`);
    }

    return formattedNotification;
  } catch (error) {
    console.error("[NotificationService] Error creating notification:", error);
    return null;
  }
}

/**
 * Helper to notify multiple participants of a meeting
 */
export async function notifyMeetingParticipants(io, {
  senderId,
  senderName,
  meeting,
  participantUserIds = [],
  type = "MEETING_SCHEDULED",
}) {
  try {
    if (!participantUserIds || participantUserIds.length === 0) return [];

    const title = type === "MEETING_SCHEDULED" ? "Meeting Invitation" : "Meeting Notification";
    const message = `${senderName || "A user"} invited you to join "${meeting.name || 'a meeting'}".`;

    const results = [];
    for (const pUserId of participantUserIds) {
      if (String(pUserId) === String(senderId)) continue;
      const res = await createAndSendNotification(io, {
        recipientId: pUserId,
        senderId,
        type,
        title,
        message,
        meetingId: meeting._id,
        meetingCode: meeting.meetingId,
        scheduledAt: meeting.startedAt || meeting.createdAt,
      });
      if (res) results.push(res);
    }
    return results;
  } catch (error) {
    console.error("[NotificationService] Error notifying participants:", error);
    return [];
  }
}
