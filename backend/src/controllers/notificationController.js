import { Notification } from "../models/Notification.js";

function formatNotificationResponse(n) {
  return {
    id: n._id.toString(),
    recipientId: n.recipientId?._id?.toString() || n.recipientId?.toString(),
    sender: {
      id: n.senderId?._id?.toString() || n.senderId?.toString(),
      name: n.senderId?.name || "Host",
      email: n.senderId?.email || "",
      profilePicture: n.senderId?.profilePicture || "",
    },
    type: n.type,
    title: n.title,
    message: n.message,
    meetingId: n.meetingId?.toString() || null,
    meetingCode: n.meetingCode || "",
    scheduledAt: n.scheduledAt ? n.scheduledAt.toISOString() : null,
    metadata: n.metadata || {},
    read: n.read,
    createdAt: n.createdAt.toISOString(),
    updatedAt: n.updatedAt.toISOString(),
  };
}

export async function getNotifications(req, res) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const notifications = await Notification.find({ recipientId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate("senderId", "name email profilePicture");

    return res.json({
      success: true,
      notifications: notifications.map(formatNotificationResponse),
    });
  } catch (error) {
    console.error("[NotificationController] Error fetching notifications:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch notifications" });
  }
}

export async function getUnreadCount(req, res) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const count = await Notification.countDocuments({
      recipientId: req.user._id,
      read: false,
    });

    return res.json({
      success: true,
      count,
    });
  } catch (error) {
    console.error("[NotificationController] Error counting unread notifications:", error);
    return res.status(500).json({ success: false, message: "Failed to get unread count" });
  }
}

export async function markAsRead(req, res) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const { id } = req.params;
    const notification = await Notification.findOneAndUpdate(
      { _id: id, recipientId: req.user._id },
      { read: true },
      { new: true }
    );

    if (!notification) {
      return res.status(404).json({ success: false, message: "Notification not found" });
    }

    return res.json({
      success: true,
      message: "Notification marked as read",
      notification: formatNotificationResponse(notification),
    });
  } catch (error) {
    console.error("[NotificationController] Error marking notification read:", error);
    return res.status(500).json({ success: false, message: "Failed to update notification" });
  }
}

export async function markAllAsRead(req, res) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    await Notification.updateMany(
      { recipientId: req.user._id, read: false },
      { read: true }
    );

    return res.json({
      success: true,
      message: "All notifications marked as read",
    });
  } catch (error) {
    console.error("[NotificationController] Error marking all notifications read:", error);
    return res.status(500).json({ success: false, message: "Failed to mark all as read" });
  }
}

export async function deleteNotification(req, res) {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const { id } = req.params;
    const result = await Notification.deleteOne({ _id: id, recipientId: req.user._id });

    if (result.deletedCount === 0) {
      return res.status(404).json({ success: false, message: "Notification not found" });
    }

    return res.json({
      success: true,
      message: "Notification deleted successfully",
    });
  } catch (error) {
    console.error("[NotificationController] Error deleting notification:", error);
    return res.status(500).json({ success: false, message: "Failed to delete notification" });
  }
}
