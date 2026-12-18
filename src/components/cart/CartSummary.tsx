"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, CreditCard, Minus, Plus, Trash2, Undo2 } from "lucide-react";
import { formatMoney } from "../catalog/format";

export interface CartItem {
  variant_id: string;
  product_id: string;
  product_name: string;
  variant_name: string;
  sku: string;
  quantity: number;
  unit_price: { amount: number; currency: string };
  line_total: { amount: number; currency: string };
  /** Available stock; null/undefined when stock is not tracked (digital/service/unlimited). */
  quantity_available?: number | null;
  /** Optional per-line cap the backend can send; 1 for digital products and services (one copy only). */
  max_quantity?: number | null;
}

/** One line the shopper changed. quantity 0 means remove. Quantities are absolute, not deltas. */
export interface CartChange {
  variant_id: string;
  product_id: string;
  product_name: string;
  quantity: number;
}

export interface CartSummaryProps {
  items: CartItem[];
  subtotal: { amount: number; currency: string };
  item_count: number;
  currency: string;
  is_empty: boolean;
  warnings?: string[];
  /** Set by the app on the turn that added a product, so that line is highlighted. */
  highlight_product_id?: string;
  /** Older carts in the transcript are read-only; only the latest one is editable. */
  readOnly?: boolean;
  onCheckout?: () => void;
  onUpdateItems?: (changes: CartChange[]) => void;
  /** Bag drawer (dialog) presentation: close button + empty-bag action. */
  onClose?: () => void;
  onEmptyCart?: () => void;
  /** product_id -> image URL, used for the bag row thumbnails when available. */
  images?: Record<string, string>;
}

const HARD_MAX = 99;
const showVariant = (name: string) => !!name && !/^(default|default variant|standard)$/i.test(name.trim());

