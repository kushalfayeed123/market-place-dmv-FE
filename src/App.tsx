"use client";

import {
  useState,
  useEffect,
  useMemo,
  useRef,
  type ComponentProps,
} from "react";
import {
    BookOpen,
  LayoutDashboard,
  LogIn,
  LogOut,
  Package,
  ShoppingBag,
  Store,
} from "lucide-react";
import { useAuth } from "./context/AuthContext";

import { ProductGrid, ProductGridSkeleton } from "./components/catalog/ProductGrid";
import {
  toUiProduct,
  type CatalogProduct,
} from "./components/catalog/catalogProductUtils";
import { ProductCard, productImages } from "./components/catalog/ProductCard";
import { ProductDetail } from "./components/catalog/ProductDetail";
import { ShareLinkCard } from "./components/catalog/ShareLinkCard";
import { ExternalStoreResults } from "./components/catalog/ExternalStoreResults";
import { KBResultList, type KBSearchResult } from "./components/catalog/KBResultCard";
import { CartSummary } from "./components/cart/CartSummary";
import { repriceCart } from "./components/cart/cartPricing";
import { OrderList } from "./components/orders/OrderList";
import { OrderDetailView } from "./components/orders/OrderDetailView";
import { DigitalLibrary } from "./components/orders/DigitalLibrary";
import { DeliveryAddressForm, type DeliveryAddress } from "./components/orders/DeliveryAddressForm";
import { OrderConfirmation } from "./components/orders/OrderConfirmation";
import { PaymentCapturePanel } from "./components/orders/PaymentCapturePanel";
import type { PaymentCapturePanelProps } from "./components/orders/PaymentCapturePanel";
import { PaymentSelection } from "./components/orders/PaymentSelection";
import { OrderSuccess } from "./components/orders/OrderSuccess";
import { MerchantBalanceCard } from "./components/merchant/MerchantBalanceCard";
import { LedgerTable } from "./components/merchant/LedgerTable";
import {
  ProductDraftSuggestion,
  type ProductDraftSuggestionProps,
} from "./components/merchant/product/ProductDraftSuggestion";
import { FulfillmentTracker } from "./components/fulfillment/FulfillmentTracker";
import { ConfirmationDialog } from "./components/system/ConfirmationDialog";
import { SignInPrompt } from "./components/system/SignInPrompt";
import { ErrorMessage } from "./components/system/ErrorMessage";
import { AgentTranscript, AgentComposer, AgentAvatar } from "./components/system/AgentChatPanel";

import type { Product } from "./components/catalog/ProductCard";
import type {
  CartState,
  SortKey,
  ProductGridDirectiveProps,
  ProductDetailDirectiveProps,
  ProductDetailExtras,
  PaymentSelectionDirectiveProps,
  OrderDetailDirectiveProps,
  OrderSuccessDirectiveProps,
  ShareLinkDirectiveProps,
  ExternalStoreResultsDirectiveProps,
} from "./components/catalog/directives";
import type { Order } from "./components/orders/OrderList";
import { orderStatusNote } from "./components/orders/orderListUtils";
import type { CartSummaryProps, CartChange } from "./components/cart/CartSummary";
import type { LedgerEntry } from "./components/merchant/LedgerTable";
import type { UiDirective, CanvasMessage } from "./types/components";
import { apiClient } from "./lib/api/client";
import type { Product as ApiProduct, PaymentTransactionResponse } from "./lib/api/client";
import { resolveCheckoutFulfillment, isCheckoutComplete, orderIdFromProviderReference, type CheckoutFulfillment } from "./lib/checkoutFlow";
import { agentGateway } from "./lib/agent-gateway";
import { cleanAgentText, dedupeDirectives } from "./lib/agent-turn";

// Backend -> UI view-model mappers

/**
 * The agent emits props.items for BOTH semantic_search (raw knowledge-base
 * documents with text + metadata) and search_products (real product DTOs
 * with name + price). Split them so KB hits render as snippet cards and
 * product DTOs render as ProductCards - never the two mixed in one grid.
 */
function partitionResults(
  items: Array<Record<string, unknown>>,
): { products: Product[]; docs: KBSearchResult[] } {
  const products: Product[] = [];
  const docs: KBSearchResult[] = [];
  for (const it of items) {
    if (!it) continue;
    if (typeof it.text === "string" && typeof it.name !== "string") {
      docs.push(it as unknown as KBSearchResult);
    } else if (typeof it.name === "string") {
      products.push(it as unknown as Product);
    }
  }
  return { products, docs };
}

type ActionHandler = (action: string, data?: unknown) => void | Promise<void>;

function asProducts(v: unknown): Product[] {
  return Array.isArray(v)
    ? partitionResults(v as Array<Record<string, unknown>>).products
    : [];
}

/**
 * Renders an agent-emitted ui_directive into the matching registry
 * component. Props are narrowed defensively - on the directive-rendering
 * path we degrade to <ErrorMessage> rather than crash (no any here).
 *
 * Agent actions: view_product, add_to_cart ({ product, quantity }),
 * suggest (free-text follow-up), back, checkout, confirm, cancel.
 */
