import { apiRequest } from "@/services/apiClient";
import type {
  CallSummary,
  ConversationSummary,
  FriendSummary,
  HomeSummary,
  PaginatedResponse,
} from "@/types/api";

export const homeApi = {
  getSummary: () => apiRequest<HomeSummary>("/home/summary"),

  getConversations: (limit = 20, offset = 0) =>
    apiRequest<PaginatedResponse<ConversationSummary>>(
      `/home/conversations?limit=${limit}&offset=${offset}`
    ),

  getCalls: (limit = 20, offset = 0) =>
    apiRequest<PaginatedResponse<CallSummary>>(
      `/home/calls?limit=${limit}&offset=${offset}`
    ),

  getContacts: (limit = 20, offset = 0) =>
    apiRequest<PaginatedResponse<FriendSummary>>(
      `/home/contacts?limit=${limit}&offset=${offset}`
    ),
};
