import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, NavLink, Route, Routes, useNavigate } from "react-router-dom";
import axios from "axios";
import { toast } from "sonner";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import {
  Gauge, Package, Receipt, Users, ChatText, EnvelopeSimple, Storefront, Plus, PencilSimple, Trash,
  MagnifyingGlass, X, Warning, Star, CaretDown, CaretUp, DownloadSimple, SpinnerGap, ShieldCheck,
} from "@phosphor-icons/react";
import { API, authHeaders, errorMessage, formatPrice, formatPriceCompact, CATEGORIES, categoryName } from "@/lib/api";
import { useApp } from "@/lib/appContext";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";

const ORDER_STATUSES = ["confirmed", "processing", "shipped", "delivered", "cancelled"];
const BAR_COLOR = "#B86B45"; // rose gold, darkened to pass contrast and chroma checks on white

const api = {
  get: (path, params) => axios.get(`${API}/admin${path}`, { params, headers: authHeaders() }).then((r) => r.data),
  post: (path, body) => axios.post(`${API}/admin${path}`, body, { headers: authHeaders() }).then((r) => r.data),
  put: (path, body) => axios.put(`${API}/admin${path}`, body, { headers: authHeaders() }).then((r) => r.data),
  patch: (path, body) => axios.patch(`${API}/admin${path}`, body, { headers: authHeaders() }).then((r) => r.data),
  del: (path) => axios.delete(`${API}/admin${path}`, { headers: authHeaders() }).then((r) => r.data),
};

const serif = { fontFamily: "var(--font-display)" };
const pluralItems = (n) => `${n} ${n === 1 ? "item" : "items"}`;
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "–");

const PageTitle = ({ children, action }) => (
  <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
    <h1 className="font-display font-light text-[36px] sm:text-[48px] leading-none tracking-[-0.03em]">{children}</h1>
    {action}
  </div>
);

const Panel = ({ title, children, className = "", action }) => (
  <section className={`bg-[#FBF9F5] border border-[#D6CDBE] ${className}`}>
    {title && (
      <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-[#D6CDBE]">
        <h2 className="eyebrow !text-[#15120F]">{title}</h2>
        {action}
      </div>
    )}
    {children}
  </section>
);

const Loading = () => (
  <div className="flex justify-center py-16"><div className="spinner" /></div>
);

const SearchInput = ({ value, onChange, placeholder }) => (
  <div className="relative flex-1 min-w-[180px] max-w-xs">
    <MagnifyingGlass size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8A8379]" />
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
      className="w-full pl-9 pr-3 py-2.5 border border-[#D6CDBE] text-sm bg-[#FBF9F5]"
    />
  </div>
);

// Debounced value for search boxes.
const useDebounced = (value, ms = 300) => {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
};

// ==================== OVERVIEW ====================
const StatTile = ({ label, value, sub }) => (
  <div className="bg-[#FBF9F5] border border-[#D6CDBE] p-4 sm:p-5">
    <p className="text-[11px] tracking-[0.15em] uppercase text-[#6F685F] mb-2">{label}</p>
    <p className="text-2xl sm:text-3xl font-light tabular-nums">{value}</p>
    {sub && <p className="text-xs text-[#8A8379] mt-1">{sub}</p>}
  </div>
);

