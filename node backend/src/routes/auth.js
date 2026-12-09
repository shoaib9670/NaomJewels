const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const { z } = require('zod');
const { getDb } = require('../config/db');
const { requireAuth, JWT_SECRET, publicUser } = require('../middleware/auth');
const { rateLimit } = require('../middleware/rateLimit');
const { emailQuery, zodDetail } = require('../lib/util');

const router = express.Router();
const JWT_EXPIRATION_HOURS = 24 * 7;
const authLimiter = rateLimit({ windowMs: 60_000, max: 10, message: 'Too many attempts, please wait a minute' });

const userCreateSchema = z.object({
    email: z.string().trim().email(),
    password: z.string().min(8, 'must be at least 8 characters').max(200),
    name: z.string().trim().min(1).max(100),
});

const userLoginSchema = z.object({
    email: z.string().trim().email(),
    password: z.string().min(1).max(200),
});

function createToken(userId, email) {
    return jwt.sign({ sub: userId, email }, JWT_SECRET, { expiresIn: `${JWT_EXPIRATION_HOURS}h` });
}

function authResponse(user) {
    return { access_token: createToken(user.id, user.email), token_type: 'bearer', user: publicUser(user) };
}

function handleError(res, e, label) {
    if (e instanceof z.ZodError) return res.status(422).json({ detail: zodDetail(e) });
    if (e.name === 'DbNotReadyError') return res.status(503).json({ detail: 'Service is starting up, please retry' });
    console.error(`${label}:`, e);
    res.status(500).json({ detail: 'Internal Server Error' });
}

router.post('/register', authLimiter, async (req, res) => {
    try {
        const body = userCreateSchema.parse(req.body);
        const db = getDb();
        const email = body.email.toLowerCase();

        if (await db.collection('users').findOne(emailQuery(email))) {
            return res.status(400).json({ detail: 'Email already registered' });
        }

        const user = {
            id: uuidv4(),
            email,
            password: await bcrypt.hash(body.password, 10),
            name: body.name,
            role: 'customer',
            auth_provider: 'password',
            created_at: new Date().toISOString(),
        };
        try {
            await db.collection('users').insertOne(user);
        } catch (e) {
            if (e.code === 11000) return res.status(400).json({ detail: 'Email already registered' });
            throw e;
        }
        res.json(authResponse(user));
    } catch (e) {
        handleError(res, e, 'Register error');
    }
});

router.post('/login', authLimiter, async (req, res) => {
    try {
        const body = userLoginSchema.parse(req.body);
        const db = getDb();
        const user = await db.collection('users').findOne(emailQuery(body.email));
        if (user && !user.password) {
            return res.status(401).json({ detail: 'This account uses Google sign-in' });
        }
        if (!user || !(await bcrypt.compare(body.password, user.password))) {
            return res.status(401).json({ detail: 'Invalid email or password' });
        }
        res.json(authResponse(user));
    } catch (e) {
        handleError(res, e, 'Login error');
    }
});

// Google sign-in: the frontend gets an ID token from Google Identity Services and sends it here.
router.post('/google', authLimiter, async (req, res) => {
    try {
        const clientId = process.env.GOOGLE_CLIENT_ID;
        if (!clientId) return res.status(400).json({ detail: 'Google sign-in is not configured' });
        const { credential } = z.object({ credential: z.string().min(10) }).parse(req.body);

        const verify = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
        if (!verify.ok) return res.status(401).json({ detail: 'Google sign-in failed' });
        const info = await verify.json();
        const validIssuer = info.iss === 'accounts.google.com' || info.iss === 'https://accounts.google.com';
        if (info.aud !== clientId || !validIssuer || String(info.email_verified) !== 'true' || !info.email) {
            return res.status(401).json({ detail: 'Google sign-in failed' });
        }

        const db = getDb();
        const email = info.email.toLowerCase();
        let user = await db.collection('users').findOne(emailQuery(email));
        if (!user) {
            user = {
                id: uuidv4(),
                email,
                password: null,
                name: info.name || email.split('@')[0],
                role: 'customer',
                auth_provider: 'google',
                google_sub: info.sub,
                created_at: new Date().toISOString(),
            };
            await db.collection('users').insertOne(user);
        } else if (!user.google_sub) {
            await db.collection('users').updateOne({ id: user.id }, { $set: { google_sub: info.sub } });
        }
        res.json(authResponse(user));
    } catch (e) {
        handleError(res, e, 'Google auth error');
    }
});

router.get('/me', requireAuth, (req, res) => {
    res.json(publicUser(req.user));
});

module.exports = router;
