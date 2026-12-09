const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { z } = require('zod');
const { getDb } = require('../config/db');
const { requireAuth, requireAdmin, publicUser } = require('../middleware/auth');
const { ORDER_STATUSES } = require('../lib/orders');
const { sendOrderStatusUpdate } = require('../lib/email');
const { PRICING } = require('../lib/pricing');
const { hydrateOrders } = require('./orders');
const { str, escapeRegex, clampInt, zodDetail, round2 } = require('../lib/util');

const router = express.Router();
router.use(requireAuth, requireAdmin);

const CATEGORIES = ['rings', 'necklaces', 'earrings', 'bracelets', 'bangles', 'anklets', 'pendants', 'nose-pins'];
const LOW_STOCK = 5;

function fail(res, e, label = 'Admin error') {
    if (e instanceof z.ZodError) return res.status(422).json({ detail: zodDetail(e) });
    if (e.name === 'DbNotReadyError') return res.status(503).json({ detail: 'Service is starting up, please retry' });
    console.error(`${label}:`, e);
    res.status(500).json({ detail: 'Internal Server Error' });
}

// ---------- Dashboard ----------
// Days on the revenue chart follow the store's local calendar, not UTC.
const STORE_TIMEZONE = process.env.STORE_TIMEZONE || 'Asia/Kolkata';
const localDay = d => new Intl.DateTimeFormat('en-CA', { timeZone: STORE_TIMEZONE }).format(d); // YYYY-MM-DD

router.get('/stats', async (req, res) => {
    try {
        const db = getDb();
        // The last 30 local days, oldest first. Day keys are calendar dates, so step on them in UTC.
        const today = new Date(`${localDay(new Date())}T00:00:00Z`);
        const days = Array.from({ length: 30 }, (_, i) => new Date(today.getTime() - (29 - i) * 86400000).toISOString().slice(0, 10));
        const since = new Date(today.getTime() - 31 * 86400000); // generous lower bound; exact bucketing happens below
        const paid = { status: { $ne: 'cancelled' } };

        const [revenueAgg, ordersByStatus, customers, products, lowStock, recentOrders, daily, subscribers] = await Promise.all([
            db.collection('orders').aggregate([{ $match: paid }, { $group: { _id: null, revenue: { $sum: '$total' }, count: { $sum: 1 } } }]).toArray(),
            db.collection('orders').aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]).toArray(),
            db.collection('users').countDocuments({}),
            db.collection('products').countDocuments({}),
            db.collection('products').find({ stock: { $lte: LOW_STOCK } }, { projection: { _id: 0, id: 1, name: 1, stock: 1, images: 1 } }).sort({ stock: 1 }).limit(10).toArray(),
            db.collection('orders').find({}, { projection: { _id: 0 } }).sort({ created_at: -1 }).limit(5).toArray(),
            db.collection('orders').aggregate([
                { $match: { ...paid, created_at: { $gte: since.toISOString() } } },
                {
                    $group: {
                        _id: { $dateToString: { format: '%Y-%m-%d', date: { $dateFromString: { dateString: '$created_at' } }, timezone: STORE_TIMEZONE } },
                        revenue: { $sum: '$total' },
                        orders: { $sum: 1 },
                    },
                },
            ]).toArray(),
            db.collection('newsletter_subscribers').countDocuments({}),
        ]);

        const byDay = new Map(daily.map(d => [d._id, d]));
        const revenue_by_day = days.map(day => {
            const d = byDay.get(day);
            return { date: day, revenue: round2(d?.revenue || 0), orders: d?.orders || 0 };
        });

        res.json({
            revenue: round2(revenueAgg[0]?.revenue || 0),
            orders: revenueAgg[0]?.count || 0,
            average_order_value: revenueAgg[0]?.count ? round2(revenueAgg[0].revenue / revenueAgg[0].count) : 0,
            customers,
            products,
            subscribers,
            orders_by_status: Object.fromEntries(ORDER_STATUSES.map(s => [s, ordersByStatus.find(o => o._id === s)?.count || 0])),
            low_stock: lowStock,
            recent_orders: await hydrateOrders(db, recentOrders),
            revenue_by_day,
        });
    } catch (e) {
        fail(res, e);
    }
});

// ---------- Products ----------
const productSchema = z.object({
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().min(1).max(2000),
    price: z.number().positive().max(100000),
    original_price: z.number().positive().max(100000).nullable().optional(),
    category: z.enum(CATEGORIES),
    images: z.array(z.string().url()).min(1).max(8),
    metal: z.string().trim().toLowerCase().min(1).max(40),
    color: z.string().trim().toLowerCase().min(1).max(40),
    stock: z.number().int().min(0).max(100000),
    is_bestseller: z.boolean().default(false),
    is_new: z.boolean().default(false),
    sizes: z.array(z.string().trim().min(1).max(20)).max(20).default([]),
    engravable: z.boolean().default(false),
}).refine(p => !p.original_price || p.original_price > p.price, {
    message: 'must be higher than the price', path: ['original_price'],
});

