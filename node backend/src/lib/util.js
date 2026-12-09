// Small shared helpers.

// Query params can arrive as arrays or objects (?a[]=x, ?a[$ne]=x); only accept plain strings.
function str(value) {
    return typeof value === 'string' ? value : undefined;
}

function escapeRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function round2(n) {
    return Math.round(n * 100) / 100;
}

function clampInt(value, { min, max, fallback }) {
    const n = parseInt(value, 10);
    if (Number.isNaN(n)) return fallback;
    return Math.min(max, Math.max(min, n));
}

function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => (
        { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
}

// Email match that ignores case, for accounts registered before emails were lowercased.
function emailQuery(email) {
    return { email: { $regex: `^${escapeRegex(email.trim())}$`, $options: 'i' } };
}

// Sends a zod error as 422 with a readable message (the frontend shows `detail` as text).
function zodDetail(e) {
    const issue = e.errors?.[0];
    if (!issue) return 'Invalid request';
    const field = issue.path?.join('.');
    return field ? `${field}: ${issue.message}` : issue.message;
}

module.exports = { str, escapeRegex, round2, clampInt, escapeHtml, emailQuery, zodDetail };
