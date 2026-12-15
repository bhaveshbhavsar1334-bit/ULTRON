// js/chatgptFeatures.js - ChatGPT-Inspired Capabilities for ULTRON
// Modules: Memory & Preferences, Saved Projects/Chats, Live Web Intelligence,
// Isolated Sandbox Code Runner + Chart Renderer, and Canvas Workspace State.

class UltronBrainStore {
    constructor() {
        this.keys = {
            memory: 'ultron_memory_v1',
            instructions: 'ultron_custom_instructions_v1',
            mode: 'ultron_skill_mode_v1',
            language: 'ultron_reply_language_v1',
            threads: 'ultron_saved_threads_v1'
        };

        this.modes = {
            default: {
                label: 'ULTRON (All-Rounder)',
                prompt: 'Balanced intelligent assistant capable of answering anything, executing HUD/browser tasks, coding, writing, and research.'
            },
            coder: {
                label: 'Code Architect',
                prompt: 'Prioritize production-quality code, architecture clarity, edge-case handling, debugging, and offer to open larger code files in Canvas.'
            },
            researcher: {
                label: 'Deep Researcher',
                prompt: 'Use fetch_live_info or deep_research when factual/current context helps, organize findings with clear headings and cited links, and offer Canvas reports.'
            },
            analyst: {
                label: 'Data & Math Analyst',
                prompt: 'Use run_code_analysis for exact math, statistics, and CSV/JSON analysis, and use render_chart whenever visual graphs clarify numbers.'
            },
            writer: {
                label: 'Creative & Doc Writer',
                prompt: 'Craft polished essays, emails, scripts, and stories; use manage_canvas for long-form writing and iterative edits.'
            }
        };

        this.supportedLanguages = {
            english: { label: 'English', bcp47: 'en-IN', script: 'Latin' },
            auto: { label: 'Auto (Match User)', bcp47: 'en-IN', script: 'Auto' },
            hindi: { label: 'Hindi', bcp47: 'hi-IN', script: 'Devanagari (हिन्दी)' },
            marathi: { label: 'Marathi', bcp47: 'mr-IN', script: 'Devanagari (मराठी)' },
            gujarati: { label: 'Gujarati', bcp47: 'gu-IN', script: 'Gujarati (ગુજરાતી)' },
            bengali: { label: 'Bengali', bcp47: 'bn-IN', script: 'Bengali (বাংলা)' },
            tamil: { label: 'Tamil', bcp47: 'ta-IN', script: 'Tamil (தமிழ்)' },
            telugu: { label: 'Telugu', bcp47: 'te-IN', script: 'Telugu (తెలుగు)' },
            kannada: { label: 'Kannada', bcp47: 'kn-IN', script: 'Kannada (ಕನ್ನಡ)' },
            malayalam: { label: 'Malayalam', bcp47: 'ml-IN', script: 'Malayalam (മലയാളം)' },
            punjabi: { label: 'Punjabi', bcp47: 'pa-IN', script: 'Gurmukhi (ਪੰਜਾਬੀ)' },
            odia: { label: 'Odia', bcp47: 'or-IN', script: 'Odia (ଓଡ଼ିଆ)' },
            assamese: { label: 'Assamese', bcp47: 'as-IN', script: 'Assamese (অসমীয়া)' },
            urdu: { label: 'Urdu', bcp47: 'ur-IN', script: 'Perso-Arabic (اردو)' },
            sanskrit: { label: 'Sanskrit', bcp47: 'sa-IN', script: 'Devanagari (संस्कृतम्)' },
            konkani: { label: 'Konkani', bcp47: 'kok-IN', script: 'Devanagari (कोंकणी)' },
            maithili: { label: 'Maithili', bcp47: 'mai-IN', script: 'Devanagari (मैथिली)' },
            dogri: { label: 'Dogri', bcp47: 'doi-IN', script: 'Devanagari (डोगरी)' },
            bodo: { label: 'Bodo', bcp47: 'brx-IN', script: 'Devanagari (बर\')' },
            manipuri: { label: 'Manipuri (Meitei)', bcp47: 'mni-IN', script: 'Meetei Mayek (ꯃꯩꯇꯩꯂꯣꯟ)' },
            santali: { label: 'Santali', bcp47: 'sat-IN', script: 'Ol Chiki (ᱥᱟᱱᱛᱟᱲᱤ)' },
            sindhi: { label: 'Sindhi', bcp47: 'sd-IN', script: 'Perso-Arabic / Devanagari (سنڌي)' },
            kashmiri: { label: 'Kashmiri', bcp47: 'ks-IN', script: 'Perso-Arabic / Devanagari (کٲشُر)' },
            nepali: { label: 'Nepali', bcp47: 'ne-IN', script: 'Devanagari (नेपाली)' }
        };
    }

