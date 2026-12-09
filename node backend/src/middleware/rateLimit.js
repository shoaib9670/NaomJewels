// Tiny in-memory rate limiter (fine for a single Render instance).
function rateLimit({ windowMs, max, message = 'Too many requests, please slow down' }) {
    const hits = new Map();
    setInterval(() => {
        const now = Date.now();
        for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    }, windowMs).unref();

    return (req, res, next) => {
        const key = req.ip;
        const now = Date.now();
        let entry = hits.get(key);
        if (!entry || entry.reset < now) {
            entry = { count: 0, reset: now + windowMs };
            hits.set(key, entry);
        }
        entry.count += 1;
        if (entry.count > max) {
            res.set('Retry-After', String(Math.ceil((entry.reset - now) / 1000)));
            return res.status(429).json({ detail: message });
        }
        next();
    };
}

module.exports = { rateLimit };
