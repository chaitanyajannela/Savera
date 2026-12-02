import { apiRequest } from "@/services/apiClient";
import type {
  ContactsOverview,
  FriendRequestItem,
  NotificationItem,
  PaginatedResponse,
} from "@/types/api";

export const contactsApi = {
  getOverview: () => apiRequest<ContactsOverview>("/contacts"),

  sendFriendRequest: (receiverUserId: string, note?: string) =>
    apiRequest<FriendRequestItem>("/contacts/requests", {
      method: "POST",
      body: { receiver_user_id: receiverUserId, note: note?.trim() || undefined },
    }),

  respondFriendRequest: (
    requestId: string,
    action: "accept" | "reject" | "cancel"
  ) =>
    apiRequest<FriendRequestItem>(`/contacts/requests/${requestId}/${action}`, {
      method: "POST",
    }),

  removeContact: (friendUserId: string) =>
    apiRequest<{ message: string }>(`/contacts/${friendUserId}`, {
      method: "DELETE",
    }),

  blockUser: (userId: string, reason?: string) =>
    apiRequest<{ message: string }>("/contacts/block", {
      method: "POST",
      body: { user_id: userId, reason: reason?.trim() || undefined },
    }),

  unblockUser: (targetUserId: string) =>
    apiRequest<{ message: string }>(`/contacts/block/${targetUserId}`, {
      method: "DELETE",
    }),

  reportUser: (
    reportedUserId: string,
    category: "spam" | "harassment" | "impersonation" | "other",
    details?: string
  ) =>
    apiRequest<{ message: string }>("/contacts/reports", {
      method: "POST",
      body: {
        reported_user_id: reportedUserId,
        category,
        details: details?.trim() || undefined,
      },
    }),

  listNotifications: (limit = 30, offset = 0) =>
    apiRequest<PaginatedResponse<NotificationItem>>(
      `/notifications?limit=${limit}&offset=${offset}`
    ),

  markNotificationsRead: (notificationId?: string) =>
    apiRequest<{ message: string }>("/notifications/read", {
      method: "POST",
      body: { notification_id: notificationId ?? null },
    }),
};
