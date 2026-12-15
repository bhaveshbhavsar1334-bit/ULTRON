// api/elevenlabs.js - Vercel Serverless Proxy for ElevenLabs Voice (MbS9nsh44HIwAcjGIOe2)
const DEFAULT_VOICE_ID = 'MbS9nsh44HIwAcjGIOe2';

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
            configured: Boolean(process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_API_KEY.trim())
        });
    }

    if (req.method !== 'POST') {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ error: { message: 'Method not allowed' } });
    }

    const apiKey = (process.env.ELEVENLABS_API_KEY || '').trim();
    if (!apiKey) {
        return res.status(401).json({
            error: {
                message: 'Server ELEVENLABS_API_KEY is not configured in Vercel Environment Variables.'
            }
        });
    }

    let body;
    try {
        body = await readJsonBody(req);
    } catch {
        return res.status(400).json({ error: { message: 'Invalid JSON request body.' } });
    }

    const text = String(body.text || '').trim();
    if (!text) {
        return res.status(400).json({ error: { message: 'Missing text for TTS.' } });
    }

    const voiceId = String(body.voiceId || DEFAULT_VOICE_ID).replace(/[^a-zA-Z0-9_-]/g, '') || DEFAULT_VOICE_ID;
    const primaryModel = String(body.modelId || 'eleven_flash_v2_5').replace(/[^a-zA-Z0-9._-]/g, '');
    const modelsToTry = primaryModel === 'eleven_multilingual_v2'
        ? ['eleven_multilingual_v2']
        : [primaryModel, 'eleven_multilingual_v2'];

    try {
        for (const modelId of modelsToTry) {
            const payload = {
                text,
                model_id: modelId,
                voice_settings: {
                    stability: 0.45,
                    similarity_boost: 0.80,
                    style: 0.20,
                    use_speaker_boost: true
                }
            };
            if (body.languageCode && modelId === 'eleven_flash_v2_5') {
                payload.language_code = String(body.languageCode).slice(0, 5).toLowerCase();
            }

            const upstream = await fetch(
                `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'audio/mpeg',
                        'xi-api-key': apiKey
                    },
                    body: JSON.stringify(payload)
                }
            );

            if (upstream.ok) {
                const audioBuffer = Buffer.from(await upstream.arrayBuffer());
                res.status(200);
                res.setHeader('Content-Type', 'audio/mpeg');
                return res.send(audioBuffer);
            }

            if (upstream.status !== 400 && upstream.status !== 404) {
                const errText = await upstream.text().catch(() => '');
                return res.status(upstream.status).send(errText || JSON.stringify({ error: { message: `ElevenLabs HTTP ${upstream.status}` } }));
            }
        }

        return res.status(502).json({ error: { message: 'ElevenLabs models unavailable.' } });
    } catch (err) {
        return res.status(502).json({ error: { message: err.message || 'Upstream ElevenLabs request failed.' } });
    }
};
