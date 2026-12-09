# EMAY Jewels - Product Requirements Document

## Original Problem Statement
Build an e-commerce jewelry app named EMAY Jewels with inspiration from giva.co and palmonas.com. The app should include all jewelry categories (Rings, Necklaces, Earrings, Bracelets, Bangles, Anklets, Pendants, Nose Pins), JWT authentication, Stripe payments, AI product recommendations, AI chat assistant, and Wishlist feature.

## User Personas
1. **Fashion-Conscious Shopper** - Looking for trendy, affordable jewelry
2. **Gift Buyer** - Searching for perfect gifts for loved ones
3. **Jewelry Collector** - Building a curated collection of pieces
4. **Store Admin** - Manages products, stock, orders and customers

## Core Requirements

### Authentication
- [x] JWT-based email/password authentication (7-day tokens)
- [x] User registration with name, email, password (min 8 characters; emails stored lowercase, matched case-insensitively)
- [x] Social login (Google) - enabled when `GOOGLE_CLIENT_ID` is set
- [x] Protected routes for wishlist, checkout, orders, profile (wait for the saved login; prompt to sign in instead of redirecting)
- [x] Roles: `customer` / `admin`; first admins come from `ADMIN_EMAILS`, more can be promoted from the dashboard
- [x] Rate limits on login/register (10/min per IP)

### Product Catalog
- [x] 8 Categories: Rings, Necklaces, Earrings, Bracelets, Bangles, Anklets, Pendants, Nose Pins
- [x] Product listing with filters (category, metal, price range slider) and sort (newest, price, popular, top rated)
- [x] Product search (name, description, category, metal; special characters safe)
- [x] Product detail pages with images, pricing, descriptions, stock level
- [x] Bestseller and New Arrival badges
- [x] Product variants: sizes per product (rings default to 5-9); size required before adding to cart
- [x] 19 seeded sample products (more are added from the admin dashboard)

### Shopping Features
- [x] Shopping cart with per-line size, engraving and quantity (max 10 per line, limited by stock)
- [x] Cart drawer for quick view, free-shipping progress
- [x] Wishlist functionality
- [x] Personalization / engraving (up to 20 characters, ₹499 per piece, on engravable products)
- [x] Gift wrapping with optional message (₹199 per order)
- [x] Recently viewed products (stored in the browser)
- [x] Product comparison (up to 4 side by side)

### Checkout & Payments
- [x] Stripe Checkout when `STRIPE_API_KEY` is a real key; demo mode (no charge, clearly labelled) otherwise
- [x] Server-side totals: subtotal + engraving + shipping (₹99 under ₹2,999, free above) + gift wrap
- [x] Order snapshot taken at checkout; later cart edits can't change it
- [x] Payment status polling + Stripe webhook (`/api/webhook/stripe`, signature verified with `STRIPE_WEBHOOK_SECRET`)
- [x] Exactly-once order creation; stock decremented on purchase, restored on cancellation
- [x] Order confirmation page and order history

### Orders & Notifications
- [x] Order tracking page: status timeline (confirmed → preparing → shipped → delivered, or cancelled), carrier + tracking number with carrier links
- [x] Email notifications via Resend: order confirmation, and status changes (processing, shipped, delivered, cancelled). Logged instead of sent when `RESEND_API_KEY` is not set

### Reviews
- [x] Product reviews and ratings (1-5 stars, optional title, comment); one per customer per product, editable
- [x] "Verified purchase" badge when the reviewer bought the product
- [x] Rating summary and distribution; product rating recalculated from real reviews
- [x] Reviewers and admins can delete reviews

### Admin Dashboard (`/admin`)
- [x] Overview: revenue, orders, average order value, customers, products, subscribers; 30-day revenue chart (with table view); orders by status; low-stock list; recent orders
- [x] Products: search, filter by category / low stock; create, edit, delete (name, description, price, compare-at price, category, images, metal, color, stock, sizes, engravable, new/bestseller flags)
- [x] Orders: filter by status, search by order #/email/name; update status, carrier, tracking number, note (customer is emailed)
- [x] Customers: list with order count and total spent; grant/remove admin
- [x] Reviews moderation
- [x] Newsletter subscribers list with CSV export

