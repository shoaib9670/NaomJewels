// One-off: convert product prices stored in US dollars to Indian rupees.
//
//   node scripts/convert-prices-to-inr.js            # dry run: prints what would change
//   node scripts/convert-prices-to-inr.js --apply    # writes the changes
//   RATE=88 node scripts/convert-prices-to-inr.js    # exchange rate (default 88)
//
// Converts only products without `currency: 'inr'` (products seeded, created or edited
// after the switch carry that tag), so running it twice never converts twice.
// Prices become the nearest ₹100 minus one (89.99 × 88 → ₹7,899).
// Past orders are left as they are: they record what was charged at the time.
require('dotenv').config();
const { MongoClient } = require('mongodb');

const APPLY = process.argv.includes('--apply');
const RATE = Number(process.env.RATE || 88);
const toInr = usd => Math.max(99, Math.round((usd * RATE) / 100) * 100 - 1);

(async () => {
    if (!process.env.MONGO_URL || !process.env.DB_NAME) {
        console.error('MONGO_URL and DB_NAME must be set (e.g. in .env).');
        process.exit(1);
    }
    const client = new MongoClient(process.env.MONGO_URL);
    await client.connect();
    const products = client.db(process.env.DB_NAME).collection('products');
    const todo = await products.find({ currency: { $ne: 'inr' } }, { projection: { _id: 0, id: 1, name: 1, price: 1, original_price: 1 } }).toArray();

    console.log(`${APPLY ? 'Converting' : 'Dry run —'} ${todo.length} product(s) at ₹${RATE}/$\n`);
    for (const p of todo) {
        const price = toInr(p.price);
        let original = p.original_price ? toInr(p.original_price) : null;
        if (original !== null && original <= price) original = null; // rounding collapsed the discount
        console.log(`${p.name.padEnd(36)} $${p.price} → ₹${price}${p.original_price ? `   (was $${p.original_price} → ${original ? `₹${original}` : 'dropped'})` : ''}`);
        if (APPLY) {
            await products.updateOne(
                { id: p.id, currency: { $ne: 'inr' } },
                { $set: { price, original_price: original, currency: 'inr', updated_at: new Date().toISOString() } }
            );
        }
    }
    if (!APPLY && todo.length) console.log('\nNothing written. Re-run with --apply to convert.');
    await client.close();
})().catch(e => {
    console.error(e);
    process.exit(1);
});
