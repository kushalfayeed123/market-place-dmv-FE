"use client";

import { Check, Pencil, Sparkles, Tag, Layers, Wallet } from "lucide-react";

/**
 * ProductDraftSuggestion — rendered when the agent's `suggest_product_from_image`
 * tool produces a vision-based product draft.  The merchant must approve or
 * edit before anything is created (nothing is auto-created).
 *
 * Props shape mirrors the agent's ProductDraftSuggestion directive:
 *   { status, suggestion: { title, description, category_name,
 *     fulfillment_type, suggested_price_minor, currency, confidence,
 *     reasoning }, image_caption? }
 */

export interface ProductDraftSuggestionProps {
  title?: string;
  description?: string;
  category_name?: string;
  fulfillment_type?: string;
  suggested_price_minor?: number;
  currency?: string;
  confidence?: number;
  reasoning?: string;
  image_caption?: string;
  onApprove?: () => void;
  onEdit?: (field: string, value: string) => void;
  disabled?: boolean;
}

function formatPrice(minor: number, currency: string): string {
  const amount = (minor || 0) / 100;
  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: currency || "NGN",
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount);
  } catch {
    return `${currency || "NGN"} ${amount.toLocaleString()}`;
  }
}

export function ProductDraftSuggestion({
  title,
  description,
  category_name,
  fulfillment_type,
  suggested_price_minor,
  currency,
  confidence,
  reasoning,
  image_caption,
  onApprove,
  onEdit,
  disabled,
}: ProductDraftSuggestionProps) {
  const confPct =
    typeof confidence === "number"
      ? `${Math.round(Math.max(0, Math.min(1, confidence)) * 100)}%`
      : "?";

  return (
    <div className="rounded-[var(--radius-card)] border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 font-[var(--font-serif)] text-lg font-semibold text-[var(--ink)]">
          <Sparkles size={16} className="text-[var(--accent)]" />
          Suggested product
        </h3>
        <span
          className={
            "rounded-full px-2.5 py-1 text-xs font-bold " +
            (typeof confidence === "number" && confidence >= 0.7
              ? "bg-[var(--ok)]/20 text-[#0b7a4b]"
              : typeof confidence === "number" && confidence >= 0.4
                ? "bg-[var(--accent)]/15 text-[var(--accent-hover)]"
                : "bg-[var(--accent)]/15 text-[var(--accent-hover)]")
          }
          title="How confident the vision model is about this guess"
        >
          {confPct} confident
        </span>
      </div>

      {image_caption && (
        <p className="rounded-[10px] bg-[var(--ph)] px-3 py-2 text-xs italic text-[var(--ink-muted)]">
          Photo: {image_caption}
        </p>
      )}

      <dl className="space-y-2.5 text-sm">
        <div className="flex items-start gap-3">
          <Tag size={14} className="mt-0.5 shrink-0 text-[var(--ink-muted)]" />
          <div className="min-w-0 flex-1">
            <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">Title</dt>
            <dd className="font-semibold text-[var(--ink)]">{title || "—"}</dd>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <Layers size={14} className="mt-0.5 shrink-0 text-[var(--ink-muted)]" />
          <div className="min-w-0 flex-1">
            <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">Category · Type</dt>
            <dd className="text-[var(--ink)]">
              {[category_name, fulfillment_type].filter(Boolean).join(" · ") || "—"}
            </dd>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <Wallet size={14} className="mt-0.5 shrink-0 text-[var(--ink-muted)]" />
          <div className="min-w-0 flex-1">
            <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">Suggested price</dt>
            <dd className="text-base font-bold text-[var(--ink)]">
              {formatPrice(suggested_price_minor ?? 0, currency ?? "NGN")}
            </dd>
          </div>
        </div>
      </dl>

      {description && (
        <p className="rounded-[10px] bg-[var(--ph)] px-3 py-2.5 text-sm leading-relaxed text-[var(--ink-muted)]">
          {description}
        </p>
      )}
      {reasoning && (
        <p className="text-xs italic text-[var(--ink-muted)]">“{reasoning}”</p>
      )}

      <div className="flex flex-wrap gap-2 border-t border-[var(--line)] pt-4">
        <button
          type="button"
          disabled={disabled}
          onClick={onApprove}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] px-4 py-2 text-sm font-semibold text-[var(--paper)] hover:bg-[#2c2f38] disabled:opacity-50"
        >
          <Check size={15} /> Approve &amp; create
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            const field = window.prompt(
              "Edit a field — enter as `field value`, e.g. `title Leather Wallet` or `price 5000`",
            );
            if (!field) return;
            const sp = field.indexOf(" ");
            if (sp > 0) onEdit?.(field.slice(0, sp).toLowerCase(), field.slice(sp + 1).trim());
          }}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] px-4 py-2 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--ph)] disabled:opacity-50"
        >
          <Pencil size={15} /> Edit
        </button>
      </div>
      <p className="text-xs text-[var(--ink-muted)]">
        Nothing is created until you approve. You can edit any field first.
      </p>
    </div>
  );
}
