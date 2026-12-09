const { round2 } = require('./util');

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
// ₹1,49,999 style; paise shown only when present.
const formatMoney = n => inr.format(Number(n || 0));

// Single source of truth for currency and fees (Indian rupees).
// The frontend reads these from /api/config and /api/cart.
const PRICING = {
    currency: 'inr',
    free_shipping_threshold: 2999,
    shipping_fee: 99,
    gift_wrap_fee: 199,
    engraving_fee: 499, // per engraved piece
    engraving_max_length: 20,
    max_quantity_per_line: 10,
};

// lines: [{ price, quantity, engraving }]
function computeTotals(lines, { gift_wrap = false } = {}) {
    let merchandise = 0;
    let engraving_total = 0;
    for (const l of lines) {
        merchandise += l.price * l.quantity;
        if (l.engraving) engraving_total += PRICING.engraving_fee * l.quantity;
    }
    merchandise = round2(merchandise);
    engraving_total = round2(engraving_total);
    const shipping = merchandise === 0 || merchandise >= PRICING.free_shipping_threshold ? 0 : PRICING.shipping_fee;
    const gift_wrap_fee = gift_wrap ? PRICING.gift_wrap_fee : 0;
    const total = round2(merchandise + engraving_total + shipping + gift_wrap_fee);
    return { merchandise, engraving_total, shipping, gift_wrap_fee, total };
}

module.exports = { PRICING, computeTotals, formatMoney };
