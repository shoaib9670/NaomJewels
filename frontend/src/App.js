import { useState, useEffect, useCallback, useRef, lazy, Suspense } from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route, useNavigate, useLocation, Link, useParams, useSearchParams } from "react-router-dom";
import axios from "axios";
import { Toaster, toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { 
  ShoppingBag, Heart, User, MagnifyingGlass, X, List, 
  Plus, Minus, Trash, ChatCircleDots, PaperPlaneTilt,
  Check, CaretRight, Funnel, ArrowLeft, SpinnerGap,
  House, ArrowUp, Package, SlidersHorizontal, Star,
  Truck, ArrowsClockwise, ShieldCheck, Scales, Gift, Gauge, ArrowRight, ArrowUpRight
} from "@phosphor-icons/react";

import { API, TOKEN_KEY, authHeaders, errorMessage, formatPrice, CATEGORIES, categoryName, DEFAULT_PRICING } from "@/lib/api";
import { AppContext, useApp } from "@/lib/appContext";
import { addRecentlyViewed } from "@/lib/recentlyViewed";
import { RecentlyViewed } from "@/components/RecentlyViewed";
import { BrandLogo, BRAND } from "@/components/Brand";
import { OrderDetailPage } from "@/pages/OrderDetailPage";
import { ComparePage } from "@/pages/ComparePage";
import { Reviews } from "@/components/Reviews";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { Slider } from "@/components/ui/slider";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";

export { useApp };

// Loaded only when an admin opens the dashboard, so shoppers don't download the chart library.
const AdminPage = lazy(() => import("@/pages/AdminPage").then((m) => ({ default: m.AdminPage })));

// ==================== CONTEXT ====================
const EMPTY_CART = { items: [], total: 0, item_count: 0 };
const COMPARE_KEY = "emay_compare";
const MAX_COMPARE = 4;

const readCompare = () => {
  try {
    const ids = JSON.parse(localStorage.getItem(COMPARE_KEY) || "[]");
    return Array.isArray(ids) ? ids.slice(0, MAX_COMPARE) : [];
  } catch {
    return [];
  }
};

const AppProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [cart, setCart] = useState(EMPTY_CART);
  const [wishlist, setWishlist] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showAuth, setShowAuth] = useState(false);
  const [showCart, setShowCart] = useState(false);
  const [config, setConfig] = useState({ google_client_id: null, payments: "demo", pricing: null });
  const [compareIds, setCompareIds] = useState(readCompare);

  useEffect(() => {
    axios.get(`${API}/config`).then((res) => setConfig(res.data)).catch(() => {});
  }, []);

  useEffect(() => {
    localStorage.setItem(COMPARE_KEY, JSON.stringify(compareIds));
  }, [compareIds]);

  // Only a 401 means the saved login is bad. Network errors and 503s (server waking up) are retried, not treated as logout.
  const fetchUser = useCallback(async () => {
    if (!localStorage.getItem(TOKEN_KEY)) {
      setIsLoading(false);
      return;
    }
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const res = await axios.get(`${API}/auth/me`, { headers: authHeaders() });
        setUser(res.data);
        break;
      } catch (e) {
        if (e.response?.status === 401) {
          localStorage.removeItem(TOKEN_KEY);
          break;
        }
        await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      }
    }
    setIsLoading(false);
  }, []);

  const fetchCart = useCallback(async () => {
    if (!localStorage.getItem(TOKEN_KEY)) return;
    try {
      const res = await axios.get(`${API}/cart`, { headers: authHeaders() });
      setCart(res.data);
    } catch (e) {
      console.error("Failed to fetch cart");
    }
  }, []);

  const fetchWishlist = useCallback(async () => {
    if (!localStorage.getItem(TOKEN_KEY)) return;
    try {
      const res = await axios.get(`${API}/wishlist`, { headers: authHeaders() });
      setWishlist(res.data.items || []);
    } catch (e) {
      console.error("Failed to fetch wishlist");
    }
  }, []);

  useEffect(() => {
    fetchUser();
  }, [fetchUser]);

  useEffect(() => {
    if (user) {
      fetchCart();
      fetchWishlist();
    }
  }, [user, fetchCart, fetchWishlist]);

  const finishLogin = (data, message) => {
    localStorage.setItem(TOKEN_KEY, data.access_token);
    setUser(data.user);
    setShowAuth(false);
    toast.success(message);
    return data;
  };

  const login = async (email, password) => {
    const res = await axios.post(`${API}/auth/login`, { email, password });
    return finishLogin(res.data, "Welcome back!");
  };

  const register = async (name, email, password) => {
    const res = await axios.post(`${API}/auth/register`, { name, email, password });
    return finishLogin(res.data, "Welcome to EMAY Jewels!");
  };

  const loginWithGoogle = async (credential) => {
    const res = await axios.post(`${API}/auth/google`, { credential });
    return finishLogin(res.data, `Welcome, ${res.data.user.name}!`);
  };

  const logout = () => {
    localStorage.removeItem(TOKEN_KEY);
    setUser(null);
    setCart(EMPTY_CART);
    setWishlist([]);
    toast.success("Logged out successfully");
  };

  // options: { size, engraving }. Returns true when the item was added.
  const addToCart = async (productId, quantity = 1, options = {}) => {
    if (!user) {
      setShowAuth(true);
      return false;
    }
    try {
      await axios.post(
        `${API}/cart/add`,
        { product_id: productId, quantity, size: options.size || null, engraving: options.engraving || null },
        { headers: authHeaders() }
      );
      await fetchCart();
      toast.success("Added to cart");
      return true;
    } catch (e) {
      toast.error(errorMessage(e, "Failed to add to cart"));
      return false;
    }
  };

  const updateCartItem = async (lineId, quantity) => {
    try {
      await axios.put(`${API}/cart/update`, { line_id: lineId, quantity }, { headers: authHeaders() });
      await fetchCart();
    } catch (e) {
      toast.error(errorMessage(e, "Failed to update cart"));
    }
  };

  const removeFromCart = async (lineId) => {
    try {
      await axios.delete(`${API}/cart/${lineId}`, { headers: authHeaders() });
      await fetchCart();
      toast.success("Removed from cart");
    } catch (e) {
      toast.error(errorMessage(e, "Failed to remove item"));
    }
  };

  const addToWishlist = async (productId) => {
    if (!user) {
      setShowAuth(true);
      return;
    }
    try {
      await axios.post(`${API}/wishlist/add`, { product_id: productId }, { headers: authHeaders() });
      await fetchWishlist();
      toast.success("Added to wishlist");
    } catch (e) {
      toast.error(errorMessage(e, "Failed to add to wishlist"));
    }
  };

  const removeFromWishlist = async (productId) => {
    try {
      await axios.delete(`${API}/wishlist/${productId}`, { headers: authHeaders() });
      await fetchWishlist();
      toast.success("Removed from wishlist");
    } catch (e) {
      toast.error(errorMessage(e, "Failed to remove from wishlist"));
    }
  };

  const isInWishlist = (productId) => wishlist.some((item) => item.id === productId);

  const isComparing = (productId) => compareIds.includes(productId);
  const toggleCompare = (productId) => {
    if (compareIds.includes(productId)) {
      setCompareIds(compareIds.filter((id) => id !== productId));
    } else if (compareIds.length >= MAX_COMPARE) {
      toast.error(`You can compare up to ${MAX_COMPARE} pieces`);
    } else {
      setCompareIds([...compareIds, productId]);
    }
  };
  const clearCompare = () => setCompareIds([]);

  const isAdmin = user?.role === "admin";

  return (
    <AppContext.Provider value={{
      user, isAdmin, cart, wishlist, isLoading, showAuth, showCart, config,
      setShowAuth, setShowCart, login, register, loginWithGoogle, logout,
      addToCart, updateCartItem, removeFromCart,
      addToWishlist, removeFromWishlist, isInWishlist, fetchCart,
      compareIds, isComparing, toggleCompare, clearCompare,
      authHeaders
    }}>
      {children}
    </AppContext.Provider>
  );
};

// Pages that need an account: wait for the saved login to be checked before deciding.
const RequireAuth = ({ children, admin = false }) => {
  const { user, isAdmin, isLoading, setShowAuth } = useApp();
  const location = useLocation();

  useEffect(() => {
    if (!isLoading && !user) setShowAuth(true);
  }, [isLoading, user, setShowAuth]);

  if (isLoading) {
    return (
      <main className="min-h-[60vh] flex items-center justify-center">
        <div className="spinner" />
      </main>
    );
  }
  if (!user) {
    return (
      <main className="min-h-[60vh] flex items-center justify-center px-4" data-testid="login-required">
        <div className="text-center">
          <User size={40} weight="light" className="text-[#B5AEA3] mx-auto mb-4" />
          <h2 className="font-display font-light text-[32px] sm:text-[40px] leading-none tracking-[-0.03em] mb-2">Please sign in</h2>
          <p className="text-sm text-[#6F685F] mb-6">You need an account to view {location.pathname.replace("/", "") || "this page"}.</p>
          <button onClick={() => setShowAuth(true)} className="btn-primary">Sign In</button>
        </div>
      </main>
    );
  }
  if (admin && !isAdmin) {
    return (
      <main className="min-h-[60vh] flex items-center justify-center px-4">
        <div className="text-center">
          <h2 className="font-display font-light text-[32px] sm:text-[40px] leading-none tracking-[-0.03em] mb-2">Admins only</h2>
          <p className="text-sm text-[#6F685F] mb-6">Your account doesn't have access to the admin dashboard.</p>
          <Link to="/" className="btn-secondary">Back to Home</Link>
        </div>
      </main>
    );
  }
  return children;
};

