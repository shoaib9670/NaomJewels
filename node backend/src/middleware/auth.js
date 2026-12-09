const crypto = require('crypto');
const jwt = require('jsonwebtoken');
require('dotenv').config();
const { getDb, DbNotReadyError } = require('../config/db');

let JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
    // Never fall back to a fixed secret: the code is public, so anyone could forge tokens with it.
    JWT_SECRET = crypto.randomBytes(48).toString('hex');
    console.warn('WARNING: JWT_SECRET is not set. Using a random secret; all sessions end when the server restarts.');
}

const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map(e => e.trim().toLowerCase())
    .filter(Boolean);

function isAdmin(user) {
    if (!user) return false;
    return user.role === 'admin' || ADMIN_EMAILS.includes(String(user.email || '').toLowerCase());
}

function publicUser(user) {
    return {
        id: user.id,
        email: user.email,
        name: user.name,
        role: isAdmin(user) ? 'admin' : 'customer',
        auth_provider: user.auth_provider || 'password',
        created_at: user.created_at,
    };
}

async function loadUserFromToken(token) {
    const payload = jwt.verify(token, JWT_SECRET);
    const db = getDb();
    return db.collection('users').findOne({ id: payload.sub }, { projection: { _id: 0, password: 0 } });
}

async function requireAuth(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ detail: "Authentication required" });
    }
    const token = authHeader.slice(7);
    try {
        const user = await loadUserFromToken(token);
        if (!user) return res.status(401).json({ detail: "User not found" });
        req.user = user;
        next();
    } catch (error) {
        // A database outage must not look like a bad token, or the frontend logs the user out.
        if (error instanceof DbNotReadyError) {
            return res.status(503).json({ detail: "Service is starting up, please retry" });
        }
        if (error.name === 'TokenExpiredError') return res.status(401).json({ detail: "Token expired" });
        if (error.name === 'JsonWebTokenError' || error.name === 'NotBeforeError') {
            return res.status(401).json({ detail: "Invalid token" });
        }
        console.error('Auth error:', error);
        return res.status(500).json({ detail: "Internal Server Error" });
    }
}

async function getOptionalUser(req, res, next) {
    const authHeader = req.headers.authorization;
    req.user = null;
    if (authHeader && authHeader.startsWith('Bearer ')) {
        try {
            req.user = (await loadUserFromToken(authHeader.slice(7))) || null;
        } catch {
            req.user = null;
        }
    }
    next();
}

function requireAdmin(req, res, next) {
    if (!isAdmin(req.user)) return res.status(403).json({ detail: "Admin access required" });
    next();
}

module.exports = { requireAuth, getOptionalUser, requireAdmin, isAdmin, publicUser, JWT_SECRET };
