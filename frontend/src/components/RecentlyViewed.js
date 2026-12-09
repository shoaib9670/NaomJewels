import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { API, formatPrice } from "@/lib/api";
import { getRecentlyViewed } from "@/lib/recentlyViewed";

// Products this browser has looked at, most recent first. Renders nothing until there are some.
export const RecentlyViewed = ({ excludeId, className = "" }) => {
  const [products, setProducts] = useState([]);

  useEffect(() => {
    const ids = getRecentlyViewed().filter((id) => id !== excludeId).slice(0, 8);
    if (ids.length === 0) {
      setProducts([]);
      return;
    }
    let active = true;
    axios
      .get(`${API}/products/batch`, { params: { ids: ids.join(",") } })
      .then((res) => active && setProducts(res.data.products))
      .catch(() => {});
    return () => { active = false; };
  }, [excludeId]);

  if (products.length === 0) return null;

  return (
    <section className={className} data-testid="recently-viewed">
      <div className="max-w-[1320px] mx-auto px-4 md:px-8">
        <div className="flex items-baseline justify-between border-t border-[#15120F] pt-4 mb-6">
          <h2 className="font-display font-light text-[24px] sm:text-[30px] tracking-[-0.02em]">Recently <span className="italic">viewed</span></h2>
          <span className="meta">{products.length} {products.length === 1 ? "piece" : "pieces"}</span>
        </div>
        <div className="scroll-horizontal -mx-4 px-4 sm:mx-0 sm:px-0">
          {products.map((p) => (
            <Link key={p.id} to={`/product/${p.id}`} className="w-[140px] sm:w-[170px] flex-shrink-0 group">
              <div className="aspect-[4/5] overflow-hidden bg-[#EAE4D9] mb-2.5">
                <img src={p.images?.[0]} alt={p.name} loading="lazy" className="w-full h-full object-cover mix-blend-multiply group-hover:scale-[1.04] transition-transform duration-700" />
              </div>
              <p className="font-display font-light text-[15px] leading-tight line-clamp-1 group-hover:text-[#8B3A25]">{p.name}</p>
              <p className="num text-[12px] text-[#57514A] mt-0.5">{formatPrice(p.price)}</p>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
};
