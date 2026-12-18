import { useState } from "react";
import {
  ShoppingCart, Star, ArrowLeft, Package, CheckCircle, AlertCircle, Truck,
  Minus, Plus, Sparkles, Loader2, Check,
} from "lucide-react";
import { ProductCard, productImages, type Product } from "./ProductCard";
import { formatMoney, cleanLabel } from "./format";
import type { ProductDetailExtras } from "./directives";

export function ProductDetail({
  product,
  related,
  cartState,
  onBack,
  onAddToCart,
  onView,
  onSuggest,
}: {
  product: Product & ProductDetailExtras;
  related?: Product[];
  cartState?: "adding" | "added";
  onBack?: () => void;
  onAddToCart?: (p: Product, quantity: number) => void;
  onView?: (p: Product) => void;
  onSuggest?: (text: string) => void;
}) {
  const images = productImages(product);
  const [active, setActive] = useState(0);
  const [qty, setQty] = useState(1);
  const [expanded, setExpanded] = useState(false);

  // Stock count is only meaningful for tracked variants; digital products and
  // services (untracked/unlimited) report null and never show as sold out.
  const stock = product.quantity_available == null ? undefined : product.quantity_available;
  const tracked = (product.inventory_policy ?? "tracked") === "tracked";
  const outOfStock = tracked && stock === 0;
  // Digital products and services are single-unit: only one copy per order.
  const types = product.product_types ?? (product.fulfillment_type ? [product.fulfillment_type] : []);
  const singleUnit = types.includes("digital") || types.includes("service");
  const maxQty = singleUnit ? 1 : tracked && stock !== undefined ? Math.max(stock, 1) : 99;
  const merchant = cleanLabel(product.merchant_name);
  const total = product.price.amount * qty;
  const longDesc = (product.description?.length ?? 0) > 280;
  const quickAsks =
    product.suggestions?.length
      ? product.suggestions
      : [
          `Compare ${product.name} with similar products`,
          `Show similar products cheaper than ${formatMoney(product.price.amount, product.price.currency)}`,
        ];

  return (
    <div className="overflow-hidden rounded-[var(--radius-panel)] bg-[var(--card)] text-[var(--ink)] space-y-8">
      <div className="border-b border-[var(--line)]">
        <div className="grid grid-cols-1 md:grid-cols-2">
          <div className="relative aspect-square overflow-hidden bg-[var(--ph)] md:aspect-auto md:min-h-[420px]">
            {images[active] ? (
              <img src={images[active]} alt={product.name} className="absolute inset-0 h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                <Package size={64} className="text-[#c9c2b5]" />
              </div>
            )}
            {images.length > 1 && (
              <div className="absolute bottom-3 left-3 flex gap-2">
                {images.map((src, i) => (
                  <button
                    key={src + i}
                    type="button"
                    onClick={() => setActive(i)}
                    aria-label={`Show image ${i + 1} of ${images.length}`}
                    aria-current={i === active}
                    className={
                      "h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 border-white/70 bg-white/60 backdrop-blur " +
                      (i === active ? "!border-[var(--accent)]" : "opacity-70 hover:opacity-100")
                    }
                  >
                    <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3 p-6 md:p-8">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex h-9 items-center gap-1.5 self-start rounded-full px-3 text-sm text-[var(--ink-muted)] hover:bg-[var(--ph)] hover:text-[var(--ink)]"
              >
                <ArrowLeft size={15} /> Back to results
              </button>
            )}

            <div>
              {product.category_name && (
                <span className="mb-1 inline-block text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                  {product.category_name}
                </span>
              )}
              <h2 className="font-[var(--font-serif)] text-[32px] font-semibold leading-[1.1] tracking-[-0.01em] text-[var(--ink)]">
                {product.name}
              </h2>
              {merchant && <p className="mt-1 text-sm text-[var(--ink-muted)]">Sold by {merchant}</p>}
            </div>

            {product.rating !== undefined && (
              <div className="flex items-center gap-2 text-sm">
                <div className="flex gap-0.5" aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <Star
                      key={i}
                      size={15}
                      className={i <= Math.round(product.rating!) ? "fill-[var(--accent)] text-[var(--accent)]" : "fill-[#e5e0d5] text-[#e5e0d5]"}
                    />
                  ))}
                </div>
                <span className="font-semibold text-[var(--ink)]">{product.rating}</span>
                {product.reviews !== undefined && (
                  <span className="text-[var(--ink-muted)]">({product.reviews.toLocaleString()} reviews)</span>
                )}
              </div>
            )}

            <div className="text-[26px] font-bold text-[var(--ink)]">
              {formatMoney(product.price.amount, product.price.currency)}
            </div>

            {product.agent_note && (
              <div className="flex gap-3 rounded-xl border border-[var(--line)] bg-[var(--ph)] p-3.5 text-sm leading-relaxed text-[var(--ink)]">
                <Sparkles size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                <p>{product.agent_note}</p>
              </div>
            )}

            {product.description && (
              <div>
                <p className={"text-sm leading-relaxed text-[var(--ink-muted)] " + (longDesc && !expanded ? "line-clamp-4" : "")}>
                  {product.description}
                </p>
                {longDesc && (
                  <button
                    type="button"
                    onClick={() => setExpanded((v) => !v)}
                    className="mt-1 text-sm font-medium text-[var(--ink)] underline"
                  >
                    {expanded ? "Show less" : "Read more"}
                  </button>
                )}
              </div>
            )}

            {product.specs && product.specs.length > 0 && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                {product.specs.map((s) => (
                  <div key={s.label} className="contents">
                    <dt className="text-[var(--ink-muted)]">{s.label}</dt>
                    <dd>{s.value}</dd>
                  </div>
                ))}
              </dl>
            )}

            <div className="flex flex-col gap-2 text-sm">
              {tracked && stock !== undefined && (
                <div className="flex items-center gap-2">
                  {outOfStock ? (
                    <><AlertCircle size={15} className="text-[var(--color-danger)]" /><span>Sold out</span></>
                  ) : (
                    <>
                      <CheckCircle size={15} className="text-[var(--color-success)]" />
                      <span>{stock <= 10 ? `Only ${stock} left` : "In stock"}</span>
                    </>
                  )}
                </div>
              )}
              {product.shipping_note && (
                <div className="flex items-center gap-2 text-[var(--ink-muted)]">
                  <Truck size={15} className="text-[var(--accent)]" />
                  <span>{product.shipping_note}</span>
                </div>
              )}
            </div>

            <div className="mt-auto flex flex-wrap items-center gap-3 pt-4">
              {singleUnit ? (
                <span className="inline-flex h-12 items-center rounded-[10px] border border-[var(--line)] px-4 text-sm font-semibold" aria-label="Quantity: 1">
                  Qty 1
                </span>
              ) : (
                <div className="inline-flex h-12 items-center rounded-[10px] border border-[var(--line)]" role="group" aria-label="Quantity">
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    disabled={qty <= 1 || outOfStock}
                    aria-label="Decrease quantity"
                    className="flex h-12 w-11 items-center justify-center disabled:opacity-40"
                  >
                    <Minus size={16} />
                  </button>
                  <span className="w-8 text-center text-sm font-semibold" aria-live="polite">{qty}</span>
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
                    disabled={qty >= maxQty || outOfStock}
                    aria-label="Increase quantity"
                    className="flex h-12 w-11 items-center justify-center disabled:opacity-40"
                  >
                    <Plus size={16} />
                  </button>
                </div>
              )}
              <button
                type="button"
                disabled={outOfStock || cartState === "adding"}
                onClick={() => onAddToCart?.(product, qty)}
                className={
                  "inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-[10px] px-6 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 " +
                  (cartState === "added"
                    ? "bg-[var(--color-success-fg)] text-white"
                    : "bg-[var(--ink)] text-[var(--paper)] hover:bg-[#2c2f38]")
                }
              >
                {outOfStock ? (
                  "Sold out"
                ) : cartState === "adding" ? (
                  <><Loader2 size={16} className="animate-spin" /> Adding to bag</>
                ) : cartState === "added" ? (
                  <><Check size={16} /> Added to bag</>
                ) : (
                  <><ShoppingCart size={16} /> Add to bag · {formatMoney(total, product.price.currency)}</>
                )}
              </button>
            </div>

            {onSuggest && (
              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-4">
                <span className="flex items-center gap-1.5 text-sm text-[var(--ink-muted)]">
                  <Sparkles size={14} className="text-[var(--accent)]" /> Ask the agent
                </span>
                {quickAsks.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onSuggest(s)}
                    className="h-9 rounded-full border border-[var(--line)] bg-[var(--card)] px-3.5 text-sm text-[var(--ink)] hover:border-[var(--ink)]"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {related && related.length > 0 && (
        <section aria-label="Related products" className="space-y-3 px-6 pb-6 md:px-8 md:pb-8">
          <h3 className="font-[var(--font-serif)] text-xl font-semibold text-[var(--ink)]">You might also like</h3>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {related.slice(0, 4).map((p) => (
              <ProductCard key={p.id} product={p} onView={onView} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
