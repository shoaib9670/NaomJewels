const { escapeHtml } = require('./util');

// Sends through Resend (https://resend.com) when RESEND_API_KEY and EMAIL_FROM are set; otherwise logs the email.
// Email failures never fail the request that triggered them.
async function sendEmail({ to, subject, html }) {
    const key = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM;
    if (!key || !from) {
        console.log(`[email disabled] to=${to} subject="${subject}"`);
        return { sent: false };
    }
    try {
        const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ from, to: [to], subject, html }),
        });
        if (!res.ok) {
            console.error(`Email to ${to} failed: ${res.status} ${await res.text()}`);
            return { sent: false };
        }
        return { sent: true };
    } catch (e) {
        console.error(`Email to ${to} failed: ${e.message}`);
        return { sent: false };
    }
}

const { formatMoney: money } = require('./pricing');

// The logo is served by the storefront, so it needs FRONTEND_URL; without it the header falls back to text.
function brandHeader() {
    const base = process.env.FRONTEND_URL && process.env.FRONTEND_URL.replace(/\/$/, '');
    const mark = base
        ? `<img src="${base}/brand/logo-gold-on-dark.png" width="140" alt="EMAY Jewels" style="display:block;margin:0 auto;width:140px;height:auto;border:0">`
        : '<span style="font-family:Georgia,serif;font-size:26px;letter-spacing:.3em;color:#D4AF6A">EMAY</span>';
    return `<div style="background:#14100C;padding:24px 20px;text-align:center">${mark}</div>`;
}

function layout(title, body) {
    return `<!doctype html><html><body style="margin:0;background:#F4F0E8;font-family:Helvetica,Arial,sans-serif;color:#15120F">
<div style="max-width:560px;margin:0 auto;padding:32px 20px">
${brandHeader()}
<div style="background:#FBF9F5;padding:28px;border:1px solid #D6CDBE;border-top:0">
<h2 style="font-family:Georgia,serif;font-weight:400;margin:0 0 16px">${escapeHtml(title)}</h2>
${body}
</div>
<p style="font-size:12px;color:#8A8379;text-align:center;margin-top:20px">EMAY Jewels</p>
</div></body></html>`;
}

function orderUrl(order) {
    const base = process.env.FRONTEND_URL;
    return base ? `${base.replace(/\/$/, '')}/orders/${order.id}` : null;
}

function itemsTable(order) {
    const rows = order.items.map(i => {
        const opts = [i.size && `Size ${escapeHtml(i.size)}`, i.engraving && `Engraving: “${escapeHtml(i.engraving)}”`]
            .filter(Boolean).join(' · ');
        return `<tr><td style="padding:8px 0;border-bottom:1px solid #eee">${escapeHtml(i.name)} × ${i.quantity}${opts ? `<br><span style="font-size:12px;color:#888">${opts}</span>` : ''}</td>
<td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right">${money(i.price * i.quantity)}</td></tr>`;
    }).join('');
    const extra = [
        order.engraving_total ? ['Engraving', order.engraving_total] : null,
        ['Shipping', order.shipping],
        order.gift_wrap_fee ? ['Gift wrap', order.gift_wrap_fee] : null,
    ].filter(Boolean).map(([k, v]) => `<tr><td style="padding:4px 0;color:#666">${k}</td><td style="text-align:right;color:#666">${v ? money(v) : 'Free'}</td></tr>`).join('');
    return `<table style="width:100%;border-collapse:collapse;font-size:14px">${rows}${extra}
<tr><td style="padding-top:10px;font-weight:bold">Total</td><td style="padding-top:10px;text-align:right;font-weight:bold">${money(order.total)}</td></tr></table>`;
}

function sendOrderConfirmation(order) {
    const link = orderUrl(order);
    const html = layout('Thank you for your order', `
<p>Hi ${escapeHtml(order.user_name || '')}, we've received your order <b>#${order.id.slice(0, 8)}</b>.</p>
${itemsTable(order)}
${link ? `<p style="margin-top:20px"><a href="${link}" style="color:#8B3A25">Track your order</a></p>` : ''}`);
    return sendEmail({ to: order.user_email, subject: `Order #${order.id.slice(0, 8)} confirmed`, html });
}

const STATUS_COPY = {
    processing: 'Your order is being prepared.',
    shipped: 'Good news: your order is on its way.',
    delivered: 'Your order has been delivered. We hope you love it.',
    cancelled: 'Your order has been cancelled. If you paid, a refund will follow.',
};

function sendOrderStatusUpdate(order) {
    const copy = STATUS_COPY[order.status];
    if (!copy) return Promise.resolve({ sent: false });
    const link = orderUrl(order);
    const tracking = order.tracking_number
        ? `<p>Tracking: <b>${escapeHtml(order.carrier || '')} ${escapeHtml(order.tracking_number)}</b></p>` : '';
    const html = layout(`Order #${order.id.slice(0, 8)}: ${order.status}`, `
<p>${copy}</p>${tracking}
${link ? `<p><a href="${link}" style="color:#8B3A25">View order</a></p>` : ''}`);
    return sendEmail({ to: order.user_email, subject: `Order #${order.id.slice(0, 8)} ${order.status}`, html });
}

module.exports = { sendEmail, sendOrderConfirmation, sendOrderStatusUpdate };