router.get('/products', async (req, res) => {
    try {
        const db = getDb();
        const search = str(req.query.search)?.trim();
        const category = str(req.query.category);
        const query = {};
        if (search) query.name = { $regex: escapeRegex(search), $options: 'i' };
        if (category) query.category = category;
        if (str(req.query.low_stock) === 'true') query.stock = { $lte: LOW_STOCK };
        const products = await db.collection('products').find(query, { projection: { _id: 0 } }).sort({ category: 1, name: 1 }).toArray();
        res.json({ products, categories: CATEGORIES });
    } catch (e) {
        fail(res, e);
    }
});

router.post('/products', async (req, res) => {
    try {
        const body = productSchema.parse(req.body);
        const now = new Date().toISOString();
        const product = { id: uuidv4(), ...body, original_price: body.original_price || null, currency: PRICING.currency, rating: 0, reviews_count: 0, created_at: now, updated_at: now };
        await getDb().collection('products').insertOne(product);
        delete product._id;
        res.status(201).json({ product });
    } catch (e) {
        fail(res, e);
    }
});

router.put('/products/:id', async (req, res) => {
    try {
        const body = productSchema.parse(req.body);
        const result = await getDb().collection('products').findOneAndUpdate(
            { id: req.params.id },
            { $set: { ...body, original_price: body.original_price || null, currency: PRICING.currency, updated_at: new Date().toISOString() } },
            { returnDocument: 'after', projection: { _id: 0 } }
        );
        const product = result?.value !== undefined ? result.value : result;
        if (!product) return res.status(404).json({ detail: 'Product not found' });
        res.json({ product });
    } catch (e) {
        fail(res, e);
    }
});

// Deleting a product leaves past orders intact (they keep their item snapshot) and drops it from carts and wishlists.
router.delete('/products/:id', async (req, res) => {
    try {
        const db = getDb();
        const { deletedCount } = await db.collection('products').deleteOne({ id: req.params.id });
        if (!deletedCount) return res.status(404).json({ detail: 'Product not found' });
        await Promise.all([
            db.collection('carts').updateMany({}, { $pull: { items: { product_id: req.params.id } } }),
            db.collection('wishlists').updateMany({}, { $pull: { product_ids: req.params.id } }),
            db.collection('reviews').deleteMany({ product_id: req.params.id }),
        ]);
        res.json({ message: 'Product deleted' });
    } catch (e) {
        fail(res, e);
    }
});

// ---------- Orders ----------
router.get('/orders', async (req, res) => {
    try {
        const db = getDb();
        const status = str(req.query.status);
        const search = str(req.query.search)?.trim();
        const limit = clampInt(str(req.query.limit), { min: 1, max: 100, fallback: 50 });
        const skip = clampInt(str(req.query.skip), { min: 0, max: 100000, fallback: 0 });
        const query = {};
        if (status && ORDER_STATUSES.includes(status)) query.status = status;
        if (search) {
            const rx = { $regex: escapeRegex(search), $options: 'i' };
            query.$or = [{ id: rx }, { user_email: rx }, { user_name: rx }];
        }
        const [orders, total] = await Promise.all([
            db.collection('orders').find(query, { projection: { _id: 0 } }).sort({ created_at: -1 }).skip(skip).limit(limit).toArray(),
            db.collection('orders').countDocuments(query),
        ]);
        // Older orders have no email on them; fill from users.
        const needUser = [...new Set(orders.filter(o => !o.user_email).map(o => o.user_id))];
        if (needUser.length) {
            const users = await db.collection('users').find({ id: { $in: needUser } }, { projection: { _id: 0, id: 1, email: 1, name: 1 } }).toArray();
            const byId = new Map(users.map(u => [u.id, u]));
            for (const o of orders) if (!o.user_email) { o.user_email = byId.get(o.user_id)?.email; o.user_name = byId.get(o.user_id)?.name; }
        }
        res.json({ orders: await hydrateOrders(db, orders), total, statuses: ORDER_STATUSES });
    } catch (e) {
        fail(res, e);
    }
});

const orderUpdateSchema = z.object({
    status: z.enum(ORDER_STATUSES).optional(),
    tracking_number: z.string().trim().max(100).nullable().optional(),
    carrier: z.string().trim().max(60).nullable().optional(),
    note: z.string().trim().max(300).optional(),
});

