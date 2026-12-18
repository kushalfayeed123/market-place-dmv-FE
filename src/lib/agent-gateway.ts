import type { UiDirective } from "@/types/components";

/**
 * Agent Gateway client.
 *
 * The Gateway (FastAPI - Agent/gateway/main.py) exposes a single streaming
 * endpoint: POST /sse with body { message, session_id?, confirmed_token?,
 * user_token? }. It responds text/event-stream with that turn's events, then
 * closes:
 *   event: session      -> { session_id }
 *   event: text         -> { content }
 *   event: ui_directive -> { directive }   (UIDirective envelope)
 *   event: error        -> { error }
 *
 * There is no persistent listen stream - each POST streams one turn. Sessions
 * are resumed by passing the stored session_id on the next POST. (Native
 * EventSource cannot POST, so the SSE wire format is parsed manually.)
 *
 * Authenticated requests: the frontend always forwards the signed-in user's
 * Bearer access token as `user_token` so action intents (add_to_cart,
 * checkout, confirm, ...) are authenticated, even for sessions that started
 * anonymously before the user signed in.
 */
type GatewayHandlers = {
  onSession?: (sessionId: string) => void;
  onText?: (content: string) => void;
  onDirective?: (directive: UiDirective) => void;
  onError?: (error: string) => void;
  /** Called when a turn's event stream finishes (success, error, or network end). */
  onEnd?: () => void;
};

const SESSION_KEY = "mp_agent_session_id";

