import { APP_CONFIG } from "@/constants/config";
import { useChatRealtimeStore } from "@/store/chatRealtimeStore";
import type { ChatWsEvent } from "@/types/api";

type WsListener = (event: ChatWsEvent) => void;

export function buildChatWsUrl(accessToken: string): string {
  const root = APP_CONFIG.apiRootUrl.replace(/\/+$/, "").replace(/^http/i, "ws");
  return `${root}/ws/chat?token=${encodeURIComponent(accessToken)}`;
}

export function buildCallAudioWsUrl(callId: string, accessToken: string): string {
  const root = APP_CONFIG.apiRootUrl.replace(/\/+$/, "").replace(/^http/i, "ws");
  return `${root}/ws/call-audio/${encodeURIComponent(callId)}?token=${encodeURIComponent(accessToken)}`;
}

class ChatWsClient {
  private socket: WebSocket | null = null;
  private token: string | null = null;
  private shouldReconnect = false;
  private attempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<WsListener>();

  subscribe(listener: WsListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  connect(accessToken: string): void {
    if (!accessToken || typeof WebSocket === "undefined") {
      return;
    }
    if (
      this.token === accessToken &&
      this.socket &&
      (this.socket.readyState === WebSocket.OPEN ||
        this.socket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    this.disconnect();
    this.token = accessToken;
    this.shouldReconnect = true;
    this.openSocket();
  }

  disconnect(): void {
    this.shouldReconnect = false;
    this.token = null;
    this.attempt = 0;
    this.clearTimers();

    if (this.socket) {
      try {
        this.socket.close();
      } catch {
        // Ignore close errors
      }
      this.socket = null;
    }
    useChatRealtimeStore.getState().setConnected(false);
  }

  sendTyping(conversationId: string, active: boolean): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return;
    }
    try {
      this.socket.send(
        JSON.stringify({
          type: active ? "typing.start" : "typing.stop",
          conversation_id: conversationId,
        })
      );
    } catch {
      // Non-fatal if socket closed mid-send
    }
  }

  sendSignal(payload: Record<string, unknown>): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return;
    }
    try {
      this.socket.send(JSON.stringify(payload));
    } catch {
      // Non-fatal if socket closed mid-send
    }
  }

  private openSocket(): void {
    if (!this.shouldReconnect || !this.token) return;

    const ws = new WebSocket(buildChatWsUrl(this.token));
    this.socket = ws;

    ws.onopen = () => {
      this.attempt = 0;
      useChatRealtimeStore.getState().setConnected(true);
      this.startHeartbeat();
    };

    ws.onmessage = (msgEvent) => {
      if (typeof msgEvent.data !== "string") return;
      try {
        const parsed = JSON.parse(msgEvent.data) as ChatWsEvent;
        for (const listener of this.listeners) {
          listener(parsed);
        }
      } catch {
        // Ignore malformed event
      }
    };

    ws.onerror = () => {
      // onclose handles reconnect scheduling
    };

    ws.onclose = () => {
      this.clearTimers();
      this.socket = null;
      useChatRealtimeStore.getState().setConnected(false);
      if (this.shouldReconnect && this.token) {
        const delayMs = Math.min(15_000, 1_000 * Math.pow(2, this.attempt));
        this.attempt += 1;
        this.reconnectTimer = setTimeout(() => {
          this.openSocket();
        }, delayMs);
      }
    };
  }

  private startHeartbeat(): void {
    this.clearHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      useChatRealtimeStore.getState().pruneExpiredTyping();
      if (this.socket && this.socket.readyState === WebSocket.OPEN) {
        try {
          this.socket.send(JSON.stringify({ type: "ping" }));
        } catch {
          // Ignore send errors
        }
      }
    }, 25_000);
  }

  private clearHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearHeartbeat();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}

export const chatWsClient = new ChatWsClient();