// ==================== UTILITY HOOKS ====================
const useScrollDirection = () => {
  const [show, setShow] = useState(true);
  const lastScrollY = useRef(0);

  useEffect(() => {
    const handleScroll = () => {
      const currentScrollY = window.scrollY;
      setShow(currentScrollY < lastScrollY.current || currentScrollY < 80);
      lastScrollY.current = currentScrollY;
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return show;
};

// ==================== SKELETON COMPONENTS ====================
const ProductCardSkeleton = () => (
  <div className="bg-[#FBF9F5] border border-[#D6CDBE] overflow-hidden">
    <div className="skeleton aspect-square w-full" />
    <div className="p-3 sm:p-4 space-y-2">
      <div className="skeleton h-4 w-3/4" />
      <div className="skeleton h-3 w-1/3" />
      <div className="skeleton h-4 w-1/2" />
    </div>
  </div>
);

const ProductGridSkeleton = ({ count = 8 }) => (
  <div className="products-grid">
    {Array.from({ length: count }).map((_, i) => (
      <ProductCardSkeleton key={i} />
    ))}
  </div>
);

// ==================== COMPONENTS ====================
const Header = () => {
  const { user, isAdmin, cart, config, setShowAuth, setShowCart, logout } = useApp();
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const freeShippingAt = config.pricing?.free_shipping_threshold ?? DEFAULT_PRICING.free_shipping_threshold;

  useEffect(() => {
    if (!showSearch && !showMobileMenu) return;
    const onKey = (e) => { if (e.key === "Escape") { setShowSearch(false); setShowMobileMenu(false); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showSearch, showMobileMenu]);
  const [searchQuery, setSearchQuery] = useState("");
  const navigate = useNavigate();
  const showHeader = useScrollDirection();

  const handleSearch = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/products?search=${encodeURIComponent(searchQuery.trim())}`);
      setShowSearch(false);
      setSearchQuery("");
    }
  };

  const categories = CATEGORIES;

  return (
    <>
      <header
        className={`glass sticky top-0 z-50 border-b border-[#D6CDBE] transition-transform duration-300 ${showHeader ? 'translate-y-0' : '-translate-y-full'}`}
        data-testid="header"
      >
        {/* Utility strip — desktop only */}
        <div className="hidden md:block border-b border-[#D6CDBE]">
          <div className="max-w-[1320px] mx-auto px-8 h-8 grid grid-cols-3 items-center meta">
            <span>Free shipping over {formatPrice(freeShippingAt)}</span>
            <span className="text-center">Engraving &amp; gift wrap at checkout</span>
            <span className="flex justify-end gap-6">
              <Link to="/help" className="hover:text-[#15120F] transition-colors">Help</Link>
              <Link to="/orders" className="hover:text-[#15120F] transition-colors">Track order</Link>
            </span>
          </div>
        </div>

        <div className="max-w-[1320px] mx-auto px-4 md:px-8">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center h-14 md:h-[72px]">
            {/* Left: menu (mobile) / categories (desktop) */}
            <div className="flex items-center">
              <button
                className="md:hidden -ml-2 min-w-[44px] min-h-[44px] flex items-center justify-center"
                onClick={() => setShowMobileMenu(true)}
                data-testid="mobile-menu-btn"
                aria-label="Open menu"
              >
                <List size={22} weight="light" />
              </button>
              <nav className="hidden md:flex items-center gap-7" aria-label="Categories">
                {categories.slice(0, 5).map(cat => (
                  <Link
                    key={cat.id}
                    to={`/products?category=${cat.id}`}
                    className="text-[13px] text-[#3F3A34] hover:text-[#15120F] transition-colors link-underline"
                    data-testid={`nav-${cat.id}`}
                  >
                    {cat.name}
                  </Link>
                ))}
              </nav>
            </div>

            {/* Wordmark */}
            <Link to="/" className="flex-shrink-0 text-center" data-testid="logo" aria-label="EMAY home">
              <BrandLogo className="h-[44px] md:h-[64px] mx-auto" alt="EMAY Jewels — home" />
            </Link>

            {/* Actions */}
            <div className="flex items-center justify-end gap-1 md:gap-6">
              <button
                onClick={() => setShowSearch(true)}
                className="min-w-[44px] min-h-[44px] md:min-w-0 flex items-center justify-center gap-2 text-[13px] text-[#3F3A34] hover:text-[#15120F]"
                data-testid="search-btn"
                aria-label="Search"
              >
                <MagnifyingGlass size={18} weight="light" />
                <span className="hidden lg:inline">Search</span>
              </button>

              {user ? (
                <div className="hidden md:flex items-center gap-6 text-[13px] text-[#3F3A34]">
                  {isAdmin && (
                    <Link to="/admin" className="hover:text-[#15120F] link-underline" data-testid="admin-btn" aria-label="Admin dashboard">Admin</Link>
                  )}
                  <Link to="/wishlist" className="hover:text-[#15120F] link-underline" data-testid="wishlist-btn" aria-label="Wishlist">Saved</Link>
                  <Link to="/profile" className="hover:text-[#15120F] link-underline" data-testid="profile-btn" aria-label="Profile">Account</Link>
                </div>
              ) : (
                <button
                  onClick={() => setShowAuth(true)}
                  className="hidden md:inline text-[13px] text-[#3F3A34] hover:text-[#15120F] link-underline"
                  data-testid="login-btn"
                  aria-label="Login"
                >
                  Sign in
                </button>
              )}

              <button
                onClick={() => setShowCart(true)}
                className="relative min-w-[44px] min-h-[44px] md:min-w-0 flex items-center justify-center gap-2 text-[13px]"
                data-testid="cart-btn"
                aria-label={`Bag, ${cart.item_count || 0} items`}
              >
                <ShoppingBag size={18} weight="light" className="md:hidden" />
                <span className="hidden md:inline">Bag</span>
                <span className={`num text-[11px] md:text-[12px] ${cart.item_count > 0 ? 'text-[#15120F]' : 'text-[#8A8379]'} md:static absolute top-1.5 right-0.5`}>
                  {cart.item_count > 0 ? (cart.item_count > 99 ? "99+" : cart.item_count) : <span className="hidden md:inline">0</span>}
                </span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Search Modal */}
      <AnimatePresence>
        {showSearch && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-[#14100C]/55 z-50 flex items-start justify-center"
            onClick={() => setShowSearch(false)}
          >
            <motion.div 
              initial={{ y: -20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -20, opacity: 0 }}
              className="bg-[#F4F0E8] w-full border-b border-[#15120F] px-4 sm:px-8 py-6 sm:py-10"
              onClick={e => e.stopPropagation()}
            >
              <p className="eyebrow max-w-[1320px] mx-auto mb-4">Search the collection</p>
              <form onSubmit={handleSearch} className="flex items-center gap-3 max-w-[1320px] mx-auto border-b border-[#15120F] pb-3">
                <MagnifyingGlass size={22} weight="light" className="text-[#8A8379] flex-shrink-0" />
                <input
                  type="text"
                  placeholder="Gold ring, pearl, hoops…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="flex-1 font-display font-light text-2xl sm:text-4xl tracking-tight border-none outline-none bg-transparent placeholder:text-[#B5AEA3]"
                  autoFocus
                  data-testid="search-input"
                />
                <button 
                  type="button" 
                  onClick={() => setShowSearch(false)}
                  className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center"
                  aria-label="Close search"
                >
                  <X size={22} weight="light" />
                </button>
              </form>
              <p className="meta mt-3 max-w-[1320px] mx-auto">Press enter to search · Esc to close</p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Menu — Redesigned full-screen with smooth animation */}
      <AnimatePresence>
        {showMobileMenu && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/30 z-[89]"
              onClick={() => setShowMobileMenu(false)}
            />
            <motion.div 
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", damping: 30, stiffness: 300 }}
              className="fixed inset-y-0 left-0 w-[88%] max-w-sm bg-[#F4F0E8] border-r border-[#15120F] z-[90] overflow-y-auto"
            >
              <div className="p-5 border-b flex justify-between items-center">
                <BrandLogo className="h-11" />
                <button 
                  onClick={() => setShowMobileMenu(false)} 
                  className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center"
                  data-testid="close-mobile-menu"
                  aria-label="Close menu"
                >
                  <X size={22} weight="light" />
                </button>
              </div>

              <nav className="p-5">
                <p className="eyebrow mb-2">The index</p>
                <div className="border-t border-[#D6CDBE]">
                  {categories.map((cat, i) => (
                    <Link
                      key={cat.id}
                      to={`/products?category=${cat.id}`}
                      className="flex items-baseline gap-4 py-3 border-b border-[#D6CDBE]"
                      onClick={() => setShowMobileMenu(false)}
                    >
                      <span className="meta w-6">{String(i + 1).padStart(2, "0")}</span>
                      <span className="font-display font-light text-[26px] leading-none tracking-tight">{cat.name}</span>
                    </Link>
                  ))}
                </div>

                <div className="border-t mt-6 pt-6">
                  <p className="eyebrow mb-4">Account</p>
                  {user ? (
                    <div className="space-y-1">
                      <div className="flex items-center gap-3 px-2 py-3 mb-2 bg-[#EAE4D9]">
                        <div className="w-9 h-9 bg-[#8B3A25] rounded-full flex items-center justify-center">
                          <User size={16} weight="light" className="text-white" />
                        </div>
                        <div>
                          <p className="text-sm font-medium">{user.name}</p>
                          <p className="text-xs text-[#6F685F]">{user.email}</p>
                        </div>
                      </div>
                      <Link to="/profile" className="flex items-center justify-between py-3 px-2 text-sm hover:bg-[#EAE4D9]" onClick={() => setShowMobileMenu(false)}>
                        <span>My Account</span>
                        <CaretRight size={14} className="text-[#8A8379]" />
                      </Link>
                      <Link to="/wishlist" className="flex items-center justify-between py-3 px-2 text-sm hover:bg-[#EAE4D9]" onClick={() => setShowMobileMenu(false)}>
                        <span>Wishlist</span>
                        <CaretRight size={14} className="text-[#8A8379]" />
                      </Link>
                      <Link to="/orders" className="flex items-center justify-between py-3 px-2 text-sm hover:bg-[#EAE4D9]" onClick={() => setShowMobileMenu(false)}>
                        <span>My Orders</span>
                        <CaretRight size={14} className="text-[#8A8379]" />
                      </Link>
                      {isAdmin && (
                        <Link to="/admin" className="flex items-center justify-between py-3 px-2 text-sm hover:bg-[#EAE4D9]" onClick={() => setShowMobileMenu(false)}>
                          <span>Admin Dashboard</span>
                          <CaretRight size={14} className="text-[#8A8379]" />
                        </Link>
                      )}
                      <button 
                        onClick={() => { logout(); setShowMobileMenu(false); }} 
                        className="flex items-center w-full py-3 px-2 text-sm text-[#8B3A25] hover:bg-[#8B3A25]/5 mt-2"
                      >
                        Sign Out
                      </button>
                    </div>
                  ) : (
                    <button 
                      onClick={() => { setShowAuth(true); setShowMobileMenu(false); }} 
                      className="w-full btn-primary text-sm"
                    >
                      Sign In / Create Account
                    </button>
                  )}
                </div>
              </nav>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
};

// ==================== BOTTOM NAVIGATION (Mobile) ====================
const BottomNav = () => {
  const { user, setShowAuth, setShowCart, cart } = useApp();
  const location = useLocation();

  const isActive = (path) => {
    if (path === "/" && location.pathname === "/") return true;
    if (path !== "/" && location.pathname.startsWith(path)) return true;
    return false;
  };

  return (
    <nav className="bottom-nav safe-bottom" data-testid="bottom-nav">
      <Link to="/" className={`bottom-nav-item ${isActive("/") && !isActive("/products") && !isActive("/profile") && !isActive("/wishlist") ? "active" : ""}`}>
        <House size={22} weight={isActive("/") && !isActive("/products") ? "fill" : "light"} />
        <span>Home</span>
      </Link>
      <Link to="/products" className={`bottom-nav-item ${isActive("/products") ? "active" : ""}`}>
        <MagnifyingGlass size={22} weight={isActive("/products") ? "fill" : "light"} />
        <span>Shop</span>
      </Link>
      {user ? (
        <Link to="/wishlist" className={`bottom-nav-item ${isActive("/wishlist") ? "active" : ""}`}>
          <Heart size={22} weight={isActive("/wishlist") ? "fill" : "light"} />
          <span>Wishlist</span>
        </Link>
      ) : (
        <button onClick={() => setShowAuth(true)} className="bottom-nav-item">
          <Heart size={22} weight="light" />
          <span>Wishlist</span>
        </button>
      )}
      <button onClick={() => setShowCart(true)} className="bottom-nav-item relative">
        <ShoppingBag size={22} weight="light" />
        {cart.item_count > 0 && (
          <span className="absolute top-0 right-2 min-w-[16px] h-[16px] px-0.5 bg-[#8B3A25] text-white text-[9px] rounded-full flex items-center justify-center font-medium">
            {cart.item_count > 99 ? "99+" : cart.item_count}
          </span>
        )}
        <span>Cart</span>
      </button>
      {user ? (
        <Link to="/profile" className={`bottom-nav-item ${isActive("/profile") || isActive("/orders") ? "active" : ""}`}>
          <User size={22} weight={isActive("/profile") || isActive("/orders") ? "fill" : "light"} />
          <span>Account</span>
        </Link>
      ) : (
        <button onClick={() => setShowAuth(true)} className="bottom-nav-item">
          <User size={22} weight="light" />
          <span>Account</span>
        </button>
      )}
    </nav>
  );
};

// ==================== BACK TO TOP ====================
const BackToTop = () => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const handleScroll = () => setVisible(window.scrollY > 600);
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  if (!visible) return null;

  return (
    <motion.button
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.8 }}
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      className="back-to-top"
      aria-label="Back to top"
    >
      <ArrowUp size={18} weight="bold" />
    </motion.button>
  );
};

const NewsletterForm = () => {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState("idle");

  const submit = async (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    setStatus("sending");
    try {
      await axios.post(`${API}/newsletter`, { email: email.trim() });
      setStatus("done");
      setEmail("");
      toast.success("You're subscribed!");
    } catch (err) {
      setStatus("idle");
      toast.error(errorMessage(err, "Couldn't subscribe right now"));
    }
  };

  if (status === "done") {
    return <p className="meta !text-[#F1E6D4] flex items-center gap-2"><Check size={14} /> You're on the list.</p>;
  }
  return (
    <form className="flex items-center border-b border-[#F1E6D4]/40 focus-within:border-[#F1E6D4] transition-colors" onSubmit={submit} data-testid="newsletter-form">
      <input
        type="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="Email address"
        aria-label="Email address"
        className="flex-1 bg-transparent py-3 text-[15px] text-[#F1E6D4] placeholder:text-[#F1E6D4]/40 border-none outline-none min-w-0"
      />
      <button type="submit" disabled={status === "sending"} className="meta !text-[#F1E6D4] hover:!text-white py-3 pl-4 flex items-center gap-2 flex-shrink-0" aria-label="Subscribe">
        {status === "sending" ? <SpinnerGap size={14} className="animate-spin" /> : <>Subscribe <ArrowRight size={14} /></>}
      </button>
    </form>
  );
};

const FOOTER_COLUMNS = [
  { title: "Shop", links: [["Rings", "/products?category=rings"], ["Necklaces", "/products?category=necklaces"], ["Earrings", "/products?category=earrings"], ["Bracelets", "/products?category=bracelets"], ["Everything", "/products"]] },
  { title: "Care", links: [["Shipping & returns", "/help#shipping"], ["Track an order", "/orders"], ["Questions", "/help#faq"], ["Contact", "/help#contact"]] },
];

const Footer = () => (
  <footer className="bg-[#14100C] text-[#F1E6D4] overflow-hidden" data-testid="footer">
    <div className="max-w-[1320px] mx-auto px-4 md:px-8 pt-14 md:pt-20">
      <div className="grid grid-cols-2 md:grid-cols-12 gap-x-6 gap-y-12">
        <div className="col-span-2 md:col-span-5">
          <p className="meta !text-[#A8823E] mb-5">Letters from the bench</p>
          <p className="font-display font-light text-[28px] md:text-[34px] leading-[1.1] tracking-tight max-w-md mb-8">
            New pieces, restocks and the occasional story behind them. <span className="italic text-[#F1E6D4]/60">Rarely, never noise.</span>
          </p>
          <div className="max-w-md"><NewsletterForm /></div>
        </div>
        <div className="hidden md:block md:col-span-1" />
        {FOOTER_COLUMNS.map(col => (
          <div key={col.title} className="md:col-span-3">
            <p className="meta !text-[#F1E6D4]/50 mb-5">{col.title}</p>
            <ul className="space-y-3 text-[15px]">
              {col.links.map(([label, to]) => (
                <li key={to}><Link to={to} className="text-[#F1E6D4]/80 hover:text-[#F1E6D4] link-underline">{label}</Link></li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="mt-16 md:mt-24 border-t border-dashed border-[#3B3128] py-12 md:py-16 flex justify-center">
        <Link to="/" aria-label="EMAY Jewels home"><BrandLogo tone="dark" className="h-28 md:h-36" /></Link>
      </div>

      <div className="border-t border-dashed border-[#3B3128] pt-5 pb-8 flex flex-wrap gap-x-8 gap-y-2 justify-between meta !text-[#F1E6D4]/45">
        <span>&copy; {new Date().getFullYear()} EMAY Jewels</span>
        <span>Dispatched within 2 business days</span>
        <span>30-day returns on unworn pieces</span>
      </div>
    </div>
  </footer>
);

const ProductCard = ({ product }) => {
  const { addToCart, addToWishlist, removeFromWishlist, isInWishlist, isComparing, toggleCompare } = useApp();
  const navigate = useNavigate();
  const inWishlist = isInWishlist(product.id);
  const comparing = isComparing(product.id);
  const needsSize = (product.sizes || []).length > 0;

  const quickAdd = (e) => {
    e.preventDefault();
    if (needsSize) {
      toast("Choose a size first");
      navigate(`/product/${product.id}`);
      return;
    }
    addToCart(product.id);
  };

  const onSale = product.original_price > product.price;
  const soldOut = product.stock === 0;
  const singular = { rings: "Ring", necklaces: "Necklace", earrings: "Earrings", bracelets: "Bracelet", bangles: "Bangle", pendants: "Pendant", anklets: "Anklet", sets: "Set" };
  const kind = singular[product.category] || categoryName(product.category);

  return (
    <motion.article
      initial={{ opacity: 0 }}
      whileInView={{ opacity: 1 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.6 }}
      className="product-card group flex flex-col"
      data-testid={`product-card-${product.id}`}
    >
      <div className="flex items-center justify-between mb-2.5 h-6">
        <span className="meta truncate">{kind}{product.metal ? ` · ${product.metal}` : ""}</span>
        <button
          onClick={(e) => { e.preventDefault(); inWishlist ? removeFromWishlist(product.id) : addToWishlist(product.id); }}
          className="-mr-2 min-w-[32px] min-h-[32px] flex items-center justify-center text-[#15120F]"
          data-testid={`wishlist-toggle-${product.id}`}
          aria-label={inWishlist ? "Remove from wishlist" : "Add to wishlist"}
          aria-pressed={inWishlist}
        >
          <Heart size={15} weight={inWishlist ? "fill" : "light"} className={inWishlist ? "text-[#8B3A25]" : ""} />
        </button>
      </div>

      <div className="mat relative overflow-hidden aspect-[4/5]">
        <Link to={`/product/${product.id}`} className="block w-full h-full" tabIndex={-1} aria-hidden="true">
          <img
            src={product.images[0]}
            alt=""
            className={`product-image w-full h-full object-cover ${soldOut ? "opacity-50 grayscale" : ""}`}
            loading="lazy"
          />
        </Link>
        {(product.is_bestseller || product.is_new || soldOut || onSale) && (
          <div className="absolute top-2 left-2 flex flex-col items-start gap-1 pointer-events-none">
            {soldOut && <span className="badge-new text-[9px] tracking-[0.1em] uppercase px-1.5 py-0.5">Sold out</span>}
            {!soldOut && product.is_new && <span className="badge-new text-[9px] tracking-[0.1em] uppercase px-1.5 py-0.5">New</span>}
            {!soldOut && product.is_bestseller && <span className="badge-bestseller text-[9px] tracking-[0.1em] uppercase px-1.5 py-0.5">Most kept</span>}
            {!soldOut && onSale && <span className="font-mono bg-[#8B3A25] text-[#F1E6D4] text-[9px] tracking-[0.1em] uppercase px-1.5 py-0.5">−{Math.round((1 - product.price / product.original_price) * 100)}%</span>}
          </div>
        )}
        {/* Desktop: quick bar slides up on hover */}
        <div className="card-quick hidden md:flex">
          <button
            onClick={quickAdd}
            disabled={soldOut}
            className="flex-1 h-11 bg-[#15120F] text-[#F1E6D4] font-mono text-[11px] tracking-[0.1em] uppercase hover:bg-[#8B3A25] disabled:opacity-60 disabled:hover:bg-[#15120F] transition-colors"
            data-testid={`add-to-cart-${product.id}`}
            aria-label={needsSize ? "Choose size" : "Add to cart"}
          >
            {soldOut ? "Sold out" : needsSize ? "Choose a size" : "Add to bag"}
          </button>
          <button
            onClick={(e) => { e.preventDefault(); toggleCompare(product.id); }}
            className={`w-11 h-11 border-l border-[#3B3128] flex items-center justify-center transition-colors ${comparing ? "bg-[#8B3A25] text-[#F1E6D4]" : "bg-[#15120F] text-[#F1E6D4] hover:bg-[#231A13]"}`}
            data-testid={`compare-toggle-${product.id}`}
            aria-label={comparing ? "Remove from comparison" : "Add to comparison"}
            aria-pressed={comparing}
            title="Compare"
          >
            <Scales size={15} weight={comparing ? "fill" : "light"} />
          </button>
        </div>
      </div>

      <div className="pt-3 flex-1 flex flex-col">
        <Link to={`/product/${product.id}`} className="block">
          <h3 className="font-display font-light text-[17px] sm:text-[20px] leading-[1.15] tracking-[-0.01em] line-clamp-2 group-hover:text-[#8B3A25] transition-colors">{product.name}</h3>
        </Link>
        <div className="mt-auto pt-2 flex items-end justify-between gap-2">
          <div className="flex items-baseline gap-2 num text-[13px]">
            <span className={onSale ? "text-[#8B3A25]" : ""}>{formatPrice(product.price)}</span>
            {onSale && <span className="line-through text-[#8A8379] text-[11px]">{formatPrice(product.original_price)}</span>}
          </div>
          {/* Mobile actions */}
          <div className="flex md:hidden items-center -mr-1.5">
            <button
              onClick={(e) => { e.preventDefault(); toggleCompare(product.id); }}
              className={`min-w-[34px] min-h-[34px] flex items-center justify-center ${comparing ? "text-[#8B3A25]" : ""}`}
              data-testid={`compare-toggle-m-${product.id}`}
              aria-label={comparing ? "Remove from comparison" : "Add to comparison"}
              aria-pressed={comparing}
            >
              <Scales size={16} weight={comparing ? "fill" : "light"} />
            </button>
            <button
              onClick={quickAdd}
              disabled={soldOut}
              className="min-w-[34px] min-h-[34px] flex items-center justify-center disabled:opacity-30"
              data-testid={`add-to-cart-m-${product.id}`}
              aria-label={needsSize ? "Choose size" : "Add to cart"}
            >
              <Plus size={16} weight="light" />
            </button>
          </div>
        </div>
      </div>
    </motion.article>
  );
};

const CartDrawer = () => {
  const { cart, showCart, setShowCart, updateCartItem, removeFromCart, config } = useApp();
  const navigate = useNavigate();
  const freeShippingAt = (cart.pricing || config.pricing)?.free_shipping_threshold ?? DEFAULT_PRICING.free_shipping_threshold;
  const merchandise = cart.subtotal ?? cart.total;

  useEffect(() => {
    if (!showCart) return;
    const onKey = (e) => e.key === "Escape" && setShowCart(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showCart, setShowCart]);

  const handleCheckout = () => {
    setShowCart(false);
    navigate("/checkout");
  };

  return (
    <>
      <AnimatePresence>
        {showCart && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 z-50"
            onClick={() => setShowCart(false)}
          />
        )}
      </AnimatePresence>
      <div className={`cart-drawer ${showCart ? 'open' : ''}`} data-testid="cart-drawer" aria-hidden={!showCart} inert={!showCart} role="dialog" aria-label="Shopping cart">
        <div className="h-full flex flex-col">
          <div className="p-4 sm:p-6 border-b flex items-center justify-between">
            <h2 className="font-display font-light text-[28px] leading-none tracking-[-0.02em]">Your bag <span className="num text-[13px] text-[#8A8379] align-middle">({cart.item_count || 0})</span></h2>
            <button 
              onClick={() => setShowCart(false)} 
              className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center"
              data-testid="close-cart"
              aria-label="Close cart"
            >
              <X size={22} weight="light" />
            </button>
          </div>

          {cart.items.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6">
              <ShoppingBag size={48} weight="light" className="text-[#B5AEA3] mb-4" />
              <p className="text-[#6F685F] mb-1">Your cart is empty</p>
              <p className="text-xs text-[#8A8379] mb-6">Add items to get started</p>
              <button onClick={() => { setShowCart(false); navigate("/products"); }} className="btn-secondary text-sm">
                Continue Shopping
              </button>
            </div>
          ) : (
            <>
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                {cart.items.map(item => (
                  <div key={item.line_id} className="flex gap-3 sm:gap-4" data-testid={`cart-item-${item.product_id}`}>
                    <Link to={`/product/${item.product_id}`} onClick={() => setShowCart(false)} className="flex-shrink-0">
                      <img 
                        src={item.product?.images?.[0]} 
                        alt={item.product?.name}
                        className="w-20 h-20 sm:w-20 sm:h-20 object-cover"
                      />
                    </Link>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-sm font-medium line-clamp-1">{item.product?.name}</h4>
                      <p className="text-xs text-[#6F685F] capitalize">
                        {item.product?.metal}{item.size ? ` · Size ${item.size}` : ""}
                      </p>
                      {item.engraving && (
                        <p className="text-xs text-[#6F685F] truncate">Engraving: “{item.engraving}”</p>
                      )}
                      <p className="num text-[13px] mt-1">{formatPrice(item.product?.price)}</p>
                      <div className="flex items-center gap-2 mt-2">
                        <div className="quantity-selector">
                          <button onClick={() => updateCartItem(item.line_id, item.quantity - 1)} aria-label="Decrease quantity">
                            <Minus size={14} />
                          </button>
                          <span className="text-sm">{item.quantity}</span>
                          <button onClick={() => updateCartItem(item.line_id, item.quantity + 1)} aria-label="Increase quantity" disabled={item.quantity >= Math.min(10, item.product?.stock ?? 0)}>
                            <Plus size={14} />
                          </button>
                        </div>
                        <button 
                          onClick={() => removeFromCart(item.line_id)}
                          className="p-2 text-[#8A8379] hover:text-[#8B3A25] min-w-[44px] min-h-[44px] flex items-center justify-center"
                          data-testid={`remove-cart-item-${item.product_id}`}
                          aria-label="Remove item"
                        >
                          <Trash size={16} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="p-4 sm:p-6 border-t safe-bottom">
                <div className="flex justify-between mb-2 text-sm">
                  <span className="text-[#6F685F]">Subtotal</span>
                  <span className="font-medium">{formatPrice(merchandise)}</span>
                </div>
                {cart.engraving_total > 0 && (
                  <div className="flex justify-between mb-2 text-sm">
                    <span className="text-[#6F685F]">Engraving</span>
                    <span>{formatPrice(cart.engraving_total)}</span>
                  </div>
                )}
                <div className="flex items-center gap-2 text-xs mb-3">
                  <Truck size={14} className="text-[#2F4A3A]" />
                  {merchandise >= freeShippingAt ? (
                    <span className="text-[#2F4A3A]">Free shipping on this order!</span>
                  ) : (
                    <span className="text-[#6F685F]">Add {formatPrice(freeShippingAt - merchandise)} more for free shipping</span>
                  )}
                </div>
                <button 
                  onClick={handleCheckout}
                  className="btn-primary w-full"
                  data-testid="checkout-btn"
                >
                  Checkout · {formatPrice(cart.total)}
                </button>
                <button 
                  onClick={() => { setShowCart(false); navigate("/products"); }}
                  className="w-full text-center text-sm text-[#6F685F] hover:text-black mt-3 py-2"
                >
                  Continue Shopping
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
};

const AuthModal = () => {
  const { showAuth, setShowAuth, login, register, loginWithGoogle, config } = useApp();
  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");

  // Reset form when switching modes or closing modal
  const toggleMode = () => {
    setIsLogin(!isLogin);
    setFormData({ name: "", email: "", password: "" });
    setError("");
  };

  const close = useCallback(() => {
    setShowAuth(false);
    setError("");
    setFormData({ name: "", email: "", password: "" });
  }, [setShowAuth]);

  useEffect(() => {
    if (!showAuth) return;
    const onKey = (e) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showAuth, close]);

  const handleGoogle = async (credential) => {
    setError("");
    try {
      await loginWithGoogle(credential);
    } catch (err) {
      setError(errorMessage(err, "Google sign-in failed"));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      if (isLogin) {
        await login(formData.email, formData.password);
      } else {
        await register(formData.name, formData.email, formData.password);
      }
      setFormData({ name: "", email: "", password: "" });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  if (!showAuth) return null;

  return (
    <div className="auth-modal" data-testid="auth-modal">
      <div className="auth-backdrop" onClick={close} />
      <motion.div 
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: "spring", damping: 25, stiffness: 300 }}
        className="relative bg-[#FBF9F5] w-full sm:max-w-md sm:mx-4 p-6 sm:p-8 rounded-t-2xl sm:rounded-none max-h-[90vh] overflow-y-auto"
      >
        {/* Drag handle for mobile */}
        <div className="sm:hidden w-10 h-1 bg-[#EAE4D9] rounded-full mx-auto mb-4" />
        
        <button 
          onClick={close}
          className="absolute top-3 right-3 sm:top-4 sm:right-4 p-2 min-w-[44px] min-h-[44px] flex items-center justify-center"
          data-testid="close-auth-modal"
          aria-label="Close"
        >
          <X size={22} weight="light" />
        </button>

        <BrandLogo className="h-16 mx-auto mb-5" alt="" />
        <h2 className="font-display font-light text-[32px] sm:text-[40px] leading-none tracking-[-0.03em] mb-2 text-center">
          {isLogin ? "Welcome back" : "Create an account"}
        </h2>
        <p className="text-sm text-[#6F685F] text-center mb-6">
          {isLogin ? "Sign in to access your account" : "Join EMAY for exclusive benefits"}
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          {!isLogin && (
            <div>
              <label className="block text-xs text-[#6F685F] mb-1.5 tracking-wide uppercase">Full Name</label>
              <input
                type="text"
                placeholder="Your full name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full px-4 py-3 border border-[#D6CDBE] text-sm"
                required
                data-testid="register-name-input"
              />
            </div>
          )}
          <div>
            <label className="block text-xs text-[#6F685F] mb-1.5 tracking-wide uppercase">Email</label>
            <input
              type="email"
              placeholder="your@email.com"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              className="w-full px-4 py-3 border border-[#D6CDBE] text-sm"
              required
              autoComplete="email"
              data-testid="email-input"
            />
          </div>
          <div>
            <label className="block text-xs text-[#6F685F] mb-1.5 tracking-wide uppercase">Password</label>
            <input
              type="password"
              placeholder="••••••••"
              value={formData.password}
              onChange={(e) => setFormData({ ...formData, password: e.target.value })}
              className="w-full px-4 py-3 border border-[#D6CDBE] text-sm"
              required
              minLength={isLogin ? undefined : 8}
              autoComplete={isLogin ? "current-password" : "new-password"}
              data-testid="password-input"
            />
          </div>

          {error && (
            <div className="bg-[#8B3A25]/5 border-l-2 border-[#8B3A25] text-[#8B3A25] text-sm px-4 py-3">
              {error}
            </div>
          )}

          <button 
            type="submit" 
            className="btn-primary w-full"
            disabled={loading}
            data-testid="auth-submit-btn"
          >
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <SpinnerGap size={16} className="animate-spin" />
                Please wait...
              </span>
            ) : (
              isLogin ? "Sign In" : "Create Account"
            )}
          </button>
          {!isLogin && <p className="text-xs text-[#8A8379] -mt-2">Use at least 8 characters.</p>}
        </form>

        {config.google_client_id && (
          <>
            <div className="flex items-center gap-3 my-5 text-xs text-[#8A8379]">
              <span className="flex-1 h-px bg-black/10" />or<span className="flex-1 h-px bg-black/10" />
            </div>
            <GoogleSignInButton clientId={config.google_client_id} onCredential={handleGoogle} />
          </>
        )}

        <p className="text-center text-sm text-[#6F685F] mt-6">
          {isLogin ? "Don't have an account?" : "Already have an account?"}
          <button 
            onClick={toggleMode}
            className="ml-1 text-[#8B3A25] hover:underline font-medium"
            data-testid="toggle-auth-mode"
          >
            {isLogin ? "Sign up" : "Sign in"}
          </button>
        </p>
      </motion.div>
    </div>
  );
};

const AIChatWidget = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([
    { role: "assistant", content: "Hello! I'm your EMAY Jewels assistant. How can I help you find the perfect piece today?" }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [sessionId, setSessionId] = useState(null);
  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const sendMessage = async (e) => {
    e.preventDefault();
    if (!input.trim() || loading) return;

    const userMessage = input.trim();
    setMessages(prev => [...prev, { role: "user", content: userMessage }]);
    setInput("");
    setLoading(true);

    try {
      const res = await axios.post(`${API}/ai/chat`, { 
        message: userMessage, 
        session_id: sessionId 
      });
      setSessionId(res.data.session_id);
      setMessages(prev => [...prev, { role: "assistant", content: res.data.response }]);
    } catch (err) {
      setMessages(prev => [...prev, { role: "assistant", content: errorMessage(err, "I'm having trouble connecting. Please try again.") }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="chat-widget" data-testid="ai-chat-widget">
      <AnimatePresence>
        {isOpen && (
          <motion.div 
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            className="chat-panel"
          >
            <div className="bg-[#14100C] text-[#F1E6D4] pl-4 pr-1 py-1">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display font-light text-[20px] leading-tight flex items-center gap-2.5"><img src={BRAND.emblem} alt="" className="h-6 w-auto" />The assistant</h3>
                  <p className="meta !text-[#F1E6D4]/50">Ask about any piece</p>
                </div>
                <button 
                  onClick={() => setIsOpen(false)} 
                  className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center"
                  data-testid="close-chat"
                  aria-label="Close chat"
                >
                  <X size={20} weight="light" />
                </button>
              </div>
            </div>

            <div className="h-72 overflow-y-auto p-4 space-y-3">
              {messages.map((msg, i) => (
                <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[85%] px-3.5 py-2.5 text-[14px] leading-relaxed ${
                    msg.role === "user"
                      ? "bg-[#15120F] text-[#F1E6D4]"
                      : "border-l border-[#15120F] font-display text-[16px] pl-3"
                  }`}>
                    {msg.content}
                  </div>
                </div>
              ))}
              {loading && (
                <div className="flex justify-start">
                  <div className="border-l border-[#15120F] p-3">
                    <SpinnerGap size={18} className="animate-spin" />
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            <form onSubmit={sendMessage} className="border-t border-[#15120F] flex safe-bottom">
              <input
                type="text"
                placeholder="A gift for my sister, under ₹5,000…"
                maxLength={1000}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                className="flex-1 min-w-0 px-4 py-3.5 text-[15px] bg-transparent border-none outline-none placeholder:text-[#8A8379]"
                data-testid="chat-input"
              />
              <button 
                type="submit" 
                className="px-4 bg-[#15120F] text-[#F1E6D4] hover:bg-[#8B3A25] transition-colors min-w-[52px] flex items-center justify-center disabled:opacity-50"
                disabled={loading}
                data-testid="send-message-btn"
                aria-label="Send message"
              >
                <ArrowRight size={16} />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      <button 
        onClick={() => setIsOpen(!isOpen)}
        className="chat-bubble"
        data-testid="open-chat-btn"
        aria-label={isOpen ? "Close chat" : "Open chat"}
      >
        {isOpen ? <><X size={16} weight="light" /> Close</> : <><ChatCircleDots size={16} weight="light" /> Ask</>}
      </button>
    </div>
  );
};

// ==================== PAGES ====================
const HomePage = () => {
  const [categories, setCategories] = useState([]);
  const [featured, setFeatured] = useState({ bestsellers: [], new_arrivals: [] });
  const [recommendations, setRecommendations] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    // Each section loads on its own, so one failing (e.g. AI recommendations) doesn't blank the page.
    const fetchData = async () => {
      const [catRes, featRes, recRes] = await Promise.allSettled([
        axios.get(`${API}/categories`),
        axios.get(`${API}/products/featured`),
        axios.get(`${API}/ai/recommendations`, { headers: authHeaders() })
      ]);
      if (!active) return;
      if (catRes.status === "fulfilled") setCategories(catRes.value.data.categories);
      if (featRes.status === "fulfilled") setFeatured(featRes.value.data);
      if (recRes.status === "fulfilled") setRecommendations(recRes.value.data.recommendations || []);
      setLoading(false);
    };
    fetchData();
    return () => { active = false; };
  }, []);

  const { config } = useApp();
  const [activeCat, setActiveCat] = useState(0);
  const pricing = config.pricing || DEFAULT_PRICING;
  const now = new Date();
  const season = ["Winter", "Winter", "Spring", "Spring", "Spring", "Summer", "Summer", "Summer", "Autumn", "Autumn", "Autumn", "Winter"][now.getMonth()];
  const plate = featured.bestsellers[0] || featured.new_arrivals[0];
  const shownCats = categories.slice(0, 8);

  if (loading) {
    return (
      <main data-testid="home-page">
        <section className="hero-section">
          <div className="max-w-[1320px] mx-auto px-4 md:px-8 py-16 md:py-24 grid md:grid-cols-12 gap-10">
            <div className="md:col-span-7 space-y-5">
              <div className="h-3 w-40 bg-[#231A13]" />
              <div className="h-20 md:h-28 w-full bg-[#231A13]" />
              <div className="h-20 md:h-28 w-3/4 bg-[#231A13]" />
            </div>
            <div className="md:col-span-5 aspect-[4/5] bg-[#231A13]" />
          </div>
        </section>
        <section className="py-16 md:py-24">
          <div className="max-w-[1320px] mx-auto px-4 md:px-8">
            <div className="skeleton h-10 w-72 mb-10" />
            <ProductGridSkeleton count={4} />
          </div>
        </section>
      </main>
    );
  }

  const tickerItems = [
    `Free shipping over ${formatPrice(pricing.free_shipping_threshold)}`,
    "Rings sized 5 to 9",
    `Engraving up to ${pricing.engraving_max_length ?? 20} characters`,
    "Gift wrap with a written note",
    "30-day returns on unworn pieces",
    "Dispatched within 2 business days",
  ];

  return (
    <main data-testid="home-page">
      {/* ───────────── Hero: darkroom, one object ───────────── */}
      <section className="hero-section" data-testid="hero-section">
        <div className="max-w-[1320px] mx-auto px-4 md:px-8 pt-8 md:pt-12 pb-10 md:pb-14 relative">
          <div className="flex items-center justify-between meta !text-[#F1E6D4]/55 mb-10 md:mb-12">
            <span>Collection · {season} {now.getFullYear()}</span>
            <span className="hidden sm:inline">Fine jewelry — gold, silver, pearl</span>
          </div>

          <div className="grid md:grid-cols-12 gap-10 md:gap-8 items-center">
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 1, ease: [0.2, 0.7, 0.2, 1] }}
              className="md:col-span-7"
            >
              <h1 className="display-xl">
                Small things,<br />
                <span className="italic font-extralight text-[#A8823E]">kept</span> for good.
              </h1>
              <p className="mt-8 md:mt-10 max-w-md text-[15px] md:text-[17px] leading-relaxed text-[#F1E6D4]/70 font-display">
                Rings sized to your hand, pendants engraved with your words, and every piece wrapped when it’s a gift. Made to be worn every day, not kept in a drawer.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-4">
                <Link to="/products" className="btn-ghost !bg-[#F1E6D4] !text-[#14100C] !border-[#F1E6D4] hover:!bg-transparent hover:!text-[#F1E6D4]" data-testid="shop-now-btn">
                  Shop the collection <ArrowRight size={14} />
                </Link>
                <Link to="/products?sort=popular" className="text-link text-[#F1E6D4]/80 hover:text-[#F1E6D4]">Bestsellers</Link>
              </div>
            </motion.div>

            {plate && (
              <motion.figure
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 1.4, delay: 0.2 }}
                className="md:col-span-5 md:col-start-8"
              >
                <Link to={`/product/${plate.id}`} className="group block">
                  <div className="bg-[#EAE4D9] p-3 md:p-4">
                    <div className="aspect-[4/5] overflow-hidden bg-[#EAE4D9]">
                      <img src={plate.images[0]} alt={plate.name} className="w-full h-full object-cover mix-blend-multiply transition-transform duration-1000 ease-out group-hover:scale-[1.04]" />
                    </div>
                  </div>
                  <figcaption className="mt-4 flex items-start justify-between gap-6 border-t border-dashed border-[#3B3128] pt-3">
                    <span>
                      <span className="meta !text-[#F1E6D4]/45 block mb-1">Plate I</span>
                      <span className="font-display font-light text-[20px] leading-tight group-hover:text-[#A8823E] transition-colors">{plate.name}</span>
                    </span>
                    <span className="num text-[13px] text-[#F1E6D4]/80 pt-[18px]">{formatPrice(plate.price)}</span>
                  </figcaption>
                </Link>
              </motion.figure>
            )}
          </div>

          {/* Facts row */}
          <div className="mt-14 md:mt-20 grid sm:grid-cols-3 border-t border-dashed border-[#3B3128]">
            {[
              ["i.", "Sized to order", "Rings in sizes 5–9, chosen at the product page."],
              ["ii.", "Engraved by request", `Up to ${pricing.engraving_max_length ?? 20} characters, +${formatPrice(pricing.engraving_fee)}.`],
              ["iii.", "Wrapped as a gift", `With your note inside, +${formatPrice(pricing.gift_wrap_fee)}.`],
            ].map(([n, t, d], i) => (
              <div key={n} className={`pt-5 pb-1 sm:pr-6 ${i > 0 ? "sm:pl-6 sm:border-l sm:border-dashed sm:border-[#3B3128]" : ""} ${i > 0 ? "mt-5 sm:mt-0" : ""}`}>
                <p className="flex items-baseline gap-3">
                  <span className="font-display italic text-[#A8823E] text-[15px]">{n}</span>
                  <span className="font-display text-[19px] font-light">{t}</span>
                </p>
                <p className="mt-1.5 text-[13px] text-[#F1E6D4]/55 pl-8">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ───────────── Ticker ───────────── */}
      <div className="ticker border-b border-[#D6CDBE] overflow-hidden py-3.5 bg-[#F4F0E8]" aria-label="Store services">
        <div className="ticker-track">
          {[0, 1].map(copy => (
            <ul key={copy} className="flex shrink-0" aria-hidden={copy === 1}>
              {tickerItems.map(t => (
                <li key={t} className="meta !text-[#3F3A34] flex items-center whitespace-nowrap">
                  <span className="px-6">{t}</span><span className="text-[#B5AEA3]">✦</span>
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>

      {/* ───────────── 01 The index ───────────── */}
      {shownCats.length > 0 && (
        <section className="py-16 md:py-28" data-testid="categories-section">
          <div className="max-w-[1320px] mx-auto px-4 md:px-8">
            <SectionHead number="01" label="The index" title={<>Shop by <span className="italic">form</span></>} />
            <div className="grid md:grid-cols-12 gap-8 md:gap-12 mt-10 md:mt-14">
              <ol className="md:col-span-7 border-t border-[#15120F]">
                {shownCats.map((cat, i) => (
                  <li key={cat.id} className="border-b border-[#D6CDBE]">
                    <Link
                      to={`/products?category=${cat.id}`}
                      onMouseEnter={() => setActiveCat(i)}
                      onFocus={() => setActiveCat(i)}
                      className={`index-row flex items-center gap-4 md:gap-8 py-4 md:py-5 ${activeCat === i ? "md:text-[#15120F]" : "md:text-[#8A8379]"} hover:text-[#15120F]`}
                    >
                      <span className="num text-[11px] w-6 text-[#8A8379]">{String(i + 1).padStart(2, "0")}</span>
                      <img src={cat.image} alt="" className="md:hidden w-14 h-14 object-cover bg-[#EAE4D9]" loading="lazy" />
                      <span className="flex-1 font-display font-light text-[30px] md:text-[52px] leading-none tracking-[-0.025em]">{cat.name}</span>
                      <ArrowUpRight size={20} weight="light" className={`transition-transform ${activeCat === i ? "md:translate-x-0 md:opacity-100" : "md:-translate-x-2 md:opacity-0"}`} />
                    </Link>
                  </li>
                ))}
              </ol>
              <div className="hidden md:block md:col-span-5">
                <div className="sticky top-[140px]">
                  <div className="relative aspect-[4/5] bg-[#EAE4D9] overflow-hidden">
                    <AnimatePresence mode="wait">
                      <motion.img
                        key={shownCats[activeCat]?.id}
                        src={shownCats[activeCat]?.image?.replace(/w=400/, "w=900")}
                        alt={shownCats[activeCat]?.name}
                        initial={{ opacity: 0, scale: 1.03 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.5 }}
                        className="absolute inset-0 w-full h-full object-cover mix-blend-multiply"
                      />
                    </AnimatePresence>
                  </div>
                  <p className="meta mt-3 flex justify-between"><span>Fig. {String(activeCat + 1).padStart(2, "0")}</span><span>{shownCats[activeCat]?.name}</span></p>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ───────────── 02 Bestsellers ───────────── */}
      {featured.bestsellers.length > 0 && (
        <section className="py-16 md:py-24 bg-[#EAE4D9]/60 border-y border-[#D6CDBE]" data-testid="bestsellers-section">
          <div className="max-w-[1320px] mx-auto px-4 md:px-8">
            <SectionHead
              number="02"
              label="Most kept"
              title={<>The pieces people <span className="italic">come back for</span></>}
              action={<Link to="/products?sort=popular" className="text-link">View all</Link>}
            />
            <div className="products-grid mt-10 md:mt-14">
              {featured.bestsellers.map(product => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ───────────── 03 At the bench ───────────── */}
      <section className="bg-[#14100C] text-[#F1E6D4] py-16 md:py-28">
        <div className="max-w-[1320px] mx-auto px-4 md:px-8 grid md:grid-cols-12 gap-12 md:gap-8">
          <div className="md:col-span-5">
            <p className="meta !text-[#A8823E] flex items-center gap-3"><span className="num">03</span><span className="w-8 border-t border-[#3B3128]" />Made yours</p>
            <h2 className="display-lg mt-6">
              Nothing leaves <span className="italic">the same</span> way it arrived.
            </h2>
            <figure className="mt-10">
              <img src={BRAND.packagingBlack} alt="An EMAY gift bag, ring box and gift box in black with gold foil" className="w-full max-w-md aspect-[25/26] object-cover" loading="lazy" />
              <figcaption className="meta !text-[#F1E6D4]/45 mt-3 flex justify-between max-w-md"><span>Plate II — The gift set</span><span>Bag, box &amp; note</span></figcaption>
            </figure>
            <Link to="/products?category=rings" className="text-link mt-8 text-[#F1E6D4]/80 hover:text-[#F1E6D4]">Start with a ring</Link>
          </div>
          <ol className="md:col-span-6 md:col-start-7 border-t border-dashed border-[#3B3128]">
            {[
              ["Sizing", "Every ring is offered in sizes 5 through 9. Pick yours on the product page; there’s no charge.", "Included"],
              ["Engraving", `Pendants, bracelets and rings take up to ${pricing.engraving_max_length ?? 20} characters — initials, a date, a word that matters.`, `+${formatPrice(pricing.engraving_fee)}`],
              ["Gift wrap", "Boxed, ribboned and sent with a note in your words. The receipt stays with you.", `+${formatPrice(pricing.gift_wrap_fee)}`],
            ].map(([t, d, price], i) => (
              <li key={t} className="grid grid-cols-[2.5rem_1fr_auto] gap-x-4 py-6 md:py-7 border-b border-dashed border-[#3B3128]">
                <span className="font-display italic text-[#A8823E] text-lg">{["i.", "ii.", "iii."][i]}</span>
                <div>
                  <h3 className="font-display font-light text-[26px] md:text-[30px] leading-none">{t}</h3>
                  <p className="mt-3 text-[14px] leading-relaxed text-[#F1E6D4]/60 max-w-sm">{d}</p>
                </div>
                <span className="num text-[12px] text-[#F1E6D4]/70 pt-1">{price}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ───────────── 04 New arrivals: horizontal ledger ───────────── */}
      {featured.new_arrivals.length > 0 && (
        <section className="py-16 md:py-24" data-testid="new-arrivals-section">
          <div className="max-w-[1320px] mx-auto px-4 md:px-8">
            <SectionHead
              number="04"
              label="Just in"
              title={<>New to <span className="italic">the case</span></>}
              action={<Link to="/products?sort=newest" className="text-link">View all</Link>}
            />
          </div>
          <div className="mt-10 md:mt-14 overflow-x-auto scroll-horizontal !gap-0 border-y border-[#D6CDBE] md:pl-[max(2rem,calc((100vw-1320px)/2+2rem))] pl-4">
            {featured.new_arrivals.map(product => (
              <div key={product.id} className="w-[64vw] sm:w-[300px] border-r border-[#D6CDBE] first:border-l p-3 md:p-4">
                <ProductCard product={product} />
              </div>
            ))}
            <div className="w-4 md:w-8 flex-shrink-0" />
          </div>
        </section>
      )}

      {/* ───────────── For you (AI) ───────────── */}
      {recommendations.length > 0 && (
        <section className="pb-16 md:pb-24" data-testid="recommendations-section">
          <div className="max-w-[1320px] mx-auto px-4 md:px-8">
            <SectionHead number="05" label="Picked for you" title={<>Chosen from <span className="italic">what you’ve liked</span></>} />
            <div className="products-grid mt-10 md:mt-14">
              {recommendations.map(product => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          </div>
        </section>
      )}

      <RecentlyViewed className="pb-16 md:pb-24" />

      {/* ───────────── Assistant ───────────── */}
      <section className="border-t border-[#15120F]">
        <div className="max-w-[1320px] mx-auto px-4 md:px-8 py-14 md:py-20 grid md:grid-cols-12 gap-8 items-end">
          <h2 className="md:col-span-8 font-display font-light text-[34px] md:text-[56px] leading-[1.02] tracking-[-0.03em]">
            Buying for someone else? <span className="italic text-[#8A8379]">Describe them, and we’ll suggest a piece.</span>
          </h2>
          <div className="md:col-span-4 md:text-right">
            <button
              onClick={() => document.querySelector('[data-testid="open-chat-btn"]')?.click()}
              className="btn-primary"
            >
              Ask the assistant <ArrowRight size={14} />
            </button>
          </div>
        </div>
      </section>
    </main>
  );
};

const SectionHead = ({ number, label, title, action }) => (
  <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-5">
    <div>
      <p className="eyebrow flex items-center gap-3"><span className="num text-[#15120F]">{number}</span><span className="w-8 border-t border-[#15120F]" />{label}</p>
      <h2 className="mt-4 font-display font-light text-[36px] md:text-[60px] leading-[0.98] tracking-[-0.03em] max-w-3xl">{title}</h2>
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

const ProductsPage = () => {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [total, setTotal] = useState(0);
  const [searchParams, setSearchParams] = useSearchParams();
  const [showFilters, setShowFilters] = useState(false);
  const [priceBounds, setPriceBounds] = useState(null);
  const [priceDraft, setPriceDraft] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  const category = searchParams.get("category") || "";
  const search = searchParams.get("search") || "";
  const sort = searchParams.get("sort") || "newest";
  const metal = searchParams.get("metal") || "";
  const minPrice = searchParams.get("min_price") || "";
  const maxPrice = searchParams.get("max_price") || "";

  useEffect(() => {
    axios.get(`${API}/products/price-range`).then((res) => setPriceBounds(res.data)).catch(() => {});
  }, []);

  // Keep the slider in sync with the URL (back button, clearing filters).
  useEffect(() => {
    if (!priceBounds) return;
    setPriceDraft([minPrice ? Number(minPrice) : priceBounds.min, maxPrice ? Number(maxPrice) : priceBounds.max]);
  }, [priceBounds, minPrice, maxPrice]);

  useEffect(() => {
    let active = true; // ignore responses from filters the shopper has already changed
    const fetchProducts = async () => {
      setLoading(true);
      setLoadError("");
      try {
        const params = new URLSearchParams();
        if (category) params.append("category", category);
        if (search) params.append("search", search);
        if (sort) params.append("sort", sort);
        if (metal) params.append("metal", metal);
        if (minPrice) params.append("min_price", minPrice);
        if (maxPrice) params.append("max_price", maxPrice);
        params.append("limit", "100");

        const res = await axios.get(`${API}/products?${params.toString()}`);
        if (!active) return;
        setProducts(res.data.products);
        setTotal(res.data.total);
      } catch (e) {
        if (!active) return;
        setProducts([]);
        setTotal(0);
        setLoadError(errorMessage(e, "We couldn't load products."));
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchProducts();
    return () => { active = false; };
  }, [category, search, sort, metal, minPrice, maxPrice, reloadKey]);

  const updateFilter = (key, value) => {
    const params = new URLSearchParams(searchParams);
    if (value) {
      params.set(key, value);
    } else {
      params.delete(key);
    }
    setSearchParams(params);
  };

  const commitPrice = ([lo, hi]) => {
    const params = new URLSearchParams(searchParams);
    if (priceBounds && lo > priceBounds.min) params.set("min_price", String(lo)); else params.delete("min_price");
    if (priceBounds && hi < priceBounds.max) params.set("max_price", String(hi)); else params.delete("max_price");
    setSearchParams(params);
  };

  const clearPrice = () => {
    const params = new URLSearchParams(searchParams);
    params.delete("min_price");
    params.delete("max_price");
    setSearchParams(params);
  };

  const categoriesList = CATEGORIES.map(c => c.id);
  const metals = ["gold", "silver", "rose gold", "platinum"];
  const hasPrice = Boolean(minPrice || maxPrice);
  const priceLabel = `${formatPrice(minPrice || priceBounds?.min || 0)} – ${formatPrice(maxPrice || priceBounds?.max || 0)}`;

  const activeFilterCount = [category, metal, hasPrice].filter(Boolean).length;

  // Rendered as plain JSX (not a nested component) so the inputs aren't remounted on every render.
  const filterContent = (
    <div className="space-y-9">
      {/* Sort */}
      <div>
        <h4 className="eyebrow mb-3 pb-2 border-b border-[#15120F]">Sort By</h4>
        <select 
          value={sort} 
          onChange={(e) => updateFilter("sort", e.target.value)}
          className="w-full py-2.5 px-0 border-0 border-b border-[#D6CDBE] text-[14px] bg-transparent cursor-pointer"
          data-testid="sort-select"
        >
          <option value="newest">Newest</option>
          <option value="price_low">Price: Low to High</option>
          <option value="price_high">Price: High to Low</option>
          <option value="popular">Most Popular</option>
          <option value="rating">Top Rated</option>
        </select>
      </div>

      {/* Price */}
      {priceBounds && priceDraft && priceBounds.max > priceBounds.min && (
        <div data-testid="price-filter">
          <div className="flex items-center justify-between mb-3 pb-2 border-b border-[#15120F]">
            <h4 className="eyebrow">Price</h4>
            {hasPrice && (
              <button onClick={clearPrice} className="meta !text-[#8B3A25] hover:underline">Reset</button>
            )}
          </div>
          <Slider
            min={priceBounds.min}
            max={priceBounds.max}
            step={priceBounds.max - priceBounds.min > 2000 ? 100 : 1}
            minStepsBetweenThumbs={1}
            value={priceDraft}
            onValueChange={setPriceDraft}
            onValueCommit={commitPrice}
            className="price-slider py-2"
            aria-label="Price range"
          />
          <div className="flex justify-between num text-[12px] text-[#57514A] mt-2">
            <span>{formatPrice(priceDraft[0])}</span>
            <span>{formatPrice(priceDraft[1])}</span>
          </div>
        </div>
      )}

      {/* Category */}
      <div>
        <h4 className="eyebrow mb-3 pb-2 border-b border-[#15120F]">Category</h4>
        <div>
          <button 
            onClick={() => updateFilter("category", "")}
            className={`flex items-center gap-2 w-full text-left text-[14px] py-1.5 transition-colors ${!category ? "text-[#15120F]" : "text-[#8A8379] hover:text-[#15120F]"}`}
            aria-pressed={!category}
          >
            <span className={`w-3 border-t ${!category ? "border-[#15120F]" : "border-transparent"}`} />All categories
          </button>
          {categoriesList.map(cat => (
            <button 
              key={cat}
              onClick={() => updateFilter("category", cat)}
              className={`flex items-center gap-2 w-full text-left text-[14px] py-1.5 transition-colors ${category === cat ? "text-[#15120F]" : "text-[#8A8379] hover:text-[#15120F]"}`}
            aria-pressed={category === cat}
              data-testid={`filter-category-${cat}`}
            >
              <span className={`w-3 border-t ${category === cat ? "border-[#15120F]" : "border-transparent"}`} />{categoryName(cat)}
            </button>
          ))}
        </div>
      </div>

      {/* Metal */}
      <div>
        <h4 className="eyebrow mb-3 pb-2 border-b border-[#15120F]">Metal</h4>
        <div>
          <button 
            onClick={() => updateFilter("metal", "")}
            className={`flex items-center gap-2 w-full text-left text-[14px] py-1.5 transition-colors ${!metal ? "text-[#15120F]" : "text-[#8A8379] hover:text-[#15120F]"}`}
            aria-pressed={!metal}
          >
            <span className={`w-3 border-t ${!metal ? "border-[#15120F]" : "border-transparent"}`} />All metals
          </button>
          {metals.map(m => (
            <button 
              key={m}
              onClick={() => updateFilter("metal", m)}
              className={`flex items-center gap-2 w-full text-left text-[14px] capitalize py-1.5 transition-colors ${metal === m ? "text-[#15120F]" : "text-[#8A8379] hover:text-[#15120F]"}`}
            aria-pressed={metal === m}
              data-testid={`filter-metal-${m}`}
            >
              <span className={`w-3 border-t ${metal === m ? "border-[#15120F]" : "border-transparent"}`} />{m}
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <main className="min-h-screen" data-testid="products-page">
      <div className="max-w-[1320px] mx-auto px-4 md:px-8 py-4 sm:py-8">
        {/* Header */}
        <div className="flex items-end justify-between gap-4 pt-4 md:pt-10 pb-5 md:pb-8 mb-6 md:mb-10 border-b border-[#15120F]">
          <div>
            <p className="eyebrow mb-3">{search ? "Search" : "The collection"}</p>
            <h1 className="font-display font-light text-[40px] sm:text-[56px] md:text-[80px] leading-[0.92] tracking-[-0.035em]">
              {category ? categoryName(category) : search ? <span className="italic">“{search}”</span> : <>Everything</>}
            </h1>
          </div>
          <p className="hidden md:block num text-[12px] text-[#57514A] pb-2">{loading ? "—" : `${String(total).padStart(2, "0")} ${total === 1 ? "piece" : "pieces"}`}</p>
          <button
            onClick={() => setShowFilters(true)}
            className="md:hidden flex items-center gap-2 font-mono text-[11px] tracking-[0.1em] uppercase px-3 border border-[#15120F] min-h-[40px] shrink-0"
            data-testid="toggle-filters-btn"
          >
            <SlidersHorizontal size={16} />
            Filters
            {activeFilterCount > 0 && (
              <span className="num">({activeFilterCount})</span>
            )}
          </button>
        </div>

        {/* Mobile: active filter chips */}
        {(category || metal || hasPrice) && (
          <div className="md:hidden flex flex-wrap gap-2 mb-4">
            {category && (
              <button onClick={() => updateFilter("category", "")} className="filter-chip active text-xs gap-1.5">
                {categoryName(category)} <X size={12} />
              </button>
            )}
            {metal && (
              <button onClick={() => updateFilter("metal", "")} className="filter-chip active text-xs gap-1.5 capitalize">
                {metal} <X size={12} />
              </button>
            )}
            {hasPrice && (
              <button onClick={clearPrice} className="filter-chip active text-xs gap-1.5">
                {priceLabel} <X size={12} />
              </button>
            )}
          </div>
        )}

        <div className="flex gap-10">
          {/* Desktop Filters Sidebar */}
          <aside className="filter-sidebar w-52 shrink-0 hidden md:block" data-testid="filters-sidebar">
            {filterContent}
          </aside>

          {/* Products Grid */}
          <div className="flex-1">
            {loading ? (
              <ProductGridSkeleton count={8} />
            ) : loadError ? (
              <div className="empty-state">
                <h3 className="text-lg mb-2">Something went wrong</h3>
                <p className="text-[#6F685F] text-sm mb-4">{loadError}</p>
                <button onClick={() => setReloadKey(k => k + 1)} className="btn-secondary text-sm">Try Again</button>
              </div>
            ) : products.length === 0 ? (
              <div className="empty-state">
                <MagnifyingGlass size={48} weight="light" className="text-[#B5AEA3] mb-4" />
                <h3 className="text-lg mb-2">No products found</h3>
                <p className="text-[#6F685F] text-sm mb-4">Try adjusting your filters or search terms</p>
                <button onClick={() => setSearchParams({})} className="btn-secondary text-sm">
                  Clear Filters
                </button>
              </div>
            ) : (
              <div className="products-grid" data-testid="products-grid">
                {products.map(product => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Filter Drawer */}
      <AnimatePresence>
        {showFilters && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="filter-drawer-overlay md:hidden"
              onClick={() => setShowFilters(false)}
            />
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 30, stiffness: 300 }}
              className="filter-drawer open md:hidden"
            >
              <div className="p-5 border-b flex items-center justify-between sticky top-0 bg-[#FBF9F5] z-10">
                <h3 className="font-display font-light text-[26px]">Refine</h3>
                <button 
                  onClick={() => setShowFilters(false)} 
                  className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center"
                  aria-label="Close filters"
                >
                  <X size={22} weight="light" />
                </button>
              </div>
              <div className="p-5">
                {filterContent}
              </div>
              <div className="p-5 border-t sticky bottom-0 bg-[#FBF9F5]">
                <button 
                  onClick={() => setShowFilters(false)}
                  className="btn-primary w-full"
                >
                  Show {total} Results
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </main>
  );
};

const ProductDetailPage = () => {
  const { id } = useParams();
  const [product, setProduct] = useState(null);
  const [related, setRelated] = useState([]);
  const [loading, setLoading] = useState(true);
  const [quantity, setQuantity] = useState(1);
  const [size, setSize] = useState("");
  const [sizeError, setSizeError] = useState(false);
  const [engrave, setEngrave] = useState(false);
  const [engraving, setEngraving] = useState("");
  const { addToCart, addToWishlist, removeFromWishlist, isInWishlist, isComparing, toggleCompare, config } = useApp();
  const [showStickyBar, setShowStickyBar] = useState(false);
  const addToCartRef = useRef(null);
  const pricing = config.pricing;
  const engravingMax = pricing?.engraving_max_length ?? 20;

  useEffect(() => {
    let active = true;
    const fetchProduct = async () => {
      setLoading(true);
      // Fresh choices for each product (these used to carry over to related products).
      setQuantity(1);
      setSize("");
      setSizeError(false);
      setEngrave(false);
      setEngraving("");
      try {
        const res = await axios.get(`${API}/products/${id}`);
        if (!active) return;
        setProduct(res.data.product);
        setRelated(res.data.related);
        addRecentlyViewed(res.data.product.id);
      } catch (e) {
        if (active) setProduct(null);
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchProduct();
    window.scrollTo(0, 0);
    return () => { active = false; };
  }, [id]);

  // Show sticky bar when main Add to Cart button scrolls out of view
  useEffect(() => {
    if (!addToCartRef.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => setShowStickyBar(!entry.isIntersecting),
      { threshold: 0 }
    );
    observer.observe(addToCartRef.current);
    return () => observer.disconnect();
  }, [product]);

  if (loading) {
    return (
      <main className="min-h-screen" data-testid="product-detail-page">
        <div className="max-w-[1320px] mx-auto px-4 md:px-8 py-4 sm:py-8">
          <div className="grid md:grid-cols-2 gap-6 lg:gap-16">
            <div className="skeleton aspect-square w-full" />
            <div className="space-y-4 py-4">
              <div className="skeleton h-6 w-1/3" />
              <div className="skeleton h-10 w-3/4" />
              <div className="skeleton h-6 w-1/2" />
              <div className="skeleton h-20 w-full" />
              <div className="skeleton h-14 w-full" />
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (!product) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="text-center">
          <h2 className="font-display font-light text-[40px] mb-4">Product not found</h2>
          <Link to="/products" className="btn-secondary">Back to Products</Link>
        </div>
      </div>
    );
  }

  const inWishlist = isInWishlist(product.id);
  const comparing = isComparing(product.id);
  const sizes = product.sizes || [];
  const maxQty = Math.max(1, Math.min(pricing?.max_quantity_per_line ?? 10, product.stock || 1));
  const engravingText = engrave ? engraving.trim() : "";

  const handleAddToCart = async () => {
    if (sizes.length > 0 && !size) {
      setSizeError(true);
      addToCartRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast.error("Please choose a size");
      return;
    }
    if (engrave && !engravingText) {
      toast.error("Enter the engraving text, or untick engraving");
      return;
    }
    await addToCart(product.id, quantity, { size: size || null, engraving: engravingText || null });
  };

  return (
    <main className="min-h-screen" data-testid="product-detail-page">
      <div className="max-w-[1320px] mx-auto px-4 md:px-8 py-4 sm:py-8">
        {/* Breadcrumb - simplified on mobile */}
        <nav className="mb-5 md:mb-8 meta flex items-center gap-2 overflow-x-auto whitespace-nowrap" aria-label="Breadcrumb">
          <Link to="/" className="hover:text-[#15120F] flex-shrink-0">Home</Link>
          <span>/</span>
          <Link to={`/products?category=${product.category}`} className="hover:text-[#15120F] flex-shrink-0">{categoryName(product.category)}</Link>
          <span className="hidden sm:inline">/</span>
          <span className="text-[#15120F] truncate hidden sm:inline">{product.name}</span>
        </nav>

        <div className="grid md:grid-cols-12 gap-8 lg:gap-14">
          {/* Images */}
          <figure className="product-gallery md:col-span-7">
            <div className="product-main-image">
              <img src={product.images[0].replace(/([?&]w=)\d+/, (_, k) => k + "1400")} alt={product.name} />
            </div>
            <figcaption className="meta flex justify-between pt-1">
              <span>Fig. 01 — {product.name}</span>
              <span className="capitalize">{product.metal}</span>
            </figcaption>
          </figure>

          {/* Details */}
          <div className="md:col-span-5 md:sticky md:top-[128px] self-start">
            <div className="flex gap-2 mb-4">
              <span className="eyebrow">{categoryName(product.category)}</span>
              {product.is_bestseller && <span className="badge-bestseller text-[9px] tracking-[0.1em] uppercase px-1.5 py-0.5">Most kept</span>}
              {product.is_new && <span className="badge-new text-[9px] tracking-[0.1em] uppercase px-1.5 py-0.5">New</span>}
            </div>

            <h1 className="font-display font-light text-[38px] sm:text-[48px] lg:text-[58px] leading-[0.95] tracking-[-0.035em] mb-5">
              {product.name}
            </h1>

            <div className="flex items-baseline gap-3 mb-5 num">
              <span className={`text-[20px] ${product.original_price > product.price ? "text-[#8B3A25]" : ""}`}>{formatPrice(product.price)}</span>
              {product.original_price > product.price && (
                <>
                  <span className="line-through text-[#8A8379] text-[14px]">{formatPrice(product.original_price)}</span>
                  <span className="meta !text-[#8B3A25]">
                    −{Math.round((1 - product.price / product.original_price) * 100)}%
                  </span>
                </>
              )}
            </div>

            <a href="#reviews" className="flex items-center gap-2 mb-6 text-[13px] text-[#57514A] w-fit hover:text-[#15120F]">
              <div className="flex items-center gap-0.5 text-[#A8823E]">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star key={i} size={14} weight={i < Math.round(product.rating || 0) ? "fill" : "regular"} />
                ))}
              </div>
              {product.reviews_count > 0 ? (
                <>
                  <span className="ml-1">{product.rating}</span>
                  <span className="text-[#B5AEA3]">·</span>
                  <span className="underline-offset-2 hover:underline">{product.reviews_count} {product.reviews_count === 1 ? "review" : "reviews"}</span>
                </>
              ) : (
                <span className="ml-1 underline-offset-2 hover:underline">Be the first to review</span>
              )}
            </a>

            <p className="font-display text-[17px] sm:text-[19px] leading-[1.5] text-[#3F3A34] mb-7">{product.description}</p>

            <dl className="mb-7 border-t border-[#15120F] text-[14px]">
              {[
                ["Metal", <span className="capitalize">{product.metal}</span>],
                ["Colour", <span className="capitalize">{product.color}</span>],
                ["Availability", <span className={product.stock > 0 ? (product.stock <= 5 ? "text-[#8B3A25]" : "") : "text-[#8B3A25]"}>{product.stock > 0 ? (product.stock <= 5 ? `Only ${product.stock} left` : "In stock") : "Out of stock"}</span>],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between py-2.5 border-b border-[#D6CDBE]">
                  <dt className="meta pt-0.5">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>

            {/* Size */}
            {sizes.length > 0 && (
              <div className="mb-5" data-testid="size-picker">
                <div className="flex items-center justify-between mb-2">
                  <span className={`eyebrow ${sizeError ? "!text-[#8B3A25]" : ""}`}>
                    Size{size ? `: ${size}` : ""}
                  </span>
                  {sizeError && <span className="meta !text-[#8B3A25]">Please choose a size</span>}
                </div>
                <div className="flex flex-wrap border-l border-t border-[#D6CDBE]" role="radiogroup" aria-label="Size">
                  {sizes.map(sz => (
                    <button
                      key={sz}
                      role="radio"
                      aria-checked={size === sz}
                      onClick={() => { setSize(sz); setSizeError(false); }}
                      className={`w-12 h-12 border-r border-b border-[#D6CDBE] num text-[13px] transition-colors ${size === sz ? "bg-[#15120F] text-[#F1E6D4]" : "hover:bg-[#EAE4D9]"}`}
                      data-testid={`size-${sz}`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Engraving */}
            {product.engravable && (
              <div className="mb-6 py-4 border-y border-[#D6CDBE]" data-testid="engraving-option">
                <label className="flex items-center gap-3 cursor-pointer text-[14px]">
                  <input type="checkbox" checked={engrave} onChange={(e) => setEngrave(e.target.checked)} className="w-4 h-4 accent-[#15120F]" />
                  <span>Engrave it</span>
                  <span className="ml-auto num text-[12px] text-[#57514A]">+{formatPrice(pricing?.engraving_fee ?? DEFAULT_PRICING.engraving_fee)}</span>
                </label>
                {engrave && (
                  <div className="mt-3">
                    <input
                      type="text"
                      value={engraving}
                      maxLength={engravingMax}
                      onChange={(e) => setEngraving(e.target.value)}
                      placeholder="e.g. A & J · 12.06.26"
                      className="w-full px-0 py-2 border-0 border-b border-[#15120F] bg-transparent font-display italic text-[22px] placeholder:text-[#B5AEA3]"
                      aria-label="Engraving text"
                      data-testid="engraving-input"
                    />
                    <p className="num text-[11px] text-[#8A8379] mt-1.5 text-right">{engraving.length}/{engravingMax}</p>
                  </div>
                )}
              </div>
            )}

            {/* Quantity & Actions */}
            <div className="flex items-center gap-3 sm:gap-4 mb-4 sm:mb-6">
              <div className="quantity-selector">
                <button onClick={() => setQuantity(Math.max(1, quantity - 1))} aria-label="Decrease quantity">
                  <Minus size={14} />
                </button>
                <span>{quantity}</span>
                <button onClick={() => setQuantity(Math.min(maxQty, quantity + 1))} aria-label="Increase quantity" disabled={quantity >= maxQty}>
                  <Plus size={14} />
                </button>
              </div>
              <button 
                onClick={() => inWishlist ? removeFromWishlist(product.id) : addToWishlist(product.id)}
                className="border border-[#15120F] hover:bg-[#15120F] hover:text-[#F1E6D4] transition-colors min-w-[46px] min-h-[46px] flex items-center justify-center"
                data-testid="product-wishlist-btn"
                aria-label={inWishlist ? "Remove from wishlist" : "Add to wishlist"}
              >
                <Heart size={18} weight={inWishlist ? "fill" : "light"} className={inWishlist ? "text-[#8B3A25]" : ""} />
              </button>
              <button 
                onClick={() => toggleCompare(product.id)}
                className={`border transition-colors min-w-[46px] min-h-[46px] flex items-center justify-center ${comparing ? "border-[#15120F] bg-[#15120F] text-[#F1E6D4]" : "border-[#15120F] hover:bg-[#15120F] hover:text-[#F1E6D4]"}`}
                data-testid="product-compare-btn"
                aria-label={comparing ? "Remove from comparison" : "Add to comparison"}
                aria-pressed={comparing}
                title="Compare"
              >
                <Scales size={20} weight={comparing ? "fill" : "light"} />
              </button>
            </div>

            <div ref={addToCartRef}>
              <button 
                onClick={handleAddToCart}
                className="btn-primary w-full mb-4"
                disabled={product.stock === 0}
                data-testid="add-to-cart-btn"
              >
                {product.stock > 0 ? <>Add to bag <span className="opacity-50">—</span> <span className="num normal-case tracking-normal">{formatPrice(product.price * quantity + (engrave && engraving.trim() ? (pricing?.engraving_fee ?? DEFAULT_PRICING.engraving_fee) * quantity : 0))}</span></> : "Out of stock"}
              </button>
            </div>

            <ul className="mt-6 grid grid-cols-3 border-t border-[#D6CDBE] meta">
              <li className="pt-3 pr-2">Free shipping over {formatPrice(pricing?.free_shipping_threshold ?? DEFAULT_PRICING.free_shipping_threshold)}</li>
              <li className="pt-3 px-2 border-l border-[#D6CDBE]">30-day returns</li>
              <li className="pt-3 pl-2 border-l border-[#D6CDBE]">Gift wrap at checkout</li>
            </ul>
          </div>
        </div>

        <Reviews productId={product.id} onSummaryChange={(summary) => setProduct(p => ({ ...p, ...summary }))} />

        {/* Related Products */}
        {related.length > 0 && (
          <section className="mt-16 sm:mt-24">
            <div className="flex items-baseline justify-between border-t border-[#15120F] pt-4 mb-8">
              <h2 className="font-display font-light text-[30px] sm:text-[44px] tracking-[-0.03em]">Worn <span className="italic">alongside</span></h2>
              <Link to={`/products?category=${product.category}`} className="text-link">More {categoryName(product.category).toLowerCase()}</Link>
            </div>
            <div className="products-grid">
              {related.map(p => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </section>
        )}

        <RecentlyViewed excludeId={product.id} className="mt-16 sm:mt-24 -mx-4 md:-mx-8" />
      </div>

      {/* Mobile Sticky Add to Cart Bar */}
      <AnimatePresence>
        {showStickyBar && product.stock > 0 && (
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 25, stiffness: 300 }}
            className="sticky-add-to-cart"
          >
            <div className="flex-1 min-w-0">
              <p className="font-display text-[16px] leading-tight truncate">{product.name}</p>
              <p className="num text-[12px] text-[#57514A]">{formatPrice(product.price)}</p>
            </div>
            <button 
              onClick={handleAddToCart}
              className="btn-primary text-xs py-3 px-6 whitespace-nowrap"
            >
              {sizes.length > 0 && !size ? "Choose size" : "Add to bag"}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
};

const WishlistPage = () => {
  const { wishlist, removeFromWishlist, addToCart } = useApp();
  const navigate = useNavigate();

  return (
    <main className="min-h-screen" data-testid="wishlist-page">
      <div className="max-w-[1320px] mx-auto px-4 md:px-8 py-4 sm:py-8">
        <h1 className="font-display font-light text-[40px] sm:text-[56px] md:text-[72px] leading-[0.95] tracking-[-0.035em] mb-8 sm:mb-12 pb-5 border-b border-[#15120F]">
          My Wishlist ({wishlist.length})
        </h1>

        {wishlist.length === 0 ? (
          <div className="empty-state">
            <Heart size={48} weight="light" className="text-[#B5AEA3] mb-4" />
            <h3 className="text-lg mb-2">Your wishlist is empty</h3>
            <p className="text-[#6F685F] text-sm mb-6">Save items you love for later</p>
            <Link to="/products" className="btn-secondary">
              Explore Products
            </Link>
          </div>
        ) : (
          <div className="products-grid">
            {wishlist.map(product => {
              const needsSize = (product.sizes || []).length > 0;
              return (
                <div key={product.id} className="product-card bg-[#FBF9F5] border border-[#D6CDBE]">
                  <Link to={`/product/${product.id}`} className="block relative overflow-hidden aspect-square">
                    <img src={product.images[0]} alt={product.name} className="product-image w-full h-full object-cover" loading="lazy" />
                  </Link>
                  <div className="p-3 sm:p-4">
                    <Link to={`/product/${product.id}`}>
                      <h3 className="text-xs sm:text-sm font-medium mb-0.5 sm:mb-1 line-clamp-1">{product.name}</h3>
                    </Link>
                    <p className="text-[11px] sm:text-xs text-[#6F685F] capitalize mb-1.5">{product.metal}</p>
                    <p className="num text-[13px] mb-3">{formatPrice(product.price)}</p>
                    <div className="flex gap-2">
                      <button 
                        onClick={() => needsSize ? navigate(`/product/${product.id}`) : addToCart(product.id)}
                        disabled={product.stock === 0}
                        className="flex-1 btn-primary text-[11px] sm:text-xs py-2.5 sm:py-3"
                        data-testid={`wishlist-add-to-cart-${product.id}`}
                      >
                        {product.stock === 0 ? "Sold Out" : needsSize ? "Choose Size" : "Add to Cart"}
                      </button>
                      <button 
                        onClick={() => removeFromWishlist(product.id)}
                        className="p-2.5 sm:p-3 border border-[#D6CDBE] hover:border-[#8B3A25] hover:text-[#8B3A25] min-w-[44px] min-h-[44px] flex items-center justify-center"
                        data-testid={`wishlist-remove-${product.id}`}
                        aria-label="Remove from wishlist"
                      >
                        <Trash size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
};

const CheckoutPage = () => {
  const { cart, authHeaders, config } = useApp();
  const [loading, setLoading] = useState(false);
  const [giftWrap, setGiftWrap] = useState(false);
  const [giftMessage, setGiftMessage] = useState("");
  const navigate = useNavigate();

  const pricing = cart.pricing || config.pricing || DEFAULT_PRICING;
  const merchandise = cart.subtotal ?? cart.total;
  const engravingTotal = cart.engraving_total || 0;
  const shipping = merchandise === 0 || merchandise >= pricing.free_shipping_threshold ? 0 : pricing.shipping_fee;
  const giftWrapFee = giftWrap ? pricing.gift_wrap_fee : 0;
  const total = merchandise + engravingTotal + shipping + giftWrapFee;
  const isDemo = config.payments !== "stripe";

  const handleCheckout = async () => {
    if (cart.items.length === 0) {
      toast.error("Your cart is empty");
      return;
    }

    setLoading(true);
    try {
      const res = await axios.post(
        `${API}/checkout/create-session`,
        { origin_url: window.location.origin, gift_wrap: giftWrap, gift_message: giftWrap ? giftMessage.trim() || null : null },
        { headers: authHeaders() }
      );
      if (res.data.url) {
        window.location.href = res.data.url;
        return; // keep the spinner while the browser leaves
      }
    } catch (e) {
      toast.error(errorMessage(e, "Failed to start checkout"));
    }
    setLoading(false);
  };

  return (
    <main className="min-h-screen" data-testid="checkout-page">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-8">
        <div className="flex items-center gap-3 mb-6 sm:mb-8">
          <button onClick={() => navigate(-1)} className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-black/5" aria-label="Go back">
            <ArrowLeft size={20} />
          </button>
          <h1 className="font-display font-light text-[40px] sm:text-[56px] md:text-[72px] leading-[0.95] tracking-[-0.035em]">
            Checkout
          </h1>
        </div>

        {cart.items.length === 0 ? (
          <div className="empty-state">
            <ShoppingBag size={48} weight="light" className="text-[#B5AEA3] mb-4" />
            <h3 className="text-lg mb-2">Your cart is empty</h3>
            <Link to="/products" className="btn-secondary mt-4">Continue Shopping</Link>
          </div>
        ) : (
          <>
            {/* Order Summary */}
            <div className="bg-[#EAE4D9] p-4 sm:p-6 mb-6">
              <h2 className="eyebrow !text-[#15120F] pb-3 border-b border-[#15120F] mb-4">Order Summary</h2>
              <div className="space-y-3 sm:space-y-4">
                {cart.items.map(item => (
                  <div key={item.line_id} className="flex gap-3 sm:gap-4">
                    <img src={item.product?.images?.[0]} alt={item.product?.name} className="w-14 h-14 sm:w-16 sm:h-16 object-cover" />
                    <div className="flex-1 min-w-0">
                      <h4 className="text-sm font-medium truncate">{item.product?.name}</h4>
                      <p className="text-xs text-[#6F685F]">
                        Qty: {item.quantity}{item.size ? ` · Size ${item.size}` : ""}
                      </p>
                      {item.engraving && <p className="text-xs text-[#6F685F] truncate">Engraving: “{item.engraving}”</p>}
                    </div>
                    <p className="font-medium text-sm sm:text-base flex-shrink-0">{formatPrice(item.product?.price * item.quantity)}</p>
                  </div>
                ))}
              </div>
              <div className="border-t border-[#D6CDBE] mt-4 pt-4">
                <div className="flex justify-between text-sm mb-2">
                  <span className="text-[#6F685F]">Subtotal</span>
                  <span>{formatPrice(merchandise)}</span>
                </div>
                {engravingTotal > 0 && (
                  <div className="flex justify-between text-sm mb-2">
                    <span className="text-[#6F685F]">Engraving</span>
                    <span>{formatPrice(engravingTotal)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm mb-2">
                  <span className="text-[#6F685F]">Shipping</span>
                  <span className={shipping === 0 ? "text-[#2F4A3A]" : ""}>{shipping === 0 ? "Free" : formatPrice(shipping)}</span>
                </div>
                {giftWrap && (
                  <div className="flex justify-between text-sm mb-2">
                    <span className="text-[#6F685F]">Gift wrap</span>
                    <span>{formatPrice(giftWrapFee)}</span>
                  </div>
                )}
                <div className="flex justify-between font-medium text-lg mt-4 pt-2 border-t border-[#D6CDBE]">
                  <span>Total</span>
                  <span data-testid="checkout-total">{formatPrice(total)}</span>
                </div>
              </div>
            </div>

            {/* Gift wrap */}
            <div className="border border-[#D6CDBE] p-4 sm:p-5 mb-6 sm:mb-8" data-testid="gift-wrap-option">
              <label className="flex items-center gap-3 cursor-pointer">
                <input type="checkbox" checked={giftWrap} onChange={(e) => setGiftWrap(e.target.checked)} className="w-4 h-4 accent-[#8B3A25]" data-testid="gift-wrap-checkbox" />
                <img src={BRAND.packagingBlack} alt="" className="w-12 h-12 object-cover shrink-0" />
                <span className="text-sm">Gift wrap this order<span className="block text-[12px] text-[#6F685F]">Black EMAY box and bag, with your note inside</span></span>
                <span className="ml-auto text-sm text-[#6F685F]">+{formatPrice(pricing.gift_wrap_fee)}</span>
              </label>
              {giftWrap && (
                <div className="mt-3">
                  <textarea
                    value={giftMessage}
                    onChange={(e) => setGiftMessage(e.target.value)}
                    maxLength={200}
                    rows={3}
                    placeholder="Add a gift message (optional)"
                    className="w-full px-3 py-2.5 border border-[#D6CDBE] text-sm resize-none"
                    aria-label="Gift message"
                  />
                  <p className="text-xs text-[#8A8379] text-right">{giftMessage.length}/200</p>
                </div>
              )}
            </div>

            <button 
              onClick={handleCheckout}
              className="btn-primary w-full"
              disabled={loading}
              data-testid="proceed-to-payment-btn"
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <SpinnerGap size={18} className="animate-spin" />
                  Processing...
                </span>
              ) : (
                isDemo ? `Place Order · ${formatPrice(total)}` : `Pay ${formatPrice(total)}`
              )}
            </button>

            <div className="flex items-center justify-center gap-2 mt-4 text-sm text-[#6F685F] text-center">
              <ShieldCheck size={16} className="flex-shrink-0" />
              <span>{isDemo ? "Demo store: no payment is taken." : "Secure checkout powered by Stripe"}</span>
            </div>
          </>
        )}
      </div>
    </main>
  );
};

const CheckoutSuccessPage = () => {
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState("loading");
  const [orderId, setOrderId] = useState(null);
  const { authHeaders, fetchCart } = useApp();
  const sessionId = searchParams.get("session_id");

  useEffect(() => {
    let cancelled = false;
    let timer;
    let attempts = 0;

    const checkStatus = async () => {
      if (!sessionId) {
        setStatus("error");
        return;
      }
      try {
        const res = await axios.get(`${API}/checkout/status/${sessionId}`, { headers: authHeaders() });
        if (cancelled) return;
        if (res.data.payment_status === "paid") {
          setOrderId(res.data.order_id);
          setStatus("success");
          fetchCart();
        } else if (res.data.status === "expired") {
          setStatus("error");
        } else if (++attempts > 30) {
          setStatus("pending");
        } else {
          timer = setTimeout(checkStatus, 2000);
        }
      } catch (e) {
        if (cancelled) return;
        // The server may be waking up; keep trying for a bit before giving up.
        if (e.response?.status !== 404 && ++attempts <= 30) timer = setTimeout(checkStatus, 3000);
        else setStatus("error");
      }
    };

    checkStatus();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [sessionId, authHeaders, fetchCart]);

  return (
    <main className="checkout-success" data-testid="checkout-success-page">
      {status === "loading" && (
        <div>
          <div className="spinner mx-auto mb-4" />
          <h2 className="font-display font-light text-[26px]">Confirming your order...</h2>
        </div>
      )}

      {status === "success" && (
        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="px-4">
          <img src={BRAND.packagingWhite} alt="An EMAY gift bag and ring box" className="w-48 sm:w-60 aspect-square object-cover mx-auto mb-8" />
          <p className="eyebrow mb-3 flex items-center justify-center gap-2"><Check size={12} /> Order confirmed</p>
          <h1 className="font-display font-light text-[44px] sm:text-[64px] leading-[0.95] tracking-[-0.035em] mb-4">Thank you</h1>
          <p className="text-[#57514A] mb-8 text-sm sm:text-base max-w-sm mx-auto">Your order has been confirmed. A confirmation email is on its way.</p>
          <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 justify-center">
            <Link to={orderId ? `/orders/${orderId}` : "/orders"} className="btn-primary text-center">Track Order</Link>
            <Link to="/products" className="btn-secondary text-center">Continue Shopping</Link>
          </div>
        </motion.div>
      )}

      {status === "pending" && (
        <div className="px-4">
          <h1 className="font-display font-light text-[44px] sm:text-[64px] leading-[0.95] tracking-[-0.035em] mb-4">Still processing</h1>
          <p className="text-[#57514A] mb-8 text-sm sm:text-base">Your payment hasn't been confirmed yet. Check your orders in a few minutes.</p>
          <Link to="/orders" className="btn-primary">View Orders</Link>
        </div>
      )}

      {status === "error" && (
        <div className="px-4">
          <div className="w-16 h-16 sm:w-20 sm:h-20 bg-[#8B3A25]/10 rounded-full flex items-center justify-center mx-auto mb-6">
            <X size={32} weight="bold" className="text-[#8B3A25]" />
          </div>
          <h1 className="font-display font-light text-[44px] sm:text-[64px] leading-[0.95] tracking-[-0.035em] mb-4">Payment Failed</h1>
          <p className="text-[#57514A] mb-8 text-sm sm:text-base">Something went wrong with your payment. Please try again.</p>
          <Link to="/checkout" className="btn-primary">Back to Checkout</Link>
        </div>
      )}
    </main>
  );
};

const ProfilePage = () => {
  const { user, isAdmin, logout } = useApp();

  return (
    <main className="min-h-screen" data-testid="profile-page">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-8">
        <h1 className="font-display font-light text-[40px] sm:text-[56px] md:text-[72px] leading-[0.95] tracking-[-0.035em] mb-8 sm:mb-12 pb-5 border-b border-[#15120F]">
          My Account
        </h1>

        <div className="bg-[#EAE4D9] p-4 sm:p-6 mb-6 sm:mb-8">
          <div className="flex items-center gap-3 sm:gap-4">
            <div className="w-12 h-12 sm:w-16 sm:h-16 bg-[#8B3A25] rounded-full flex items-center justify-center flex-shrink-0">
              <User size={20} weight="light" className="text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-medium truncate">{user.name}</h2>
              <p className="text-xs sm:text-sm text-[#6F685F] truncate">{user.email}</p>
            </div>
          </div>
        </div>

        <div className="space-y-2 sm:space-y-3">
          {isAdmin && (
            <Link to="/admin" className="block p-4 bg-[#15120F] text-white hover:bg-black transition-colors" data-testid="profile-admin-link">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Gauge size={20} weight="light" />
                  <span className="text-sm sm:text-base">Admin Dashboard</span>
                </div>
                <CaretRight size={18} />
              </div>
            </Link>
          )}
          {[
            { to: "/orders", icon: Package, label: "My Orders" },
            { to: "/wishlist", icon: Heart, label: "Wishlist" },
            { to: "/compare", icon: Scales, label: "Compare" },
          ].map(({ to, icon: Icon, label }) => (
            <Link key={to} to={to} className="block p-4 bg-[#FBF9F5] border border-[#D6CDBE] hover:border-[#8B3A25] transition-colors">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Icon size={20} weight="light" className="text-[#8A8379]" />
                  <span className="text-sm sm:text-base">{label}</span>
                </div>
                <CaretRight size={18} className="text-[#8A8379]" />
              </div>
            </Link>
          ))}
          <button 
            onClick={logout}
            className="w-full p-4 bg-[#FBF9F5] border border-[#D6CDBE] hover:border-[#8B3A25] hover:text-[#8B3A25] transition-colors text-left"
            data-testid="logout-btn"
          >
            <span className="text-sm sm:text-base">Sign Out</span>
          </button>
        </div>
      </div>
    </main>
  );
};

const OrdersPage = () => {
  const { authHeaders } = useApp();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    const fetchOrders = async () => {
      try {
        const res = await axios.get(`${API}/orders`, { headers: authHeaders() });
        setOrders(res.data.orders);
      } catch (e) {
        setLoadError(errorMessage(e, "We couldn't load your orders."));
      } finally {
        setLoading(false);
      }
    };
    fetchOrders();
  }, [authHeaders]);

  return (
    <main className="min-h-screen" data-testid="orders-page">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-8">
        <div className="flex items-center gap-3 mb-6 sm:mb-8">
          <button onClick={() => navigate("/profile")} className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-black/5" aria-label="Back to profile">
            <ArrowLeft size={20} />
          </button>
          <h1 className="font-display font-light text-[40px] sm:text-[56px] md:text-[72px] leading-[0.95] tracking-[-0.035em]">
            My Orders
          </h1>
        </div>

        {loading ? (
          <div className="space-y-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="bg-[#FBF9F5] border border-[#D6CDBE] p-4 sm:p-6 space-y-3">
                <div className="flex justify-between">
                  <div className="skeleton h-4 w-32" />
                  <div className="skeleton h-6 w-20" />
                </div>
                <div className="flex gap-3">
                  <div className="skeleton w-12 h-12" />
                  <div className="space-y-2 flex-1">
                    <div className="skeleton h-4 w-2/3" />
                    <div className="skeleton h-3 w-1/4" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : loadError ? (
          <div className="empty-state">
            <p className="text-[#6F685F] text-sm">{loadError}</p>
          </div>
        ) : orders.length === 0 ? (
          <div className="empty-state">
            <Package size={48} weight="light" className="text-[#B5AEA3] mb-4" />
            <h3 className="text-lg mb-2">No orders yet</h3>
            <p className="text-[#6F685F] text-sm mb-6">Start shopping to see your orders here</p>
            <Link to="/products" className="btn-secondary">
              Shop Now
            </Link>
          </div>
        ) : (
          <div className="space-y-4 sm:space-y-6">
            {orders.map(order => (
              <Link to={`/orders/${order.id}`} key={order.id} className="block bg-[#FBF9F5] border border-[#D6CDBE] hover:border-[#8B3A25] transition-colors p-4 sm:p-6" data-testid={`order-${order.id}`}>
                <div className="flex items-center justify-between mb-3 sm:mb-4">
                  <div>
                    <p className="text-[11px] sm:text-xs text-[#6F685F]">Order #{order.id.slice(0, 8)}</p>
                    <p className="text-xs sm:text-sm">{new Date(order.created_at).toLocaleDateString()}</p>
                  </div>
                  <OrderStatusBadge status={order.status} />
                </div>
                <div className="space-y-2.5 sm:space-y-3">
                  {order.items.map((item, i) => (
                    <div key={item.line_id || `${item.product_id}-${i}`} className="flex gap-3 sm:gap-4">
                      {item.image ? (
                        <img src={item.image} alt={item.name} className="w-12 h-12 object-cover" />
                      ) : (
                        <div className="w-12 h-12 bg-[#EAE4D9]" />
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-xs sm:text-sm truncate">{item.name}</p>
                        <p className="text-[11px] sm:text-xs text-[#6F685F]">Qty: {item.quantity}{item.size ? ` · Size ${item.size}` : ""}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="border-t border-[#D6CDBE] mt-3 sm:mt-4 pt-3 sm:pt-4 flex justify-between items-center">
                  <span className="text-[#6F685F] text-sm flex items-center gap-1">Track order <CaretRight size={12} /></span>
                  <span className="font-medium">{formatPrice(order.total)}</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </main>
  );
};

const HelpPage = () => {
  const { hash } = useLocation();
  const { config } = useApp();
  const threshold = config.pricing?.free_shipping_threshold ?? DEFAULT_PRICING.free_shipping_threshold;

  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth" });
    else window.scrollTo(0, 0);
  }, [hash]);

  const faqs = [
    ["What are your pieces made of?", "Our jewelry is crafted in 925 sterling silver, 18K gold plating, rose gold and platinum. Each product page lists its metal."],
    ["How do I find my ring size?", "Wrap a strip of paper around your finger, mark where it meets, and measure the length. A circumference of 49 mm is roughly size 5, 52 mm size 6, 54 mm size 7, 57 mm size 8 and 59 mm size 9."],
    ["Can I personalise a piece?", "Rings, pendants and bracelets marked as engravable can carry up to 20 characters. Add your text on the product page before adding it to your cart."],
    ["Do you offer gift wrapping?", "Yes. Tick “Gift wrap this order” at checkout and add an optional message."],
    ["How do I track my order?", "Go to My Orders and open the order. Once it ships, the carrier and tracking number appear there and in your email."],
  ];

  return (
    <main className="min-h-screen" data-testid="help-page">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-12">
        <h1 className="font-display font-light text-[40px] sm:text-[56px] md:text-[72px] leading-[0.95] tracking-[-0.035em]">Help & Information</h1>

        <section id="shipping" className="scroll-mt-24 grid sm:grid-cols-[1fr_200px] gap-6 sm:gap-10 items-start">
          <div>
          <h2 className="font-display font-light text-[30px] sm:text-[40px] leading-none tracking-[-0.03em] mb-4">Shipping & Returns</h2>
          <div className="space-y-3 text-sm text-[#57514A] leading-relaxed">
            <p>Orders over {formatPrice(threshold)} ship free. Smaller orders ship for a flat {formatPrice(config.pricing?.shipping_fee ?? DEFAULT_PRICING.shipping_fee)}.</p>
            <p>Most orders are dispatched within 2 business days. You'll get an email with tracking details as soon as yours ships.</p>
            <p>Changed your mind? Return unworn pieces in their original packaging within 30 days for a full refund. Engraved pieces are made for you and can't be returned unless faulty.</p>
          </div>
          </div>
          <img src={BRAND.packagingWhite} alt="EMAY packaging: gift bag, ring box and gift box" className="hidden sm:block w-full aspect-square object-cover" loading="lazy" />
        </section>

        <section id="faq" className="scroll-mt-24">
          <h2 className="font-display font-light text-[30px] sm:text-[40px] leading-none tracking-[-0.03em] mb-4">FAQs</h2>
          <div className="divide-y border-y">
            {faqs.map(([q, a]) => (
              <details key={q} className="py-4 group">
                <summary className="cursor-pointer text-sm font-medium list-none flex justify-between items-center">
                  {q}
                  <Plus size={14} className="group-open:rotate-45 transition-transform" />
                </summary>
                <p className="text-sm text-[#57514A] mt-3 leading-relaxed">{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section id="contact" className="scroll-mt-24">
          <h2 className="font-display font-light text-[30px] sm:text-[40px] leading-none tracking-[-0.03em] mb-4">Contact Us</h2>
          <p className="text-sm text-[#57514A] leading-relaxed mb-4">
            Questions about an order, sizing or a gift? Our assistant can help right away, any time of day.
          </p>
          <button onClick={() => document.querySelector('[data-testid="open-chat-btn"]')?.click()} className="btn-primary">
            Chat with Our Assistant
          </button>
        </section>
      </div>
    </main>
  );
};

const NotFoundPage = () => (
  <main className="min-h-[60vh] flex items-center justify-center px-4 py-12" data-testid="not-found-page">
    <div className="text-center">
      <img src={BRAND.earringsBox} alt="" className="w-56 sm:w-72 aspect-[498/486] object-cover mx-auto mb-8" />
      <p className="eyebrow !text-[#8B3A25] mb-2">404 · Nothing in this box</p>
      <h1 className="font-display font-light text-[44px] sm:text-[64px] leading-[0.95] tracking-[-0.035em] mb-4">Page not found</h1>
      <p className="text-sm text-[#6F685F] mb-6">The page you're looking for doesn't exist or has moved.</p>
      <div className="flex gap-3 justify-center">
        <Link to="/" className="btn-primary">Home</Link>
        <Link to="/products" className="btn-secondary">Shop</Link>
      </div>
    </div>
  </main>
);

// /cart has no page of its own: open the drawer and go home.
const CartRoute = () => {
  const { setShowCart } = useApp();
  const navigate = useNavigate();
  useEffect(() => {
    setShowCart(true);
    navigate("/", { replace: true });
  }, [setShowCart, navigate]);
  return null;
};

const CompareBar = () => {
  const { compareIds, clearCompare } = useApp();
  const location = useLocation();
  if (compareIds.length === 0 || location.pathname === "/compare" || location.pathname.startsWith("/admin")) return null;
  return (
    <div className="compare-bar" data-testid="compare-bar">
      <Scales size={18} weight="light" />
      <span className="text-sm">{compareIds.length} to compare</span>
      <Link to="/compare" className="text-sm font-medium underline underline-offset-2">Compare</Link>
      <button onClick={clearCompare} className="p-1 opacity-70 hover:opacity-100" aria-label="Clear comparison">
        <X size={14} />
      </button>
    </div>
  );
};

const ScrollToTop = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
};

// ==================== APP ====================
function AppContent() {
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith("/admin");

  return (
    <>
      <ScrollToTop />
      <Header />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/products" element={<ProductsPage />} />
        <Route path="/product/:id" element={<ProductDetailPage />} />
        <Route path="/compare" element={<ComparePage />} />
        <Route path="/help" element={<HelpPage />} />
        <Route path="/cart" element={<CartRoute />} />
        <Route path="/wishlist" element={<RequireAuth><WishlistPage /></RequireAuth>} />
        <Route path="/checkout" element={<RequireAuth><CheckoutPage /></RequireAuth>} />
        <Route path="/checkout/success" element={<RequireAuth><CheckoutSuccessPage /></RequireAuth>} />
        <Route path="/profile" element={<RequireAuth><ProfilePage /></RequireAuth>} />
        <Route path="/orders" element={<RequireAuth><OrdersPage /></RequireAuth>} />
        <Route path="/orders/:id" element={<RequireAuth><OrderDetailPage /></RequireAuth>} />
        <Route path="/admin/*" element={<RequireAuth admin><Suspense fallback={<main className="min-h-[60vh] flex items-center justify-center"><div className="spinner" /></main>}><AdminPage /></Suspense></RequireAuth>} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      {!isAdminRoute && <Footer />}
      <CartDrawer />
      <AuthModal />
      {!isAdminRoute && <AIChatWidget />}
      {!isAdminRoute && <BottomNav />}
      <CompareBar />
      <BackToTop />
      <Toaster
        position="bottom-center"
        toastOptions={{
          unstyled: false,
          style: { background: "#15120F", color: "#F1E6D4", border: "1px solid #15120F", borderRadius: 0, fontFamily: "var(--font-mono)", fontSize: "12px", letterSpacing: "0.06em", textTransform: "uppercase" },
        }}
      />
    </>
  );
}

function App() {
  return (
    <div className="App">
      <BrowserRouter>
        <AppProvider>
          <AppContent />
        </AppProvider>
      </BrowserRouter>
    </div>
  );
}

export default App;