function RenderDirective({
  directive,
  onAction,
  cartState,
  readOnly,
  currentOrderId,
}: {
  directive: UiDirective;
  onAction?: ActionHandler;
  cartState?: CartState;
  readOnly?: boolean;
  /** Order currently being checked out, so PaymentSelection CTAs can attach to it. */
  currentOrderId?: string;
}) {
  const props = directive.props;
  const addToCart = (p: Product, quantity = 1) =>
    onAction?.("add_to_cart", { product: p, quantity });
  const suggest = (text: string) => onAction?.("suggest", text);

  if (directive.component === "ProductGrid") {
    const gp = props as ProductGridDirectiveProps;
    const raw = Array.isArray(gp.items) ? gp.items : Array.isArray(gp.products) ? gp.products : [];
    const { products, docs } = partitionResults(raw as Array<Record<string, unknown>>);
    if (!products.length && !docs.length) {
      return <ProductGrid products={[]} query={gp.query} suggestions={gp.suggestions} onSuggest={suggest} />;
    }
    return (
      <div className="space-y-6">
        {products.length > 0 && (
          <ProductGrid
            products={products}
            query={gp.query}
            summary={gp.summary}
            sort={gp.sort}
            category={gp.category}
            suggestions={gp.suggestions}
            highlights={gp.highlights}
            cartState={cartState}
            onView={(p) => onAction?.("view_product", p)}
            onAddToCart={(p) => addToCart(p)}
            onSuggest={suggest}
          />
        )}
        {docs.length > 0 && (
          <KBResultList docs={docs} onViewProduct={(id) => onAction?.("view_product", id)} />
        )}
      </div>
    );
  }
  if (directive.component === "ProductCard") {
    const product = props.product as Product;
    return (
      <div className="max-w-[240px]">
        <ProductCard
          product={product}
          cartState={cartState?.[product.id]}
          onView={(p) => onAction?.("view_product", p)}
          onAddToCart={(p) => addToCart(p)}
        />
      </div>
    );
  }
  if (directive.component === "ProductDetail") {
    const dp = props as unknown as ProductDetailDirectiveProps;
    return (
      <ProductDetail
        product={dp}
        related={asProducts(dp.related)}
        cartState={cartState?.[dp.id]}
        onBack={() => onAction?.("back")}
        onAddToCart={(p, qty) => addToCart(p, qty)}
        onView={(p) => onAction?.("view_product", p)}
        onSuggest={suggest}
      />
    );
  }
  if (directive.component === "CategoryList") {
    const items = Array.isArray(props.items)
      ? (props.items as Array<{
          id: string;
          name: string;
          slug?: string;
          product_count?: number | null;
        }>)
      : [];
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {items.map((cat) => (
          <button
            key={cat.id ?? cat.slug ?? cat.name}
            type="button"
            onClick={() => onAction?.("suggest", `Show me ${cat.name} products`)}
            className="flex min-h-16 flex-col items-start justify-center gap-0.5 rounded-xl border border-[var(--color-border)] bg-white px-4 py-3 text-left transition-colors hover:border-[var(--color-primary)]"
          >
            <span className="text-sm font-medium">{cat.name}</span>
            {cat.product_count != null && (
              <span className="text-xs text-[var(--color-muted)]">
                {cat.product_count} item{cat.product_count === 1 ? "" : "s"}
              </span>
            )}
          </button>
        ))}
      </div>
    );
  }
  if (directive.component === "CartSummary") {
    const cart = props as unknown as CartSummaryProps;
    return (
      <CartSummary
        {...cart}
        readOnly={readOnly}
        onCheckout={() => onAction?.("checkout")}
        onUpdateItems={(changes) => onAction?.("update_cart", changes)}
      />
    );
  }
  if (directive.component === "OrderList") {
    return (
      <OrderList
        orders={
          Array.isArray(props.orders)
            ? props.orders
            : []
        }
        onTrack={(o) => onAction?.("track_order", o)}
        onView={(o) => onAction?.("view_order", o)}
      />
    );
  }
  if (directive.component === "OrderDetail") {
    const p = props as unknown as OrderDetailDirectiveProps;
    return (
      <OrderDetailView
        {...p}
        onBack={() => onAction?.("back")}
        onTrack={() => onAction?.("track_order", p)}
      />
    );
  }
  if (directive.component === "OrderConfirmation") {
    return <OrderConfirmation order={props.order as Order} />;
  }
  if (directive.component === "PaymentCapturePanel") {
    const p = props as Record<string, unknown>;
    return (
      <PaymentCapturePanel
        order_id={String(p.order_id ?? p.id ?? "")}
        order_number={String(p.order_number ?? "")}
        status={String(p.status ?? "pending")}
        total={
          typeof p.total_amount === "number"
            ? { amount: p.total_amount, currency: String(p.currency ?? "NGN") }
            : typeof p.amount === "number"
              ? { amount: p.amount, currency: String(p.currency ?? "NGN") }
              : undefined
        }
        item_count={p.item_count as number | undefined}
        payment_required={p.payment_required as boolean | undefined}
        message={p.message as string | undefined}
        payment={
          "id" in p
            ? ({
                id: p.id,
                status: p.status,
                amount: p.amount,
                provider: p.provider,
                provider_reference: p.provider_reference,
                payment_method: p.payment_method ?? (p.provider === "pay_on_delivery" ? "pay_on_delivery" : undefined),
                payment_url: p.payment_url as string | undefined,
                created_at: p.created_at,
                updated_at: p.updated_at,
              } as PaymentCapturePanelProps["payment"])
            : undefined
        }
        onPay={() => onAction?.("process_payment", { order_id: String(p.order_id ?? p.id ?? "") })}
        onPayOnDelivery={() => onAction?.("process_payment", { order_id: String(p.order_id ?? p.id ?? ""), provider: "pay_on_delivery" })}
      />
    );
  }
  if (directive.component === "PaymentSelection") {
    const p = props as unknown as PaymentSelectionDirectiveProps & {
      onSelect?: (m: string) => void;
      order_id?: string;
    };
    // Pay CTAs only render when an order is known — from the directive or from
    // the in-flight checkout panel — and they dispatch the buyer's chosen method.
    const orderId = typeof p.order_id === "string" ? p.order_id : currentOrderId;
    return (
      <PaymentSelection
        methods={Array.isArray(p.methods) ? p.methods : []}
        selected={p.selected ?? null}
        onSelect={(m: string) => {
          onAction?.("select_payment_method", m);
          p.onSelect?.(m);
        }}
        onPayNow={
          orderId
            ? () => onAction?.("process_payment", { order_id: orderId, provider: "paystack" })
            : undefined
        }
        onPayOnDelivery={
          orderId
            ? () => onAction?.("process_payment", { order_id: orderId, provider: "pay_on_delivery" })
            : undefined
        }
        onConfirm={
          orderId
            ? (m: string) => onAction?.("process_payment", { order_id: orderId, provider: m })
            : undefined
        }
      />
    );
  }
  if (directive.component === "DeliveryAddressForm") {
    return (
      <DeliveryAddressForm
        onSubmit={(address) =>
          Promise.resolve(onAction?.("submit_delivery_address", address))
        }
      />
    );
  }
  if (directive.component === "OrderSuccess") {
    const p = props as unknown as OrderSuccessDirectiveProps & { onClose?: () => void };
    return (
      <OrderSuccess
        order={p.order as any}
        onClose={() => {
          onAction?.("close_order_success");
          p.onClose?.();
        }}
        showTracker={p.showTracker ?? true}
      />
    );
  }
  if (directive.component === "FulfillmentTracker") {
    // get_fulfillment_status returns a LIST of fulfillment records; the
    // gateway wraps it as { items: [...] }. Older/direct pushes may use
    // { order: {...} }. Support both, and let the tracker derive its step
    // from the real fulfillment statuses when present.
    const p = props as Record<string, unknown>;
    const fulfillments = (Array.isArray(p.items) ? p.items : Array.isArray(p.fulfillments) ? p.fulfillments : []) as Array<{
      status?: string | null;
      carrier?: string | null;
      tracking_number?: string | null;
      delivered_at?: string | null;
    }>;
    const order = (p.order ?? {}) as Partial<{ id: string; order_number: string; status: string; merchant_name: string }>;
    const first = fulfillments[0] as { order_id?: string } | undefined;
    return (
      <FulfillmentTracker
        order={{
          id: order.id ?? first?.order_id ?? "",
          order_number: String(order.order_number ?? p.order_number ?? "—"),
          status: String(order.status ?? p.status ?? "pending"),
          merchant_name: String(order.merchant_name ?? "Marketplace"),
        }}
        fulfillments={fulfillments}
      />
    );
  }
  if (directive.component === "MerchantBalanceCard") {
    const merchant = props as unknown as ComponentProps<
      typeof MerchantBalanceCard
    >;
    return <MerchantBalanceCard {...merchant} />;
  }
  if (directive.component === "LedgerTable") {
    return (
      <LedgerTable
        entries={
          Array.isArray(props.entries)
            ? (props.entries as LedgerEntry[])
            : []
        }
            />
    );
  }
    if (directive.component === "ConfirmationDialog") {
    const cprops = props as ComponentProps<typeof ConfirmationDialog> & {
      confirmed_token?: string;
    };
    return (
      <ConfirmationDialog
        title={cprops.title}
        message={cprops.message}
        tool_name={cprops.tool_name}
        onConfirm={() => {
          const token = cprops.confirmed_token ?? crypto.randomUUID();
          onAction?.("confirm", token);
        }}
        onCancel={() => onAction?.("cancel")}
            />
    );
    }
  if (directive.component === "ShareLink") {
    const sp = props as unknown as ShareLinkDirectiveProps;
    return (
      <ShareLinkCard
        url={String(sp.url ?? "")}
        title={typeof sp.title === "string" ? sp.title : undefined}
        kind={sp.kind === "products" ? "products" : "store"}
        code={typeof sp.code === "string" ? sp.code : undefined}
        product_count={typeof sp.product_count === "number" ? sp.product_count : undefined}
        is_active={typeof sp.is_active === "string" ? sp.is_active : undefined}
      />
    );
  }
  if (directive.component === "ExternalStoreResults") {
    const ep = props as unknown as ExternalStoreResultsDirectiveProps;
    return <ExternalStoreResults results={ep.results ?? []} disclosure={ep.disclosure} />;
  }

  if (directive.component === "SignInPrompt") {
      const auth = props as ComponentProps<typeof SignInPrompt> & {
        resume_message?: string;
      };
      return (
        <SignInPrompt
          message={auth.message}
          onSignIn={() => {
            onAction?.("sign_in", auth.resume_message);
          }}
        />
      );
  }
  if (directive.component === "ProductDraftSuggestion") {
    // The gateway sends the draft at the top level ({ status, suggestion, image_caption })
    // while WhatsApp-style payloads wrap it as { draft: {...} }. Handle both.
    const raw = props as Record<string, unknown>;
    const draft =
      (raw.draft && typeof raw.draft === "object"
        ? (raw.draft as Record<string, unknown>)
        : raw) as unknown as {
        suggestion?: ProductDraftSuggestionProps;
        image_caption?: string;
        status?: string;
      };
    const s =
      draft.suggestion ??
      (Object.keys(draft).some((k) => k !== "suggestion" && k !== "status" && k !== "image_caption")
        ? (draft as unknown as ProductDraftSuggestionProps)
        : {});
    return (
      <ProductDraftSuggestion
        {...s}
        image_caption={s.image_caption ?? draft.image_caption}
        onApprove={() => onAction?.("approve_draft", draft)}
        onEdit={(field, value) => onAction?.("edit_draft", { field, value, draft })}
      />
    );
  }
  if (directive.component === "ErrorMessage") {
    const err = props as unknown as ComponentProps<typeof ErrorMessage>;
    return <ErrorMessage {...err} />;
  }
  return (
    <ErrorMessage message={`Unknown component: ${directive.component}`} />
  );
}

// ////////////////////////////////////////////////
// Product listing page (the app entry point at "/")
// ////////////////////////////////////////////////
//
// There is no "agent / classic" mode toggle on this page - product
// browsing is always available via the REST catalog, and searching is
// always delegated to the agent (POST /sse). The full grid is shown so
// users can browse a lot of products at once; agent search results are
// rendered in their own section above the browse grid.

const STARTER_PROMPTS = [
  "Show me what's popular",
  "Find something under ₦50,000",
  "What categories do you have?",
];


