const express = require('express');
const { getDb } = require('../config/db');
const { str, escapeRegex, clampInt } = require('../lib/util');

const router = express.Router();

const fail = (res, e) => {
    if (e.name === 'DbNotReadyError') return res.status(503).json({ detail: 'Service is starting up, please retry' });
    console.error('Products error:', e);
    res.status(500).json({ detail: 'Internal Server Error' });
};

router.get('/', async (req, res) => {
    try {
        const category = str(req.query.category);
        const metal = str(req.query.metal);
        const color = str(req.query.color);
        const search = str(req.query.search)?.trim().slice(0, 100);
        const sort = str(req.query.sort);
        const minPrice = parseFloat(str(req.query.min_price));
        const maxPrice = parseFloat(str(req.query.max_price));
        const limit = clampInt(str(req.query.limit), { min: 1, max: 100, fallback: 50 });
        const skip = clampInt(str(req.query.skip), { min: 0, max: 100000, fallback: 0 });

        const db = getDb();
        const query = {};
        if (category) query.category = category.toLowerCase();
        if (metal) query.metal = metal.toLowerCase();
        if (color) query.color = color.toLowerCase();
        if (!Number.isNaN(minPrice) || !Number.isNaN(maxPrice)) {
            query.price = {};
            if (!Number.isNaN(minPrice)) query.price.$gte = minPrice;
            if (!Number.isNaN(maxPrice)) query.price.$lte = maxPrice;
        }
        if (search) {
            const rx = { $regex: escapeRegex(search), $options: 'i' };
            query.$or = [{ name: rx }, { description: rx }, { category: rx }, { metal: rx }];
        }

        let sortSpec = { created_at: -1, name: 1 };
        if (sort === 'price_low') sortSpec = { price: 1, name: 1 };
        else if (sort === 'price_high') sortSpec = { price: -1, name: 1 };
        else if (sort === 'popular') sortSpec = { reviews_count: -1, name: 1 };
        else if (sort === 'rating') sortSpec = { rating: -1, reviews_count: -1 };

        const [products, total] = await Promise.all([
            db.collection('products').find(query, { projection: { _id: 0 } }).sort(sortSpec).skip(skip).limit(limit).toArray(),
            db.collection('products').countDocuments(query),
        ]);
        res.json({ products, total, skip, limit });
    } catch (e) {
        fail(res, e);
    }
});

// Price bounds for the price-range slider.
router.get('/price-range', async (req, res) => {
    try {
        const [r] = await getDb().collection('products').aggregate([
            { $group: { _id: null, min: { $min: '$price' }, max: { $max: '$price' } } },
        ]).toArray();
        res.json({ min: Math.floor(r?.min ?? 0), max: Math.ceil(r?.max ?? 0) });
    } catch (e) {
        fail(res, e);
    }
});

router.get('/featured', async (req, res) => {
    try {
        const db = getDb();
        const [bestsellers, new_arrivals] = await Promise.all([
            db.collection('products').find({ is_bestseller: true }, { projection: { _id: 0 } }).limit(8).toArray(),
            db.collection('products').find({ is_new: true }, { projection: { _id: 0 } }).limit(8).toArray(),
        ]);
        res.json({ bestsellers, new_arrivals });
    } catch (e) {
        fail(res, e);
    }
});

// Several products by id, in the order given (recently viewed, comparison).
router.get('/batch', async (req, res) => {
    try {
        const ids = (str(req.query.ids) || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 20);
        if (ids.length === 0) return res.json({ products: [] });
        const found = await getDb().collection('products').find({ id: { $in: ids } }, { projection: { _id: 0 } }).toArray();
        const byId = new Map(found.map(p => [p.id, p]));
        res.json({ products: ids.map(id => byId.get(id)).filter(Boolean) });
    } catch (e) {
        fail(res, e);
    }
});

router.get('/:product_id', async (req, res) => {
    try {
        const db = getDb();
        const product = await db.collection('products').findOne({ id: req.params.product_id }, { projection: { _id: 0 } });
        if (!product) return res.status(404).json({ detail: 'Product not found' });

        const related = await db.collection('products').find(
            { category: product.category, id: { $ne: product.id } },
            { projection: { _id: 0 } }
        ).limit(4).toArray();

        res.json({ product, related });
    } catch (e) {
        fail(res, e);
    }
});

module.exports = router;
