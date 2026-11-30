"use client";

import { ExternalLink, Store, AlertTriangle } from "lucide-react";
import type { ExternalStoreResultsDirectiveProps } from "./directives";

const DEFAULT_DISCLOSURE =
  "These sellers are outside Markto — Markto's payment protection does not apply. Check price and availability on the seller's site.";

/**
 * M3b — ExternalStoreResults directive (channel parity with WhatsApp).
 * Renders up to 3 external store results with tracked links and the
 * mandatory outside-Markto disclosure. Unknown/missing data degrades to
 * plain text; the component never shows raw component names.
 */
export function ExternalStoreResults({
  results,
  disclosure,
}: ExternalStoreResultsDirectiveProps) {
  if (!Array.isArray(results) || results.length === 0) {
    return (
      <div className="rounded-2xl border border-[var(--color-border)] bg-white p-5 text-sm text-[var(--color-muted)]">
        No external stores found for that search.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--color-border)] bg-white shadow-[var(--shadow)]">
      <div className="border-b border-[var(--color-border)] px-5 py-4">
        <h3 className="flex items-center gap-2 font-semibold text-[var(--color-foreground)]">
          <Store size={16} className="text-[var(--color-primary)]" />
          Other stores selling this
        </h3>
      </div>

      <ul className="divide-y divide-[var(--color-border)]">
        {results.slice(0, 3).map((r, i) => (
          <li key={`${r.store_domain ?? "d"}-${i}`} className="px-5 py-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-[var(--color-foreground)]">
                  {r.product_title}
                </p>
                <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                  {r.store_name}
                  {r.store_domain ? ` · ${r.store_domain}` : ""}
                </p>
                {r.price_text && (
                  <p className="mt-1 font-[var(--font-mono)] text-xs font-semibold text-[var(--color-foreground)]">
                    {r.price_text}
                  </p>
                )}
                {r.snippet && (
                  <p className="mt-1 line-clamp-2 text-xs text-[var(--color-muted)]">{r.snippet}</p>
                )}
              </div>
              {r.target_url && (
                <a
                  href={r.target_url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="flex shrink-0 items-center gap-1 rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--color-primary-soft)]"
                >
                  <ExternalLink size={13} /> Visit
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>

      <div className="flex items-start gap-2 border-t border-[var(--color-border)] bg-[var(--color-warning-bg)] px-5 py-3">
        <AlertTriangle size={15} className="mt-0.5 shrink-0 text-[var(--color-warning-fg)]" />
        <p className="text-xs text-[var(--color-warning-fg)]">{disclosure ?? DEFAULT_DISCLOSURE}</p>
      </div>
    </div>
  );
}
