const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { z } = require('zod');
const { getDb } = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { PRICING, computeTotals } = require('../lib/pricing');
const { zodDetail } = require('../lib/util');

const router = express.Router();

const addSchema = z.object({
    product_id: z.string().min(1),
    quantity: z.number().int().min(1).max(PRICING.max_quantity_per_line).default(1),
    size: z.string().trim().max(20).nullable().optional(),
    engraving: z.string().trim().max(PRICING.engraving_max_length).nullable().optional(),
});

const updateSchema = z.object({
    line_id: z.string().min(1).optional(),
    product_id: z.string().min(1).optional(), // legacy clients
    quantity: z.number().int().min(0).max(PRICING.max_quantity_per_line),
}).refine(b => b.line_id || b.product_id, { message: 'line_id is required' });

class CartError extends Error {
    constructor(status, detail) { super(detail); this.status = status; }
}

function fail(res, e) {
    if (e instanceof CartError) return res.status(e.status).json({ detail: e.message });
    if (e instanceof z.ZodError) return res.status(422).json({ detail: zodDetail(e) });
    if (e.name === 'DbNotReadyError') return res.status(503).json({ detail: 'Service is starting up, please retry' });
    console.error('Cart error:', e);
    res.status(500).json({ detail: 'Internal Server Error' });
}

// Loads the cart, giving items from before line ids existed a stable id.
async function loadCartItems(db, userId) {
    const cart = await db.collection('carts').findOne({ user_id: userId }, { projection: { _id: 0 } });
    const items = cart?.items || [];
    let changed = false;
    for (const item of items) {
        if (!item.line_id) { item.line_id = uuidv4(); changed = true; }
    }
    if (changed) await saveCartItems(db, userId, items);
    return items;
}

function saveCartItems(db, userId, items) {
    return db.collection('carts').updateOne({ user_id: userId }, { $set: { items } }, { upsert: true });
}

// Cart lines joined with products. Shared with checkout.
async function buildCartLines(db, items) {
    const ids = [...new Set(items.map(i => i.product_id))];
    const products = await db.collection('products').find({ id: { $in: ids } }, { projection: { _id: 0 } }).toArray();
    const byId = new Map(products.map(p => [p.id, p]));
    const lines = [];
    for (const item of items) {
        const product = byId.get(item.product_id);
        if (!product) continue;
        lines.push({ ...item, product, price: product.price });
    }
    return lines;
}

function checkStock(lines, product) {
    const inCart = lines.filter(l => l.product_id === product.id).reduce((s, l) => s + l.quantity, 0);
    if (inCart > (product.stock ?? 0)) {
        throw new CartError(400, product.stock > 0 ? `Only ${product.stock} of ${product.name} in stock` : `${product.name} is out of stock`);
    }
}

router.get('/', requireAuth, async (req, res) => {
    try {
        const db = getDb();
        const lines = await buildCartLines(db, await loadCartItems(db, req.user.id));
        const totals = computeTotals(lines);
        res.json({
            items: lines.map(({ price, ...l }) => ({ ...l, line_total: Math.round(price * l.quantity * 100) / 100 })),
            item_count: lines.reduce((s, l) => s + l.quantity, 0),
            subtotal: totals.merchandise,
            engraving_total: totals.engraving_total,
            total: Math.round((totals.merchandise + totals.engraving_total) * 100) / 100,
            pricing: PRICING,
        });
    } catch (e) {
        fail(res, e);
    }
});

router.post('/add', requireAuth, async (req, res) => {
    try {
        const body = addSchema.parse(req.body);
        const db = getDb();
        const product = await db.collection('products').findOne({ id: body.product_id }, { projection: { _id: 0 } });
        if (!product) throw new CartError(404, 'Product not found');

        const sizes = product.sizes || [];
        const size = body.size || null;
        if (sizes.length > 0 && !size) throw new CartError(400, 'Please choose a size');
        if (size && !sizes.includes(size)) throw new CartError(400, 'That size is not available');
        const engraving = body.engraving || null;
        if (engraving && !product.engravable) throw new CartError(400, 'This piece cannot be engraved');

        const items = await loadCartItems(db, req.user.id);
        const existing = items.find(i => i.product_id === product.id && (i.size || null) === size && (i.engraving || null) === engraving);
        if (existing) {
            existing.quantity = Math.min(PRICING.max_quantity_per_line, existing.quantity + body.quantity);
        } else {
            items.push({ line_id: uuidv4(), product_id: product.id, quantity: body.quantity, size, engraving });
        }
        checkStock(await buildCartLines(db, items), product);
        await saveCartItems(db, req.user.id, items);
        res.json({ message: 'Added to cart' });
    } catch (e) {
        fail(res, e);
    }
});

router.put('/update', requireAuth, async (req, res) => {
    try {
        const body = updateSchema.parse(req.body);
        const db = getDb();
        let items = await loadCartItems(db, req.user.id);
        const line = items.find(i => body.line_id ? i.line_id === body.line_id : i.product_id === body.product_id);
        if (!line) throw new CartError(404, 'Item not in cart');

        if (body.quantity === 0) {
            items = items.filter(i => i !== line);
        } else {
            line.quantity = body.quantity;
            const product = await db.collection('products').findOne({ id: line.product_id }, { projection: { _id: 0 } });
            if (product) checkStock(await buildCartLines(db, items), product);
        }
        await saveCartItems(db, req.user.id, items);
        res.json({ message: 'Cart updated' });
    } catch (e) {
        fail(res, e);
    }
});

// Accepts a line id (or, for old clients, a product id).
router.delete('/:id', requireAuth, async (req, res) => {
    try {
        const db = getDb();
        const items = await loadCartItems(db, req.user.id);
        const kept = items.filter(i => i.line_id !== req.params.id && i.product_id !== req.params.id);
        await saveCartItems(db, req.user.id, kept);
        res.json({ message: 'Item removed from cart' });
    } catch (e) {
        fail(res, e);
    }
});

router.delete('/', requireAuth, async (req, res) => {
    try {
        await getDb().collection('carts').deleteOne({ user_id: req.user.id });
        res.json({ message: 'Cart cleared' });
    } catch (e) {
        fail(res, e);
    }
});

module.exports = router;
module.exports.loadCartItems = loadCartItems;
module.exports.buildCartLines = buildCartLines;