export class AgentGatewayClient {
  private handlers: GatewayHandlers = {};
  private sessionId: string | null = null;
  private baseUrl: string;
  private ready = false;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
  }

  setHandlers(h: GatewayHandlers) {
    this.handlers = h;
  }

  isConnected() {
    return this.ready;
  }

  getStoredSessionId(): string | null {
    if (typeof window === "undefined") return null;
    return window.sessionStorage.getItem(SESSION_KEY);
  }

  /** Resume a stored session (or mark ready for a fresh one). */
  connect(sessionId?: string | null) {
    this.sessionId = sessionId ?? this.getStoredSessionId();
    this.ready = true;
  }

  /**
   * Silent health ping to the gateway's /health endpoint.
   *
   * Used as a keep-alive: on Render (and similar hosts) the gateway is put to
   * sleep after ~15 min of inactivity.  A lightweight GET /health wakes it up
   * without consuming model tokens or creating sessions.  Returns true when the
   * gateway responded with a 2xx status, false on any failure (network error,
   * non-2xx, timeout).  Never throws — callers use it for background keep-alive.
   */
  async ping(timeoutMs = 8_000): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(`${this.baseUrl}/health`, {
          method: "GET",
          signal: controller.signal,
          // Avoid any caching layer answering on the gateway's behalf.
          cache: "no-store",
        });
        return res.ok;
      } finally {
        clearTimeout(timer);
      }
    } catch {
      return false;
    }
  }

  /**
   * Clear the agent session cart. Called after an order and its payment mode
   * are confirmed, so a later "show my cart" returns an empty cart.
   * Best-effort: the UI cart is cleared locally regardless of the outcome.
   */
  async clearCart(): Promise<void> {
    try {
      if (!this.sessionId || typeof window === "undefined") return;
      await fetch(
        `${this.baseUrl}/sessions/${encodeURIComponent(this.sessionId)}/cart/clear`,
        { method: "POST" },
      );
    } catch {
      // best effort — the local UI cart is cleared anyway
    }
  }

  disconnect() {
    this.ready = false;
  }

  private storeSessionId(id: string) {
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(SESSION_KEY, id);
    }
  }

  /**
   * Resolve the signed-in user's Bearer access token to forward as `user_token`
   * on every SSE POST, so action intents (add_to_cart, checkout, confirm) are
   * authenticated for a signed-in user who started the session anonymously.
   */
  private getAuthToken(): string | null {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { authStore } = require("@/lib/api/client");
      const token = authStore.getAccessToken();
      return token ? `Bearer ${token}` : null;
    } catch {
      return null;
    }
  }

  /**
   * Browser geolocation (web only).  Asks the user for permission via
   * navigator.geolocation, reverse-geocodes the coordinates to a city/area
   * name via a free geocoder, and caches the result.  Returns the city/area
   * string or null when unavailable/denied.  Never called automatically —
   * the caller must invoke it explicitly (e.g. on first external-store
   * search) so the browser permission prompt is user-initiated.
   */
  private geoCache: string | null = null;

  async requestLocation(): Promise<string | null> {
    if (this.geoCache) return this.geoCache;
    if (typeof navigator === "undefined" || !navigator.geolocation) return null;
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: false,
          timeout: 10_000,
          maximumAge: 10 * 60_000, // cache for 10 min
        });
      });
      // Reverse-geocode via OpenStreetMap Nominatim (free, no key).
      const lat = pos.coords.latitude;
      const lon = pos.coords.longitude;
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=10&accept-language=en`,
        { headers: { Accept: "application/json" } },
      );
      if (!res.ok) return null;
      const data = (await res.json()) as {
        address?: { city?: string; town?: string; village?: string; state?: string; country?: string };
      };
      const addr = data.address ?? {};
      const place = addr.city ?? addr.town ?? addr.village ?? addr.state ?? addr.country ?? null;
      if (place) {
        this.geoCache = place;
        return place;
      }
      return null;
    } catch {
      return null; // user denied or geolocation unavailable
    }
  }

    /** Send a user message; resolves when the turn's event stream completes.
     *  `imageDataUrl` (optional) is a base64 data-URL of a photo the user attached —
     *  used for vision flows (image search for buyers, product-draft suggestion
     *  for merchants).  The gateway decodes it into the session's inbound media. */
  async sendMessage(
    message: string,
    confirmedToken?: string,
    imageDataUrl?: string,
  ): Promise<void> {
    if (!this.ready) {
      this.handlers.onError?.("The assistant isn't connected yet — please try again.");
      this.handlers.onEnd?.();
      return;
    }
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      controller.abort();
      this.handlers.onError?.("The assistant is taking a while — please try again.");
      this.handlers.onEnd?.();
    }, 60_000);
    try {
      const res = await fetch(this.baseUrl + "/sse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          session_id: this.sessionId ?? undefined,
          confirmed_token: confirmedToken ?? undefined,
          user_token: this.getAuthToken() ?? undefined,
          // Web geolocation: forward the user-permitted city/area (if any)
          // so the agent can use it for external searches without asking.
          location: this.geoCache ?? undefined,
          // Optional attached photo (base64 data-URL) for vision flows.
          image: imageDataUrl ?? undefined,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      if (!res.ok || !res.body) {
        this.handlers.onError?.("The assistant isn't reachable right now — please try again.");
        this.handlers.onEnd?.();
        return;
      }
      await this.consumeStream(res);
    } catch (err: unknown) {
      clearTimeout(timeoutId);
      if (err instanceof DOMException && err.name === "AbortError") {
        // Already handled by the timeout handler above.
        return;
      }
      this.handlers.onError?.("Couldn't reach the assistant — please try again in a moment.");
      this.handlers.onEnd?.();
    }
  }

  private async consumeStream(res: Response): Promise<void> {
    try {
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() ?? "";
        for (const chunk of chunks) this.handleChunk(chunk);
      }
    } finally {
      // The gateway closes the stream at the end of the turn — notify handlers
      // so UI state (searching spinner, etc.) is reset even on a clean finish.
      this.handlers.onEnd?.();
    }
  }

  private handleChunk(chunk: string) {
    let event = "message";
    const dataLines: string[] = [];
    for (const line of chunk.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) return;
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(dataLines.join("\n"));
    } catch {
      return;
    }
    if (event === "session") {
      const id = String(payload.session_id ?? "");
      if (id) {
        this.sessionId = id;
        this.storeSessionId(id);
        this.handlers.onSession?.(id);
      }
    } else if (event === "text") {
      this.handlers.onText?.(String(payload.content ?? ""));
    } else if (event === "ui_directive") {
      const directive = (payload.directive ?? payload) as UiDirective;
      this.handlers.onDirective?.(directive);
    } else if (event === "error") {
      this.handlers.onError?.(String(payload.error ?? "Unknown gateway error"));
    }
  }
}

export const agentGateway = new AgentGatewayClient(
  process.env.NEXT_PUBLIC_AGENT_GATEWAY_URL ?? "http://localhost:8001",
);