    readJson(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch {
            return fallback;
        }
    }

    writeJson(key, val) {
        try {
            localStorage.setItem(key, JSON.stringify(val));
        } catch (err) {
            console.warn('Storage write warning:', err);
        }
    }

    // --- Memory ---
    getMemories() {
        const list = this.readJson(this.keys.memory, []);
        return Array.isArray(list) ? list : [];
    }

    addMemory(fact) {
        const cleaned = String(fact || '').trim();
        if (!cleaned) return { success: false, error: 'Memory fact cannot be empty.' };
        const memories = this.getMemories();
        if (!memories.some(m => m.text.toLowerCase() === cleaned.toLowerCase())) {
            memories.push({ text: cleaned, savedAt: new Date().toISOString() });
            this.writeJson(this.keys.memory, memories);
        }
        return { success: true, total: memories.length, saved: cleaned };
    }

    deleteMemory(index) {
        const memories = this.getMemories();
        const idx = Number(index) - 1;
        if (isNaN(idx) || idx < 0 || idx >= memories.length) {
            return { success: false, error: 'Invalid memory number.' };
        }
        const [removed] = memories.splice(idx, 1);
        this.writeJson(this.keys.memory, memories);
        return { success: true, deleted: removed.text };
    }

    clearMemories() {
        this.writeJson(this.keys.memory, []);
        return { success: true, message: 'All memories cleared.' };
    }

    // --- Custom Instructions, Mode, Language ---
    getCustomInstructions() {
        try {
            return localStorage.getItem(this.keys.instructions) || '';
        } catch {
            return '';
        }
    }

    setCustomInstructions(text) {
        try {
            localStorage.setItem(this.keys.instructions, String(text || '').trim());
        } catch {
            // Ignore storage errors
        }
    }

    getMode() {
        try {
            const m = localStorage.getItem(this.keys.mode);
            return m && this.modes[m] ? m : 'default';
        } catch {
            return 'default';
        }
    }

    setMode(modeKey) {
        if (!this.modes[modeKey]) return;
        try {
            localStorage.setItem(this.keys.mode, modeKey);
        } catch {
            // Ignore
        }
    }

    getLanguage() {
        try {
            const lang = localStorage.getItem(this.keys.language);
            return lang && this.supportedLanguages[lang] ? lang : 'english';
        } catch {
            return 'english';
        }
    }

    getLanguageMeta(langKey = null) {
        const key = langKey || this.getLanguage();
        return this.supportedLanguages[key] || this.supportedLanguages.english;
    }

    setLanguage(lang) {
        if (!this.supportedLanguages[lang]) return;
        try {
            localStorage.setItem(this.keys.language, lang);
        } catch {
            // Ignore
        }
    }

    // --- Saved Project Threads ---
    getThreads() {
        const list = this.readJson(this.keys.threads, []);
        return Array.isArray(list) ? list : [];
    }

    saveThread(name, history) {
        const title = String(name || '').trim() || `Project ${new Date().toLocaleString()}`;
        const threads = this.getThreads();
        const existingIdx = threads.findIndex(t => t.title.toLowerCase() === title.toLowerCase());
        const record = {
            id: existingIdx >= 0 ? threads[existingIdx].id : Date.now(),
            title,
            updatedAt: new Date().toISOString(),
            history: Array.isArray(history) ? history : []
        };
        if (existingIdx >= 0) {
            threads[existingIdx] = record;
        } else {
            threads.unshift(record);
        }
        this.writeJson(this.keys.threads, threads.slice(0, 20));
        return record;
    }

