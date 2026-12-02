import { apiRequest } from "@/services/apiClient";
import type {
  CallDetail,
  IceServerConfig,
  PaginatedResponse,
  ReplaySubtitleResponse,
  TranslationMode,
} from "@/types/api";

export const callingApi = {
  getIceServers: () => apiRequest<IceServerConfig[]>("/calls/ice-servers"),

  listCalls: (limit = 30, offset = 0) =>
    apiRequest<PaginatedResponse<CallDetail>>(`/calls?limit=${limit}&offset=${offset}`),

  getCall: (callId: string) => apiRequest<CallDetail>(`/calls/${callId}`),

  initiateCall: (payload: {
    callee_user_id: string;
    call_type: "voice" | "video";
    conversation_id?: string | null;
    ai_translation_enabled?: boolean;
    translation_mode?: TranslationMode;
    spoken_language?: string;
    target_language?: string;
  }) =>
    apiRequest<CallDetail>("/calls", {
      method: "POST",
      body: payload,
    }),

  acceptCall: (callId: string) =>
    apiRequest<CallDetail>(`/calls/${callId}/accept`, {
      method: "POST",
    }),

  endCall: (
    callId: string,
    status: "ended" | "rejected" | "missed" | "failed" = "ended"
  ) =>
    apiRequest<CallDetail>(`/calls/${callId}/end`, {
      method: "POST",
      body: { status },
    }),

  updateMySettings: (
    callId: string,
    payload: {
      ai_translation_enabled?: boolean;
      translation_mode?: TranslationMode;
      spoken_language?: string;
      target_language?: string;
    }
  ) =>
    apiRequest<CallDetail>(`/calls/${callId}/my-settings`, {
      method: "PATCH",
      body: payload,
    }),

  recordEvent: (
    callId: string,
    eventType: string,
    metadata?: Record<string, unknown>
  ) =>
    apiRequest<{ message: string }>(`/calls/${callId}/events`, {
      method: "POST",
      body: { event_type: eventType, metadata_json: metadata ?? null },
    }),

  replaySubtitle: (callId: string, text: string, languageCode: string) =>
    apiRequest<ReplaySubtitleResponse>(`/calls/${callId}/replay`, {
      method: "POST",
      body: { text, language_code: languageCode },
    }),
};