export default function App() {
  const { user, isAuthenticated, loading: authLoading, logout } = useAuth();

  // Browse - display a lot of products at once (REST catalog).
  const [browseProducts, setBrowseProducts] = useState<CatalogProduct[]>([]);
  const [browseLoading, setBrowseLoading] = useState(true);
  const [browseError, setBrowseError] = useState<string | null>(null);

  // Agent interaction state
  const [searching, setSearching] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [agentConnected, setAgentConnected] = useState(false);
  // Add-to-cart feedback per product id, and the latest known cart size.
  const [cartState, setCartState] = useState<CartState>({});
  const [cartCount, setCartCount] = useState<number | null>(null);

  // -- Direct checkout / payment flow (works without the agent) --
  const [checkoutPending, setCheckoutPending] = useState<{
    order_id: string;
    order_number: string;
    status: string;
    total_amount: number;
    currency: string;
    fulfillment: CheckoutFulfillment;
    payment?: PaymentTransactionResponse;
  } | null>(null);
  const [checkoutPanelOpen, setCheckoutPanelOpen] = useState(false);
  const [checkoutRestored, setCheckoutRestored] = useState(false);
  const [checkoutOrderStatus, setCheckoutOrderStatus] = useState<string | null>(null);
  const [checkoutStatusError, setCheckoutStatusError] = useState<string | null>(null);
  const [paymentPaying, setPaymentPaying] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  // Payment methods advertised by the backend for the pending order — the
  // buyer picks one; nothing is hardcoded to a single provider.
  const [paymentMethods, setPaymentMethods] = useState<Array<{ key: string; label: string; description: string }> | null>(null);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<string | null>(null);
  const pendingCheckout = useRef<{
    items: Array<{ variant_id: string; quantity: number }>;
    fulfillment: CheckoutFulfillment;
    idempotencyKey: string;
  } | null>(null);
  const paymentIdempotencyKey = useRef<{ orderId: string; key: string } | null>(null);
  const [checkoutSubmitting, setCheckoutSubmitting] = useState(false);
  const [digitalLibraryOpen, setDigitalLibraryOpen] = useState(false);

  // Redesign shelf controls: hero search filters live; header nav + chips set the category.
  const [shelfQuery, setShelfQuery] = useState("");
  const [shelfCategory, setShelfCategory] = useState<string | null>(null);
  const [shelfSort, setShelfSort] = useState<SortKey>("relevance");
  // Product detail dialog + shopping bag drawer (redesign.html dialogs).
  const [viewed, setViewed] = useState<{ product: Product & ProductDetailExtras; related: Product[] } | null>(null);
  const [bagOpen, setBagOpen] = useState(false);
  const [confirmationDialog, setConfirmationDialog] = useState<{ title: string; message: string; onConfirm: () => void } | null>(null);

  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem("mp_pending_checkout");
      if (!saved) return;
      const restored = JSON.parse(saved) as {
        checkoutPending?: typeof checkoutPending;
        checkoutOrderStatus?: string | null;
      };
      if (
        restored.checkoutPending &&
        typeof restored.checkoutPending.order_id === "string" &&
        typeof restored.checkoutPending.order_number === "string"
      ) {
        // A confirmed + paid order must never bring the modal back after a
        // reload — drop the stored state entirely instead of restoring it.
        if (isCheckoutComplete(restored.checkoutPending, restored.checkoutOrderStatus ?? null)) {
          window.sessionStorage.removeItem("mp_pending_checkout");
          return;
        }
        setCheckoutPending(restored.checkoutPending);
        setCheckoutOrderStatus(restored.checkoutOrderStatus ?? null);
        setCheckoutPanelOpen(true);
      }
    } catch (error) {
      console.error("Could not restore pending checkout.", error);
      window.sessionStorage.removeItem("mp_pending_checkout");
    } finally {
      setCheckoutRestored(true);
    }
  }, []);

  useEffect(() => {
      if (authLoading) return;
      const params = new URLSearchParams(window.location.search);
      const ref = params.get("reference") || params.get("trxref");
      const orderId = orderIdFromProviderReference(ref);
      if (!orderId) return;
      let cancelled = false;
      // The reference encodes the order UUID; fetch the order and payment to
      // restore the checkout state, then clean the URL.
      (async () => {
        try {
          if (!isAuthenticated) return;
          const [order, payment] = await Promise.all([
            apiClient.getOrder(orderId),
            apiClient.getPaymentByOrder(orderId),
          ]);
          if (cancelled) return;
          // Derive fulfillment from the ordered products.
          let fulfillment: CheckoutFulfillment = "delivery";
          if (order.items.length > 0) {
            const productIds = [...new Set(order.items.map((i) => i.product_id))];
            const products = await Promise.all(
              productIds.map((pid) => apiClient.getProduct(pid).catch(() => null)),
            );
            const valid = products.filter((p): p is ApiProduct => !!p);
            if (valid.length > 0) fulfillment = resolveCheckoutFulfillment(valid);
          }
          if (
            isCheckoutComplete(
              { payment: payment ? { status: payment.status } : null },
              order.status,
            )
          ) {
            // Already paid/terminal — just clean the URL, don't reopen the modal.
            window.history.replaceState({}, "", window.location.pathname);
            return;
          }
          setCheckoutPending({
            order_id: String(order.id),
            order_number: String(order.order_number),
            status: String(order.status),
            total_amount: Number(order.total_amount),
            currency: String(order.currency),
            fulfillment,
            payment,
          });
          setCheckoutOrderStatus(String(order.status));
          setCheckoutPanelOpen(true);
          // Immediately verify the payment via the backend endpoint so the UI
          // reflects the correct state right away (rather than waiting for the
          // 5-second polling interval).
        try {
            const verified = await apiClient.verifyPaymentByOrder(orderId);
          if (cancelled) return;
            setCheckoutPending((cur) =>
              cur && cur.order_id === orderId ? { ...cur, payment: verified } : cur,
            );
        } catch {
            // verify failures are non-fatal — the polling loop retries.
        }
          // Clean the URL so a subsequent page load does not retrigger this flow.
          window.history.replaceState({}, "", window.location.pathname);
        } catch {
          // Ignore errors (e.g. order not found, not authenticated) and fall
          // back to the sessionStorage restore flow.
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [authLoading, isAuthenticated]);
  useEffect(() => {
    if (!checkoutRestored) return;
    // Only genuinely in-progress checkouts are persisted; completed ones are
    // removed so a reload never resurrects the payment modal.
    if (checkoutPending && !isCheckoutComplete(checkoutPending, checkoutOrderStatus)) {
      window.sessionStorage.setItem(
        "mp_pending_checkout",
        JSON.stringify({ checkoutPending, checkoutOrderStatus }),
      );
    } else {
      window.sessionStorage.removeItem("mp_pending_checkout");
    }
  }, [checkoutPending, checkoutOrderStatus, checkoutRestored]);

  // -- Persistent agent chat transcript
  // Keeps every user message + agent reply (text and directives) so the
  // conversation stays visible while products are browsed.
  const [chatMessages, setChatMessages] = useState<CanvasMessage[]>([]);
  const chatIdRef = useRef(0);
  const [transcriptLoaded, setTranscriptLoaded] = useState(false);
  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem("mp_agent_transcript");
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const restored = parsed
            .filter(
              (message): message is CanvasMessage =>
                !!message &&
                typeof message === "object" &&
                typeof message.id === "string" &&
                (message.role === "user" || message.role === "agent"),
            )
            .map((message) => ({
              ...message,
              timestamp: new Date(message.timestamp),
            }));
          setChatMessages(restored);
          chatIdRef.current = restored.reduce(
            (max, message) => Math.max(max, Number(message.id) || 0),
            0,
          );
        }
      }
    } catch (error) {
      console.error("Could not restore the agent conversation.", error);
      window.sessionStorage.removeItem("mp_agent_transcript");
    } finally {
      setTranscriptLoaded(true);
    }
  }, []);
  useEffect(() => {
    if (!transcriptLoaded) return;
    try {
      window.sessionStorage.setItem(
        "mp_agent_transcript",
        JSON.stringify(chatMessages),
      );
    } catch (error) {
      console.error("Could not save the agent conversation.", error);
    }
  }, [chatMessages, transcriptLoaded]);
  // Ref mirror of chatMessages so that async callbacks (e.g. finishTurn
  // inside the SSE handler) always see the latest transcript even though
  // the handler closure is created once on mount.
  const chatMessagesRef = useRef<CanvasMessage[]>([]);
  useEffect(() => {
    chatMessagesRef.current = chatMessages;
  }, [chatMessages]);
  // Monotonic id for transcript entries (persists across turns within a session).
  function pushChat(msg: Partial<CanvasMessage>) {
    const id = String(++chatIdRef.current);
    setChatMessages((prev) => [...prev, {
      id, role: "agent", timestamp: new Date(), ...msg,
    } as CanvasMessage]);
  }
  function addUserMessage(content: string, imageUrl?: string) {
    const id = String(++chatIdRef.current);
    setChatMessages((prev) =>
      [...prev, { id, role: "user", content, imageUrl, timestamp: new Date() }],
    );
  }

  const textBufferRef = useRef<string>("");

  const loadProducts = () => {
    setBrowseLoading(true);
    setBrowseError(null);
    apiClient
      .getProducts(20)
      .then((data) => {
        setBrowseProducts(data.map(toUiProduct));
        setBrowseError(null);
      })
      .catch(() => setBrowseError("Could not load products."))
      .finally(() => setBrowseLoading(false));
  };

  useEffect(() => {
    const pending = checkoutPending;
    const orderId = pending?.order_id;
    const paymentStatus = pending?.payment?.status;
    if (!pending || !orderId || !paymentStatus || paymentStatus === "failed") return;
    const activeOrderId = orderId;
    // Keep polling until the order is truly finished — the buyer must still
    // hear about merchant acceptance, shipping and delivery confirmation.
    if (["cancelled", "refunded", "fulfilled", "delivered"].includes(checkoutOrderStatus ?? "")) return;
    let cancelled = false;
    let inFlight = false;

    let lastVerificationAt = Date.now();
    async function refreshCheckoutStatus(verifyNow = false) {
      if (inFlight || cancelled) return;
      inFlight = true;
      try {
        let verifiedPayment: PaymentTransactionResponse | undefined;
        if (
          paymentStatus === "initialized" &&
          (verifyNow || Date.now() - lastVerificationAt >= 15000)
        ) {
          lastVerificationAt = Date.now();
          try {
            verifiedPayment = await apiClient.verifyPaymentByOrder(activeOrderId);
          } catch (error) {
            if (!cancelled) {
              setCheckoutStatusError(
                error instanceof Error ? error.message : "Could not verify payment with the provider.",
              );
            }
          }
        }
        const [order, payment] = await Promise.all([
          apiClient.getOrder(activeOrderId),
          apiClient.getPaymentByOrder(activeOrderId),
        ]);
        if (cancelled) return;
        const confirmedPayment =
          verifiedPayment?.status === "success" || verifiedPayment?.status === "failed"
            ? verifiedPayment
            : payment;
        setCheckoutOrderStatus(order.status);
        setCheckoutPending((current) =>
          current && current.order_id === activeOrderId
            ? { ...current, payment: confirmedPayment }
            : current,
        );
        if (confirmedPayment.status !== "initialized") {
          setCheckoutStatusError(null);
        }
        if (confirmedPayment.status === "failed") {
          paymentIdempotencyKey.current = null;
        }
      } catch (error) {
        if (!cancelled) {
          setCheckoutStatusError(
            error instanceof Error ? error.message : "Could not refresh payment status.",
          );
        }
      } finally {
        inFlight = false;
      }
    }

    const handleFocus = () => void refreshCheckoutStatus(true);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") void refreshCheckoutStatus(true);
    };
    void refreshCheckoutStatus();
    const timer = window.setInterval(() => void refreshCheckoutStatus(), 5000);
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [checkoutPending?.order_id, checkoutPending?.payment?.status, checkoutOrderStatus]);

  // Notify the buyer in the chat when the order moves forward (merchant
  // confirmed payment, accepted, shipped, delivered…) — even if the modal is
  // closed. One note per status per order.
  const notifiedOrderRef = useRef<{ orderId: string | null; statuses: Set<string> }>({
    orderId: null,
    statuses: new Set(),
  });
  useEffect(() => {
    if (!checkoutPending || !checkoutOrderStatus) return;
    if (notifiedOrderRef.current.orderId !== checkoutPending.order_id) {
      notifiedOrderRef.current = { orderId: checkoutPending.order_id, statuses: new Set() };
    }
    const seen = notifiedOrderRef.current.statuses;
    if (seen.has(checkoutOrderStatus)) return;
    const note = orderStatusNote(checkoutOrderStatus);
    if (!note) return;
    seen.add(checkoutOrderStatus);
    pushChat({ role: "agent", content: note });
  }, [checkoutOrderStatus, checkoutPending?.order_id]);

  // Load the payment methods the backend offers for THIS order (currency +
  // fulfillment aware — e.g. Pay on Delivery only for physical/delivery orders)
  // whenever a checkout is pending. The buyer chooses; we never assume one.
  useEffect(() => {
    if (!checkoutPending) return;
    let cancelled = false;
    setPaymentMethods(null);
    setSelectedPaymentMethod(null);
    apiClient
      .getPaymentMethods(checkoutPending.currency, checkoutPending.fulfillment)
      .then((methods) => {
        if (cancelled) return;
        const selectable = methods
          .filter((m) => m.implemented)
          .map((m) => ({
            key: m.key,
            label: m.name,
            description:
              m.key === "pay_on_delivery"
                ? "Pay when your order is delivered — the merchant confirms payment after delivery."
                : "Pay securely online.",
          }));
        setPaymentMethods(selectable);
        if (selectable.length > 0) setSelectedPaymentMethod((prev) => prev ?? selectable[0].key);
      })
      .catch(() => {
        if (!cancelled) setPaymentMethods([]);
      });
    return () => {
      cancelled = true;
    };
  }, [checkoutPending?.order_id, checkoutPending?.currency, checkoutPending?.fulfillment]);

  useEffect(() => { loadProducts(); }, []);

  // Header nav categories: the most common catalog categories (redesign.html nav).
  const shelfCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of browseProducts) {
      if (p.category_name) counts.set(p.category_name, (counts.get(p.category_name) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([name]) => name);
  }, [browseProducts]);

  // Latest cart the agent posted — drives the bag drawer and its badge.
  const latestCartProps = [...chatMessages]
    .reverse()
    .find((m) => m.directive?.component === "CartSummary")?.directive?.props as CartSummaryProps | undefined;

  // Latest "big" agent result (grid / detail / cart / orders) — rendered once,
  // full-width, in the main column at #shelf-results (never inside the chat).
  const RESULT_WIDGETS = new Set([
    "ProductGrid",
    "ProductCard",
    "ProductDetail",
    "CategoryList",
    "CartSummary",
    "OrderList",
    "OrderDetail",
    "ExternalStoreResults",
  ]);
  const latestResult = [...chatMessages]
    .reverse()
    .find((m) => m.directive && RESULT_WIDGETS.has(m.directive.component));

  // An agent-emitted ProductDetail opens the same dialog as a card click.
  const agentDetailMessage =
    latestResult?.directive?.component === "ProductDetail" ? latestResult : null;
  const agentDetailDirective = agentDetailMessage?.directive;

  // Bag row thumbnails, when the catalog has an image for the product.
  const bagImages = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of [...browseProducts, ...(viewed ? [viewed.product] : [])]) {
      const src = productImages(p)[0];
      if (src) map[p.id] = src;
    }
    return map;
  }, [browseProducts, viewed]);

  // Escape closes the detail / bag dialogs.
  useEffect(() => {
    if (!viewed && !bagOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setViewed(null);
        setBagOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewed, bagOpen]);

  // ---- Turn handling -------------------------------------------------
  // A turn = one user message and the agent's whole answer. Within a turn:
  //   1. text streams live into ONE bubble (coalesced to one render per frame),
  //   2. directives (results) are HELD, never shown mid-stream,
  //   3. when the stream ends everything is committed in one batch, text first,
  //      then the results, so the summary always precedes the results,
  //   4. the whole UI stays locked (searching = true) until that commit.
  const activeRef = useRef(false); // a turn is in flight; events are accepted
  const busyRef = useRef(false); // mirror of `searching`, readable from any closure
  const heldRef = useRef<UiDirective[]>([]);
  const errorRef = useRef<string | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastEventRef = useRef(0);
  const cartIntentRef = useRef(false); // this turn is about the cart: show only the cart
  const addedProductRef = useRef<string | null>(null); // product just added, to highlight its line
  const [pendingKinds, setPendingKinds] = useState<string[]>([]);

  function touch() {
    lastEventRef.current = Date.now();
  }
  function scheduleTextFlush() {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      setStatusText(cleanAgentText(textBufferRef.current) || null);
    });
  }

  async function finishTurn() {
    if (!activeRef.current) return;
    activeRef.current = false;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    let text = cleanAgentText(textBufferRef.current).trim();
    let error = errorRef.current;
    const cartIntent = cartIntentRef.current;
    const addedId = addedProductRef.current;
    const directives = dedupeDirectives(heldRef.current, text.length > 0, { cartIntent }).map((d) =>
      cartIntent && addedId && d.component === "CartSummary"
        ? ({ ...d, props: { ...d.props, highlight_product_id: addedId } } as UiDirective)
        : d,
    );
    textBufferRef.current = "";
    heldRef.current = [];
    errorRef.current = null;

    const freshCartDirectives: UiDirective[] = [];
    for (const directive of directives) {
      if (directive.component !== "CartSummary") {
        freshCartDirectives.push(directive);
        continue;
      }
      try {
        freshCartDirectives.push(await refreshCartSummary(directive));
      } catch (refreshError) {
        error = refreshError instanceof Error
          ? `Could not refresh current cart prices: ${refreshError.message}`
          : "Could not refresh current cart prices. Please try again.";
        if (cartIntent) text = "";
      }
    }
    if (cartIntent && freshCartDirectives.some((directive) => directive.component === "CartSummary")) {
      text = "";
    }

    // Find the last CartSummary already displayed in the transcript.
    const lastCartMessage = [...chatMessagesRef.current]
      .reverse()
      .find((m) => m.directive?.component === "CartSummary");
    const lastKey = lastCartMessage ? cartKey(lastCartMessage.directive as UiDirective) : null;

    // Drop CartSummary directives whose content is identical to the one already shown.
    const freshDirectives = freshCartDirectives.filter((d) => {
      if (d.component === "CartSummary" && lastKey) {
        const newKey = cartKey(d);
        // A highlight_product_id prop means the shopper just added an item - that
        // is a *visual* change, so we still want to surface the cart this turn.
        const hasHighlight = Boolean((d.props as Record<string, unknown>)?.highlight_product_id);
        if (newKey === lastKey && !hasHighlight) return false;
      }
      return true;
    });

    let batch: Array<Partial<CanvasMessage>> = [];
    // Combine text + first directive into one message so the agent's prose
    // flows naturally into the UI widget (no visual "jump" between separate
    // bubbles).  Additional directives each get their own message.
    const firstDirective = freshDirectives[0];
    const restDirectives = freshDirectives.slice(1);
    if (text) {
      batch.push(firstDirective ? { content: text, directive: firstDirective } : { content: text });
    } else if (firstDirective) {
      batch.push({ directive: firstDirective });
    }
    for (const d of restDirectives) {
      batch.push({ directive: d });
    }
    for (const d of freshDirectives) {
      if (d.component !== "CartSummary") continue;
      const n = Number((d.props as Record<string, unknown>).item_count);
      if (Number.isFinite(n)) setCartCount(n);
      settleCart("added");
    }
    // If every CartSummary was deduped but we still have text, keep the text.
    // If everything was deduped with no text, don't add a blank message.
    if (error && error !== text) batch.push({ content: error });
    if (!batch.length) batch.push({ content: "I didn't quite catch a response — mind trying again?" });

    const msgs = batch.map(
      (m) =>
        ({
          id: String(++chatIdRef.current),
          role: "agent",
          timestamp: new Date(),
          ...m,
        }) as CanvasMessage,
    );
    setChatMessages((prev) => [...prev, ...msgs]); // one update = one render
    setStatusText(null);
    setPendingKinds([]);
    busyRef.current = false;
    cartIntentRef.current = false;
    addedProductRef.current = null;
    setSearching(false);
    settleCart("clear");
  }

  useEffect(() => {
    const stored = agentGateway.getStoredSessionId();
    agentGateway.connect(stored ?? undefined);

    // ── Keep-alive ping ──────────────────────────────────────────────────
    // The agent gateway (Render) sleeps after ~15 min of inactivity.  Ping
    // /health on mount and periodically so the service stays warm and the
    // status indicator shows "online" without waiting for a user message.
    // Retries with backoff while the service is cold-starting.
    let pingTimer: number | undefined;
    let retryTimer: number | undefined;
    let cancelled = false;

    async function keepAliveLoop() {
      // Initial attempt immediately on mount.
      let ok = await agentGateway.ping(10_000);
      if (cancelled) return;
      setAgentConnected(ok);

      if (!ok) {
        // Cold start — retry with exponential backoff (2s → 4s → 8s → 16s → 30s cap)
        let delay = 2_000;
        const retry = async () => {
          if (cancelled) return;
          ok = await agentGateway.ping(15_000);
          if (cancelled) return;
          setAgentConnected(ok);
          if (ok) {
            // Service is warm — switch to a light periodic keep-alive.
            startPeriodicPing();
          } else {
            delay = Math.min(delay * 2, 30_000);
            retryTimer = window.setTimeout(retry, delay);
          }
        };
        retryTimer = window.setTimeout(retry, delay);
      } else {
        startPeriodicPing();
      }
    }

    function startPeriodicPing() {
      // Ping every 5 minutes to stay well under Render's 15-min sleep window.
      // Each ping is a 1 KB GET — negligible bandwidth.
      pingTimer = window.setInterval(async () => {
        if (cancelled) return;
        const ok = await agentGateway.ping(8_000);
        if (!cancelled) setAgentConnected(ok);
        if (!ok) {
          // A ping failed — the service may have slept; fall back to the
          // aggressive retry loop instead of the slow interval.
          window.clearInterval(pingTimer);
          pingTimer = undefined;
          void keepAliveLoop();
        }
      }, 5 * 60_000);
    }

    void keepAliveLoop();

    agentGateway.setHandlers({
      onSession: () => {
        touch();
        setAgentConnected(true);
      },
      onText: (content) => {
        if (!activeRef.current || !content) return;
        touch();
        textBufferRef.current += content;
        scheduleTextFlush();
      },
      onDirective: (directive) => {
        if (!activeRef.current) return;
        touch();
        heldRef.current.push(directive);
        setPendingKinds(heldRef.current.map((d) => d.component));
      },
      onError: (error) => {
        if (!activeRef.current) return;
        touch();
        errorRef.current = error;
      },
      onEnd: () => { void finishTurn(); },
    });
    // Never leave the UI locked if a stream stalls.
    const watchdog = window.setInterval(() => {
      if (activeRef.current && Date.now() - lastEventRef.current > 60_000) {
        errorRef.current = errorRef.current ?? "That's taking longer than usual — please try again.";
        void finishTurn();
      }
    }, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(watchdog);
      if (pingTimer !== undefined) window.clearInterval(pingTimer);
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      agentGateway.disconnect();
    };
  }, []);

  function sendToAgent(
    text: string,
    confirmedToken?: string,
    opts?: { cart?: boolean; addedProductId?: string; imageDataUrl?: string },
  ) {
    if (busyRef.current) return; // locked while the agent is responding
    if (!agentGateway.isConnected()) {
      settleCart("clear");
      pushChat({ role: "agent", content: "The assistant isn't reachable right now — please try again in a moment." });
      return;
    }
    cartIntentRef.current = !!opts?.cart;
    addedProductRef.current = opts?.addedProductId ?? null;
    busyRef.current = true;
    activeRef.current = true;
    touch();
    textBufferRef.current = "";
    heldRef.current = [];
    errorRef.current = null;
    setPendingKinds([]);
    setStatusText(null);
    setSearching(true);
    addUserMessage(text, opts?.imageDataUrl);
    void agentGateway.sendMessage(text, confirmedToken, opts?.imageDataUrl);
  }

  useEffect(() => {
      // Runs for anonymous visitors too — shared links (/s/{code}) land here
      // signed-out, and the agent must resolve them via resolve_share_link.
      if (authLoading) return;
    const resumeMessage = window.sessionStorage.getItem("mp_agent_resume_message");
    if (!resumeMessage) return;
    window.sessionStorage.removeItem("mp_agent_resume_message");
    sendToAgent(resumeMessage);
  }, [authLoading, isAuthenticated]);

  function handleChatSubmit(q: string, imageDataUrl?: string) {
    const trimmed = q.trim();
    if (trimmed || imageDataUrl) sendToAgent(trimmed || "What is this?", undefined, { imageDataUrl });
  }

  function handleClear() {
    if (busyRef.current) return;
    setChatMessages([]);
    chatIdRef.current = 0;
    setStatusText(null);
    setCartState({});
    textBufferRef.current = "";
  }

  // Cart feedback: a CartSummary directive confirms the add; anything else
  // (error, sign-in, end of turn) returns the button to idle without claiming success.
  function settleCart(outcome: "added" | "clear") {
    setCartState((prev) => {
      const next: CartState = {};
      for (const [id, s] of Object.entries(prev)) {
        if (s === "added" || (s === "adding" && outcome === "added")) next[id] = "added";
      }
      return next;
    });
    if (outcome === "added") {
      window.setTimeout(
        () =>
          setCartState((prev) =>
            Object.fromEntries(Object.entries(prev).filter(([, s]) => s !== "added")),
          ),
        2500,
      );
    }
  }

  /** Build a stable key for a CartSummary directive so identical carts aren't re-rendered. */
  function cartKey(d: UiDirective): string | null {
    const p = d.props as Record<string, unknown>;
    const items = (p.items as Array<Record<string, unknown>> | undefined) ?? [];
    const lines = items
      .map((i) => {
        const price = i.unit_price as Record<string, unknown> | undefined;
        return `${i.variant_id ?? ""}:${i.quantity ?? 0}:${price?.amount ?? ""}:${price?.currency ?? ""}`;
      })
      .sort()
      .join(",");
    const subtotal = (p.subtotal as Record<string, unknown> | undefined) ?? {};
    return [String(p.item_count ?? items.length), lines, String(subtotal.amount ?? 0), String(subtotal.currency ?? "")].join("|");
  }

  function handleViewProduct(p: Product) {
    if (busyRef.current) return;
    // Related products: same category or same merchant, from the loaded catalog.
    const related = browseProducts
      .filter(
        (x) =>
          x.id !== p.id &&
          ((p.category_name && x.category_name === p.category_name) ||
            x.merchant_id === p.merchant_id),
      )
      .slice(0, 4);
    // Redesign: product detail opens as a dialog instead of an inline transcript card.
    setViewed({ product: p as Product & ProductDetailExtras, related });
  }

  async function handleAddToCart(p: Product, quantity = 1) {
    if (busyRef.current) return;
    setCartState((prev) => ({ ...prev, [p.id]: "adding" }));
    setStatusText("Checking the latest product details...");
    setSearching(true);
    busyRef.current = true;
    try {
      const current = await getCurrentProduct(p.id);
      if (current.status !== "active") {
        throw new Error("This product is no longer available.");
      }
      if (!Number.isSafeInteger(current.base_price_amount) || current.base_price_amount <= 0) {
        throw new Error("This product does not have a valid current price.");
      }
      if (!current.variants.length) {
        throw new Error("This product has no purchasable variants.");
      }
      const variantPrices = current.variants.map((variant) => {
        const amount = variant.price_override_amount ?? current.base_price_amount;
        const currency = variant.price_override_currency ?? current.base_price_currency;
        if (!Number.isSafeInteger(amount) || amount <= 0 || !currency) {
          throw new Error("A product variant does not have a valid current price.");
        }
        return `variant ${variant.id} (SKU ${variant.sku}): ${amount} ${currency} minor units`;
      });

      const types = current.product_types ?? [current.fulfillment_type];
      const singleUnit = types.includes("digital") || types.includes("service");
      const qty = singleUnit ? 1 : Math.max(1, quantity);
      const productDetails = [
        `Add ${qty} of catalog product ID ${current.id} (${current.title}) to my cart.`,
        `Use this freshly loaded catalog data, not cached product details. Base price: ${current.base_price_amount} ${current.base_price_currency} minor units.`,
        `Current variants and prices: ${variantPrices.join("; ")}.`,
      ].join(" ");

      busyRef.current = false;
      // The next step is choosing the quantity, so the turn shows the cart.
      sendToAgent(productDetails, undefined, { cart: true, addedProductId: current.id });
    } catch (error) {
      busyRef.current = false;
      setSearching(false);
      setStatusText(error instanceof Error ? error.message : "Could not refresh this product.");
      setCartState((prev) => {
        const next = { ...prev };
        delete next[p.id];
        return next;
      });
    }
  }

  async function refreshCartSummary(directive: UiDirective): Promise<UiDirective> {
    const props = directive.props as unknown as CartSummaryProps;
    if (!Array.isArray(props.items)) {
      throw new Error("The agent returned an invalid cart.");
    }
    const productIds = [...new Set(props.items.map((item) => item.product_id))];
    const products = await Promise.all(productIds.map((id) => getCurrentProduct(id)));
    const pricing = repriceCart(props.items, products, props.currency);
    return {
      ...directive,
      props: { ...directive.props, ...pricing },
    };
  }

  async function getCurrentProduct(id: string): Promise<ApiProduct> {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 30_000);
    try {
      return await apiClient.getProduct(id, controller.signal);
    } catch (error) {
      if (controller.signal.aborted) {
        throw new Error("The latest product details could not be loaded in time. Please try again.");
      }
      throw error;
    } finally {
      window.clearTimeout(timeout);
    }
  }

  // Quantities are absolute (idempotent): "set to N", and 0 removes the line.
  function handleCartUpdate(changes: CartChange[]) {
    if (busyRef.current || changes.length === 0) return;
    const parts = changes.map((c) =>
      c.quantity === 0
        ? `remove "${c.product_name}" (variant ${c.variant_id})`
        : `set "${c.product_name}" (variant ${c.variant_id}) to quantity ${c.quantity}`,
    );
    sendToAgent(`Update my cart: ${parts.join("; ")}.`, undefined, { cart: true });
  }

  function scrollToResults() {
    document
      .getElementById("shelf-results")
      ?.scrollIntoView({ block: "start" });
  }

  function getLatestCartItems(): Array<{ variant_id: string; product_id: string; quantity: number }> {
    const directive = [...chatMessagesRef.current]
      .reverse()
      .find((message) => message.directive?.component === "CartSummary")?.directive;
    const rawItems = (directive?.props as Record<string, unknown> | undefined)?.items;
    if (!Array.isArray(rawItems)) return [];
    return rawItems.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const value = item as Record<string, unknown>;
      if (
        typeof value.variant_id !== "string" ||
        typeof value.product_id !== "string" ||
        !Number.isInteger(value.quantity) ||
        Number(value.quantity) <= 0
      ) return [];
      return [{
        variant_id: value.variant_id,
        product_id: value.product_id,
        quantity: Number(value.quantity),
      }];
    });
  }

  function makeIdempotencyKey(): string {
    return typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  async function createAgentOrder(address?: DeliveryAddress) {
    const checkout = pendingCheckout.current;
    if (!checkout || checkoutSubmitting) return;
    if (checkout.fulfillment === "delivery" && !address) {
      throw new Error("A delivery address is required for physical products.");
    }

    setCheckoutSubmitting(true);
    setPaymentError(null);
    setStatusText(null);
    try {
      const resp = await apiClient.checkout(checkout.items, {
        fulfillment_option: checkout.fulfillment,
        delivery_address: address as Record<string, unknown> | undefined,
        // The delivery form already collects the buyer's phone — forward it
        // so the backend can store it on the order for the merchant.
        buyer_phone: address?.phone || undefined,
        idempotency_key: checkout.idempotencyKey,
      });
      setCheckoutPending({
        order_id: String(resp.id),
        order_number: String(resp.order_number),
        status: String(resp.status),
        total_amount: Number(resp.total_amount),
        currency: String(resp.currency),
        fulfillment: checkout.fulfillment,
      });
      setCheckoutPanelOpen(true);
      setCheckoutOrderStatus(String(resp.status));
      setCheckoutStatusError(null);
      setPaymentError(null);
      setStatusText(null);
      setCheckoutSubmitting(false);
    } catch (error) {
      setCheckoutSubmitting(false);
      throw error instanceof Error ? error : new Error("Checkout failed. Please try again.");
    }
  }

  async function handleAgentCheckout() {
    if (!user?.id || user.role !== "buyer") {
      setStatusText("Sign in as a buyer to place your order.");
      return;
    }
    if (checkoutPending) {
      // A previous order that already completed (paid/accepted/delivered/…)
      // must not resurface its modal when a NEW order starts — reset the whole
      // session first. Only genuinely in-progress checkouts are resumed.
      if (isCheckoutComplete(checkoutPending, checkoutOrderStatus)) {
        resetCheckoutSession();
      } else {
        setCheckoutPanelOpen(true);
        return;
      }
    }
    if (checkoutSubmitting) return;
    const retryCheckout = pendingCheckout.current;
    if (retryCheckout) {
      if (retryCheckout.fulfillment === "delivery") {
        pushChat({
          content: "A delivery address is needed for the physical items in your cart.",
          directive: {
            type: "ui_directive",
            version: 1,
            component: "DeliveryAddressForm",
            props: {},
            correlation_id: `checkout-address-${chatIdRef.current + 1}`,
          },
        });
        return;
      }
      try {
        await createAgentOrder();
      } catch (error) {
        setStatusText(error instanceof Error ? error.message : "Checkout failed. Please try again.");
      }
      return;
    }
    const cartItems = getLatestCartItems();
    if (!cartItems.length) {
      setStatusText("Your cart is empty or could not be validated. Refresh the cart and try again.");
      return;
    }

    setStatusText("Preparing checkout…");
    try {
      const productIds = [...new Set(cartItems.map((item) => item.product_id))];
      const products = await Promise.all(productIds.map((id) => apiClient.getProduct(id)));
      const byId = new Map(products.map((product) => [product.id, product]));
      if (cartItems.some((item) => !byId.has(item.product_id))) {
        throw new Error("One or more cart products are unavailable. Update your cart and try again.");
      }
      const fulfillment = resolveCheckoutFulfillment(products);
      pendingCheckout.current = {
        items: cartItems.map(({ variant_id, quantity }) => ({ variant_id, quantity })),
        fulfillment,
        idempotencyKey: makeIdempotencyKey(),
      };
      setStatusText(null);
      setPaymentError(null);
      if (fulfillment === "delivery") {
        pushChat({
          content: "A delivery address is needed for the physical items in your cart.",
          directive: {
            type: "ui_directive",
            version: 1,
            component: "DeliveryAddressForm",
            props: {},
            correlation_id: `checkout-address-${chatIdRef.current + 1}`,
          },
        });
        return;
      }
      await createAgentOrder();
    } catch (error) {
      setStatusText(error instanceof Error ? error.message : "Could not prepare checkout. Please try again.");
    }
  }

  /** Reset the entire checkout session (modal, payment, order status, pending refs). */
  function resetCheckoutSession() {
    setCheckoutPending(null);
    setCheckoutPanelOpen(false);
    setCheckoutOrderStatus(null);
    setCheckoutStatusError(null);
    setPaymentError(null);
    setStatusText(null);
    setPaymentMethods(null);
    setSelectedPaymentMethod(null);
    setPaymentPaying(false);
    pendingCheckout.current = null;
    paymentIdempotencyKey.current = null;
  }

  /**
   * Clear the cart after the buyer confirmed the order and payment mode:
   * reset the header badge to 0, post an empty CartSummary so the UI shows
   * "0 items · ₦0.00", and clear the agent session cart server-side.
   */
  function clearCartUi(currency = "NGN") {
    setCartCount(0);
    setCartState({});
    pushChat({
      content: "All done — your order is confirmed and your cart has been cleared.",
      directive: {
        type: "ui_directive",
        version: 1,
        component: "CartSummary",
        props: {
          items: [],
          subtotal: { amount: 0, currency },
          item_count: 0,
          currency,
          is_empty: true,
          warnings: [],
        },
        correlation_id: `cart-cleared-${chatIdRef.current + 1}`,
      } as UiDirective,
    });
    void agentGateway.clearCart();
  }

  async function handleDirectPayment(provider = "paystack") {
    if (!checkoutPending || paymentPaying) return;
    if (checkoutPending.payment?.payment_url && provider !== "pay_on_delivery") {
      // Same-tab redirect: sessionStorage (auth tokens + pending checkout)
      // survives, and the provider callback returns here with ?trxref&reference.
      window.location.href = checkoutPending.payment.payment_url;
      return;
    }
    setPaymentPaying(true);
    setPaymentError(null);
    try {
      if (checkoutPending.payment?.status === "failed") {
        paymentIdempotencyKey.current = null;
      }
      if (!paymentIdempotencyKey.current || paymentIdempotencyKey.current.orderId !== checkoutPending.order_id) {
        paymentIdempotencyKey.current = {
          orderId: checkoutPending.order_id,
          key: makeIdempotencyKey(),
        };
      }
      const response = await apiClient.processPayment(
        checkoutPending.order_id,
        provider,
        paymentIdempotencyKey.current.key,
      );
      setCheckoutPending((current) =>
        current?.order_id === checkoutPending.order_id
          ? { ...current, payment: response }
          : current,
      );
      // The order and payment mode are now confirmed — the cart has been
      // converted into an order, so clear it (badge shows 0, session cart too).
      clearCartUi(checkoutPending.currency);
      // Online providers return a payment_url; redirect in the SAME tab so the
      // sessionStorage auth state and pending checkout survive the round-trip.
      // pay_on_delivery returns none — the order simply moves to awaiting_approval.
      if (response.payment_url) {
        window.location.href = response.payment_url;
      }
      setPaymentError(null);
      setCheckoutStatusError(null);
    } catch (error) {
      setPaymentError(error instanceof Error ? error.message : "Payment could not be started. You can safely retry.");
    } finally {
      setPaymentPaying(false);
    }
  }

  function handleAction(action: string, data?: unknown): void | Promise<void> {
    if (busyRef.current && action !== "cancel") return; // locked while the agent responds
    if (action === "view_product") {
      if (typeof data === "string") {
        // Open instantly from the loaded catalog when we can; else ask the agent.
        const local = browseProducts.find((x) => x.id === data);
        if (local) handleViewProduct(local);
        else sendToAgent(`Show me details for product ${data}`);
      } else {
        handleViewProduct(data as Product);
      }
    } else if (action === "add_to_cart") {
      const d = data as { product: Product; quantity?: number };
      handleAddToCart(d.product, d.quantity ?? 1);
    } else if (action === "update_cart") {
      handleCartUpdate(data as CartChange[]);
    } else if (action === "suggest") {
      sendToAgent(String(data));
    } else if (action === "back") {
      scrollToResults();
    } else if (action === "checkout") {
      return handleAgentCheckout();
    } else if (action === "submit_delivery_address") {
      if (!data || typeof data !== "object") {
        return Promise.reject(new Error("Enter a valid delivery address."));
      }
      return createAgentOrder(data as DeliveryAddress);
    } else if (action === "process_payment") {
      const d = data as { order_id?: string; provider?: string };
      if (d?.order_id && d.order_id !== checkoutPending?.order_id) return;
      // Use the provider the buyer selected in PaymentSelection — never assume one.
      return handleDirectPayment(typeof d?.provider === "string" && d.provider ? d.provider : "paystack");
    } else if (action === "close_order_success") {
      resetCheckoutSession();
    } else if (action === "track_order") {
      // directive already rendered in chat
    } else if (action === "view_order") {
      // Route through the agent so get_order_status emits an OrderDetail directive.
      const o = data as Partial<Order> | undefined;
      const ref = o?.order_number ?? o?.id;
      if (ref) sendToAgent(`Show me the details of order ${ref}`);
    } else if (action === "confirm") {
      // Confirmation token flow: the ConfirmationDialog passes a token here.
      // For direct checkout, the dialog's onConfirm already called handleDirectCheckout.
      // For agent actions, forward to the agent.
      const token = data as string | undefined;
      if (token) sendToAgent("Confirmed", token);
    } else if (action === "cancel") {
      setStatusText(null);
      setConfirmationDialog(null);
      setChatMessages((messages) =>
        messages.filter((message) => message.directive?.component !== "ConfirmationDialog"),
      );
    } else if (action === "sign_in") {
      if (typeof data === "string" && data.trim()) {
        window.sessionStorage.setItem("mp_agent_resume_message", data);
      }
      window.location.href = "/auth?returnTo=%2F";
    } else if (action === "approve_draft") {
      // Merchant approved the vision-suggested product draft — replay through the
      // agent with a structured instruction (same as WhatsApp "approve").
      const d = data as { suggestion?: Record<string, unknown> } | undefined;
      const s = d?.suggestion ?? {};
      const instruction =
        "Create this product from my approved draft: " +
        `title=${s.title ?? ""}; description=${s.description ?? ""}; ` +
        `category_name=${s.category_name ?? ""}; ` +
        `fulfillment_type=${s.fulfillment_type ?? "physical"}; ` +
        `price_minor=${s.suggested_price_minor ?? 0}; currency=${s.currency ?? "NGN"}. ` +
        "Resolve category_name to a real category_id via get_categories. " +
        "Pass status='active' so the product is published in the catalog. " +
        "If the system says I don't have a merchant/store yet, ask me for " +
        "my business name and call onboard_merchant first, then create it. " +
        "Then attach the photo I sent earlier as the product image.";
      sendToAgent(instruction);
    } else if (action === "edit_draft") {
      // Merchant edited a draft field — ask the agent to update the draft.
      const d = data as { field?: string; value?: string } | undefined;
      if (d?.field && d?.value) {
        sendToAgent(`edit draft ${d.field} ${d.value}`);
      }
    }
  }

  return (
    <div className="min-h-screen bg-[var(--paper)] text-[var(--ink)]">
      {/* Header: redesign.html sticky top bar — brand, nav, sell, bag */}
      <header className="sticky top-0 z-20 bg-[var(--paper)]/95 backdrop-blur border-b border-[var(--line)]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-[68px] flex items-center gap-8">
          <a href="/" aria-label="markto AI home" className="flex items-start gap-0.5">
            <span className="font-[var(--font-serif)] text-[26px] font-bold tracking-[-0.02em] text-[var(--ink)]">markto</span>
            <sup className="font-[var(--font-sans)] text-[10px] font-bold tracking-[0.08em] text-[var(--accent)] mt-1">AI</sup>
          </a>
          <nav className="hidden lg:flex items-center gap-6 text-[15px] font-medium" aria-label="Main">
            <a href="#shelves" className="text-[var(--ink)]/80 hover:text-[var(--ink)] hover:underline">Browse</a>
            {shelfCategories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setShelfCategory(shelfCategory === c ? null : c);
                  document.getElementById("shelves")?.scrollIntoView({ block: "start" });
                }}
                className={"text-[var(--ink)]/80 hover:text-[var(--ink)] hover:underline " + (shelfCategory === c ? "underline font-semibold" : "")}
              >
                {c}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            {isAuthenticated && (user?.role === "merchant_owner" || user?.role === "merchant_staff") ? (
              <a href="/merchant/dashboard" className="hidden md:inline-block rounded-full border border-[var(--ink)] px-[18px] py-2.5 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--ink)] hover:text-[var(--paper)]">
                Sell on markto
              </a>
            ) : (
              <a href="/auth" className="hidden md:inline-block rounded-full border border-[var(--ink)] px-[18px] py-2.5 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--ink)] hover:text-[var(--paper)]">
                Sell on markto
              </a>
            )}
            <button
              type="button"
              onClick={() => setBagOpen(true)}
              aria-label={`Bag, ${cartCount ?? 0} items`}
              className="relative flex h-10 items-center gap-1.5 rounded-full border border-[var(--ink)] px-4 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--ink)] hover:text-[var(--paper)]"
            >
              <ShoppingBag size={16} />
              <span className="hidden sm:inline">Bag</span>
              {cartCount !== null && (
                <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--accent)] px-1.5 text-[12px] font-bold text-[var(--ink)]">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>
        {/* Secondary row: signed-in user menu on one line (no agent dot — that lives in the chat sidebar) */}
        <div className="max-w-7xl mx-auto px-5 sm:px-8 pb-2 flex items-center gap-2">
          {isAuthenticated && user?.role === "buyer" && (
            <button
              type="button"
              onClick={() => setDigitalLibraryOpen(true)}
              aria-label="My library"
              className="flex items-center gap-1.5 rounded-full border border-[var(--line)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--ph)] hover:text-[var(--ink)]"
            >
              <BookOpen size={12} />
              <span>My library</span>
            </button>
          )}
          {isAuthenticated && (user?.role === "merchant_owner" || user?.role === "merchant_staff") && (
            <a
              href="/merchant/dashboard"
              aria-label="Merchant Dashboard"
              className="flex items-center gap-1.5 rounded-full border border-[var(--line)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--ph)] hover:text-[var(--ink)]"
            >
              <LayoutDashboard size={12} />
              <span>Dashboard</span>
            </a>
          )}
          {isAuthenticated ? (
            <button
              onClick={() => logout().catch(() => {})}
              aria-label="Sign out"
              className="flex items-center gap-1.5 rounded-full border border-[var(--line)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--ph)] hover:text-[var(--ink)]"
            >
              <LogOut size={14} />
            </button>
          ) : (
            <a
              href="/auth"
              aria-label="Sign in"
              className="flex items-center gap-1.5 rounded-full border border-[var(--line)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--ph)] hover:text-[var(--ink)]"
            >
              <LogIn size={14} /> Sign in
            </a>
          )}
        </div>
      </header>

      {/* ── Hero: "Shop by asking." + live-filter search (redesign.html) ── */}
      <section className="py-14 pb-10">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <h1 className="font-[var(--font-serif)] font-semibold text-[clamp(48px,7vw,88px)] leading-[0.96] tracking-[-0.03em] m-0 mb-5 max-w-[12ch] text-[var(--ink)]">
            Say it <em className="italic font-medium">Buy It.</em>
          </h1>
          <p className="text-[19px] text-[var(--ink-muted)] max-w-[52ch] mb-7">
                  markto is a marketplace of independent sellers. Describe what you need in plain English, and the assistant will narrow the shelves to match.
                </p>
                <form
                  role="search"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const q = shelfQuery.trim();
                    if (q) handleChatSubmit(q);
                  }}
                  className="flex items-center gap-3 bg-[var(--card)] border border-[var(--line)] rounded-full py-2 pl-[22px] pr-2 max-w-[680px] shadow-[0_1px_0_rgba(22,24,29,0.04)] focus-within:border-[var(--ink)]"
                >
                  <label className="sr-only" htmlFor="q">Search markto</label>
                  <input
                    id="q"
                    type="search"
                    autoComplete="off"
                    placeholder="Try “leather bag under 100k” or “plants for a small flat”"
                    value={shelfQuery}
                    onChange={(e) => setShelfQuery(e.target.value)}
                    className="flex-1 min-w-0 border-0 outline-none bg-transparent text-[17px] py-2.5 placeholder:text-[#7a7e87] text-[var(--ink)]"
            />
            <button
                    type="submit"
                    className="shrink-0 border-0 rounded-full bg-[var(--ink)] text-[var(--paper)] px-5 py-3 font-semibold text-[15px] hover:bg-[#2c2f38]"
            >
                    Ask
            </button>
                </form>
                <p className="mt-3.5 text-sm text-[var(--ink-muted)]">
                  Typing filters the shelves as you go. Press Ask to send it to the assistant.
                </p>
        </div>
            </section>

            <main className="mx-auto max-w-7xl px-5 sm:px-8 pb-[72px]">
              <div className="grid gap-10 items-start lg:grid-cols-[372px_minmax(0,1fr)]">
                {/* ── Assistant sidebar (dark card) ── */}
                <aside
                  aria-label="markto assistant"
                  className="flex h-[560px] flex-col overflow-hidden rounded-[var(--radius-panel)] bg-[var(--dark)] text-[var(--paper)] min-h-[480px] lg:sticky lg:top-[92px] lg:h-[min(700px,calc(100vh-116px))]"
                >
                  <div className="flex items-center gap-3 px-5 py-[18px] border-b border-[var(--dark-line)]">
                    <AgentAvatar />
                    <div>
                      <div className="font-semibold text-base">markto assistant</div>
                      <div className="flex items-center gap-1.5 text-[13px] text-[#b9bdc6]">
                        <span className={"w-[7px] h-[7px] rounded-full " + (agentConnected ? "bg-[#5fd39a]" : "bg-red-400")} />
                        Here to help you browse
                      </div>
                    </div>
                    <span className="ml-auto flex items-center gap-1.5 text-xs text-[var(--paper)]/60">
                      <span className="hidden sm:inline">Agent {agentConnected ? "online" : "offline"}</span>
                    </span>
                  </div>

                  <div className="flex-1 overflow-y-auto px-5 py-5">
                    <AgentTranscript
                      messages={chatMessages}
                      starters={STARTER_PROMPTS}
                      onSend={handleChatSubmit}
                      onClear={handleClear}
                      isSearching={searching}
                      statusText={statusText}
                      pendingKinds={pendingKinds}
                      renderDirective={(d, meta) => (
                        <RenderDirective directive={d} onAction={handleAction} cartState={cartState} readOnly={!meta.isLatest} currentOrderId={checkoutPending?.order_id} />
                      )}
                      resultsAnchorId="shelf-results"
                      className=""
                    />
                  </div>

                  <AgentComposer
                    placeholder="Ask about anything on the shelves"
                    onSend={handleChatSubmit}
                    isSearching={searching}
                  />
                </aside>

                {/* ── Main column: agent results on top, shelves below ── */}
                <section
                  id="shelves"
                  aria-labelledby="shelfTitle"
                  className="scroll-mt-20 min-w-0 space-y-10"
                >
                  {/* Latest agent result, rendered once at full width */}
                  <div
                    id="shelf-results"
                    {...(searching ? ({ inert: "" } as Record<string, string>) : {})}
                    className={"scroll-mt-24 transition-opacity duration-200 " + (searching ? "opacity-70" : "")}
                  >
                    {latestResult?.directive && latestResult.directive.component !== "ProductDetail" && (
                      <div className="mp-reveal">
                        <RenderDirective
                          directive={latestResult.directive}
                          onAction={handleAction}
                          cartState={cartState}
                          readOnly={false}
                          currentOrderId={checkoutPending?.order_id}
                        />
                      </div>
                    )}
                    {searching && pendingKinds.length > 0 && !latestResult && (
                      <ProductGridSkeleton count={5} />
                    )}
                  </div>

                  {browseLoading ? (
                    <ProductGridSkeleton count={10} />
                  ) : browseError ? (
                    <div className="flex items-center gap-3 rounded-[var(--radius-card)] border border-dashed border-[#c9c2b5] bg-[var(--card)] p-6 text-sm text-[var(--ink-muted)]">
                      <Package size={18} />
                      <span>{browseError}</span>
                      <button
                        onClick={loadProducts}
                        className="h-9 rounded-full bg-[var(--ink)] px-4 font-medium text-[var(--paper)] hover:bg-[#2c2f38]"
                      >
                        Try again
                      </button>
              </div>
                  ) : (
                    <ProductGrid
                      products={browseProducts}
                      title="The shelves"
                      filterText={shelfQuery}
                      category={shelfCategory ?? undefined}
                      sort={shelfSort}
                      cartState={cartState}
                      onView={handleViewProduct}
                      onAddToCart={(p) => handleAddToCart(p)}
                      onCategoryChange={setShelfCategory}
                      onSortChange={setShelfSort}
                      onClearFilters={() => setShelfQuery("")}
                    />
                  )}
                </section>
              </div>
      </main>

      <footer className="border-t border-[var(--line)] py-6 text-sm text-[var(--ink-muted)]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 flex justify-between gap-4 flex-wrap">
          <span>markto AI · Agentic marketplace</span>
          <span>Prices in Naira (₦)</span>
        </div>
      </footer>

      {/* ── Agent checkout payment panel ── */}
      {checkoutPending && checkoutPanelOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold text-[var(--color-foreground)]">Complete your order</h2>
                <p className="mt-1 text-xs text-[var(--color-muted)]">Order {checkoutPending.order_number}</p>
              </div>
              <button
                type="button"
                onClick={() => resetCheckoutSession()}
                aria-label="Close checkout"
                className="rounded-lg p-1 text-[var(--color-muted)] hover:bg-slate-100"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <div className="rounded-xl border border-[var(--color-border)] bg-slate-50 p-4">
              <div className="flex items-center justify-between text-sm">
                <span className="text-[var(--color-muted)]">Total</span>
                <span className="font-semibold">{new Intl.NumberFormat("en-NG", {
                  style: "currency",
                  currency: checkoutPending.currency,
                  maximumFractionDigits: 0,
                }).format(checkoutPending.total_amount / 100)}</span>
              </div>
              <p className="mt-3 text-sm text-[var(--color-muted)]">
                {checkoutPending.fulfillment === "delivery"
                  ? "After payment, the merchant will confirm and accept your order, then arrange normal delivery."
                  : checkoutPending.fulfillment === "digital"
                    ? "After payment, the merchant will confirm and accept your order. Your digital purchase will then be available in My library."
                    : "After payment, the merchant will confirm and accept your order, then contact you about service fulfillment."}
              </p>
            </div>

            {checkoutPending.payment?.status === "success" ? (
              <div className="rounded-lg border border-[var(--color-success-fg)]/20 bg-[var(--color-success-bg)]/20 p-4 text-sm">
                <p className="font-semibold text-[var(--color-success-fg)]">Payment confirmed by the provider.</p>
                <p className="mt-1 text-[var(--color-muted)]">
                  {checkoutOrderStatus === "accepted"
                    ? "The merchant has accepted the order."
                    : checkoutOrderStatus === "cancelled" || checkoutOrderStatus === "refunded"
                      ? `The order is ${checkoutOrderStatus}. Contact support if this status does not match your payment.`
                      : "Waiting for the merchant to accept your order."}
                </p>
                {checkoutPending.fulfillment === "digital" &&
                  checkoutOrderStatus === "accepted" && (
                    <button
                      type="button"
                      onClick={() => setDigitalLibraryOpen(true)}
                      className="mt-3 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--color-primary-hover)]"
                    >
                      Open My library
                    </button>
                  )}
              </div>
            ) : checkoutPending.payment?.status === "failed" ? (
              <p role="alert" className="rounded-lg bg-[var(--color-danger-bg)] p-3 text-sm text-[var(--color-danger-fg)]">
                Payment failed. Retry securely; your order remains available and will not be duplicated.
              </p>
            ) : checkoutPending.payment ? (
              checkoutPending.payment.provider === "pay_on_delivery" ||
              checkoutPending.payment.payment_method === "pay_on_delivery" ? (
                <div className="rounded-lg border border-[var(--color-primary)]/25 bg-[var(--color-primary-soft)] p-4 text-sm">
                  <p className="font-medium text-[var(--color-foreground)]">Pay on Delivery selected.</p>
                  <p className="mt-1 text-[var(--color-muted)]">
                    Your order is placed and awaiting merchant confirmation. The merchant will
                    confirm payment after your delivery arrives.
                  </p>
                </div>
              ) : (
                <div className="rounded-lg border border-[var(--color-warning-fg)]/20 bg-[var(--color-warning-bg)]/20 p-4 text-sm">
                  <p className="font-medium">Payment is {checkoutPending.payment.status}.</p>
                  <p className="mt-1 text-[var(--color-muted)]">Complete payment in the provider window. We’re checking for confirmation automatically.</p>
                </div>
              )
            ) : (
              <p className="text-sm text-[var(--color-muted)]">
                Secure payment is required before the merchant can process this order.
              </p>
            )}

            {checkoutPending.payment?.payment_url && checkoutPending.payment.status !== "success" && (
              <a
                href={checkoutPending.payment.payment_url}
                target="_blank"
                rel="noopener noreferrer"
                className="block rounded-lg border border-[var(--color-primary)] px-4 py-2.5 text-center text-sm font-semibold text-[var(--color-primary)] hover:bg-[var(--color-primary-soft)]"
              >
                Complete payment
              </a>
            )}

            {!checkoutPending.payment || checkoutPending.payment.status === "failed" ? (
              paymentMethods && paymentMethods.length > 0 ? (
                <PaymentSelection
                  methods={paymentMethods}
                  selected={selectedPaymentMethod}
                  onSelect={setSelectedPaymentMethod}
                  loading={paymentPaying}
                  onPayNow={() => void handleDirectPayment("paystack")}
                  onPayOnDelivery={() => void handleDirectPayment("pay_on_delivery")}
                  onConfirm={(m) => void handleDirectPayment(m)}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => void handleDirectPayment()}
                  disabled={paymentPaying}
                  className="w-full rounded-xl bg-[var(--color-primary)] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-primary-hover)] disabled:opacity-50"
                >
                  {paymentPaying ? "Starting payment…" : checkoutPending.payment?.status === "failed" ? "Retry payment" : "Pay securely"}
                </button>
              )
            ) : null}

            {paymentError && <p role="alert" className="text-sm text-[var(--color-danger-fg)]">{paymentError}</p>}
            {checkoutStatusError && (
              <p role="alert" className="text-sm text-[var(--color-warning-fg)]">
                Could not refresh payment status: {checkoutStatusError}. The payment link remains available; try again shortly.
              </p>
            )}
            {checkoutPending.payment?.status === "success" &&
              checkoutPending.fulfillment !== "digital" &&
              checkoutOrderStatus === "accepted" && (
                <p className="rounded-lg bg-[var(--color-success-bg)]/20 p-3 text-sm text-[var(--color-success-fg)]">
                  Your order is accepted. Follow its status in your order updates while the merchant completes fulfillment.
                </p>
              )}
            {["shipped", "in_transit", "out_for_delivery"].includes(checkoutOrderStatus ?? "") && (
              <p className="rounded-lg bg-[var(--color-primary-soft)] p-3 text-sm text-[var(--color-primary)]">
                Good news — your order is on its way (status: {checkoutOrderStatus}).
              </p>
            )}
            {["fulfilled", "delivered"].includes(checkoutOrderStatus ?? "") && (
              <p className="rounded-lg bg-[var(--color-success-bg)]/20 p-3 text-sm text-[var(--color-success-fg)]">
                Your order has been delivered. Enjoy!
              </p>
            )}
            <div className="flex justify-end">
              {checkoutOrderStatus === "accepted" && checkoutPending.payment?.status === "success" && (
                <button
                  type="button"
                  onClick={() => resetCheckoutSession()}
                  className="mr-auto rounded-xl border border-[var(--color-border)] px-4 py-2.5 text-sm font-medium text-[var(--color-foreground)] hover:bg-slate-50"
                >
                  Start another order
                </button>
              )}
              <button
                type="button"
                onClick={() => resetCheckoutSession()}
                className="rounded-xl border border-[var(--color-border)] px-4 py-2.5 text-sm font-medium text-[var(--color-foreground)] hover:bg-slate-50"
              >
                {checkoutPending.payment ? "Close" : "Cancel"}
              </button>
            </div>
          </div>
        </div>
      )}

      {digitalLibraryOpen && (
        <DigitalLibrary onClose={() => setDigitalLibraryOpen(false)} />
      )}

      {/* ── Product detail dialog (2-column, redesign.html) ──
          Opens both for card clicks (`viewed`) and agent-emitted
          ProductDetail directives (`agentDetail`). */}
      {(() => {
        const detail =
          viewed != null
            ? { product: viewed.product, related: viewed.related, onClose: () => setViewed(null) }
            : agentDetailDirective
              ? {
                  product: agentDetailDirective.props as unknown as Product & ProductDetailExtras,
                  related: asProducts((agentDetailDirective.props as unknown as ProductDetailDirectiveProps).related),
                  onClose: () =>
                    setChatMessages((msgs) =>
                      msgs.filter((m) => m !== agentDetailMessage),
                    ),
                }
              : null;
        if (!detail) return null;
        return (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(22,24,29,0.55)] backdrop-blur-sm p-4"
          onClick={detail.onClose}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="detailName"
            className="relative w-full max-w-[780px] overflow-hidden rounded-[var(--radius-panel)] bg-[var(--card)] text-[var(--ink)] shadow-[0_30px_80px_rgba(0,0,0,0.3)]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={detail.onClose}
              aria-label="Close"
              className="absolute right-3.5 top-3.5 z-10 flex h-10 w-10 items-center justify-center rounded-full border-0 bg-white/90 text-xl leading-none text-[var(--ink)] hover:bg-white"
            >
              ×
            </button>
            <div className="max-h-[90vh] overflow-y-auto">
              <ProductDetail
                product={detail.product}
                related={detail.related}
                cartState={cartState?.[detail.product.id]}
                onBack={detail.onClose}
                onAddToCart={(p, qty) => {
                  void handleAddToCart(p, qty);
                  detail.onClose();
                }}
                onView={(p) => handleViewProduct(p)}
                onSuggest={(text) => {
                  detail.onClose();
                  sendToAgent(text);
                }}
              />
            </div>
          </div>
        </div>
        );
      })()}

      {/* ── Shopping bag drawer (redesign.html bag dialog) ── */}
      {bagOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(22,24,29,0.55)] backdrop-blur-sm p-4"
          onClick={() => setBagOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="bagTitle"
            className="w-full max-w-[460px] rounded-[var(--radius-panel)] bg-[var(--card)] text-[var(--ink)] shadow-[0_30px_80px_rgba(0,0,0,0.3)]"
            onClick={(e) => e.stopPropagation()}
          >
            {latestCartProps ? (
              <CartSummary
                {...latestCartProps}
                onClose={() => setBagOpen(false)}
                onCheckout={() => {
                  setBagOpen(false);
                  void handleAgentCheckout();
                }}
                onUpdateItems={(changes) => handleCartUpdate(changes)}
                onEmptyCart={() => sendToAgent("Clear my cart", undefined, { cart: true })}
                images={bagImages}
              />
            ) : (
              <div className="p-6">
                <div className="flex items-center justify-between border-b border-[var(--line)] pb-4">
                  <h3 id="bagTitle" className="font-[var(--font-serif)] text-[28px] font-semibold">Your bag</h3>
                  <button
                    type="button"
                    onClick={() => setBagOpen(false)}
                    aria-label="Close bag"
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--line)] text-lg leading-none"
                  >
                    ×
                  </button>
                </div>
                <p className="py-6 text-center text-sm text-[var(--ink-muted)]">Empty bag</p>
                <div className="flex flex-col gap-2.5 border-t border-[var(--line)] pt-4">
                  <div className="flex justify-between text-base">
                    <span className="text-[var(--ink-muted)]">Total</span>
                    <strong className="text-xl font-bold">₦0</strong>
                  </div>
                  <button
                    type="button"
                    disabled
                    className="h-12 w-full rounded-full bg-[var(--ink)] font-semibold text-[var(--paper)] opacity-40"
                  >
                    Checkout
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Confirmation dialog overlay ──
          Used for checkout confirmation so the buyer never has to type
          "confirm" into the chat. */}
      {confirmationDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <ConfirmationDialog
              title={confirmationDialog.title}
              message={confirmationDialog.message}
              onConfirm={() => {
                confirmationDialog.onConfirm();
                setConfirmationDialog(null);
              }}
              onCancel={() => setConfirmationDialog(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}