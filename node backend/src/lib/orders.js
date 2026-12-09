const { v4: uuidv4 } = require('uuid');
const { sendOrderConfirmation } = require('./email');

const ORDER_STATUSES = ['confirmed', 'processing', 'shipped', 'delivered', 'cancelled'];

// Marks a payment transaction paid and turns it into an order, exactly once.
// The order is built from the snapshot taken at checkout, not the cart as it is now.
async function finalizeTransaction(db, sessionId) {
    const now = new Date().toISOString();
    const orderId = uuidv4();

    // Atomic claim: only one caller (status poll, webhook, double request) can flip it to paid.
    const claimed = await db.collection('payment_transactions').findOneAndUpdate(
        { session_id: sessionId, payment_status: { $ne: 'paid' } },
        { $set: { payment_status: 'paid', status: 'complete', paid_at: now, order_id: orderId } },
        { returnDocument: 'after', projection: { _id: 0 } }
    );
    const tx = claimed?.value !== undefined ? claimed.value : claimed; // driver v5 vs v6 shape
    if (!tx) {
        const existing = await db.collection('payment_transactions').findOne({ session_id: sessionId }, { projection: { _id: 0 } });
        return existing?.order_id || null;
    }

    const order = {
        id: orderId,
        user_id: tx.user_id,
        user_email: tx.user_email,
        user_name: tx.user_name,
        items: tx.items,
        subtotal: tx.totals.merchandise,
        engraving_total: tx.totals.engraving_total,
        shipping: tx.totals.shipping,
        gift_wrap: tx.gift_wrap,
        gift_wrap_fee: tx.totals.gift_wrap_fee,
        gift_message: tx.gift_message || null,
        total: tx.totals.total,
        payment_session_id: sessionId,
        payment_provider: tx.provider,
        status: 'confirmed',
        status_history: [{ status: 'confirmed', at: now }],
        tracking_number: null,
        carrier: null,
        created_at: now,
    };
    await db.collection('orders').insertOne(order);

    for (const item of order.items) {
        await db.collection('products').updateOne(
            { id: item.product_id },
            [{ $set: { stock: { $max: [0, { $subtract: ['$stock', item.quantity] }] } } }]
        );
    }
    await db.collection('carts').updateOne(
        { user_id: tx.user_id },
        { $pull: { items: { line_id: { $in: order.items.map(i => i.line_id) } } } }
    );

    sendOrderConfirmation(order).catch(() => {});
    return orderId;
}

module.exports = { finalizeTransaction, ORDER_STATUSES };
