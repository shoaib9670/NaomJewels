const { MongoClient } = require('mongodb');
require('dotenv').config();

const url = process.env.MONGO_URL;
const dbName = process.env.DB_NAME;

let db = null;
let client = null;
let connecting = null;

class DbNotReadyError extends Error {
    constructor() {
        super('Database not connected yet');
        this.name = 'DbNotReadyError';
    }
}

async function ensureIndexes(database) {
    const specs = [
        ['users', { email: 1 }, { unique: true }],
        ['users', { id: 1 }, { unique: true }],
        ['products', { id: 1 }, { unique: true }],
        ['products', { category: 1 }, {}],
        ['carts', { user_id: 1 }, { unique: true }],
        ['wishlists', { user_id: 1 }, { unique: true }],
        ['orders', { user_id: 1, created_at: -1 }, {}],
        ['orders', { id: 1 }, { unique: true }],
        ['payment_transactions', { session_id: 1 }, { unique: true }],
        ['reviews', { product_id: 1, created_at: -1 }, {}],
        ['reviews', { product_id: 1, user_id: 1 }, { unique: true }],
        ['newsletter_subscribers', { email: 1 }, { unique: true }],
        ['chat_history', { session_id: 1, timestamp: -1 }, {}],
    ];
    for (const [coll, keys, opts] of specs) {
        try {
            await database.collection(coll).createIndex(keys, opts);
        } catch (e) {
            // Usually means existing data has duplicates; the app still works without the index.
            console.warn(`Index on ${coll} ${JSON.stringify(keys)} not created: ${e.message}`);
        }
    }
}

// Additive, idempotent backfill so products created before sizes/engraving existed get sensible options.
async function backfillProductOptions(database) {
    const products = database.collection('products');
    await products.updateMany(
        { category: 'rings', sizes: { $exists: false } },
        { $set: { sizes: ['5', '6', '7', '8', '9'] } }
    );
    await products.updateMany({ sizes: { $exists: false } }, { $set: { sizes: [] } });
    await products.updateMany(
        { category: { $in: ['pendants', 'bracelets', 'rings'] }, engravable: { $exists: false } },
        { $set: { engravable: true } }
    );
    await products.updateMany({ engravable: { $exists: false } }, { $set: { engravable: false } });
}

async function connectOnce() {
    client = new MongoClient(url, {
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 5000,
    });
    await client.connect();
    const database = client.db(dbName);
    await ensureIndexes(database);
    await backfillProductOptions(database);
    db = database;
    console.log('Connected successfully to MongoDB');
    return db;
}

// Keeps retrying with backoff, so a slow or failed first connection doesn't leave the server broken until restart.
function connectToDatabase({ retryDelayMs = 2000, maxDelayMs = 30000 } = {}) {
    if (db) return Promise.resolve(db);
    if (connecting) return connecting;
    if (!url) return Promise.reject(new Error('MONGO_URL is not set'));

    connecting = (async () => {
        let delay = retryDelayMs;
        for (;;) {
            try {
                return await connectOnce();
            } catch (err) {
                console.error(`MongoDB connection failed: ${err.message}. Retrying in ${Math.round(delay / 1000)}s`);
                try { await client?.close(); } catch { /* ignore */ }
                await new Promise(r => setTimeout(r, delay));
                delay = Math.min(delay * 2, maxDelayMs);
            }
        }
    })();
    return connecting;
}

function getDb() {
    if (!db) throw new DbNotReadyError();
    return db;
}

function getClient() {
    return client;
}

module.exports = { connectToDatabase, getDb, getClient, DbNotReadyError };
