// api/gemini.js - Vercel Serverless Proxy for Gemini Chat, Streaming, Image & TTS
const { Readable } = require('stream');

const ALLOWED_ACTIONS = new Set(['generateContent', 'streamGenerateContent']);
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

async function readJsonBody(req) {
    if (req.body && typeof req.body === 'object') return req.body;
    const chunks = [];
    for await (const chunk of req) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const raw = Buffer.concat(chunks).toString('utf8');
    return raw ? JSON.parse(raw) : {};
}

module.exports = async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');

    if (req.method === 'GET') {
        return res.status(200).json({
            configured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim())
        });
    }

    if (req.method !== 'POST') {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ error: { message: 'Method not allowed' } });
    }

    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
        return res.status(401).json({
            error: {
                message: 'Server GEMINI_API_KEY is not configured in Vercel Environment Variables.'
            }
        });
    }

    let body;
    try {
        body = await readJsonBody(req);
    } catch {
        return res.status(400).json({ error: { message: 'Invalid JSON request body.' } });
    }

    const model = String(body.model || 'gemini-3.5-flash-lite').replace(/[^a-zA-Z0-9._-]/g, '');
    const action = ALLOWED_ACTIONS.has(body.action) ? body.action : 'generateContent';
    const payload = body.payload;

    if (!model || !payload || typeof payload !== 'object') {
        return res.status(400).json({ error: { message: 'Missing model or payload.' } });
    }

    const isStream = action === 'streamGenerateContent';
    const targetUrl = `${GEMINI_BASE}/${encodeURIComponent(model)}:${action}${isStream ? '?alt=sse' : ''}`;

    try {
        const upstream = await fetch(targetUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': apiKey
            },
            body: JSON.stringify(payload)
        });

        if (!isStream || !upstream.ok) {
            const text = await upstream.text();
            res.status(upstream.status);
            res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');
            return res.send(text);
        }

        res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            'Connection': 'keep-alive',
            'X-Accel-Buffering': 'no'
        });

        if (upstream.body) {
            const nodeStream = Readable.fromWeb(upstream.body);
            for await (const chunk of nodeStream) {
                res.write(chunk);
            }
        }
        res.end();
    } catch (err) {
        if (!res.headersSent) {
            return res.status(502).json({ error: { message: err.message || 'Upstream Gemini request failed.' } });
        }
        res.end();
    }
};
