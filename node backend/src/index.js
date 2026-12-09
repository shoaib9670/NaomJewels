const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
require('dotenv').config();
const { connectToDatabase } = require('./config/db');
const { isStripeEnabled } = require('./lib/stripe');
const { PRICING } = require('./lib/pricing');

const authRoutes = require('./routes/auth');
const productsRoutes = require('./routes/products');
const cartRoutes = require('./routes/cart');
const wishlistRoutes = require('./routes/wishlist');
const checkoutRoutes = require('./routes/checkout');
const aiRoutes = require('./routes/ai');
const ordersRoutes = require('./routes/orders');
const categoriesRoutes = require('./routes/categories');
const seedRoutes = require('./routes/seed');
const reviewsRoutes = require('./routes/reviews');
const adminRoutes = require('./routes/admin');
const newsletterRoutes = require('./routes/newsletter');

const app = express();
const port = process.env.PORT || 8000;
app.set('trust proxy', 1); // Render sits behind a proxy; needed for per-IP rate limits

// Middleware
const corsOrigins = process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(',').map(s => s.trim()) : ['*'];
app.use(cors({
    origin: (origin, callback) => {
        // Allow requests with no origin (like mobile apps or curl)
        if (!origin) return callback(null, true);
        if (corsOrigins.includes('*') || corsOrigins.includes(origin)) {
            callback(null, true);
        } else {
            callback(new Error('Not allowed by CORS'));
        }
    },
    credentials: true,
}));

// Stripe needs the raw body to verify the signature, so this route comes before express.json().
app.post('/api/webhook/stripe', express.raw({ type: 'application/json' }), checkoutRoutes.stripeWebhook);

app.use(express.json({ limit: '100kb' }));
app.use(morgan('dev'));

app.get('/', (req, res) => {
    res.json({
        status: "Online",
        message: "EMAY Jewels API is running",
        documentation: "/api/"
    });
});

app.get('/health', (req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
});

app.get('/api/', (req, res) => {
    res.json({ message: "Welcome to EMAY Jewels API", version: "1.1.0" });
});

// Public settings the frontend needs at runtime.
app.get('/api/config', (req, res) => {
    res.json({
        google_client_id: process.env.GOOGLE_CLIENT_ID || null,
        payments: isStripeEnabled() ? 'stripe' : 'demo',
        pricing: PRICING,
    });
});

app.use('/api/auth', authRoutes);
app.use('/api/products', productsRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/wishlist', wishlistRoutes);
app.use('/api/checkout', checkoutRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/categories', categoriesRoutes);
app.use('/api/seed', seedRoutes);
app.use('/api/reviews', reviewsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/newsletter', newsletterRoutes);

app.use('/api', (req, res) => res.status(404).json({ detail: 'Not found' }));

// Malformed JSON and other errors thrown before a route handles them.
app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ detail: 'Invalid JSON body' });
    if (err.type === 'entity.too.large') return res.status(413).json({ detail: 'Request body too large' });
    if (err.message === 'Not allowed by CORS') return res.status(403).json({ detail: 'Origin not allowed' });
    console.error('Unhandled error:', err);
    res.status(500).json({ detail: 'Internal Server Error' });
});

function startServer() {
    const server = app.listen(port, () => {
        console.log(`Node backend listening at http://0.0.0.0:${port}`);
        console.log(`Payments: ${isStripeEnabled() ? 'Stripe' : 'demo mode (set STRIPE_API_KEY to enable Stripe)'}`);
    });
    // Retries in the background until MongoDB is reachable; requests get 503 until then.
    connectToDatabase().then(() => console.log('MongoDB connection established')).catch(err => console.error(err.message));
    return server;
}

if (require.main === module) startServer();

module.exports = { app, startServer };