export function CartSummary({
  items,
  subtotal,
  item_count,
  warnings = [],
  is_empty,
  highlight_product_id,
  readOnly,
  onCheckout,
  onUpdateItems,
  onClose,
  onEmptyCart,
  images,
}: CartSummaryProps) {
  // Drafts only hold lines the shopper changed; they reset whenever the server cart changes.
  const serverKey = items.map((i) => `${i.variant_id}:${i.quantity}`).join("|");
  const [drafts, setDrafts] = useState<Record<string, number>>({});
  useEffect(() => setDrafts({}), [serverKey]);

  const currency = subtotal.currency;
  const empty = is_empty || items.length === 0;

  const qtyOf = (i: CartItem) => drafts[i.variant_id] ?? i.quantity;
  const setQty = (i: CartItem, q: number) =>
    setDrafts((prev) => {
      const next = { ...prev };
      if (q === i.quantity) delete next[i.variant_id];
      else next[i.variant_id] = q;
      return next;
    });

  const changes: CartChange[] = items
    .filter((i) => qtyOf(i) !== i.quantity)
    .map((i) => ({ variant_id: i.variant_id, product_id: i.product_id, product_name: i.product_name, quantity: qtyOf(i) }));
  const dirty = changes.length > 0;
  const draftSubtotal = items.reduce((s, i) => s + i.unit_price.amount * qtyOf(i), 0);
  const added = highlight_product_id ? items.find((i) => i.product_id === highlight_product_id) : undefined;
  const stepBtn =
    "flex h-9 w-9 items-center justify-center rounded-[10px] border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] hover:border-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <div className="overflow-hidden rounded-[var(--radius-panel)] bg-[var(--card)] text-[var(--ink)]">
      <div className="flex items-center justify-between border-b border-[var(--line)] px-6 py-5">
        <h3 className="flex items-center gap-2.5 font-[var(--font-serif)] text-[28px] font-semibold text-[var(--ink)]">
          {readOnly ? "Earlier cart" : "Your bag"}
          <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 font-[var(--font-sans)] text-[11px] font-bold text-[var(--ink)]">{item_count}</span>
        </h3>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bag"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--card)] text-lg leading-none text-[var(--ink)] hover:border-[var(--ink)]"
          >
            ×
          </button>
        )}
      </div>

      {added && !readOnly && (
        <div className="mx-5 mt-4 flex items-start gap-2.5 rounded-xl bg-[var(--color-success-bg)] px-4 py-3 text-sm text-[var(--color-success-fg)]">
          <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
          <p>
            <span className="font-medium">{added.product_name}</span> was added.
            {(added.max_quantity ?? 1) > 1 ? " Need more? Change the quantity below." : ""}
          </p>
        </div>
      )}

      {empty ? (
        <p className="px-6 py-6 text-center text-sm text-[var(--ink-muted)]">Empty bag</p>
      ) : (
      <ul className="divide-y divide-[var(--line)]">
        {items.map((item) => {
          const q = qtyOf(item);
          const removing = q === 0;
          // Stock count only applies to tracked items; digital/service lines are capped at 1.
          const stockCap = item.quantity_available != null ? item.quantity_available : HARD_MAX;
          const max = Math.max(1, Math.min(item.max_quantity ?? stockCap, HARD_MAX));
          const singleUnit = max <= 1;
          const isNew = !readOnly && item.product_id === highlight_product_id;
          return (
            <li key={item.variant_id} className={"flex flex-wrap items-center gap-3 px-6 py-3.5 " + (isNew ? "bg-[var(--ph)]" : "")}>
              {images?.[item.product_id] && (
                <img src={images[item.product_id]} alt="" className="h-14 w-14 shrink-0 rounded-[10px] bg-[var(--ph)] object-cover" />
              )}
              <div className={"min-w-0 flex-1 basis-48 " + (removing ? "opacity-50" : "")}>
                <p className={"truncate text-[15px] font-semibold " + (removing ? "line-through" : "")}>{item.product_name}</p>
                {showVariant(item.variant_name) && <p className="mt-0.5 text-[13px] text-[var(--ink-muted)]">{item.variant_name}</p>}
                <p className="mt-0.5 text-[13px] text-[var(--ink-muted)]">{formatMoney(item.unit_price.amount, item.unit_price.currency)} each</p>
              </div>

              {readOnly ? (
                <span className="text-sm text-[var(--ink-muted)]">Qty {item.quantity}</span>
              ) : removing ? (
                <button type="button" onClick={() => setQty(item, item.quantity)} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-[var(--ink)] underline">
                  <Undo2 size={14} /> Undo remove
                </button>
              ) : singleUnit ? (
                <div className="flex items-center gap-2">
                  <span className="text-sm text-[var(--ink-muted)]">Qty {q}</span>
                  <button type="button" onClick={() => setQty(item, 0)} aria-label={`Remove ${item.product_name}`} className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--ink-muted)] hover:text-[var(--color-danger)]">
                    <Trash2 size={16} />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2" role="group" aria-label={`Quantity for ${item.product_name}`}>
                  <button type="button" className={stepBtn} disabled={q <= 1} onClick={() => setQty(item, q - 1)} aria-label={`Decrease quantity of ${item.product_name}`}>
                    <Minus size={15} />
                  </button>
                  <span className="w-8 text-center text-sm font-semibold" aria-live="polite">{q}</span>
                  <button type="button" className={stepBtn} disabled={q >= max} onClick={() => setQty(item, q + 1)} aria-label={`Increase quantity of ${item.product_name}`}>
                    <Plus size={15} />
                  </button>
                  <button type="button" onClick={() => setQty(item, 0)} aria-label={`Remove ${item.product_name}`} className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--ink-muted)] hover:text-[var(--color-danger)]">
                    <Trash2 size={16} />
                  </button>
                </div>
              )}

              <span className={"w-24 text-right text-sm font-bold " + (removing ? "opacity-40" : "")}>
                {formatMoney(item.unit_price.amount * q, item.line_total.currency)}
              </span>
            </li>
          );
        })}
      </ul>
      )}

      {warnings.length > 0 && (
        <div className="mx-5 my-3 rounded-lg bg-[var(--color-warning-bg)] p-3">
          {warnings.map((w) => (
            <p key={w} className="text-sm text-[var(--color-warning-fg)]">{w}</p>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-2.5 border-t border-[var(--line)] px-6 py-4">
        <div className="flex items-center justify-between text-base">
          <span className="text-[var(--ink-muted)]">{dirty ? "New total" : "Total"}</span>
          <strong className="text-xl font-bold text-[var(--ink)]">{formatMoney(dirty ? draftSubtotal : subtotal.amount, currency)}</strong>
        </div>

        {!readOnly &&
          (dirty ? (
            <div className="flex gap-2">
              <button type="button" onClick={() => setDrafts({})} className="h-11 rounded-full border border-[var(--line)] bg-[var(--card)] px-4 text-sm font-medium text-[var(--ink)] hover:border-[var(--ink)]">
                Reset
              </button>
              <button type="button" onClick={() => onUpdateItems?.(changes)} className="h-11 flex-1 rounded-full bg-[var(--ink)] px-4 text-sm font-semibold text-[var(--paper)] hover:bg-[#2c2f38]">
                Update cart ({changes.length} {changes.length === 1 ? "change" : "changes"})
              </button>
            </div>
          ) : (
            <button type="button" onClick={onCheckout} disabled={empty} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--ink)] font-semibold text-[var(--paper)] hover:bg-[#2c2f38] disabled:cursor-default disabled:opacity-40">
              <CreditCard size={16} /> Checkout
            </button>
          ))}
        {onEmptyCart && !readOnly && !empty && (
          <button type="button" onClick={onEmptyCart} className="w-full rounded-full border border-[var(--line)] py-2.5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--ink)]">
            Empty bag
          </button>
        )}
      </div>
    </div>
  );
}
