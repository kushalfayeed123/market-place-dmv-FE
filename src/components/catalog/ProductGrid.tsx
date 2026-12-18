import { useEffect, useMemo, useState } from "react";
import { Package, Sparkles } from "lucide-react";
import { ProductCard, type Product } from "./ProductCard";
import { filterCatalogProducts } from "./catalogProductUtils";
import type { CartState, SortKey } from "./directives";

export interface ProductGridProps {
  products: Product[];
  query?: string;
  summary?: string;
  sort?: SortKey;
  category?: string;
  suggestions?: string[];
  highlights?: Record<string, string>;
  cartState?: CartState;
  onAddToCart?: (p: Product) => void;
  onView?: (p: Product) => void;
  /** Send a follow-up prompt to the agent. When omitted, no agent chips render. */
  onSuggest?: (text: string) => void;
  /** Big shelf title ("The shelves") for the main browse section. */
  title?: string;
  /** Live filter text from the hero search box ("typing filters the shelves"). */
  filterText?: string;
  /** Called when the shopper picks a category chip or clears filters. */
  onCategoryChange?: (category: string | null) => void;
  onSortChange?: (sort: SortKey) => void;
  /** Clears the external filter text (hero search) too. */
  onClearFilters?: () => void;
}

const SORTS: { key: SortKey; label: string }[] = [
  { key: "relevance", label: "Featured" },
  { key: "price_asc", label: "Price: low to high" },
  { key: "price_desc", label: "Price: high to low" },
  { key: "rating", label: "Top rated" },
];

const DEFAULT_REFINE = ["Show cheaper options", "Only top rated", "Show something similar"];
const EMPTY_SUGGESTIONS = ["Show me what's popular", "What categories do you have?"];

const GRID = "grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-5";

export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className={GRID} aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--line)] bg-[var(--card)]">
          <div className="aspect-square animate-pulse bg-[var(--ph)]" />
          <div className="space-y-2 p-4">
            <div className="h-3 w-1/3 animate-pulse rounded bg-[var(--ph)]" />
            <div className="h-4 w-4/5 animate-pulse rounded bg-[var(--ph)]" />
            <div className="h-9 animate-pulse rounded-[10px] bg-[var(--ph)]" />
          </div>
        </div>
      ))}
    </div>
  );
}

function Chip({ children, onClick, active }: { children: React.ReactNode; onClick: () => void; active?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={
        "shrink-0 rounded-full border px-3.5 py-2 text-sm font-medium transition-colors " +
        (active
          ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--paper)]"
          : "border-[var(--line)] bg-[var(--card)] text-[var(--ink)] hover:border-[var(--ink)]")
      }
    >
      {children}
    </button>
  );
}

