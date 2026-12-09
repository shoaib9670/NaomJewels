const express = require('express');
const { z } = require('zod');
const { getDb } = require('../config/db');
const { rateLimit } = require('../middleware/rateLimit');

const router = express.Router();

router.post('/', rateLimit({ windowMs: 60_000, max: 5 }), async (req, res) => {
    const parsed = z.object({ email: z.string().trim().email().max(200) }).safeParse(req.body);
    if (!parsed.success) return res.status(422).json({ detail: 'Please enter a valid email address' });
    try {
        const email = parsed.data.email.toLowerCase();
        await getDb().collection('newsletter_subscribers').updateOne(
            { email },
            { $setOnInsert: { email, created_at: new Date().toISOString() } },
            { upsert: true }
        );
        res.json({ message: 'Subscribed' });
    } catch (e) {
        if (e.name === 'DbNotReadyError') return res.status(503).json({ detail: 'Service is starting up, please retry' });
        console.error('Newsletter error:', e);
        res.status(500).json({ detail: 'Internal Server Error' });
    }
});

module.exports = router;