    deleteThread(id) {
        const threads = this.getThreads().filter(t => String(t.id) !== String(id));
        this.writeJson(this.keys.threads, threads);
    }
}

class UltronWebResearch {
    async searchWikipedia(query, limit = 4) {
        const q = encodeURIComponent(String(query || '').trim());
        const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${q}&srlimit=${limit}&format=json&origin=*`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Wikipedia HTTP ${res.status}`);
        const data = await res.json();
        const items = data?.query?.search || [];
        return items.map(item => ({
            title: item.title,
            snippet: String(item.snippet || '').replace(/<[^>]+>/g, ''),
            url: `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/\s+/g, '_'))}`
        }));
    }

    async fetchWeather(city) {
        const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`;
        const geoRes = await fetch(geoUrl);
        if (!geoRes.ok) throw new Error(`Geocoding HTTP ${geoRes.status}`);
        const geo = await geoRes.json();
        const place = geo?.results?.[0];
        if (!place) return { error: `Location "${city}" not found.` };

        const wxUrl = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current_weather=true&daily=temperature_2m_max,temperature_2m_min&timezone=auto`;
        const wxRes = await fetch(wxUrl);
        if (!wxRes.ok) throw new Error(`Weather HTTP ${wxRes.status}`);
        const wx = await wxRes.json();

        return {
            location: `${place.name}, ${place.country || ''}`.trim(),
            temperature_c: wx?.current_weather?.temperature,
            windspeed_kmh: wx?.current_weather?.windspeed,
            today_max_c: wx?.daily?.temperature_2m_max?.[0],
            today_min_c: wx?.daily?.temperature_2m_min?.[0],
            source: 'https://open-meteo.com/'
        };
    }

    async searchTechNews(query, limit = 5) {
        const q = encodeURIComponent(String(query || 'AI').trim());
        const url = `https://hn.algolia.com/api/v1/search?query=${q}&tags=story&hitsPerPage=${limit}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`News HTTP ${res.status}`);
        const data = await res.json();
        return (data?.hits || []).map(h => ({
            title: h.title,
            points: h.points,
            author: h.author,
            created_at: h.created_at,
            url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`
        }));
    }

    async searchGithub(query, limit = 5) {
        const q = encodeURIComponent(String(query || '').trim());
        const url = `https://api.github.com/search/repositories?q=${q}&sort=stars&per_page=${limit}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`GitHub HTTP ${res.status}`);
        const data = await res.json();
        return (data?.items || []).map(repo => ({
            name: repo.full_name,
            stars: repo.stargazers_count,
            language: repo.language,
            description: repo.description,
            url: repo.html_url
        }));
    }
}

class UltronSandbox {
    constructor() {
        this.uploadedDataText = '';
    }

    setUploadedDataContext(text) {
        this.uploadedDataText = String(text || '');
    }

    async runJavaScript(code, timeoutMs = 3000) {
        const rawCode = String(code || '').trim();
        if (!rawCode) return { success: false, error: 'No code provided.' };

        // Browser isolated Web Worker execution (no DOM/storage/window access)
        if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
            const workerSource = `
                self.onmessage = function(e) {
                    const logs = [];
                    const console = {
                        log: (...args) => logs.push(args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ')),
                        error: (...args) => logs.push('ERR: ' + args.map(String).join(' '))
                    };
                    const DATA_TEXT = e.data.dataText || '';
                    try {
                        const fn = new Function('console', 'DATA_TEXT', '"use strict";\\n' + e.data.code);
                        const result = fn(console, DATA_TEXT);
                        self.postMessage({ success: true, result, logs });
                    } catch (err) {
                        self.postMessage({ success: false, error: err && err.message ? err.message : String(err), logs });
                    }
                };
            `;
            const blob = new Blob([workerSource], { type: 'application/javascript' });
            const workerUrl = URL.createObjectURL(blob);
            const worker = new Worker(workerUrl);

            return await new Promise(resolve => {
                const timer = setTimeout(() => {
                    worker.terminate();
                    URL.revokeObjectURL(workerUrl);
                    resolve({ success: false, error: `Execution timed out after ${timeoutMs}ms.` });
                }, timeoutMs);

                worker.onmessage = (ev) => {
                    clearTimeout(timer);
                    worker.terminate();
                    URL.revokeObjectURL(workerUrl);
                    resolve(ev.data);
                };
                worker.onerror = (err) => {
                    clearTimeout(timer);
                    worker.terminate();
                    URL.revokeObjectURL(workerUrl);
                    resolve({ success: false, error: err.message || 'Worker runtime error.' });
                };

                worker.postMessage({ code: rawCode, dataText: this.uploadedDataText });
            });
        }

        // Fallback for Node test environments without Web Worker
        try {
            const vm = require('vm');
            const logs = [];
            const sandbox = {
                DATA_TEXT: this.uploadedDataText,
                Math, JSON, Date, Array, Object, Number, String, Boolean,
                console: {
                    log: (...args) => logs.push(args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' '))
                }
            };
            const wrapped = `(function(){ ${rawCode} })()`;
            const result = vm.runInNewContext(wrapped, sandbox, { timeout: timeoutMs });
            return { success: true, result, logs };
        } catch (err) {
            return { success: false, error: err.message };
        }
    }

    renderChartToDataUrl({ type = 'bar', title = 'ULTRON Data Chart', labels = [], values = [] }) {
        if (typeof document === 'undefined') {
            return { success: false, error: 'Canvas rendering requires a browser environment.' };
        }
        const safeLabels = Array.isArray(labels) ? labels.map(String) : [];
        const safeValues = Array.isArray(values) ? values.map(v => Number(v) || 0) : [];
        if (safeLabels.length === 0 || safeValues.length === 0) {
            return { success: false, error: 'Chart requires non-empty labels and numeric values.' };
        }

        const width = 800;
        const height = 460;
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');

        // Dark futuristic HUD background
        ctx.fillStyle = '#06101a';
        ctx.fillRect(0, 0, width, height);
        ctx.strokeStyle = 'rgba(0, 210, 255, 0.35)';
        ctx.lineWidth = 2;
        ctx.strokeRect(10, 10, width - 20, height - 20);

        // Title
        ctx.fillStyle = '#00d2ff';
        ctx.font = 'bold 20px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(title || 'Chart'), width / 2, 44);

        const palette = ['#00d2ff', '#00ff87', '#3a86ff', '#ffbe0b', '#ff006e', '#8338ec', '#fb5607'];
        const count = Math.min(safeLabels.length, safeValues.length);

        if (type === 'pie') {
            const total = safeValues.slice(0, count).reduce((a, b) => a + Math.max(0, b), 0) || 1;
            const cx = width * 0.36;
            const cy = height * 0.56;
            const radius = 140;
            let startAngle = -Math.PI / 2;

            for (let i = 0; i < count; i++) {
                const val = Math.max(0, safeValues[i]);
                const slice = (val / total) * Math.PI * 2;
                ctx.beginPath();
                ctx.moveTo(cx, cy);
                ctx.arc(cx, cy, radius, startAngle, startAngle + slice);
                ctx.closePath();
                ctx.fillStyle = palette[i % palette.length];
                ctx.fill();
                startAngle += slice;

                // Legend
                const ly = 110 + i * 28;
                ctx.fillStyle = palette[i % palette.length];
                ctx.fillRect(width * 0.62, ly - 12, 14, 14);
                ctx.fillStyle = '#e0fbfc';
                ctx.font = '14px sans-serif';
                ctx.textAlign = 'left';
                const pct = ((val / total) * 100).toFixed(1);
                ctx.fillText(`${safeLabels[i].slice(0, 18)}: ${val} (${pct}%)`, width * 0.65, ly);
            }
        } else {
            const padL = 70;
            const padR = 40;
            const padT = 75;
            const padB = 70;
            const plotW = width - padL - padR;
            const plotH = height - padT - padB;
            const maxVal = Math.max(1, ...safeValues.slice(0, count));

            // Grid lines
            ctx.strokeStyle = 'rgba(0, 210, 255, 0.14)';
            ctx.lineWidth = 1;
            ctx.font = '12px sans-serif';
            ctx.fillStyle = '#8d99ae';
            ctx.textAlign = 'right';
            for (let g = 0; g <= 4; g++) {
                const gy = padT + (plotH * g) / 4;
                const gv = ((maxVal * (4 - g)) / 4).toFixed(maxVal >= 10 ? 0 : 1);
                ctx.beginPath();
                ctx.moveTo(padL, gy);
                ctx.lineTo(padL + plotW, gy);
                ctx.stroke();
                ctx.fillText(gv, padL - 8, gy + 4);
            }

            // Axes
            ctx.strokeStyle = 'rgba(0, 210, 255, 0.5)';
            ctx.beginPath();
            ctx.moveTo(padL, padT);
            ctx.lineTo(padL, padT + plotH);
            ctx.lineTo(padL + plotW, padT + plotH);
            ctx.stroke();

            const slotW = plotW / count;
            if (type === 'line') {
                ctx.strokeStyle = '#00d2ff';
                ctx.lineWidth = 3;
                ctx.beginPath();
                for (let i = 0; i < count; i++) {
                    const x = padL + slotW * (i + 0.5);
                    const y = padT + plotH - (Math.max(0, safeValues[i]) / maxVal) * plotH;
                    if (i === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                }
                ctx.stroke();
            }

            for (let i = 0; i < count; i++) {
                const val = Math.max(0, safeValues[i]);
                const barH = (val / maxVal) * plotH;
                const x = padL + slotW * i + slotW * 0.18;
                const bw = slotW * 0.64;
                const y = padT + plotH - barH;

                if (type === 'line') {
                    const cx = padL + slotW * (i + 0.5);
                    ctx.fillStyle = '#00ff87';
                    ctx.beginPath();
                    ctx.arc(cx, y, 5, 0, Math.PI * 2);
                    ctx.fill();
                } else {
                    ctx.fillStyle = palette[i % palette.length];
                    ctx.fillRect(x, y, bw, barH);
                }

                // Value label & X label
                ctx.fillStyle = '#e0fbfc';
                ctx.textAlign = 'center';
                ctx.font = '12px sans-serif';
                ctx.fillText(String(val), padL + slotW * (i + 0.5), y - 8);
                ctx.fillStyle = '#8d99ae';
                ctx.fillText(safeLabels[i].slice(0, 12), padL + slotW * (i + 0.5), padT + plotH + 22);
            }
        }

        return {
            success: true,
            src: canvas.toDataURL('image/png'),
            title
        };
    }
}

class UltronCanvasWorkspace {
    constructor() {
        this.title = 'Untitled Document';
        this.language = 'markdown';
        this.content = '';
        this.historyStack = [];
    }

    pushUndo() {
        if (this.content) {
            this.historyStack.push(this.content);
            if (this.historyStack.length > 20) this.historyStack.shift();
        }
    }

    write({ title, content, language }) {
        this.pushUndo();
        if (title) this.title = String(title);
        if (language) this.language = String(language);
        this.content = String(content || '');
        this.syncUi();
        return { success: true, title: this.title, language: this.language, length: this.content.length };
    }

    append(text) {
        this.pushUndo();
        this.content = this.content ? `${this.content}\n${text}` : String(text || '');
        this.syncUi();
        return { success: true, length: this.content.length };
    }

    replace(target, replacement) {
        if (!this.content.includes(target)) {
            return { success: false, error: 'Target snippet not found in Canvas.' };
        }
        this.pushUndo();
        this.content = this.content.replace(target, replacement);
        this.syncUi();
        return { success: true, length: this.content.length };
    }

    undo() {
        if (this.historyStack.length === 0) return { success: false, error: 'Nothing to undo.' };
        this.content = this.historyStack.pop();
        this.syncUi();
        return { success: true, length: this.content.length };
    }

    syncUi() {
        if (window.uiManager && window.uiManager.syncCanvasPanel) {
            window.uiManager.syncCanvasPanel(this);
        }
    }
}

class UltronCalendarStore {
    constructor() {
        this.storageKey = 'ultron_calendar_events_v1';
    }

    formatDateKey(dateObj = new Date()) {
        const y = dateObj.getFullYear();
        const m = String(dateObj.getMonth() + 1).padStart(2, '0');
        const d = String(dateObj.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    normalizeDate(rawDate) {
        const str = String(rawDate || '').trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
        const parsed = new Date(str);
        if (!isNaN(parsed.getTime())) {
            return this.formatDateKey(parsed);
        }
        return this.formatDateKey(new Date());
    }

    loadAll() {
        try {
            const raw = localStorage.getItem(this.storageKey);
            const parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }

    saveAll(events) {
        try {
            localStorage.setItem(this.storageKey, JSON.stringify(events));
        } catch (err) {
            console.warn('Calendar storage error:', err);
        }
    }

    sortEvents(events) {
        return [...events].sort((a, b) => {
            const cmpDate = String(a.date).localeCompare(String(b.date));
            if (cmpDate !== 0) return cmpDate;
            return String(a.time || '23:59').localeCompare(String(b.time || '23:59'));
        });
    }

    getEvents(dateStr = null) {
        const all = this.sortEvents(this.loadAll());
        if (!dateStr) return all;
        const key = this.normalizeDate(dateStr);
        return all.filter(ev => ev.date === key);
    }

    getUpcoming(limit = 10) {
        const today = this.formatDateKey(new Date());
        return this.sortEvents(this.loadAll())
            .filter(ev => ev.date >= today)
            .slice(0, limit);
    }

    addEvent({ date, time = '', title, notes = '', category = 'personal' } = {}) {
        const cleanTitle = String(title || '').trim();
        if (!cleanTitle) {
            return { success: false, error: 'Event title is required.' };
        }
        const dateKey = this.normalizeDate(date);
        const cleanCategory = ['personal', 'work', 'meeting', 'reminder'].includes(String(category).toLowerCase())
            ? String(category).toLowerCase()
            : 'personal';

        const events = this.loadAll();
        const event = {
            id: Date.now() + Math.floor(Math.random() * 1000),
            date: dateKey,
            time: String(time || '').trim(),
            title: cleanTitle,
            notes: String(notes || '').trim(),
            category: cleanCategory,
            createdAt: new Date().toISOString()
        };
        events.push(event);
        this.saveAll(events);
        return { success: true, event };
    }

    deleteEvent(eventId) {
        const events = this.loadAll();
        const targetId = String(eventId);
        const next = events.filter(ev => String(ev.id) !== targetId);
        if (next.length === events.length) {
            return { success: false, error: 'Event ID not found.' };
        }
        this.saveAll(next);
        return { success: true, deleted_id: eventId };
    }

    clearEvents(dateStr = null) {
        if (!dateStr) {
            this.saveAll([]);
            return { success: true, message: 'All calendar events cleared.' };
        }
        const key = this.normalizeDate(dateStr);
        const remaining = this.loadAll().filter(ev => ev.date !== key);
        this.saveAll(remaining);
        return { success: true, date: key, message: `Cleared events on ${key}.` };
    }

    exportToIcs(events = null) {
        const list = events || this.getEvents();
        const lines = [
            'BEGIN:VCALENDAR',
            'VERSION:2.0',
            'PRODID:-//ULTRON AI//HUD Calendar//EN'
        ];
        for (const ev of list) {
            const ymd = ev.date.replace(/-/g, '');
            const hm = /^\d{2}:\d{2}/.test(ev.time) ? ev.time.slice(0, 5).replace(':', '') + '00' : '090000';
            lines.push('BEGIN:VEVENT');
            lines.push(`UID:ultron-${ev.id}@ultron-hud`);
            lines.push(`DTSTART:${ymd}T${hm}`);
            lines.push(`SUMMARY:${ev.title.replace(/\r?\n/g, ' ')}`);
            if (ev.notes) lines.push(`DESCRIPTION:${ev.notes.replace(/\r?\n/g, ' ')}`);
            lines.push('END:VEVENT');
        }
        lines.push('END:VCALENDAR');
        return lines.join('\r\n');
    }
}

window.ultronBrain = new UltronBrainStore();
window.ultronWeb = new UltronWebResearch();
window.ultronSandbox = new UltronSandbox();
window.ultronCanvas = new UltronCanvasWorkspace();
window.ultronCalendar = new UltronCalendarStore();
