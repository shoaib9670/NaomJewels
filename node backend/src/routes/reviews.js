const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { z } = require('zod');
const { getDb } = require('../config/db');
const { requireAuth, getOptionalUser, isAdmin } = require('../middleware/auth');
const { clampInt, str, zodDetail } = require('../lib/util');

const router = express.Router();

const reviewSchema = z.object({
    rating: z.number().int().min(1).max(5),
    title: z.string().trim().max(100).optional().nullable(),
    comment: z.string().trim().min(3, 'is too short').max(2000),
});

function fail(res, e, label = 'Reviews error') {
    if (e instanceof z.ZodError) return res.status(422).json({ detail: zodDetail(e) });
    if (e.name === 'DbNotReadyError') return res.status(503).json({ detail: 'Service is starting up, please retry' });
    console.error(`${label}:`, e);
    res.status(500).json({ detail: 'Internal Server Error' });
}

// Product rating and count come from real reviews once a product has any.
async function recomputeProductRating(db, productId) {
    const [agg] = await db.collection('reviews').aggregate([
        { $match: { product_id: productId } },
        { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } },
    ]).toArray();
    const update = agg
        ? { rating: Math.round(agg.avg * 10) / 10, reviews_count: agg.count }
        : { rating: 0, reviews_count: 0 };
    await db.collection('products').updateOne({ id: productId }, { $set: update });
    return update;
}

router.get('/product/:product_id', getOptionalUser, async (req, res) => {
    try {
        const db = getDb();
        const limit = clampInt(str(req.query.limit), { min: 1, max: 50, fallback: 10 });
        const skip = clampInt(str(req.query.skip), { min: 0, max: 100000, fallback: 0 });
        const filter = { product_id: req.params.product_id };
        const [reviews, total, distribution] = await Promise.all([
            db.collection('reviews').find(filter, { projection: { _id: 0, user_id: 0 } })
                .sort({ created_at: -1 }).skip(skip).limit(limit).toArray(),
            db.collection('reviews').countDocuments(filter),
            db.collection('reviews').aggregate([
                { $match: filter }, { $group: { _id: '$rating', count: { $sum: 1 } } },
            ]).toArray(),
        ]);
        const mine = req.user
            ? await db.collection('reviews').findOne({ ...filter, user_id: req.user.id }, { projection: { _id: 0, user_id: 0 } })
            : null;
        const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
        for (const d of distribution) dist[d._id] = d.count;
        res.json({ reviews, total, distribution: dist, my_review: mine });
    } catch (e) {
        fail(res, e);
    }
});

// One review per shopper per product; posting again edits it.
router.post('/product/:product_id', requireAuth, async (req, res) => {
    try {
        const body = reviewSchema.parse(req.body);
        const db = getDb();
        const productId = req.params.product_id;
        const product = await db.collection('products').findOne({ id: productId }, { projection: { _id: 0, id: 1 } });
        if (!product) return res.status(404).json({ detail: 'Product not found' });

        const purchased = await db.collection('orders').findOne({
            user_id: req.user.id,
            status: { $ne: 'cancelled' },
            'items.product_id': productId,
        });
        const now = new Date().toISOString();
        await db.collection('reviews').updateOne(
            { product_id: productId, user_id: req.user.id },
            {
                $set: {
                    rating: body.rating,
                    title: body.title || null,
                    comment: body.comment,
                    user_name: req.user.name,
                    verified_purchase: Boolean(purchased),
                    updated_at: now,
                },
                $setOnInsert: { id: uuidv4(), product_id: productId, user_id: req.user.id, created_at: now },
            },
            { upsert: true }
        );
        const summary = await recomputeProductRating(db, productId);
        res.json({ message: 'Review saved', ...summary });
    } catch (e) {
        fail(res, e);
    }
});

router.delete('/:id', requireAuth, async (req, res) => {
    try {
        const db = getDb();
        const review = await db.collection('reviews').findOne({ id: req.params.id });
        if (!review || (review.user_id !== req.user.id && !isAdmin(req.user))) {
            return res.status(404).json({ detail: 'Review not found' });
        }
        await db.collection('reviews').deleteOne({ id: review.id });
        await recomputeProductRating(db, review.product_id);
        res.json({ message: 'Review deleted' });
    } catch (e) {
        fail(res, e);
    }
});

module.exports = router;
module.exports.recomputeProductRating = recomputeProductRating;
