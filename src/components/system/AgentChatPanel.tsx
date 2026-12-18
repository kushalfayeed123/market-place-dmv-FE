"use client";

import { useState, useRef, useEffect, type ReactNode, type FormEvent, type ChangeEvent } from "react";
import { Send, Sparkles, Trash2, ChevronDown, Loader2, ImagePlus, X } from "lucide-react";
import type { UiDirective } from "@/types/components";
import { ProductGridSkeleton } from "../catalog/ProductGrid";

export interface ChatMessage {
  id: string;
  role: "user" | "agent";
  content?: string;
  /** Attached photo (data-URL) the user sent with this message, if any. */
  imageUrl?: string;
  directive?: UiDirective;
  timestamp: Date;
}

const COLLAPSIBLE = new Set(["ProductGrid", "ProductDetail", "CartSummary", "OrderList", "OrderDetail"]);

/**
 * "Big" result widgets render in the main content area (anchored at
 * `resultsAnchorId`), never inline in the narrow chat sidebar — the chat
 * only shows a one-line summary chip per result that scrolls to it.
 */
const BIG_RESULTS = new Set([
  "ProductGrid",
  "ProductCard",
  "ProductDetail",
  "CategoryList",
  "CartSummary",
  "OrderList",
  "OrderDetail",
  "ExternalStoreResults",
]);

/** `inert` blocks mouse, keyboard and assistive-tech interaction (React 18 has no typed prop for it). */
const inertProps = (on: boolean) => (on ? ({ inert: "" } as Record<string, string>) : {});

function summarize(d: UiDirective): string {
  const p = d.props as Record<string, unknown>;
  if (d.component === "ProductGrid") {
    const items = Array.isArray(p.items) ? p.items : Array.isArray(p.products) ? p.products : [];
    const q = typeof p.query === "string" && p.query ? `Results for “${p.query}”` : "Earlier results";
    return `${q} · ${items.length} ${items.length === 1 ? "item" : "items"}`;
  }
  if (d.component === "CartSummary") {
    const n = Number(p.item_count);
    return `Earlier cart${Number.isFinite(n) ? ` · ${n} ${n === 1 ? "item" : "items"}` : ""}`;
  }
  if (d.component === "PaymentCapturePanel") {
    const payment = p.payment as { status?: string } | undefined;
    const status = String(p.status ?? payment?.status ?? "unknown");
    return `Payment ${status === "success" || status === "paid" ? "complete" : `• ${status}`}`;
  }
  if (d.component === "OrderList") {
    const orders = Array.isArray(p.orders) ? p.orders : [];
    return `Order list · ${orders.length} order${orders.length === 1 ? "" : "s"}`;
  }
  if (d.component === "OrderDetail") {
    const num = typeof p.order_number === "string" ? p.order_number : "";
    const st = typeof p.status === "string" ? p.status : "";
    return `Order ${num}${st ? ` · ${st}` : ""}`;
  }
  return `Viewed ${typeof p.name === "string" ? p.name : "a product"}`;
}

/** markto assistant avatar — accent circle with the serif "m" (redesign.html). */
export function AgentAvatar() {
  return (
    <div
      aria-hidden="true"
      className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-[var(--accent)] font-[var(--font-serif)] text-xl font-bold text-[var(--ink)]"
    >
      m
    </div>
  );
}

/** One bubble component for BOTH the live (streaming) text and the committed message, so the swap is invisible. */
function AgentBubble({ children, live }: { children: ReactNode; live?: boolean }) {
  return (
    <div className="max-w-[92%] self-start whitespace-pre-wrap rounded-2xl rounded-bl-md bg-[var(--dark2)] px-4 py-3 text-[15px] leading-relaxed text-[var(--paper)]">
      {children}
      {live && (
        <span aria-hidden="true" className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-[var(--accent)]" />
      )}
    </div>
  );
}

function TypingDots() {
  return (
    <span className="inline-flex items-center gap-1 py-1" aria-label="Agent is typing">
      {[0, 1, 2].map((i) => (
        <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--paper)]/50" style={{ animationDelay: `${i * 120}ms` }} />
      ))}
    </span>
  );
}

/** Reserves space for the results that are being held until the agent finishes talking. */
function ResultsPlaceholder({ kinds }: { kinds: string[] }) {
  if (kinds.some((k) => k === "ProductGrid" || k === "ProductCard" || k === "CategoryList")) {
    return <ProductGridSkeleton count={5} />;
  }
    if (kinds.includes("ProductDetail")) {
    return <div aria-hidden="true" className="h-72 animate-pulse rounded-2xl bg-[var(--dark2)]" />;
  }
  if (kinds.includes("PaymentCapturePanel")) {
    return <div aria-hidden="true" className="h-40 w-full max-w-md animate-pulse rounded-2xl bg-[var(--dark2)]" />;
  }
  return <div aria-hidden="true" className="h-24 animate-pulse rounded-2xl bg-[var(--dark2)]" />;
}