export function ProductGrid({
  products,
  query,
  summary,
  sort: initialSort,
  category: initialCategory,
  suggestions,
  highlights,
  cartState,
  onAddToCart,
  onView,
  onSuggest,
  title,
  filterText,
  onCategoryChange,
  onSortChange,
  onClearFilters,
}: ProductGridProps) {
  const [sort, setSort] = useState<SortKey>(initialSort ?? "relevance");
  const [category, setCategory] = useState<string | null>(initialCategory ?? null);

  // Stay in sync when the parent controls sort/category (e.g. header nav links).
  useEffect(() => { setSort(initialSort ?? "relevance"); }, [initialSort]);
  useEffect(() => { setCategory(initialCategory ?? null); }, [initialCategory]);

  const handleSort = (next: SortKey) => {
    setSort(next);
    onSortChange?.(next);
  };
  const handleCategory = (next: string | null) => {
    setCategory(next);
    onCategoryChange?.(next);
  };

  const textFiltered = useMemo(
    () => filterCatalogProducts(products, filterText ?? query ?? ""),
    [products, filterText, query],
  );

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of textFiltered) {
      if (p.category_name) counts.set(p.category_name, (counts.get(p.category_name) ?? 0) + 1);
    }
    return [...counts.entries()];
  }, [textFiltered]);

  const visible = useMemo(() => {
    const list = category ? textFiltered.filter((p) => p.category_name === category) : [...textFiltered];
    if (sort === "price_asc") list.sort((a, b) => a.price.amount - b.price.amount);
    else if (sort === "price_desc") list.sort((a, b) => b.price.amount - a.price.amount);
    else if (sort === "rating") list.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    return list;
  }, [textFiltered, sort, category]);

  if (!products.length) {
    const chips = suggestions?.length ? suggestions : EMPTY_SUGGESTIONS;
    return (
      <div className="rounded-[var(--radius-card)] border border-dashed border-[#c9c2b5] bg-[var(--card)] px-6 py-10 text-center">
        <Package size={36} className="mx-auto mb-3 text-[#c9c2b5]" />
        <p className="text-lg font-semibold text-[var(--ink)]">
          {query || filterText ? `Nothing found for “${filterText ?? query}”` : "No products found"}
        </p>
        <p className="mt-1.5 text-sm text-[var(--ink-muted)]">
          Try fewer words or a broader category{onSuggest ? ", or ask the agent for ideas." : "."}
        </p>
        {onSuggest && (
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {chips.map((s) => (
              <Chip key={s} onClick={() => onSuggest(s)}>{s}</Chip>
            ))}
          </div>
        )}
      </div>
    );
  }

  const showToolbar = products.length > 1;
  const refine = onSuggest ? (suggestions?.length ? suggestions : query ? DEFAULT_REFINE : []) : [];
  const filtersActive = !!(filterText?.trim() || category);

  return (
    <section className="space-y-4" aria-label={query ? `Results for ${query}` : title ?? "Products"}>
      {summary && (
        <div className="flex gap-3 rounded-2xl border border-[var(--line)] bg-[var(--ph)] p-4 text-sm leading-relaxed text-[var(--ink)]">
          <Sparkles size={18} className="mt-0.5 shrink-0 text-[var(--accent)]" />
          <p>{summary}</p>
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {title && (
            <h2 className="font-[var(--font-serif)] text-4xl font-semibold leading-[1.1] tracking-[-0.02em] text-[var(--ink)]">
              {title}
            </h2>
          )}
          <p className="mt-1 text-[15px] text-[var(--ink-muted)]" aria-live="polite">
            <span className="font-semibold text-[var(--ink)]">{visible.length}</span>{" "}
            {visible.length === 1 ? "product" : "products"}
            {query && <> for <span className="font-semibold text-[var(--ink)]">“{query}”</span></>}
          </p>
        </div>
        {showToolbar && (
          <label className="flex items-center gap-2.5 text-sm text-[var(--ink-muted)]">
            Sort by
            <select
              value={sort}
              onChange={(e) => handleSort(e.target.value as SortKey)}
              aria-label="Sort products"
              className="rounded-full border border-[var(--line)] bg-[var(--card)] py-2 pl-3.5 pr-8 text-sm text-[var(--ink)]"
            >
              {SORTS.map((s) => (
                <option key={s.key} value={s.key}>{s.label}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      {categories.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Categories">
          <Chip active={category === null} onClick={() => handleCategory(null)}>All</Chip>
          {categories.map(([name, n]) => (
            <Chip key={name} active={category === name} onClick={() => handleCategory(category === name ? null : name)}>
              {name} ({n})
            </Chip>
          ))}
        </div>
      )}

      {filtersActive && (
        <div className="flex flex-wrap items-center gap-3 rounded-[10px] border border-[var(--line)] border-l-4 border-l-[var(--accent)] bg-[var(--card)] px-3.5 py-2.5 text-sm text-[var(--ink)]">
          <span>
            {filterText?.trim() && <>Filtered by <span className="font-semibold">“{filterText.trim()}”</span></>}
            {filterText?.trim() && category && " · "}
            {category && <>Category <span className="font-semibold">{category}</span></>}
          </span>
          <button
            type="button"
            onClick={() => {
              handleCategory(null);
              onClearFilters?.();
            }}
            className="ml-auto font-semibold text-[var(--ink)] underline"
          >
            Clear filters
          </button>
        </div>
      )}

      <div className={GRID}>
        {visible.map((p) => (
          <ProductCard
            key={p.id}
            product={p}
            badge={highlights?.[p.id]}
            cartState={cartState?.[p.id]}
            onAddToCart={onAddToCart}
            onView={onView}
          />
        ))}
      </div>

      {refine.length > 0 && onSuggest && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="flex items-center gap-1.5 text-sm text-[var(--ink-muted)]">
            <Sparkles size={14} className="text-[var(--accent)]" /> Refine with the agent
          </span>
          {refine.map((s) => (
            <Chip key={s} onClick={() => onSuggest(s)}>{s}</Chip>
          ))}
        </div>
      )}
    </section>
  );
}
