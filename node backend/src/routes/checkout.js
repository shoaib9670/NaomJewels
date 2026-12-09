const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { z } = require('zod');
const { getDb } = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { computeTotals, PRICING } = require('../lib/pricing');
const { finalizeTransaction } = require('../lib/orders');
const { isStripeEnabled, createCheckoutSession, retrieveCheckoutSession, verifyWebhook } = require('../lib/stripe');
const { loadCartItems, buildCartLines } = require('./cart');
const { zodDetail } = require('../lib/util');

const router = express.Router();

const checkoutSchema = z.object({
    origin_url: z.string().url(),
    gift_wrap: z.boolean().optional().default(false),
    gift_message: z.string().trim().max(200).optional().nullable(),
});

function fail(res, e, label) {
    if (e instanceof z.ZodError) return res.status(422).json({ detail: zodDetail(e) });
    if (e.name === 'DbNotReadyError') return res.status(503).json({ detail: 'Service is starting up, please retry' });
    console.error(`${label}:`, e);
    res.status(500).json({ detail: 'Internal Server Error' });
}

// Where to send the shopper back to. FRONTEND_URL wins; otherwise the caller's origin (http/https only).
function frontendBase(originUrl) {
    if (process.env.FRONTEND_URL) return process.env.FRONTEND_URL.replace(/\/$/, '');
    const u = new URL(originUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new z.ZodError([{ path: ['origin_url'], message: 'Invalid URL', code: 'custom' }]);
    return u.origin;
}

router.post('/create-session', requireAuth, async (req, res) => {
    try {
        const body = checkoutSchema.parse(req.body);
        const db = getDb();

        const lines = await buildCartLines(db, await loadCartItems(db, req.user.id));
        if (lines.length === 0) return res.status(400).json({ detail: 'Cart is empty' });

        const perProduct = new Map();
        for (const l of lines) perProduct.set(l.product_id, (perProduct.get(l.product_id) || 0) + l.quantity);
        for (const l of lines) {
            if (perProduct.get(l.product_id) > (l.product.stock ?? 0)) {
                return res.status(400).json({ detail: `Not enough stock for ${l.product.name}` });
            }
        }

        const totals = computeTotals(lines, { gift_wrap: body.gift_wrap });
        if (totals.total <= 0) return res.status(400).json({ detail: 'Invalid cart total' });

        // Snapshot what is being bought, so later cart edits can't change the order.
        const items = lines.map(l => ({
            line_id: l.line_id,
            product_id: l.product_id,
            name: l.product.name,
            image: l.product.images?.[0] || null,
            price: l.price,
            quantity: l.quantity,
            size: l.size || null,
            engraving: l.engraving || null,
        }));

        const base = frontendBase(body.origin_url);
        let session_id;
        let url;
        let provider;
        if (isStripeEnabled()) {
            const session = await createCheckoutSession({
                items, totals,
                customerEmail: req.user.email,
                userId: req.user.id,
                successUrl: `${base}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
                cancelUrl: `${base}/checkout`,
            });
            session_id = session.id;
            url = session.url;
            provider = 'stripe';
        } else {
            session_id = `demo_${uuidv4()}`;
            url = `${base}/checkout/success?session_id=${session_id}`;
            provider = 'demo';
        }

        await db.collection('payment_transactions').insertOne({
            id: uuidv4(),
            session_id,
            provider,
            user_id: req.user.id,
            user_email: req.user.email,
            user_name: req.user.name,
            items,
            totals,
            amount: totals.total,
            gift_wrap: body.gift_wrap,
            gift_message: body.gift_wrap ? body.gift_message || null : null,
            currency: PRICING.currency,
            payment_status: 'pending',
            status: 'initiated',
            created_at: new Date().toISOString(),
        });

        res.json({ url, session_id, provider });
    } catch (e) {
        fail(res, e, 'Checkout error');
    }
});

router.get('/status/:session_id', requireAuth, async (req, res) => {
    try {
        const db = getDb();
        const session_id = req.params.session_id;
        // Only the shopper who started the checkout may confirm it.
        const tx = await db.collection('payment_transactions').findOne(
            { session_id, user_id: req.user.id },
            { projection: { _id: 0 } }
        );
        if (!tx) return res.status(404).json({ detail: 'Transaction not found' });

        const reply = (status, payment_status, order_id = null) =>
            res.json({ status, payment_status, amount_total: tx.amount, currency: PRICING.currency, order_id, provider: tx.provider });

        if (tx.payment_status === 'paid') return reply('complete', 'paid', tx.order_id);
        if (tx.status === 'expired') return reply('expired', 'unpaid');

        if (tx.provider === 'demo') {
            const orderId = await finalizeTransaction(db, session_id);
            return reply('complete', 'paid', orderId);
        }

        const session = await retrieveCheckoutSession(session_id);
        if (session.payment_status === 'paid') {
            const orderId = await finalizeTransaction(db, session_id);
            return reply('complete', 'paid', orderId);
        }
        if (session.status === 'expired') {
            await db.collection('payment_transactions').updateOne({ session_id }, { $set: { status: 'expired' } });
            return reply('expired', 'unpaid');
        }
        return reply(session.status || 'open', session.payment_status || 'unpaid');
    } catch (e) {
        fail(res, e, 'Checkout status error');
    }
});

// Stripe webhook: mounted with a raw body parser in index.js.
async function stripeWebhook(req, res) {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    const raw = req.body instanceof Buffer ? req.body.toString('utf8') : '';
    if (!secret) return res.status(400).json({ detail: 'Webhook not configured' });
    if (!verifyWebhook(raw, req.headers['stripe-signature'], secret)) {
        return res.status(400).json({ detail: 'Invalid signature' });
    }
    try {
        const event = JSON.parse(raw);
        const session = event.data?.object;
        if ((event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded')
            && session?.payment_status === 'paid') {
            await finalizeTransaction(getDb(), session.id);
        } else if (event.type === 'checkout.session.expired' && session?.id) {
            await getDb().collection('payment_transactions').updateOne(
                { session_id: session.id, payment_status: { $ne: 'paid' } },
                { $set: { status: 'expired' } }
            );
        }
        res.json({ received: true });
    } catch (e) {
        console.error('Stripe webhook error:', e);
        res.status(500).json({ detail: 'Webhook handling failed' }); // Stripe retries
    }
}

module.exports = router;
module.exports.stripeWebhook = stripeWebhook;
