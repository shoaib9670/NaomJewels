import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import axios from "axios";
import { ArrowLeft, Check, Package, Truck, House, Gift, X, Copy } from "@phosphor-icons/react";
import { toast } from "sonner";
import { API, authHeaders, errorMessage, formatPrice } from "@/lib/api";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";

const STEPS = [
  { status: "confirmed", label: "Confirmed", icon: Check },
  { status: "processing", label: "Preparing", icon: Package },
  { status: "shipped", label: "Shipped", icon: Truck },
  { status: "delivered", label: "Delivered", icon: House },
];

const fmtDate = (iso) =>
  new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

// Common carriers' tracking pages; anything else shows the number only.
const trackingUrl = (carrier, number) => {
  const c = (carrier || "").toLowerCase();
  const n = encodeURIComponent(number);
  if (c.includes("ups")) return `https://www.ups.com/track?tracknum=${n}`;
  if (c.includes("fedex")) return `https://www.fedex.com/fedextrack/?trknbr=${n}`;
  if (c.includes("usps")) return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}`;
  if (c.includes("dhl")) return `https://www.dhl.com/en/express/tracking.html?AWB=${n}`;
  return null;
};

export const OrderDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setOrder(null);
    setError("");
    axios
      .get(`${API}/orders/${id}`, { headers: authHeaders() })
      .then((res) => active && setOrder(res.data.order))
      .catch((e) => active && setError(e.response?.status === 404 ? "We couldn't find that order." : errorMessage(e)));
    return () => { active = false; };
  }, [id]);

  if (error) {
    return (
      <main className="min-h-[60vh] flex items-center justify-center px-4">
        <div className="text-center">
          <h2 className="font-display font-light text-[32px] sm:text-[40px] leading-none tracking-[-0.03em] mb-4">{error}</h2>
          <Link to="/orders" className="btn-secondary">Back to Orders</Link>
        </div>
      </main>
    );
  }

  if (!order) {
    return (
      <main className="min-h-[60vh] flex items-center justify-center">
        <div className="spinner" />
      </main>
    );
  }

  const cancelled = order.status === "cancelled";
  const reachedIndex = STEPS.findIndex((s) => s.status === order.status);
  const whenReached = (status) => order.status_history?.find((h) => h.status === status)?.at;
  const trackLink = order.tracking_number ? trackingUrl(order.carrier, order.tracking_number) : null;

  return (
    <main className="min-h-screen" data-testid="order-detail-page">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-8">
        <div className="flex items-center gap-3 mb-6 sm:mb-8">
          <button onClick={() => navigate("/orders")} className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-black/5" aria-label="Back to orders">
            <ArrowLeft size={20} />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="font-display font-light text-[40px] sm:text-[56px] md:text-[72px] leading-[0.95] tracking-[-0.035em]">
              Order #{order.id.slice(0, 8)}
            </h1>
            <p className="text-xs sm:text-sm text-[#6F685F]">Placed {fmtDate(order.created_at)}</p>
          </div>
          <OrderStatusBadge status={order.status} />
        </div>

        {/* Tracking timeline */}
        <section className="bg-[#EAE4D9] p-4 sm:p-6 mb-6" data-testid="order-timeline">
          {cancelled ? (
            <div className="flex items-center gap-3 text-[#8B3A25]">
              <div className="w-10 h-10 rounded-full bg-[#8B3A25]/10 flex items-center justify-center"><X size={18} weight="bold" /></div>
              <div>
                <p className="font-medium">This order was cancelled</p>
                {whenReached("cancelled") && <p className="text-xs text-[#8B3A25]/80">{fmtDate(whenReached("cancelled"))}</p>}
              </div>
            </div>
          ) : (
            <ol className="grid grid-cols-4 gap-1">
              {STEPS.map((step, i) => {
                const done = i <= reachedIndex;
                const Icon = step.icon;
                const at = whenReached(step.status);
                return (
                  <li key={step.status} className="relative flex flex-col items-center text-center">
                    {i > 0 && (
                      <span className={`absolute top-5 right-1/2 w-full h-0.5 -z-0 ${i <= reachedIndex ? "bg-[#2F4A3A]" : "bg-black/10"}`} aria-hidden />
                    )}
                    <span className={`relative z-10 w-10 h-10 rounded-full flex items-center justify-center ${done ? "bg-[#2F4A3A] text-white" : "bg-[#FBF9F5] text-[#B5AEA3] border border-[#D6CDBE]"}`}>
                      <Icon size={18} weight={done ? "bold" : "light"} />
                    </span>
                    <span className={`text-[11px] sm:text-xs mt-2 ${done ? "font-medium" : "text-[#8A8379]"}`}>{step.label}</span>
                    {at && <span className="text-[10px] text-[#6F685F] hidden sm:block">{fmtDate(at)}</span>}
                  </li>
                );
              })}
            </ol>
          )}

          {order.tracking_number && (
            <div className="mt-6 pt-4 border-t border-[#D6CDBE] flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
              <Truck size={18} className="text-[#2F4A3A]" />
              <span className="text-[#6F685F]">{order.carrier || "Tracking"}:</span>
              <span className="font-medium">{order.tracking_number}</span>
              <button
                onClick={() => navigator.clipboard?.writeText(order.tracking_number).then(() => toast.success("Copied"))}
                className="p-1 text-[#8A8379] hover:text-black"
                aria-label="Copy tracking number"
              >
                <Copy size={14} />
              </button>
              {trackLink && (
                <a href={trackLink} target="_blank" rel="noopener noreferrer" className="text-[#8B3A25] underline underline-offset-2">
                  Track with {order.carrier}
                </a>
              )}
            </div>
          )}
        </section>

        {/* Items */}
        <section className="bg-[#FBF9F5] border border-[#D6CDBE] p-4 sm:p-6 mb-6">
          <h2 className="eyebrow !text-[#15120F] pb-3 border-b border-[#15120F] mb-4">Items</h2>
          <div className="space-y-4">
            {order.items.map((item, i) => (
              <div key={item.line_id || `${item.product_id}-${i}`} className="flex gap-3 sm:gap-4">
                <Link to={`/product/${item.product_id}`} className="flex-shrink-0">
                  {item.image ? (
                    <img src={item.image} alt={item.name} className="w-16 h-16 object-cover" />
                  ) : (
                    <div className="w-16 h-16 bg-[#EAE4D9]" />
                  )}
                </Link>
                <div className="flex-1 min-w-0">
                  <Link to={`/product/${item.product_id}`} className="text-sm font-medium hover:underline line-clamp-1">{item.name}</Link>
                  <p className="text-xs text-[#6F685F]">Qty {item.quantity}{item.size ? ` · Size ${item.size}` : ""}</p>
                  {item.engraving && <p className="text-xs text-[#6F685F]">Engraving: “{item.engraving}”</p>}
                </div>
                {item.price != null && <p className="text-sm font-medium">{formatPrice(item.price * item.quantity)}</p>}
              </div>
            ))}
          </div>

          {order.gift_wrap && (
            <div className="mt-5 p-3 bg-[#EAE4D9] text-sm flex gap-3">
              <Gift size={18} className="text-[#8B3A25] flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-medium">Gift wrapped</p>
                {order.gift_message && <p className="text-[#57514A] italic mt-1">“{order.gift_message}”</p>}
              </div>
            </div>
          )}

          <div className="border-t border-[#D6CDBE] mt-5 pt-4 space-y-2 text-sm">
            {order.subtotal != null && (
              <div className="flex justify-between"><span className="text-[#6F685F]">Subtotal</span><span>{formatPrice(order.subtotal)}</span></div>
            )}
            {order.engraving_total > 0 && (
              <div className="flex justify-between"><span className="text-[#6F685F]">Engraving</span><span>{formatPrice(order.engraving_total)}</span></div>
            )}
            {order.shipping != null && (
              <div className="flex justify-between"><span className="text-[#6F685F]">Shipping</span><span>{order.shipping ? formatPrice(order.shipping) : "Free"}</span></div>
            )}
            {order.gift_wrap_fee > 0 && (
              <div className="flex justify-between"><span className="text-[#6F685F]">Gift wrap</span><span>{formatPrice(order.gift_wrap_fee)}</span></div>
            )}
            <div className="flex justify-between font-medium text-base pt-2 border-t border-[#D6CDBE]">
              <span>Total</span><span>{formatPrice(order.total)}</span>
            </div>
          </div>
        </section>

        {order.status === "delivered" && (
          <p className="text-sm text-center text-[#6F685F]">
            Loving your new pieces? <Link to={`/product/${order.items[0]?.product_id}#reviews`} className="text-[#8B3A25] underline">Leave a review</Link>
          </p>
        )}
      </div>
    </main>
  );
};