router.patch('/orders/:id', async (req, res) => {
    try {
        const body = orderUpdateSchema.parse(req.body);
        const db = getDb();
        const order = await db.collection('orders').findOne({ id: req.params.id }, { projection: { _id: 0 } });
        if (!order) return res.status(404).json({ detail: 'Order not found' });

        const set = { updated_at: new Date().toISOString() };
        if (body.tracking_number !== undefined) set.tracking_number = body.tracking_number || null;
        if (body.carrier !== undefined) set.carrier = body.carrier || null;
        const statusChanged = Boolean(body.status && body.status !== order.status);
        if (statusChanged) {
            set.status = body.status;
            // Older orders have no history: start it with their original status.
            const history = order.status_history || [{ status: order.status, at: order.created_at }];
            set.status_history = [...history, { status: body.status, at: set.updated_at, ...(body.note ? { note: body.note } : {}) }];
        }
        await db.collection('orders').updateOne({ id: order.id }, { $set: set });

        // Cancelling puts the stock back; un-cancelling takes it out again.
        if (statusChanged && (body.status === 'cancelled') !== (order.status === 'cancelled')) {
            const sign = body.status === 'cancelled' ? 1 : -1;
            for (const item of order.items || []) {
                await db.collection('products').updateOne(
                    { id: item.product_id },
                    [{ $set: { stock: { $max: [0, { $add: ['$stock', sign * item.quantity] }] } } }]
                );
            }
        }

        const updated = await db.collection('orders').findOne({ id: order.id }, { projection: { _id: 0 } });
        if (statusChanged) {
            if (!updated.user_email) {
                const u = await db.collection('users').findOne({ id: updated.user_id });
                updated.user_email = u?.email;
            }
            if (updated.user_email) sendOrderStatusUpdate(updated).catch(() => {});
        }
        const [hydrated] = await hydrateOrders(db, [updated]);
        res.json({ order: hydrated });
    } catch (e) {
        fail(res, e);
    }
});

// ---------- Customers ----------
router.get('/users', async (req, res) => {
    try {
        const db = getDb();
        const search = str(req.query.search)?.trim();
        const query = search
            ? { $or: [{ email: { $regex: escapeRegex(search), $options: 'i' } }, { name: { $regex: escapeRegex(search), $options: 'i' } }] }
            : {};
        const users = await db.collection('users').find(query, { projection: { _id: 0, password: 0 } }).sort({ created_at: -1 }).limit(200).toArray();
        const stats = await db.collection('orders').aggregate([
            { $match: { user_id: { $in: users.map(u => u.id) }, status: { $ne: 'cancelled' } } },
            { $group: { _id: '$user_id', orders: { $sum: 1 }, spent: { $sum: '$total' } } },
        ]).toArray();
        const byId = new Map(stats.map(s => [s._id, s]));
        res.json({
            users: users.map(u => ({ ...publicUser(u), orders: byId.get(u.id)?.orders || 0, spent: round2(byId.get(u.id)?.spent || 0) })),
        });
    } catch (e) {
        fail(res, e);
    }
});

router.patch('/users/:id', async (req, res) => {
    try {
        const { role } = z.object({ role: z.enum(['admin', 'customer']) }).parse(req.body);
        if (req.params.id === req.user.id && role !== 'admin') {
            return res.status(400).json({ detail: "You can't remove your own admin access" });
        }
        const db = getDb();
        const { matchedCount } = await db.collection('users').updateOne({ id: req.params.id }, { $set: { role } });
        if (!matchedCount) return res.status(404).json({ detail: 'User not found' });
        const user = await db.collection('users').findOne({ id: req.params.id }, { projection: { _id: 0, password: 0 } });
        res.json({ user: publicUser(user) });
    } catch (e) {
        fail(res, e);
    }
});

// ---------- Reviews ----------
router.get('/reviews', async (req, res) => {
    try {
        const db = getDb();
        const reviews = await db.collection('reviews').find({}, { projection: { _id: 0 } }).sort({ created_at: -1 }).limit(100).toArray();
        const products = await db.collection('products').find(
            { id: { $in: [...new Set(reviews.map(r => r.product_id))] } },
            { projection: { _id: 0, id: 1, name: 1 } }
        ).toArray();
        const names = new Map(products.map(p => [p.id, p.name]));
        res.json({ reviews: reviews.map(r => ({ ...r, product_name: names.get(r.product_id) || 'Deleted product' })) });
    } catch (e) {
        fail(res, e);
    }
});

// ---------- Newsletter ----------
router.get('/subscribers', async (req, res) => {
    try {
        const subscribers = await getDb().collection('newsletter_subscribers').find({}, { projection: { _id: 0 } }).sort({ created_at: -1 }).limit(1000).toArray();
        res.json({ subscribers });
    } catch (e) {
        fail(res, e);
    }
});

module.exports = router;