### AI Features
- [x] AI Chat Assistant (Groq, Llama 3.3 70B; message length and rate limited)
- [x] AI Product Recommendations (uses the shopper's wishlist when signed in)
- [x] Chat history persistence

### Site
- [x] Newsletter signup
- [x] Help page: shipping & returns, FAQs, contact
- [x] 404 page

## Architecture

### Backend (Node.js / Express) - `node backend/`, deployed on Render
- `src/index.js` - server, routes, `/api/config` (public settings: Google client id, payment mode, pricing)
- `src/routes/` - auth, products, cart, wishlist, checkout, orders, reviews, admin, newsletter, ai, categories, seed
- `src/lib/` - pricing (single source of fees), orders (finalize payment → order), stripe (REST client + webhook verification), email (Resend), util
- MongoDB collections: users, products, carts, wishlists, orders, payment_transactions, reviews, newsletter_subscribers, chat_history
- Connects to MongoDB with retries; returns 503 (not 401) while the database is unavailable
- `backend/server.py` is the original FastAPI version and is no longer deployed

### Frontend (React) - `frontend/`, deployed on Vercel
- `src/App.js` - store pages and components
- `src/pages/` - AdminPage (lazy-loaded), OrderDetailPage, ComparePage
- `src/components/` - Reviews, RecentlyViewed, GoogleSignInButton, OrderStatusBadge, ui/*
- `src/lib/` - api helpers, app context, recently viewed
- Tailwind CSS, Phosphor Icons, Framer Motion, React Router, Recharts (admin only)

### Currency
All prices are Indian rupees (INR, ₹). Fees live in `node backend/src/lib/pricing.js`
(free shipping over ₹2,999, else ₹99; engraving ₹499 per piece; gift wrap ₹199). Stripe charges in INR.
Products carry `currency: 'inr'`. Products stored in dollars from before the switch are converted with
`npm run convert-prices-to-inr` in `node backend/` (dry run by default, `-- --apply` to write; ₹88/$ unless `RATE` is set).
Past orders keep the amounts they were placed with.

### Environment Variables (backend)
| Variable | Required | Purpose |
|---|---|---|
| `MONGO_URL`, `DB_NAME` | yes | MongoDB connection |
| `JWT_SECRET` | yes | Token signing. If missing, a random one is used and logins end on restart |
| `ADMIN_EMAILS` | for admin | Comma-separated emails that are always admins |
| `FRONTEND_URL` | recommended | Store URL for payment redirects and email links |
| `GROQ_API_KEY` | optional | AI chat and recommendations |
| `STRIPE_API_KEY`, `STRIPE_WEBHOOK_SECRET` | optional | Real payments; without them checkout runs in demo mode |
| `RESEND_API_KEY`, `EMAIL_FROM` | optional | Order emails |
| `GOOGLE_CLIENT_ID` | optional | Google sign-in |
| `CORS_ORIGINS` | optional | Allowed origins (default `*`) |
| `STORE_TIMEZONE` | optional | Calendar used for the admin revenue chart (default `Asia/Kolkata`) |

Frontend: `REACT_APP_BACKEND_URL`.

## Prioritized Backlog

### P0 (Critical)
- [ ] Rotate the MongoDB password, Groq key and JWT secret that were committed in `node backend/.env`, and stop tracking that file

### P1 (High Priority)
- [x] Email notifications for orders
- [x] Admin dashboard for product management
- [x] Product reviews and ratings

### P2 (Medium Priority)
- [x] Advanced product filtering (price range slider)
- [x] Product variants (sizes)
- [x] Order tracking
- [x] Social login (Google)

### P3 (Nice to Have)
- [x] Gift wrapping option
- [x] Personalization/engraving
- [x] Recently viewed products
- [x] Product comparison

### Next
- [ ] Image uploads in the admin product form (currently image URLs)
- [ ] Password reset by email
- [ ] Pagination on the products page (currently up to 100 results)
- [ ] Discount codes