const RevenueTooltip = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="bg-[#FBF9F5] border border-[#D6CDBE]  px-3 py-2 text-xs">
      <p className="text-[#6F685F] mb-1">{new Date(`${d.date}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</p>
      <p className="font-medium text-sm">{formatPrice(d.revenue)}</p>
      <p className="text-[#6F685F]">{d.orders} {d.orders === 1 ? "order" : "orders"}</p>
    </div>
  );
};

const Overview = () => {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState("");
  const [showTable, setShowTable] = useState(false);

  useEffect(() => {
    api.get("/stats").then(setStats).catch((e) => setError(errorMessage(e)));
  }, []);

  if (error) return <p className="text-sm text-[#8B3A25]">{error}</p>;
  if (!stats) return <Loading />;

  const last30 = stats.revenue_by_day.reduce((s, d) => s + d.revenue, 0);
  const tick = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });

  return (
    <>
      <PageTitle>Overview</PageTitle>
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4 mb-6">
        <StatTile label="Revenue" value={formatPrice(stats.revenue)} sub="All time, excl. cancelled" />
        <StatTile label="Orders" value={stats.orders} />
        <StatTile label="Avg. order" value={formatPrice(stats.average_order_value)} />
        <StatTile label="Customers" value={stats.customers} />
        <StatTile label="Products" value={stats.products} />
        <StatTile label="Subscribers" value={stats.subscribers} />
      </div>

      <Panel
        title="Revenue · last 30 days"
        className="mb-6"
        action={
          <button onClick={() => setShowTable(!showTable)} className="text-xs text-[#6F685F] hover:text-black underline underline-offset-2">
            {showTable ? "Show chart" : "Show table"}
          </button>
        }
      >
        <div className="px-4 sm:px-5 pt-4">
          <p className="text-2xl font-light tabular-nums">{formatPrice(last30)}</p>
        </div>
        {showTable ? (
          <div className="max-h-72 overflow-y-auto px-4 sm:px-5 pb-4">
            <table className="w-full text-sm mt-3">
              <thead><tr className="text-left text-xs text-[#6F685F]"><th className="py-2 font-normal">Day</th><th className="font-normal text-right">Orders</th><th className="font-normal text-right">Revenue</th></tr></thead>
              <tbody>
                {[...stats.revenue_by_day].reverse().map((d) => (
                  <tr key={d.date} className="border-t border-[#D6CDBE]">
                    <td className="py-1.5">{tick(d.date)}</td>
                    <td className="text-right tabular-nums">{d.orders}</td>
                    <td className="text-right tabular-nums">{formatPrice(d.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="h-60 sm:h-72 px-2 pb-3" data-testid="revenue-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.revenue_by_day} margin={{ top: 16, right: 12, bottom: 0, left: 0 }} barCategoryGap={2}>
                <CartesianGrid vertical={false} stroke="#000" strokeOpacity={0.06} />
                <XAxis dataKey="date" tickFormatter={tick} tick={{ fontSize: 11, fill: "#6b7280" }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={24} />
                <YAxis tickFormatter={(v) => formatPriceCompact(v)} tick={{ fontSize: 11, fill: "#6b7280" }} axisLine={false} tickLine={false} width={52} allowDecimals={false} />
                <Tooltip content={<RevenueTooltip />} cursor={{ fill: "#000", fillOpacity: 0.04 }} />
                <Bar dataKey="revenue" fill={BAR_COLOR} radius={[4, 4, 0, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Panel>

      <div className="grid lg:grid-cols-3 gap-6">
        <Panel title="Recent orders" className="lg:col-span-2" action={<Link to="/admin/orders" className="text-xs text-[#8B3A25] hover:underline">View all</Link>}>
          {stats.recent_orders.length === 0 ? (
            <p className="p-5 text-sm text-[#6F685F]">No orders yet.</p>
          ) : (
            <ul className="divide-y divide-black/5">
              {stats.recent_orders.map((o) => (
                <li key={o.id} className="px-4 sm:px-5 py-3 flex items-center gap-3 text-sm">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium">#{o.id.slice(0, 8)} <span className="text-[#6F685F] font-normal">· {o.user_name || o.user_email || "Customer"}</span></p>
                    <p className="text-xs text-[#6F685F]">{fmtDate(o.created_at)} · {pluralItems(o.items.reduce((s, i) => s + i.quantity, 0))}</p>
                  </div>
                  <OrderStatusBadge status={o.status} />
                  <span className="tabular-nums w-20 text-right">{formatPrice(o.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <div className="space-y-6">
          <Panel title="Orders by status">
            <ul className="p-4 sm:p-5 space-y-2.5">
              {ORDER_STATUSES.map((s) => (
                <li key={s} className="flex items-center justify-between text-sm">
                  <Link to={`/admin/orders?status=${s}`}><OrderStatusBadge status={s} /></Link>
                  <span className="tabular-nums">{stats.orders_by_status[s] || 0}</span>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Low stock" action={<Link to="/admin/products?low_stock=true" className="text-xs text-[#8B3A25] hover:underline">Manage</Link>}>
            {stats.low_stock.length === 0 ? (
              <p className="p-5 text-sm text-[#6F685F]">Everything is well stocked.</p>
            ) : (
              <ul className="divide-y divide-black/5">
                {stats.low_stock.map((p) => (
                  <li key={p.id} className="px-4 sm:px-5 py-2.5 flex items-center gap-3 text-sm">
                    <img src={p.images?.[0]} alt="" className="w-8 h-8 object-cover" />
                    <span className="flex-1 min-w-0 truncate">{p.name}</span>
                    <span className={`flex items-center gap-1 text-xs ${p.stock === 0 ? "text-[#8B3A25]" : "text-[#6B5226]"}`}>
                      <Warning size={14} weight="fill" /> {p.stock === 0 ? "Sold out" : `${p.stock} left`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
};

// ==================== PRODUCTS ====================
const EMPTY_PRODUCT = {
  name: "", description: "", price: "", original_price: "", category: "rings", images: [""],
  metal: "gold", color: "gold", stock: "0", is_bestseller: false, is_new: true, sizes: "", engravable: false,
};

const toForm = (p) => ({
  ...EMPTY_PRODUCT,
  ...p,
  price: String(p.price ?? ""),
  original_price: p.original_price ? String(p.original_price) : "",
  stock: String(p.stock ?? 0),
  images: p.images?.length ? p.images : [""],
  sizes: (p.sizes || []).join(", "),
});

const fromForm = (f) => ({
  name: f.name.trim(),
  description: f.description.trim(),
  price: Number(f.price),
  original_price: f.original_price ? Number(f.original_price) : null,
  category: f.category,
  images: f.images.map((s) => s.trim()).filter(Boolean),
  metal: f.metal.trim(),
  color: f.color.trim(),
  stock: parseInt(f.stock, 10) || 0,
  is_bestseller: f.is_bestseller,
  is_new: f.is_new,
  sizes: f.sizes.split(",").map((s) => s.trim()).filter(Boolean),
  engravable: f.engravable,
});

const Field = ({ label, children, hint }) => (
  <label className="block">
    <span className="block text-xs text-[#6F685F] mb-1.5 tracking-wide uppercase">{label}</span>
    {children}
    {hint && <span className="block text-xs text-[#8A8379] mt-1">{hint}</span>}
  </label>
);

const inputCls = "w-full px-3 py-2.5 border border-[#D6CDBE] text-sm bg-[#FBF9F5]";

const ProductForm = ({ product, onClose, onSaved }) => {
  const [form, setForm] = useState(product ? toForm(product) : EMPTY_PRODUCT);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const body = fromForm(form);
      const res = product ? await api.put(`/products/${product.id}`, body) : await api.post("/products", body);
      toast.success(product ? "Product updated" : "Product created");
      onSaved(res.product);
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the product"));
    } finally {
      setSaving(false);
    }
  };

  const setImage = (i, v) => setForm({ ...form, images: form.images.map((x, j) => (j === i ? v : x)) });

  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={product ? "Edit product" : "New product"}>
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <form onSubmit={submit} className="relative bg-[#FBF9F5] w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-sm" data-testid="product-form">
        <div className="sticky top-0 bg-[#FBF9F5] z-10 flex items-center justify-between px-5 sm:px-6 py-4 border-b">
          <h2 className="text-xl" style={serif}>{product ? "Edit product" : "New product"}</h2>
          <button type="button" onClick={onClose} className="p-2" aria-label="Close"><X size={20} /></button>
        </div>

        <div className="p-5 sm:p-6 grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <Field label="Name"><input required minLength={2} value={form.name} onChange={set("name")} className={inputCls} data-testid="product-name-input" /></Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Description"><textarea required rows={3} value={form.description} onChange={set("description")} className={`${inputCls} resize-y`} /></Field>
          </div>
          <Field label="Price (₹)"><input required type="number" min="0.01" step="0.01" value={form.price} onChange={set("price")} className={inputCls} data-testid="product-price-input" /></Field>
          <Field label="Compare-at price (₹)" hint="Optional. Shown struck through; must be higher than price.">
            <input type="number" min="0.01" step="0.01" value={form.original_price} onChange={set("original_price")} className={inputCls} />
          </Field>
          <Field label="Category">
            <select value={form.category} onChange={set("category")} className={inputCls}>
              {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Stock"><input required type="number" min="0" step="1" value={form.stock} onChange={set("stock")} className={inputCls} data-testid="product-stock-input" /></Field>
          <Field label="Metal">
            <input required list="metal-options" value={form.metal} onChange={set("metal")} className={inputCls} />
            <datalist id="metal-options">{["gold", "silver", "rose gold", "platinum"].map((m) => <option key={m} value={m} />)}</datalist>
          </Field>
          <Field label="Color"><input required value={form.color} onChange={set("color")} className={inputCls} /></Field>
          <div className="sm:col-span-2">
            <Field label="Sizes" hint="Comma-separated, e.g. 5, 6, 7, 8. Leave empty for one-size pieces.">
              <input value={form.sizes} onChange={set("sizes")} placeholder="5, 6, 7, 8, 9" className={inputCls} />
            </Field>
          </div>

          <div className="sm:col-span-2">
            <span className="block text-xs text-[#6F685F] mb-1.5 tracking-wide uppercase">Image URLs</span>
            <div className="space-y-2">
              {form.images.map((url, i) => (
                <div key={i} className="flex gap-2 items-center">
                  {url ? <img src={url} alt="" className="w-10 h-10 object-cover bg-[#EAE4D9]" /> : <div className="w-10 h-10 bg-[#EAE4D9]" />}
                  <input type="url" required={i === 0} value={url} onChange={(e) => setImage(i, e.target.value)} placeholder="https://..." className={inputCls} aria-label={`Image ${i + 1} URL`} />
                  {form.images.length > 1 && (
                    <button type="button" onClick={() => setForm({ ...form, images: form.images.filter((_, j) => j !== i) })} className="p-2 text-[#8A8379] hover:text-[#8B3A25]" aria-label="Remove image"><X size={16} /></button>
                  )}
                </div>
              ))}
              {form.images.length < 8 && (
                <button type="button" onClick={() => setForm({ ...form, images: [...form.images, ""] })} className="text-xs text-[#8B3A25] hover:underline flex items-center gap-1">
                  <Plus size={12} /> Add image
                </button>
              )}
            </div>
          </div>

          <div className="sm:col-span-2 flex flex-wrap gap-x-6 gap-y-3 pt-2">
            {[["is_new", "New arrival"], ["is_bestseller", "Bestseller"], ["engravable", "Can be engraved"]].map(([k, label]) => (
              <label key={k} className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={form[k]} onChange={set(k)} className="w-4 h-4 accent-[#8B3A25]" /> {label}
              </label>
            ))}
          </div>

          {error && <div className="sm:col-span-2 bg-[#8B3A25]/5 border-l-2 border-[#8B3A25] text-[#8B3A25] text-sm px-4 py-3">{error}</div>}
        </div>

        <div className="sticky bottom-0 bg-[#FBF9F5] flex justify-end gap-3 px-5 sm:px-6 py-4 border-t">
          <button type="button" onClick={onClose} className="btn-secondary text-sm">Cancel</button>
          <button type="submit" disabled={saving} className="btn-primary text-sm" data-testid="save-product-btn">
            {saving ? "Saving..." : product ? "Save Changes" : "Create Product"}
          </button>
        </div>
      </form>
    </div>
  );
};

const Products = () => {
  const params = new URLSearchParams(window.location.search);
  const [products, setProducts] = useState(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [lowStock, setLowStock] = useState(params.get("low_stock") === "true");
  const [editing, setEditing] = useState(null); // product, "new", or null
  const q = useDebounced(search);

  const load = useCallback(() => {
    api.get("/products", { search: q || undefined, category: category || undefined, low_stock: lowStock ? "true" : undefined })
      .then((d) => setProducts(d.products))
      .catch((e) => toast.error(errorMessage(e)));
  }, [q, category, lowStock]);

  useEffect(() => { load(); }, [load]);

  const remove = async (p) => {
    if (!window.confirm(`Delete “${p.name}”? It will be removed from carts and wishlists. Past orders keep their copy.`)) return;
    try {
      await api.del(`/products/${p.id}`);
      toast.success("Product deleted");
      setProducts((list) => list.filter((x) => x.id !== p.id));
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const onSaved = () => {
    setEditing(null);
    load();
  };

  return (
    <>
      <PageTitle action={<button onClick={() => setEditing("new")} className="btn-primary text-sm flex items-center gap-2" data-testid="new-product-btn"><Plus size={16} /> New Product</button>}>
        Products
      </PageTitle>

      <div className="flex flex-wrap gap-3 mb-4">
        <SearchInput value={search} onChange={setSearch} placeholder="Search products" />
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="px-3 py-2.5 border border-[#D6CDBE] text-sm bg-[#FBF9F5]" aria-label="Category">
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm px-3 border border-[#D6CDBE] bg-[#FBF9F5] cursor-pointer">
          <input type="checkbox" checked={lowStock} onChange={(e) => setLowStock(e.target.checked)} className="accent-[#8B3A25]" /> Low stock only
        </label>
      </div>

      <Panel>
        {!products ? <Loading /> : products.length === 0 ? (
          <p className="p-6 text-sm text-[#6F685F]">No products match.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[720px]">
              <thead>
                <tr className="text-left text-[11px] tracking-[0.1em] uppercase text-[#6F685F] border-b border-[#D6CDBE]">
                  <th className="px-4 py-3 font-normal">Product</th>
                  <th className="px-3 py-3 font-normal">Category</th>
                  <th className="px-3 py-3 font-normal text-right">Price</th>
                  <th className="px-3 py-3 font-normal text-right">Stock</th>
                  <th className="px-3 py-3 font-normal">Rating</th>
                  <th className="px-3 py-3 font-normal">Tags</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-black/5">
                {products.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F4F0E8]" data-testid={`admin-product-${p.id}`}>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <img src={p.images?.[0]} alt="" className="w-10 h-10 object-cover bg-[#EAE4D9]" />
                        <Link to={`/product/${p.id}`} className="font-medium hover:underline line-clamp-1">{p.name}</Link>
                      </div>
                    </td>
                    <td className="px-3 py-2.5">{categoryName(p.category)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatPrice(p.price)}</td>
                    <td className={`px-3 py-2.5 text-right tabular-nums ${p.stock === 0 ? "text-[#8B3A25] font-medium" : p.stock <= 5 ? "text-[#6B5226] font-medium" : ""}`}>{p.stock}</td>
                    <td className="px-3 py-2.5">
                      <span className="flex items-center gap-1 text-xs"><Star size={12} weight="fill" className="text-[#A8823E]" />{p.rating || "–"} <span className="text-[#8A8379]">({p.reviews_count || 0})</span></span>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {p.is_new && <span className="text-[10px] uppercase tracking-wide bg-[#EAE4D9] px-1.5 py-0.5">New</span>}
                        {p.is_bestseller && <span className="text-[10px] uppercase tracking-wide bg-[#EAE4D9] px-1.5 py-0.5">Best</span>}
                        {p.engravable && <span className="text-[10px] uppercase tracking-wide bg-[#EAE4D9] px-1.5 py-0.5">Engrave</span>}
                        {p.sizes?.length > 0 && <span className="text-[10px] uppercase tracking-wide bg-[#EAE4D9] px-1.5 py-0.5">{p.sizes.length} sizes</span>}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex justify-end gap-1">
                        <button onClick={() => setEditing(p)} className="p-2 hover:bg-black/5" aria-label={`Edit ${p.name}`}><PencilSimple size={16} /></button>
                        <button onClick={() => remove(p)} className="p-2 hover:bg-[#8B3A25]/5 hover:text-[#8B3A25] rounded-full" aria-label={`Delete ${p.name}`}><Trash size={16} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {editing && <ProductForm product={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={onSaved} />}
    </>
  );
};

// ==================== ORDERS ====================
const OrderRow = ({ order, onUpdated }) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ status: order.status, carrier: order.carrier || "", tracking_number: order.tracking_number || "", note: "" });
  const [saving, setSaving] = useState(false);
  const dirty = draft.status !== order.status || draft.carrier !== (order.carrier || "") || draft.tracking_number !== (order.tracking_number || "");

  useEffect(() => {
    setDraft({ status: order.status, carrier: order.carrier || "", tracking_number: order.tracking_number || "", note: "" });
  }, [order]);

  const save = async () => {
    if (draft.status === "cancelled" && order.status !== "cancelled" && !window.confirm("Cancel this order? Stock will be returned and the customer emailed.")) return;
    setSaving(true);
    try {
      const res = await api.patch(`/orders/${order.id}`, {
        status: draft.status,
        carrier: draft.carrier.trim() || null,
        tracking_number: draft.tracking_number.trim() || null,
        ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
      });
      toast.success(draft.status !== order.status ? `Order marked ${draft.status}` : "Order updated");
      onUpdated(res.order);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const itemCount = order.items.reduce((s, i) => s + i.quantity, 0);

  return (
    <li className="border-b border-[#D6CDBE] last:border-0" data-testid={`admin-order-${order.id}`}>
      <button onClick={() => setOpen(!open)} className="w-full text-left px-4 sm:px-5 py-3.5 flex items-center gap-3 hover:bg-[#F4F0E8]" aria-expanded={open}>
        <div className="flex-1 min-w-0 grid sm:grid-cols-[1fr_1.4fr_auto] gap-x-4 gap-y-0.5 items-center">
          <div>
            <p className="text-sm font-medium">#{order.id.slice(0, 8)}</p>
            <p className="text-xs text-[#6F685F]">{fmtDate(order.created_at)}</p>
          </div>
          <p className="text-sm truncate">{order.user_name || "–"} <span className="text-[#6F685F] text-xs block truncate">{order.user_email}</span></p>
          <p className="text-xs text-[#6F685F] hidden sm:block">{pluralItems(itemCount)}{order.gift_wrap ? " · gift" : ""}</p>
        </div>
        <OrderStatusBadge status={order.status} />
        <span className="tabular-nums text-sm w-20 text-right">{formatPrice(order.total)}</span>
        {open ? <CaretUp size={14} className="text-[#8A8379]" /> : <CaretDown size={14} className="text-[#8A8379]" />}
      </button>

      {open && (
        <div className="px-4 sm:px-5 pb-5 grid lg:grid-cols-2 gap-6 bg-[#F4F0E8]">
          <div className="pt-2">
            <h3 className="text-xs tracking-[0.15em] uppercase text-[#6F685F] mb-3">Items</h3>
            <ul className="space-y-3">
              {order.items.map((item, i) => (
                <li key={item.line_id || i} className="flex gap-3 text-sm">
                  {item.image ? <img src={item.image} alt="" className="w-12 h-12 object-cover" /> : <div className="w-12 h-12 bg-[#EAE4D9]" />}
                  <div className="flex-1 min-w-0">
                    <p className="truncate">{item.name}</p>
                    <p className="text-xs text-[#6F685F]">
                      Qty {item.quantity}{item.size ? ` · Size ${item.size}` : ""}
                    </p>
                    {item.engraving && <p className="text-xs text-[#B86B45]">Engrave: “{item.engraving}”</p>}
                  </div>
                  {item.price != null && <span className="tabular-nums">{formatPrice(item.price * item.quantity)}</span>}
                </li>
              ))}
            </ul>
            {order.gift_wrap && (
              <p className="text-sm mt-4 p-3 bg-[#FBF9F5] border border-[#D6CDBE]">🎁 Gift wrap{order.gift_message ? `: “${order.gift_message}”` : ""}</p>
            )}
            <dl className="text-xs text-[#6F685F] mt-4 space-y-1">
              {order.shipping != null && <div className="flex justify-between"><dt>Shipping</dt><dd>{order.shipping ? formatPrice(order.shipping) : "Free"}</dd></div>}
              {order.engraving_total > 0 && <div className="flex justify-between"><dt>Engraving</dt><dd>{formatPrice(order.engraving_total)}</dd></div>}
              {order.gift_wrap_fee > 0 && <div className="flex justify-between"><dt>Gift wrap</dt><dd>{formatPrice(order.gift_wrap_fee)}</dd></div>}
              <div className="flex justify-between"><dt>Payment</dt><dd className="capitalize">{order.payment_provider || "–"}</dd></div>
            </dl>
          </div>

          <div className="pt-2">
            <h3 className="text-xs tracking-[0.15em] uppercase text-[#6F685F] mb-3">Fulfilment</h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <Field label="Status">
                  <select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })} className={inputCls} data-testid="order-status-select">
                    {ORDER_STATUSES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
                  </select>
                </Field>
              </div>
              <Field label="Carrier">
                <input list="carriers" value={draft.carrier} onChange={(e) => setDraft({ ...draft, carrier: e.target.value })} className={inputCls} placeholder="UPS" />
                <datalist id="carriers">{["UPS", "FedEx", "USPS", "DHL"].map((c) => <option key={c} value={c} />)}</datalist>
              </Field>
              <Field label="Tracking #">
                <input value={draft.tracking_number} onChange={(e) => setDraft({ ...draft, tracking_number: e.target.value })} className={inputCls} data-testid="tracking-input" />
              </Field>
              {draft.status !== order.status && (
                <div className="col-span-2">
                  <Field label="Note (optional)" hint="Saved in the order history.">
                    <input value={draft.note} maxLength={300} onChange={(e) => setDraft({ ...draft, note: e.target.value })} className={inputCls} />
                  </Field>
                </div>
              )}
            </div>
            <div className="flex items-center gap-3 mt-4">
              <button onClick={save} disabled={!dirty || saving} className="btn-primary text-xs py-2.5 px-5" data-testid="save-order-btn">
                {saving ? <SpinnerGap size={14} className="animate-spin" /> : "Save"}
              </button>
              {draft.status !== order.status && <span className="text-xs text-[#6F685F]">The customer will be emailed.</span>}
            </div>

            <h3 className="text-xs tracking-[0.15em] uppercase text-[#6F685F] mt-6 mb-2">History</h3>
            <ol className="text-xs space-y-1.5">
              {(order.status_history || []).map((h, i) => (
                <li key={i} className="flex gap-2">
                  <span className="text-[#8A8379] w-24 flex-shrink-0">{fmtDate(h.at)}</span>
                  <span className="capitalize">{h.status}</span>
                  {h.note && <span className="text-[#6F685F]">· {h.note}</span>}
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </li>
  );
};

const Orders = () => {
  const initialStatus = new URLSearchParams(window.location.search).get("status") || "";
  const [status, setStatus] = useState(ORDER_STATUSES.includes(initialStatus) ? initialStatus : "");
  const [search, setSearch] = useState("");
  const [data, setData] = useState(null);
  const q = useDebounced(search);

  useEffect(() => {
    setData(null);
    api.get("/orders", { status: status || undefined, search: q || undefined, limit: 100 })
      .then(setData)
      .catch((e) => toast.error(errorMessage(e)));
  }, [status, q]);

  const onUpdated = (o) => setData((d) => ({ ...d, orders: d.orders.map((x) => (x.id === o.id ? { ...x, ...o } : x)) }));

  return (
    <>
      <PageTitle>Orders</PageTitle>
      <div className="flex flex-wrap gap-3 mb-4 items-center">
        <SearchInput value={search} onChange={setSearch} placeholder="Order #, email or name" />
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by status">
          {["", ...ORDER_STATUSES].map((s) => (
            <button
              key={s || "all"}
              role="tab"
              aria-selected={status === s}
              onClick={() => setStatus(s)}
              className={`text-xs px-3 py-2 rounded-full border capitalize transition-colors ${status === s ? "bg-[#15120F] text-white border-[#15120F]" : "border-[#D6CDBE] bg-[#FBF9F5] hover:border-black/30"}`}
            >
              {s || "All"}
            </button>
          ))}
        </div>
      </div>
      <Panel>
        {!data ? <Loading /> : data.orders.length === 0 ? (
          <p className="p-6 text-sm text-[#6F685F]">No orders found.</p>
        ) : (
          <>
            <ul>{data.orders.map((o) => <OrderRow key={o.id} order={o} onUpdated={onUpdated} />)}</ul>
            {data.total > data.orders.length && <p className="px-5 py-3 text-xs text-[#6F685F] border-t">Showing the latest {data.orders.length} of {data.total}. Use search or filters to narrow down.</p>}
          </>
        )}
      </Panel>
    </>
  );
};

// ==================== CUSTOMERS ====================
const Customers = () => {
  const { user: me } = useApp();
  const [users, setUsers] = useState(null);
  const [search, setSearch] = useState("");
  const q = useDebounced(search);

  useEffect(() => {
    api.get("/users", { search: q || undefined }).then((d) => setUsers(d.users)).catch((e) => toast.error(errorMessage(e)));
  }, [q]);

  const setRole = async (u, role) => {
    const verb = role === "admin" ? `Give ${u.email} admin access?` : `Remove admin access from ${u.email}?`;
    if (!window.confirm(verb)) return;
    try {
      const res = await api.patch(`/users/${u.id}`, { role });
      setUsers((list) => list.map((x) => (x.id === u.id ? { ...x, role: res.user.role } : x)));
      toast.success("Role updated");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <>
      <PageTitle>Customers</PageTitle>
      <div className="mb-4"><SearchInput value={search} onChange={setSearch} placeholder="Search name or email" /></div>
      <Panel>
        {!users ? <Loading /> : users.length === 0 ? <p className="p-6 text-sm text-[#6F685F]">No customers found.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead>
                <tr className="text-left text-[11px] tracking-[0.1em] uppercase text-[#6F685F] border-b border-[#D6CDBE]">
                  <th className="px-4 py-3 font-normal">Customer</th>
                  <th className="px-3 py-3 font-normal">Joined</th>
                  <th className="px-3 py-3 font-normal">Sign-in</th>
                  <th className="px-3 py-3 font-normal text-right">Orders</th>
                  <th className="px-3 py-3 font-normal text-right">Spent</th>
                  <th className="px-4 py-3 font-normal">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/5">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-2.5"><p className="font-medium">{u.name}</p><p className="text-xs text-[#6F685F]">{u.email}</p></td>
                    <td className="px-3 py-2.5 text-[#57514A]">{fmtDate(u.created_at)}</td>
                    <td className="px-3 py-2.5 text-[#57514A] capitalize">{u.auth_provider}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{u.orders}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatPrice(u.spent)}</td>
                    <td className="px-4 py-2.5">
                      {u.role === "admin" ? (
                        <button
                          onClick={() => setRole(u, "customer")}
                          disabled={u.id === me.id}
                          className="text-xs flex items-center gap-1 text-[#2F4A3A] disabled:cursor-default"
                          title={u.id === me.id ? "You can't remove your own access" : "Remove admin access"}
                        >
                          <ShieldCheck size={14} weight="fill" /> Admin
                        </button>
                      ) : (
                        <button onClick={() => setRole(u, "admin")} className="text-xs text-[#6F685F] hover:text-black underline underline-offset-2">Make admin</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
};

// ==================== REVIEWS ====================
const ReviewsAdmin = () => {
  const [reviews, setReviews] = useState(null);

  useEffect(() => {
    api.get("/reviews").then((d) => setReviews(d.reviews)).catch((e) => toast.error(errorMessage(e)));
  }, []);

  const remove = async (r) => {
    if (!window.confirm("Delete this review? The product's rating will be recalculated.")) return;
    try {
      await axios.delete(`${API}/reviews/${r.id}`, { headers: authHeaders() });
      setReviews((list) => list.filter((x) => x.id !== r.id));
      toast.success("Review deleted");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <>
      <PageTitle>Reviews</PageTitle>
      <Panel>
        {!reviews ? <Loading /> : reviews.length === 0 ? <p className="p-6 text-sm text-[#6F685F]">No reviews yet.</p> : (
          <ul className="divide-y divide-black/5">
            {reviews.map((r) => (
              <li key={r.id} className="px-4 sm:px-5 py-4 flex gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap text-xs text-[#6F685F] mb-1">
                    <span className="flex text-[#A8823E]">{Array.from({ length: 5 }).map((_, i) => <Star key={i} size={12} weight={i < r.rating ? "fill" : "regular"} />)}</span>
                    <Link to={`/product/${r.product_id}#reviews`} className="font-medium text-black hover:underline">{r.product_name}</Link>
                    <span>· {r.user_name} · {fmtDate(r.created_at)}</span>
                    {r.verified_purchase && <span className="text-[#2F4A3A]">· Verified</span>}
                  </div>
                  {r.title && <p className="text-sm font-medium">{r.title}</p>}
                  <p className="text-sm text-[#57514A] whitespace-pre-line">{r.comment}</p>
                </div>
                <button onClick={() => remove(r)} className="p-2 h-fit hover:bg-[#8B3A25]/5 hover:text-[#8B3A25] rounded-full" aria-label="Delete review"><Trash size={16} /></button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
};

// ==================== SUBSCRIBERS ====================
const Subscribers = () => {
  const [subs, setSubs] = useState(null);

  useEffect(() => {
    api.get("/subscribers").then((d) => setSubs(d.subscribers)).catch((e) => toast.error(errorMessage(e)));
  }, []);

  const exportCsv = () => {
    const csv = ["email,subscribed_at", ...subs.map((s) => `${s.email},${s.created_at}`)].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `emay-subscribers-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <PageTitle action={subs?.length > 0 && <button onClick={exportCsv} className="btn-secondary text-sm flex items-center gap-2"><DownloadSimple size={16} /> Export CSV</button>}>
        Newsletter
      </PageTitle>
      <Panel>
        {!subs ? <Loading /> : subs.length === 0 ? <p className="p-6 text-sm text-[#6F685F]">No subscribers yet.</p> : (
          <ul className="divide-y divide-black/5">
            {subs.map((s) => (
              <li key={s.email} className="px-4 sm:px-5 py-2.5 flex justify-between text-sm">
                <span>{s.email}</span>
                <span className="text-[#6F685F] text-xs">{fmtDate(s.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
};

// ==================== LAYOUT ====================
const NAV = [
  { to: "/admin", label: "Overview", icon: Gauge, end: true },
  { to: "/admin/products", label: "Products", icon: Package },
  { to: "/admin/orders", label: "Orders", icon: Receipt },
  { to: "/admin/customers", label: "Customers", icon: Users },
  { to: "/admin/reviews", label: "Reviews", icon: ChatText },
  { to: "/admin/subscribers", label: "Newsletter", icon: EnvelopeSimple },
];

export const AdminPage = () => {
  const { config } = useApp();
  const navigate = useNavigate();
  const navLink = useMemo(
    () => ({ isActive }) =>
      `flex items-center gap-2.5 px-3 py-2.5 text-sm whitespace-nowrap transition-colors ${isActive ? "bg-[#15120F] text-white" : "text-[#57514A] hover:bg-black/5"}`,
    []
  );

  return (
    <main className="min-h-screen bg-[#EAE4D9]" data-testid="admin-page">
      <div className="max-w-[1320px] mx-auto px-4 md:px-8 py-4 sm:py-8 lg:flex lg:gap-8">
        <aside className="lg:w-52 flex-shrink-0 mb-6 lg:mb-0">
          <div className="lg:sticky lg:top-24">
            <img src={`${process.env.PUBLIC_URL || ""}/brand/logo-gold-on-light.png`} alt="EMAY Jewels" className="hidden lg:block h-16 w-auto mb-5" />
            <p className="eyebrow mb-3 hidden lg:block">Admin</p>
            <nav className="flex lg:flex-col gap-1 overflow-x-auto -mx-4 px-4 lg:mx-0 lg:px-0 pb-1" aria-label="Admin sections">
              {NAV.map(({ to, label, icon: Icon, end }) => (
                <NavLink key={to} to={to} end={end} className={navLink}>
                  <Icon size={18} weight="light" /> {label}
                </NavLink>
              ))}
              <button onClick={() => navigate("/")} className="flex items-center gap-2.5 px-3 py-2.5 text-sm whitespace-nowrap text-[#57514A] hover:bg-black/5 lg:mt-4">
                <Storefront size={18} weight="light" /> View store
              </button>
            </nav>
            {config.payments !== "stripe" && (
              <p className="hidden lg:block text-xs text-[#6B5226] bg-[#A8823E]/10 border border-[#A8823E]/40 p-3 mt-6">
                Payments are in <b>demo mode</b>: orders are placed without charging. Set <code>STRIPE_API_KEY</code> on the backend to take real payments.
              </p>
            )}
          </div>
        </aside>

        <div className="flex-1 min-w-0">
          <Routes>
            <Route index element={<Overview />} />
            <Route path="products" element={<Products />} />
            <Route path="orders" element={<Orders />} />
            <Route path="customers" element={<Customers />} />
            <Route path="reviews" element={<ReviewsAdmin />} />
            <Route path="subscribers" element={<Subscribers />} />
            <Route path="*" element={<p className="text-sm text-[#6F685F]">Unknown admin page. <Link to="/admin" className="underline">Back to overview</Link></p>} />
          </Routes>
        </div>
      </div>
    </main>
  );
};
