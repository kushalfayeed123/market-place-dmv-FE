import { useState } from "react";
import { ShoppingCart, Star, Package, Check, Loader2, Sparkles } from "lucide-react";
import { formatMoney, cleanLabel } from "./format";

export interface Product {
  id: string;
  name: string;
  merchant_id: string;
  merchant_name: string;
  category_name?: string;
  price: { amount: number; currency: string };
  image_url?: string;
  urls?: string[]; // product image URLs (primary first, then the gallery)
  quantity_available?: number;
  inventory_policy?: string;
  fulfillment_type?: string;
  rating?: number;
  reviews?: number;
  status: string;
  product_types?: ("physical" | "digital" | "service")[];
}

/** Ordered image list: prefer `urls`, fall back to legacy `image_url`. */
export function productImages(p: Product): string[] {
  if (p.urls && p.urls.length) return p.urls;
  return p.image_url ? [p.image_url] : [];
}

export function ProductCard({
  product,
  badge,
  cartState,
  onAddToCart,
  onView,
}: {
  product: Product;
  /** Agent highlight, e.g. "Best match". */
  badge?: string;
  cartState?: "adding" | "added";
  onAddToCart?: (p: Product) => void;
  onView?: (p: Product) => void;
}) {
  const [broken, setBroken] = useState(false);
  const images = productImages(product);
  // Only tracked stock can run out; untracked/unlimited (digital, services) never show sold out.
  const stock = product.quantity_available == null ? undefined : product.quantity_available;
  const tracked = (product.inventory_policy ?? "tracked") === "tracked";
  const outOfStock = tracked && stock === 0;
  const lowStock = stock !== undefined && stock > 0 && stock <= 10;
  const meta = cleanLabel(product.merchant_name);

  return (
    <article className="group relative flex h-full cursor-pointer flex-col overflow-hidden rounded-[var(--radius-card)] border border-[var(--line)] bg-[var(--card)] transition-colors hover:border-[#b9b3a7]">
      <button
        type="button"
        onClick={() => onView?.(product)}
        aria-label={`View ${product.name}`}
        className="relative block aspect-square w-full overflow-hidden bg-[var(--ph)] outline-none after:absolute after:inset-0"
      >
        {images[0] && !broken ? (
          <>
            <img
              src={images[0]}
              alt=""
              loading="lazy"
              onError={() => setBroken(true)}
              className="absolute inset-0 h-full w-full object-cover"
            />
            {images[1] && (
              <img
                src={images[1]}
                alt=""
                loading="lazy"
                className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-300 group-hover:opacity-100"
              />
            )}
          </>
        ) : (
          <span className="flex h-full w-full items-center justify-center">
            <Package size={40} className="text-[#c9c2b5]" />
          </span>
        )}
        {badge && (
          <span className="absolute left-2 top-2 z-10 inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-2 py-1 text-xs font-semibold text-[var(--ink)]">
            <Sparkles size={12} /> {badge}
          </span>
        )}
        {outOfStock && (
          <span className="absolute inset-0 z-10 flex items-center justify-center bg-white/75 text-sm font-semibold text-slate-600">
            Sold out
          </span>
        )}
      </button>

      <div className="flex flex-1 flex-col gap-1 p-4 pb-4">
        {product.category_name && (
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
            {product.category_name}
          </p>
        )}
        <h3 className="line-clamp-2 text-[17px] font-semibold leading-snug text-[var(--ink)]" title={product.name}>
          {product.name}
        </h3>
        {meta && (
          <p className="truncate text-[13px] text-[var(--ink-muted)]" title={meta}>
            {meta}
          </p>
        )}

        <div className="mt-auto flex items-baseline justify-between gap-2 pt-2.5">
          <span className="text-[17px] font-bold text-[var(--ink)]">
            {formatMoney(product.price.amount, product.price.currency)}
          </span>
          {product.rating !== undefined && (
            <span className="flex items-center gap-1 text-[13px] font-medium text-[var(--ink-muted)]">
              <Star size={12} className="fill-[var(--accent)] text-[var(--accent)]" />
              {product.rating}
              {product.reviews !== undefined && <span>({product.reviews.toLocaleString()})</span>}
            </span>
          )}
        </div>

        {lowStock && (
          <p className="pt-1 text-xs font-medium text-[var(--accent)]">
            Only {product.quantity_available} left
          </p>
        )}

        <button
          type="button"
          disabled={outOfStock || cartState === "adding"}
          onClick={(e) => {
            e.stopPropagation();
            onAddToCart?.(product);
          }}
          aria-live="polite"
          className={
            "relative z-10 mt-3 w-full rounded-[10px] py-[11px] text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 " +
            (cartState === "added"
              ? "bg-[var(--color-success-fg)] text-white"
              : "bg-[var(--ink)] text-[var(--paper)] hover:bg-[#2c2f38]")
          }
        >
          {cartState === "adding" ? (
            <span className="inline-flex items-center gap-1.5"><Loader2 size={14} className="animate-spin" /> Adding</span>
          ) : cartState === "added" ? (
            <span className="inline-flex items-center gap-1.5"><Check size={14} /> Added</span>
          ) : outOfStock ? (
            "Sold out"
          ) : (
            <span className="inline-flex items-center gap-1.5"><ShoppingCart size={14} /> Add to bag</span>
          )}
        </button>
      </div>
    </article>
  );
}