export interface AgentTranscriptProps {
  messages: ChatMessage[];
  /** True from the moment a message is sent until the agent has fully finished. Locks all actions. */
  isSearching?: boolean;
  /** Live text of the reply that is currently streaming. */
  statusText?: string | null;
  /** Components of results received but held back until the reply is complete. */
  pendingKinds?: string[];
  starters?: string[];
  onSend: (message: string, imageDataUrl?: string) => void;
  onClear?: () => void;
  /** `isLatest` is false for older results of the same type, which should be read-only. */
  renderDirective?: (directive: UiDirective, meta: { id: string; isLatest: boolean }) => ReactNode;
  /** Extra classes for the scrollable message area (the dark sidebar card owns the chrome). */
  className?: string;
  /** DOM id of the main results area; big-widget summary chips scroll here. */
  resultsAnchorId?: string;
}

export function AgentTranscript({
  messages,
  isSearching = false,
  statusText,
  pendingKinds = [],
  starters,
  onSend,
  onClear,
  renderDirective,
  className,
  resultsAnchorId = "shelf-results",
}: AgentTranscriptProps) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const prevCount = useRef(0);
  const liveRef = useRef<HTMLDivElement>(null);

  // When messages are added, bring the FIRST new one into view. For an agent reply that is the
  // text summary, so the summary and the start of the results are visible together.
  useEffect(() => {
    const prev = prevCount.current;
    if (messages.length > prev) {
      const target = messages[prev];
      document
        .getElementById(`msg-${target.id}`)
        ?.scrollIntoView({ block: target.role === "agent" ? "start" : "nearest" });
    }
    prevCount.current = messages.length;
  }, [messages]);

  useEffect(() => {
    if (isSearching) liveRef.current?.scrollIntoView({ block: "nearest" });
  }, [isSearching]);

  const lastIndexByComponent = new Map<string, number>();
  messages.forEach((m, i) => {
    if (m.directive && COLLAPSIBLE.has(m.directive.component)) lastIndexByComponent.set(m.directive.component, i);
  });

  // Big result widgets live in the main content area; the chat shows a chip.
  const showResultsChip = (d: UiDirective) => {
    if (!BIG_RESULTS.has(d.component)) return false;
    return true;
  };
  const scrollToResults = () =>
    document.getElementById(resultsAnchorId)?.scrollIntoView({ block: "start", behavior: "smooth" });

  if (messages.length === 0 && !isSearching) {
    return (
      <div className={"flex flex-col gap-3 " + (className ?? "")}>
        {statusText && (
          <p role="status" className="rounded-2xl border border-[var(--dark-line)] bg-[var(--dark2)] px-4 py-3 text-sm text-[var(--paper)]/70">
            {statusText}
          </p>
        )}
        <AgentBubble>
          Here to help you browse — tell me what you need in plain English.
        </AgentBubble>
        {starters?.length ? (
          <div className="flex flex-wrap gap-2 px-1">
            {starters.map((s) => (
              <button key={s} type="button" onClick={() => onSend(s)} className="rounded-full border border-[var(--dark-line)] bg-transparent px-3.5 py-2 text-[13px] text-[var(--paper)] hover:bg-white/10">
                {s}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className={"flex flex-col gap-4 " + (className ?? "")}>
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onClear}
          disabled={isSearching}
          className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm text-[var(--paper)]/60 hover:bg-white/10 hover:text-[var(--paper)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Trash2 size={14} /> Clear conversation
        </button>
      </div>

      {/* History is locked while the agent is answering. */}
      <div
        {...inertProps(isSearching)}
        aria-busy={isSearching}
        className={"flex flex-col gap-5 transition-opacity duration-200 " + (isSearching ? "opacity-70" : "")}
      >
        {messages.map((msg, i) => {
          const d = msg.directive;
          const isLatestResult =
            d && COLLAPSIBLE.has(d.component) && lastIndexByComponent.get(d.component) === i;
          return (
            <div key={msg.id} id={`msg-${msg.id}`} className="scroll-mt-20">
              {msg.role === "user" ? (
                <div className="flex justify-end">
                  <div className="max-w-[92%] self-end space-y-2 rounded-2xl rounded-br-md bg-[var(--paper)] px-4 py-3 text-[15px] leading-relaxed text-[var(--ink)]">
                    {msg.imageUrl && (
                      <img
                        src={msg.imageUrl}
                        alt="Attached by you"
                        className="max-h-48 rounded-lg object-cover"
                      />
                    )}
                    {msg.content}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {msg.content && <AgentBubble>{msg.content}</AgentBubble>}
                  {d &&
                    (showResultsChip(d) ? (
                      <button
                        type="button"
                        onClick={scrollToResults}
                        className={
                          "flex h-11 w-full items-center justify-between rounded-xl border px-4 text-sm hover:border-[var(--paper)]/40 " +
                          (isLatestResult
                            ? "border-[var(--accent)] bg-[var(--dark2)] text-[var(--paper)]"
                            : "border-[var(--dark-line)] bg-[var(--dark2)] text-[var(--paper)]/70")
                        }
                      >
                        {summarize(d)}
                        <span className="flex items-center gap-1 font-medium text-[var(--accent)]">
                          View <ChevronDown size={14} className="rotate-[-90deg]" />
                        </span>
                      </button>
                    ) : (
                      <div className="mp-reveal w-full">
                        {renderDirective?.(d, { id: msg.id, isLatest: !!isLatestResult })}
                      </div>
                    ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* The reply currently being written. Results arrive only after it is complete. */}
      {isSearching && (
        <div ref={liveRef} className="flex flex-col gap-3">
          <AgentBubble live={!!statusText}>{statusText ? statusText : <TypingDots />}</AgentBubble>
          {pendingKinds.some((k) => BIG_RESULTS.has(k)) && (
            <p role="status" className="text-[13px] text-[var(--paper)]/50">
              Preparing results…
            </p>
          )}
        </div>
      )}
      {!isSearching && statusText && (
        <p role="status" className="rounded-2xl border border-[var(--dark-line)] bg-[var(--dark2)] px-4 py-3 text-sm text-[var(--paper)]/70">
          {statusText}
        </p>
      )}
    </div>
  );
}

/** Composer bar at the foot of the assistant sidebar. Typing stays possible while the agent answers; sending waits until it is done. */
export function AgentComposer({
  onSend,
  isSearching = false,
  placeholder = "Ask about anything on the shelves",
  className,
}: {
  onSend: (message: string, imageDataUrl?: string) => void;
  isSearching?: boolean;
  placeholder?: string;
  className?: string;
  /** DOM id of the main results area; big-widget summary chips scroll here. */
  resultsAnchorId?: string;
}) {
  const [draft, setDraft] = useState("");
  // Attached photo for vision flows (image search / product-draft suggestion).
  // Kept as a data-URL so it can ride along in the JSON /sse body.
  const [image, setImage] = useState<{ dataUrl: string; preview: string; name: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const onPickImage = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (!f.type.startsWith("image/")) return;
    if (f.size > 10 * 1024 * 1024) return; // gateway caps at 10MB
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      setImage({ dataUrl, preview: dataUrl, name: f.name });
    };
    reader.readAsDataURL(f);
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if ((!trimmed && !image) || isSearching) return;
    onSend(trimmed || "What is this?", image?.dataUrl);
    setDraft("");
    setImage(null);
  };

  return (
    <form onSubmit={submit} className={"border-t border-[var(--dark-line)] p-3.5 " + (className ?? "")}>
      {image && (
        <div className="mb-2 flex items-center gap-2 rounded-xl border border-[var(--dark-line)] bg-[var(--dark2)] px-3 py-2">
          <img src={image.preview} alt={image.name} className="h-10 w-10 rounded-lg object-cover" />
          <span className="min-w-0 flex-1 truncate text-xs text-[var(--paper)]/70">{image.name}</span>
          <button
            type="button"
            aria-label="Remove photo"
            onClick={() => setImage(null)}
            className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--paper)]/70 hover:bg-white/10"
          >
            <X size={14} />
          </button>
        </div>
      )}
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={isSearching ? "The agent is responding…" : placeholder}
          aria-label="Message the assistant"
          className="min-w-0 flex-1 rounded-full border border-[var(--dark-line)] bg-[var(--dark2)] px-4 py-3 text-[15px] text-[var(--paper)] outline-none placeholder:text-[#8d929c] focus:border-[var(--accent)]"
        />
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={onPickImage}
          aria-label="Attach a photo"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isSearching}
          aria-label="Attach a photo for image search or product suggestion"
          title="Attach a photo (image search / product suggestion)"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--dark-line)] text-[var(--paper)]/70 hover:bg-white/10 disabled:opacity-40"
        >
          <ImagePlus size={16} />
        </button>
        <button
          type="submit"
          disabled={(!draft.trim() && !image) || isSearching}
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-[var(--accent)] px-4 text-sm font-bold text-[var(--ink)] hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isSearching ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
          <span className="hidden sm:inline">{isSearching ? "Sending" : "Send"}</span>
        </button>
      </div>
    </form>
  );
}

/** Backwards-compatible all-in-one panel. */
export function AgentChatPanel(props: AgentTranscriptProps & { inputPlaceholder?: string }) {
  return (
    <div>
      <AgentTranscript {...props} />
      <AgentComposer onSend={props.onSend} isSearching={props.isSearching} placeholder={props.inputPlaceholder} />
    </div>
  );
}
