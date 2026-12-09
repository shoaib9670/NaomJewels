const express = require('express');
const { getDb } = require('../config/db');
const { requireAuth, isAdmin } = require('../middleware/auth');

const router = express.Router();

function fail(res, e) {
    if (e.name === 'DbNotReadyError') return res.status(503).json({ detail: 'Service is starting up, please retry' });
    console.error('Orders error:', e);
    res.status(500).json({ detail: 'Internal Server Error' });
}

// Orders placed before item snapshots existed only stored product ids; fill in names and images.
async function hydrateOrders(db, orders) {
    const missing = new Set();
    for (const o of orders) for (const i of o.items || []) if (!i.name) missing.add(i.product_id);
    let byId = new Map();
    if (missing.size) {
        const products = await db.collection('products').find({ id: { $in: [...missing] } }, { projection: { _id: 0 } }).toArray();
        byId = new Map(products.map(p => [p.id, p]));
    }
    for (const o of orders) {
        o.items = (o.items || []).map(i => {
            if (i.name) return i;
            const p = byId.get(i.product_id);
            return { ...i, name: p?.name || 'Item no longer available', image: p?.images?.[0] || null, price: p?.price ?? null };
        });
        if (!o.status_history) o.status_history = [{ status: o.status, at: o.created_at }];
    }
    return orders;
}

router.get('/', requireAuth, async (req, res) => {
    try {
        const db = getDb();
        const orders = await db.collection('orders')
            .find({ user_id: req.user.id }, { projection: { _id: 0 } })
            .sort({ created_at: -1 })
            .limit(50)
            .toArray();
        res.json({ orders: await hydrateOrders(db, orders) });
    } catch (e) {
        fail(res, e);
    }
});

router.get('/:id', requireAuth, async (req, res) => {
    try {
        const db = getDb();
        const order = await db.collection('orders').findOne({ id: req.params.id }, { projection: { _id: 0 } });
        if (!order || (order.user_id !== req.user.id && !isAdmin(req.user))) {
            return res.status(404).json({ detail: 'Order not found' });
        }
        const [hydrated] = await hydrateOrders(db, [order]);
        res.json({ order: hydrated });
    } catch (e) {
        fail(res, e);
    }
});

module.exports = router;
module.exports.hydrateOrders = hydrateOrders;
