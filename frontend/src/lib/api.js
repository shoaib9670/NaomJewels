export const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

export const TOKEN_KEY = "emay_token";

export const authHeaders = () => {
  const t = localStorage.getItem(TOKEN_KEY);
  return t ? { Authorization: `Bearer ${t}` } : {};
};

// Turns any API error into text that is safe to render.
export const errorMessage = (err, fallback = "Something went wrong") => {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail[0]?.message) return detail[0].message;
  if (err?.response?.status === 503) return "The store is waking up. Please try again in a moment.";
  if (err?.message === "Network Error") return "Can't reach the store right now. Check your connection.";
  return fallback;
};

// Prices are Indian rupees. Indian digit grouping (₹1,49,999); paise shown only when present.
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const formatPrice = (n) => inr.format(Number(n || 0));

// Short form for chart axes and tight labels: ₹12K, ₹1.2L.
const inrCompact = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", notation: "compact", maximumFractionDigits: 1 });
export const formatPriceCompact = (n) => inrCompact.format(Number(n || 0));

// Used only until /api/config answers; the backend's lib/pricing.js is the source of truth.
export const DEFAULT_PRICING = {
  currency: "inr",
  free_shipping_threshold: 2999,
  shipping_fee: 99,
  gift_wrap_fee: 199,
  engraving_fee: 499,
  engraving_max_length: 20,
  max_quantity_per_line: 10,
};

export const CATEGORIES = [
  { id: "rings", name: "Rings" },
  { id: "necklaces", name: "Necklaces" },
  { id: "earrings", name: "Earrings" },
  { id: "bracelets", name: "Bracelets" },
  { id: "bangles", name: "Bangles" },
  { id: "anklets", name: "Anklets" },
  { id: "pendants", name: "Pendants" },
  { id: "nose-pins", name: "Nose Pins" },
];

export const categoryName = (id) => CATEGORIES.find((c) => c.id === id)?.name || id;
