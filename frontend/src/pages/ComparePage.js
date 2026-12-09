import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { Scales, X, Star, Check, Minus as Dash } from "@phosphor-icons/react";
import { API, formatPrice, categoryName } from "@/lib/api";
import { useApp } from "@/lib/appContext";

export const ComparePage = () => {
  const { compareIds, toggleCompare, clearCompare, addToCart } = useApp();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (compareIds.length === 0) {
      setProducts([]);
      setLoading(false);
      return;
    }
    let active = true;
    axios
      .get(`${API}/products/batch`, { params: { ids: compareIds.join(",") } })
      .then((res) => active && setProducts(res.data.products))
      .catch(() => {})
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [compareIds]);

  if (!loading && products.length === 0) {
    return (
      <main className="min-h-[60vh] flex items-center justify-center px-4" data-testid="compare-page">
        <div className="empty-state">
          <Scales size={48} weight="light" className="text-[#B5AEA3] mb-4" />
          <h3 className="text-lg mb-2">Nothing to compare yet</h3>
          <p className="text-[#6F685F] text-sm mb-6 max-w-xs">Tap the scales icon on up to four pieces to see them side by side.</p>
          <Link to="/products" className="btn-secondary">Browse Jewelry</Link>
        </div>
      </main>
    );
  }

  const lowest = Math.min(...products.map((p) => p.price));
  const bestRated = Math.max(...products.map((p) => p.rating || 0));
  const yesNo = (v) => (v ? <Check size={16} className="text-[#2F4A3A]" aria-label="Yes" /> : <Dash size={16} className="text-[#B5AEA3]" aria-label="No" />);

  const rows = [
    ["Price", (p) => (
      <span className={p.price === lowest && products.length > 1 ? "text-[#2F4A3A] font-medium" : ""}>
        {formatPrice(p.price)}
        {p.original_price > p.price && <span className="price-original text-xs ml-2">{formatPrice(p.original_price)}</span>}
      </span>
    )],
    ["Rating", (p) => (
      <span className={`flex items-center gap-1 ${p.rating === bestRated && products.length > 1 && p.rating > 0 ? "font-medium" : ""}`}>
        <Star size={14} weight="fill" className="text-[#A8823E]" /> {p.rating || "–"}
        <span className="text-[#8A8379] text-xs">({p.reviews_count || 0})</span>
      </span>
    )],
    ["Category", (p) => categoryName(p.category)],
    ["Metal", (p) => <span className="capitalize">{p.metal}</span>],
    ["Color", (p) => <span className="capitalize">{p.color}</span>],
    ["Sizes", (p) => (p.sizes?.length ? p.sizes.join(", ") : "One size")],
    ["Engraving", (p) => yesNo(p.engravable)],
    ["Availability", (p) => (p.stock > 0 ? <span className="text-[#2F4A3A]">In stock</span> : <span className="text-[#8B3A25]">Sold out</span>)],
    ["Description", (p) => <span className="text-[#57514A] text-xs leading-relaxed">{p.description}</span>],
  ];

  return (
    <main className="min-h-screen" data-testid="compare-page">
      <div className="max-w-[1320px] mx-auto px-4 md:px-8 py-4 sm:py-8">
        <div className="flex items-center justify-between mb-6 sm:mb-8">
          <h1 className="font-display font-light text-[40px] sm:text-[56px] md:text-[72px] leading-[0.95] tracking-[-0.035em]">
            Compare ({products.length})
          </h1>
          <button onClick={clearCompare} className="text-sm text-[#6F685F] hover:text-black">Clear all</button>
        </div>

        <div className="overflow-x-auto -mx-4 px-4">
          <table className="min-w-[560px] text-sm border-collapse table-fixed">
            <thead>
              <tr>
                <th className="w-28 sm:w-36" />
                {products.map((p) => (
                  <th key={p.id} className="align-top text-left font-normal p-2 sm:p-3 w-[200px] sm:w-[240px]">
                    <div className="relative">
                      <button
                        onClick={() => toggleCompare(p.id)}
                        className="absolute top-1 right-1 z-10 bg-white/90 rounded-full p-1.5 hover:bg-[#FBF9F5]"
                        aria-label={`Remove ${p.name} from comparison`}
                      >
                        <X size={14} />
                      </button>
                      <Link to={`/product/${p.id}`} className="block aspect-square bg-[#EAE4D9] overflow-hidden mb-3">
                        <img src={p.images?.[0]} alt={p.name} className="w-full h-full object-cover" />
                      </Link>
                      <Link to={`/product/${p.id}`} className="font-medium hover:underline line-clamp-2 mb-3 block">{p.name}</Link>
                      {p.sizes?.length > 0 ? (
                        <Link to={`/product/${p.id}`} className="btn-secondary text-xs w-full text-center block py-2.5">Choose Size</Link>
                      ) : (
                        <button onClick={() => addToCart(p.id)} disabled={p.stock === 0} className="btn-primary text-xs w-full py-2.5">
                          {p.stock === 0 ? "Sold Out" : "Add to Cart"}
                        </button>
                      )}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, render]) => (
                <tr key={label} className="border-t border-[#D6CDBE]">
                  <th scope="row" className="text-left font-normal text-xs tracking-[0.1em] uppercase text-[#6F685F] p-2 sm:p-3 align-top">{label}</th>
                  {products.map((p) => (
                    <td key={p.id} className="p-2 sm:p-3 align-top">{render(p)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
};
