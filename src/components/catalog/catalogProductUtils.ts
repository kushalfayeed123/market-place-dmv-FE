import type { Product } from "./ProductCard";
import type { Product as BackendProduct } from "@/lib/api/client";
import { cleanLabel } from "./format";

export type CatalogProduct = Product & {
  description?: string;
  store_name?: string;
  store_id?: string;
  fulfillment_type: CatalogProductType;
  inventory_policy?: string;
};

export type CatalogProductType = "physical" | "digital" | "service";

export const CATALOG_PRODUCT_SECTIONS: Array<{
  type: CatalogProductType;
  title: string;
}> = [
  { type: "digital", title: "Digital products" },
  { type: "physical", title: "Physical products" },
  { type: "service", title: "Services" },
];

const PRODUCT_TYPES = new Set<CatalogProductType>(["physical", "digital", "service"]);

function isCatalogProductType(value: string): value is CatalogProductType {
  return PRODUCT_TYPES.has(value as CatalogProductType);
}

export function toUiProduct(product: BackendProduct): CatalogProduct {
  const productTypes = (product.product_types ?? []).filter(isCatalogProductType);
  const fulfillmentType = isCatalogProductType(product.fulfillment_type)
    ? product.fulfillment_type
    : undefined;

  // Only 'tracked' variants have a stock count; untracked/unlimited variants
  // (digital products, services) leave quantity_available undefined so they
  // are never shown as sold out.
  const firstVariant = product.variants?.[0];
  const inventoryPolicy = firstVariant?.inventory_policy ?? "tracked";
  const quantityAvailable =
    firstVariant && inventoryPolicy === "tracked"
      ? (firstVariant.quantity_available ?? 0)
      : undefined;

  return {
    id: product.id,
    name: product.title,
    merchant_id: product.merchant_id,
    merchant_name: `Merchant #${product.merchant_id.slice(0, 8)}`,
    store_name: `Store #${product.store_id.slice(0, 8)}`,
    store_id: product.store_id,
    fulfillment_type: fulfillmentType ?? productTypes[0] ?? "physical",
    price: { amount: product.base_price_amount, currency: product.base_price_currency },
    status: product.status,
    description: product.description ?? undefined,
    product_types: productTypes.length ? productTypes : [fulfillmentType ?? "physical"],
    urls: product.urls?.length ? product.urls : undefined,
    image_url: product.urls?.[0] ?? undefined,
    inventory_policy: inventoryPolicy,
    quantity_available: quantityAvailable,
  };
}

/**
 * Live shelf filtering ("typing filters the shelves as you go"): a
 * case-insensitive match across name, category, merchant label and
 * description. An empty query returns the list untouched.
 */
export function filterCatalogProducts<T extends Product>(products: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return products;
  return products.filter((p) => {
    const haystack = [
      p.name,
      p.category_name,
      cleanLabel(p.merchant_name),
      (p as CatalogProduct).description,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return q.split(/\s+/).every((word) => haystack.includes(word));
  });
}

export function groupCatalogProducts(products: CatalogProduct[]) {
  const groups: Record<CatalogProductType, CatalogProduct[]> = {
    physical: [],
    digital: [],
    service: [],
  };

  for (const product of products) {
    const types = product.product_types ?? [];
    const effectiveType: CatalogProductType =
      product.fulfillment_type === "digital" || types.includes("digital")
      ? "digital"
      : product.fulfillment_type === "physical" || types.includes("physical")
        ? "physical"
        : product.fulfillment_type === "service" || types.includes("service")
          ? "service"
          : "physical";
    groups[effectiveType].push(product);
  }

  return groups;
}
