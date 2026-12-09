const crypto = require('crypto');

// Minimal Stripe client over the REST API (no SDK dependency).
// Payments use Stripe only when STRIPE_API_KEY is a real key; otherwise the store runs in demo mode.

function stripeKey() {
    const key = process.env.STRIPE_API_KEY || '';
    return key.startsWith('sk_') && !key.includes('mock') ? key : null;
}

function isStripeEnabled() {
    return Boolean(stripeKey());
}

// Encodes nested objects/arrays the way Stripe expects: a[b][0][c]=v
function formEncode(obj, prefix, out = new URLSearchParams()) {
    for (const [k, v] of Object.entries(obj)) {
        if (v === undefined || v === null) continue;
        const key = prefix ? `${prefix}[${k}]` : k;
        if (typeof v === 'object') formEncode(v, key, out);
        else out.append(key, String(v));
    }
    return out;
}

async function stripeRequest(method, path, body) {
    const res = await fetch(`https://api.stripe.com/v1${path}`, {
        method,
        headers: {
            Authorization: `Bearer ${stripeKey()}`,
            ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
        },
        body: body ? formEncode(body).toString() : undefined,
    });
    const json = await res.json();
    if (!res.ok) throw new Error(`Stripe ${res.status}: ${json.error?.message || 'request failed'}`);
    return json;
}

const { PRICING } = require('./pricing');

// Stripe takes amounts in the currency's minor unit (paise for INR).
const minorUnits = n => Math.round(n * 100);

function lineItem(name, amount, quantity = 1, image) {
    return {
        quantity,
        price_data: {
            currency: PRICING.currency,
            unit_amount: minorUnits(amount),
            product_data: { name: name.slice(0, 250), ...(image ? { images: [image] } : {}) },
        },
    };
}

async function createCheckoutSession({ items, totals, customerEmail, userId, successUrl, cancelUrl }) {
    const line_items = items.map(i => {
        const opts = [i.size && `Size ${i.size}`, i.engraving && `Engraved`].filter(Boolean).join(', ');
        return lineItem(opts ? `${i.name} (${opts})` : i.name, i.price, i.quantity, i.image);
    });
    if (totals.engraving_total) line_items.push(lineItem('Engraving', totals.engraving_total));
    if (totals.shipping) line_items.push(lineItem('Shipping', totals.shipping));
    if (totals.gift_wrap_fee) line_items.push(lineItem('Gift wrap', totals.gift_wrap_fee));

    return stripeRequest('POST', '/checkout/sessions', {
        mode: 'payment',
        line_items,
        customer_email: customerEmail,
        success_url: successUrl,
        cancel_url: cancelUrl,
        metadata: { user_id: userId },
    });
}

function retrieveCheckoutSession(id) {
    return stripeRequest('GET', `/checkout/sessions/${encodeURIComponent(id)}`);
}

// Verifies the Stripe-Signature header against the raw request body.
function verifyWebhook(rawBody, signatureHeader, secret, toleranceSec = 300) {
    if (!signatureHeader || !secret) return false;
    const parts = Object.fromEntries(
        signatureHeader.split(',').map(p => p.split('=')).filter(p => p.length === 2)
    );
    const t = parts.t;
    const signatures = signatureHeader.split(',').filter(p => p.startsWith('v1=')).map(p => p.slice(3));
    if (!t || signatures.length === 0) return false;
    if (Math.abs(Date.now() / 1000 - Number(t)) > toleranceSec) return false;
    const expected = crypto.createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex');
    return signatures.some(sig =>
        sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
    );
}

module.exports = { isStripeEnabled, createCheckoutSession, retrieveCheckoutSession, verifyWebhook };
