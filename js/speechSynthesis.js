// js/speechSynthesis.js - ULTRON Single-Voice Deep Baritone Neural Engine

class SpeechSynth {
    constructor() {
        this.synth = window.speechSynthesis;
        this.voice = null;
        this.isMuted = false;
        this.roboticFxEnabled = true;

        this.ttsModels = [
            'gemini-3.8-flash-lite-tts',
            'gemini-3.1-flash-tts-preview',
            'gemini-3.8-flash-tts',
            'gemini-2.5-flash-preview-tts'
        ];
        // 'Charon' = deep, calm, steady baritone narrator voice matching ElevenLabs Aaditya (MbS9nsh44HIwAcjGIOe2)
        this.ttsVoiceName = 'Charon';
        this.ttsCooldowns = {};

        this.audioCtx = null;
        this.activeSources = [];
        this.currentSpeakToken = 0;

        this.preferredLocaleHint = null;
        this.hindiVoice = null;
        this.voicesByLocale = {};
        if (this.synth && this.synth.onvoiceschanged !== undefined) {
            this.synth.onvoiceschanged = () => this.initVoice(true);
        }
        setTimeout(() => this.initVoice(true), 300);
    }

    setPreferredLocaleHint(locale) {
        this.preferredLocaleHint = locale || null;
    }

    isKnownFemaleVoice(voice) {
        const name = (voice && voice.name) ? voice.name : '';
        return /(female|woman|zira|heera|kalpana|swara|neerja|hazel|susan|aria|jenny|samantha|victoria|karen|tessa|moira|fiona|serena|veena|lekha|kanya|alice|mei-jia|google us english|google हिन्दी|google hindi|aarohi|dhwani|tanishaa|pallavi|shruti|sapna|sobha|vijaya|meera|ananya)/i.test(name);
    }

    detectSpeechLocale(text) {
        const str = String(text || '');
        const hint = this.preferredLocaleHint;

        const scriptBuckets = [
            ['ta-IN', (str.match(/[\u0B80-\u0BFF]/g) || []).length],
            ['te-IN', (str.match(/[\u0C00-\u0C7F]/g) || []).length],
            ['kn-IN', (str.match(/[\u0C80-\u0CFF]/g) || []).length],
            ['ml-IN', (str.match(/[\u0D00-\u0D7F]/g) || []).length],
            ['gu-IN', (str.match(/[\u0A80-\u0AFF]/g) || []).length],
            ['pa-IN', (str.match(/[\u0A00-\u0A7F]/g) || []).length],
            ['or-IN', (str.match(/[\u0B00-\u0B7F]/g) || []).length],
            ['bn-IN', (str.match(/[\u0980-\u09FF]/g) || []).length],
            ['mni-IN', (str.match(/[\uABC0-\uABFF]/g) || []).length],
            ['sat-IN', (str.match(/[\u1C50-\u1C7F]/g) || []).length],
            ['ur-IN', (str.match(/[\u0600-\u06FF]/g) || []).length],
            ['hi-IN', (str.match(/[\u0900-\u097F]/g) || []).length]
        ];
        scriptBuckets.sort((a, b) => b[1] - a[1]);
        const [topLocale, topCount] = scriptBuckets[0];

        if (topCount > 0) {
            if (topLocale === 'bn-IN') {
                if (/[\u09F0\u09F1]/.test(str) || hint === 'as-IN') return 'as-IN';
                return 'bn-IN';
            }
            if (topLocale === 'ur-IN') {
                if (hint === 'ks-IN' || hint === 'sd-IN') return hint;
                return 'ur-IN';
            }
            if (topLocale === 'hi-IN') {
                if (hint && ['mr-IN', 'sa-IN', 'ne-IN', 'kok-IN', 'mai-IN', 'doi-IN', 'brx-IN', 'ks-IN', 'sd-IN', 'hi-IN'].includes(hint)) {
                    return hint;
                }
                if (/ळ/.test(str) || /(आहे|नाही|तुम्ही|माझे|मध्ये|कसे|येथे)/.test(str)) return 'mr-IN';
                return 'hi-IN';
            }
            return topLocale;
        }

        return hint === 'en-IN' ? 'en-IN' : 'en-US';
    }

    initVoice(forceRefresh = false) {
        if ((!forceRefresh && this.voice) || !this.synth) return;
        const voices = this.synth.getVoices();
        if (voices.length === 0) return;

        const isMaleAllowed = (v) => !this.isKnownFemaleVoice(v);

        // Strictly prefer male deep baritone voices; never pick female Google US English / Google Hindi / Zira
        const maleEnglish =
            voices.find(v => v.name.includes('Google UK English Male')) ||
            voices.find(v => v.name.includes('Microsoft Prabhat') && isMaleAllowed(v)) ||
            voices.find(v => v.name.includes('Microsoft George') && isMaleAllowed(v)) ||
            voices.find(v => v.name.includes('Microsoft Ryan') && isMaleAllowed(v)) ||
            voices.find(v => v.name.includes('Microsoft Andrew') && isMaleAllowed(v)) ||
            voices.find(v => v.name.includes('Microsoft Brian') && isMaleAllowed(v)) ||
            voices.find(v => v.name.includes('Microsoft Christopher') && isMaleAllowed(v)) ||
            voices.find(v => v.name.includes('Microsoft Steffan') && isMaleAllowed(v)) ||
            voices.find(v => v.name.includes('Microsoft Guy') && isMaleAllowed(v)) ||
            voices.find(v => v.name.includes('Microsoft Ravi') && isMaleAllowed(v)) ||
            voices.find(v => v.name.includes('Microsoft David') && isMaleAllowed(v)) ||
            voices.find(v => v.name.includes('Microsoft Mark') && isMaleAllowed(v)) ||
            voices.find(v => /\b(daniel|alex|rishi|male)\b/i.test(v.name) && isMaleAllowed(v)) ||
            voices.find(v => v.lang.toLowerCase().startsWith('en') && isMaleAllowed(v)) ||
            voices.find(v => isMaleAllowed(v));

        this.voice = maleEnglish || voices[0];
        this.hindiVoice =
            voices.find(v => v.name.includes('Microsoft Madhur') && isMaleAllowed(v)) ||
            voices.find(v => v.name.includes('Microsoft Hemant') && isMaleAllowed(v)) ||
            voices.find(v => v.name.includes('Microsoft Prabhat') && isMaleAllowed(v)) ||
            voices.find(v => v.lang.toLowerCase().startsWith('hi') && isMaleAllowed(v)) ||
            null;

        // Index best male-preferred voice for every Indian language locale
        const indianMaleHints = {
            'hi': ['Madhur', 'Hemant'],
            'mr': ['Manohar'],
            'gu': ['Niranjan'],
            'bn': ['Bashkar', 'Tanmay', 'Santanu'],
            'as': ['Bashkar', 'Tanmay', 'Santanu'],
            'ta': ['Valluvar', 'Kumar'],
            'te': ['Mohan'],
            'kn': ['Gagan'],
            'ml': ['Midhun'],
            'pa': ['Ojas'],
            'or': ['Sukant'],
            'ur': ['Asad', 'Salman'],
            'sa': ['Madhur', 'Hemant'],
            'ne': ['Hemkanta', 'Sagar', 'Madhur'],
            'kok': ['Manohar', 'Madhur'],
            'mai': ['Madhur', 'Hemant'],
            'doi': ['Madhur', 'Hemant'],
            'brx': ['Madhur', 'Bashkar'],
            'en': ['Prabhat', 'Ravi', 'Google UK English Male', 'David', 'Mark', 'George', 'Ryan']
        };

        const map = {};
        for (const [prefix, preferredNames] of Object.entries(indianMaleHints)) {
            const langPrefix = prefix === 'as' ? 'bn' : prefix;
            const localeMale =
                voices.find(v => preferredNames.some(n => v.name.includes(n)) && isMaleAllowed(v)) ||
                voices.find(v => v.lang.toLowerCase().startsWith(prefix) && isMaleAllowed(v)) ||
                (langPrefix !== prefix ? voices.find(v => v.lang.toLowerCase().startsWith(langPrefix) && isMaleAllowed(v)) : null);

            if (localeMale) {
                map[prefix] = localeMale;
            } else if (prefix !== 'hi' && prefix !== 'en') {
                // For regional Indian languages without an installed male voice, use the native script voice so pronunciation remains accurate
                const regionalAny = voices.find(v => v.lang.toLowerCase().startsWith(prefix)) ||
                    (langPrefix !== prefix ? voices.find(v => v.lang.toLowerCase().startsWith(langPrefix)) : null);
                if (regionalAny) map[prefix] = regionalAny;
            }
        }
        this.voicesByLocale = map;
    }

    pickVoiceForLocale(locale) {
        const prefix = String(locale || 'en-US').split('-')[0].toLowerCase();
        if (prefix === 'hi') return this.hindiVoice || this.voice;
        if (prefix === 'en') return this.voice;
        return this.voicesByLocale[prefix] || this.hindiVoice || this.voice;
    }

    ensureAudioContext() {
        if (!this.audioCtx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (AudioCtx) {
                this.audioCtx = new AudioCtx();
            }
        }
        if (this.audioCtx && this.audioCtx.state === 'suspended') {
            this.audioCtx.resume().catch(() => { });
        }
        return this.audioCtx;
    }

    unlockAudio() {
        this.ensureAudioContext();
    }

    setMuted(muted) {
        this.isMuted = Boolean(muted);
        if (this.isMuted) {
            this.stop();
        }
        return this.isMuted;
    }

    toggleMute() {
        return this.setMuted(!this.isMuted);
    }

    stop() {
        this.currentSpeakToken++;
        this.activeSources.forEach(src => {
            try {
                src.stop();
                src.disconnect();
            } catch {
                // Ignore already-stopped nodes
            }
        });
        this.activeSources = [];

        if (window.uiManager && window.uiManager.clearVoiceAnalyser) {
            window.uiManager.clearVoiceAnalyser();
        }
        if (this.synth) {
            this.synth.cancel();
        }
        if (window.uiManager && window.uiManager.stateLabel && window.uiManager.stateLabel.textContent === 'RESPONDING') {
            window.uiManager.setCoreState('IDLE');
        }
    }

    formatForSpeech(text) {
        if (!text) return '';
        const hasIndic = /[\u0900-\u0DFF\u0600-\u06FF\uABC0-\uABFF\u1C50-\u1C7F]/.test(text);
        return String(text)
            .replace(/```[\s\S]*?```/g, (block) => {
                if (block.length <= 140) {
                    return ' ' + block.replace(/```[a-zA-Z0-9_-]*\n?/, '').replace(/```/g, '') + ' ';
                }
                return hasIndic ? ' कोड स्क्रीन पर दिखाया गया है। ' : ' Code snippet displayed on screen. ';
            })
            .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
            .replace(/https?:\/\/\S+/g, hasIndic ? ' ' : 'link')
            // Strip decorative emojis/pictographs that interrupt Indian script pronunciation
            .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
            .replace(/([A-Za-z0-9])\s*&\s*([A-Za-z0-9])/g, '$1 and $2')
            .replace(/\.\.\.|[—–]/g, ', ')
            .replace(/\|/g, ', ')
            .replace(/(^|\s)[-*•]+(?=\s)/g, '$1')
            .replace(/[`*_~#>]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    splitSpeechChunks(text, maxLen = 420) {
        const cleaned = String(text || '').trim();
        if (!cleaned) return [];
        if (cleaned.length <= maxLen) return [cleaned];

        const sentences = cleaned.split(/(?<=[.!?।॥۔؟])\s+/);
        const chunks = [];
        let current = '';

        const pushPiece = (piece) => {
            if (!piece) return;
            if (piece.length <= maxLen) {
                chunks.push(piece);
                return;
            }
            const words = piece.split(/\s+/);
            let line = '';
            for (const w of words) {
                if ((line ? line.length + 1 : 0) + w.length > maxLen && line) {
                    chunks.push(line);
                    line = w;
                } else {
                    line = line ? `${line} ${w}` : w;
                }
            }
            if (line) chunks.push(line);
        };

        for (const s of sentences) {
            if (!s) continue;
            if ((current ? current.length + 1 : 0) + s.length <= maxLen) {
                current = current ? `${current} ${s}` : s;
            } else {
                if (current) {
                    chunks.push(current);
                    current = '';
                }
                pushPiece(s);
            }
        }
        if (current) chunks.push(current);
        return chunks;
    }

    base64ToUint8Array(base64) {
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
        }
        return bytes;
    }

    pcmL16ToAudioBuffer(ctx, bytes, sampleRate = 24000) {
        const sampleCount = Math.floor(bytes.byteLength / 2);
        const audioBuffer = ctx.createBuffer(1, sampleCount, sampleRate);
        const channelData = audioBuffer.getChannelData(0);
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        for (let i = 0; i < sampleCount; i++) {
            channelData[i] = view.getInt16(i * 2, true) / 32768;
        }
        return audioBuffer;
    }

    async fetchGeminiTtsBuffer(text, ctx) {
        if (!window.aiService || !window.aiService.requestGeminiEndpoint) {
            throw new Error('AI service unavailable for TTS.');
        }

        const now = Date.now();
        for (const model of this.ttsModels) {
            if (this.ttsCooldowns[model] && now < this.ttsCooldowns[model]) {
                continue;
            }
            try {
                const response = await window.aiService.requestGeminiEndpoint(model, 'generateContent', {
                    contents: [{ parts: [{ text }] }],
                    generationConfig: {
                        responseModalities: ['AUDIO'],
                        speechConfig: {
                            voiceConfig: {
                                prebuiltVoiceConfig: {
                                    voiceName: this.ttsVoiceName
                                }
                            }
                        }
                    }
                }, 8500);

                const data = await response.json().catch(() => ({}));
                if (!response.ok) {
                    if (response.status === 429) {
                        this.ttsCooldowns[model] = Date.now() + 300000;
                    } else if (response.status === 404) {
                        this.ttsCooldowns[model] = Date.now() + 1800000;
                    } else if (response.status >= 500) {
                        this.ttsCooldowns[model] = Date.now() + 90000;
                    }
                    console.warn(`TTS model ${model} failed (${response.status}):`, data?.error?.message || '');
                    continue;
                }

                const part = data?.candidates?.[0]?.content?.parts?.find(p => p.inlineData && p.inlineData.data);
                if (!part) continue;

                const mime = (part.inlineData.mimeType || '').toLowerCase();
                const bytes = this.base64ToUint8Array(part.inlineData.data);

                if (mime.includes('l16') || mime.includes('pcm')) {
                    const rateMatch = mime.match(/rate=(\d+)/);
                    const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
                    return this.pcmL16ToAudioBuffer(ctx, bytes, sampleRate);
                }

                const arrayBuf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
                return await ctx.decodeAudioData(arrayBuf);
            } catch (err) {
                if (err.name === 'AbortError') {
                    this.ttsCooldowns[model] = Date.now() + 120000;
                }
                console.warn(`TTS model ${model} error:`, err.message);
            }
        }

        throw new Error('All Gemini TTS models unavailable.');
    }

    playWithUltronFx(ctx, audioBuffer, token, onEndCallback, keepRespondingOnEnd = false) {
        if (token !== this.currentSpeakToken || this.isMuted) {
            if (onEndCallback) onEndCallback();
            return;
        }

        // Single-voice cinematic baritone mastering chain (no duplicate voices or delay doubling)
        const subCut = ctx.createBiquadFilter();
        subCut.type = 'highpass';
        subCut.frequency.value = 55;
        subCut.Q.value = 0.7;

        const lowBoost = ctx.createBiquadFilter();
        lowBoost.type = 'lowshelf';
        lowBoost.frequency.value = 140;
        lowBoost.gain.value = 4.5;

        const vocalPresence = ctx.createBiquadFilter();
        vocalPresence.type = 'peaking';
        vocalPresence.frequency.value = 2400;
        vocalPresence.Q.value = 1.2;
        vocalPresence.gain.value = 2.5;

        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -16;
        compressor.ratio.value = 3.5;
        compressor.attack.value = 0.005;
        compressor.release.value = 0.15;

        const masterGain = ctx.createGain();
        masterGain.gain.value = 1.0;

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.78;

        subCut.connect(lowBoost);
        lowBoost.connect(vocalPresence);
        vocalPresence.connect(compressor);
        compressor.connect(masterGain);
        masterGain.connect(analyser);
        analyser.connect(ctx.destination);

        if (window.uiManager && window.uiManager.setVoiceAnalyser) {
            window.uiManager.setVoiceAnalyser(analyser);
        }

        // Strictly single AudioBufferSourceNode — crisp baritone cadence for accurate English & Indic articulation
        const mainSource = ctx.createBufferSource();
        mainSource.buffer = audioBuffer;
        mainSource.playbackRate.value = this.roboticFxEnabled ? 0.96 : 1.0;

        const mainGain = ctx.createGain();
        mainGain.gain.value = 1.0;
        mainSource.connect(mainGain);
        mainGain.connect(subCut);

        this.activeSources = [mainSource];

        window.uiManager.setCoreState('RESPONDING');
        mainSource.onended = () => {
            if (token === this.currentSpeakToken) {
                this.activeSources = [];
                if (!keepRespondingOnEnd) {
                    if (window.uiManager && window.uiManager.clearVoiceAnalyser) {
                        window.uiManager.clearVoiceAnalyser();
                    }
                    window.uiManager.setCoreState('IDLE');
                }
                if (onEndCallback) onEndCallback();
            }
        };

        const startAt = ctx.currentTime + 0.02;
        mainSource.start(startAt);
    }

    playUltronChunk(ctx, audioBuffer, token, isLast) {
        return new Promise((resolve) => {
            if (token !== this.currentSpeakToken || this.isMuted) {
                resolve();
                return;
            }
            this.playWithUltronFx(ctx, audioBuffer, token, resolve, !isLast);
        });
    }

    speakBrowserChunk(chunkText, token, keepRespondingOnEnd = false) {
        return new Promise((resolve) => {
            if (!this.synth || token !== this.currentSpeakToken || this.isMuted) {
                resolve();
                return;
            }

            this.initVoice(true);
            const detectedLocale = this.detectSpeechLocale(chunkText);
            const chosenVoice = this.pickVoiceForLocale(detectedLocale);
            const utterance = new SpeechSynthesisUtterance(chunkText);
            if (chosenVoice) {
                utterance.voice = chosenVoice;
                utterance.lang = chosenVoice.lang || detectedLocale;
            } else {
                utterance.lang = detectedLocale;
            }
            const selectedIsFemale = utterance.voice && this.isKnownFemaleVoice(utterance.voice);
            utterance.pitch = selectedIsFemale ? 0.54 : 0.74;
            utterance.rate = 0.95;

            let finished = false;
            const done = () => {
                if (finished) return;
                finished = true;
                clearTimeout(safetyTimer);
                if (token === this.currentSpeakToken && !keepRespondingOnEnd) {
                    window.uiManager.setCoreState('IDLE');
                }
                resolve();
            };

            // Safety guard in case Chrome drops an onend event
            const maxWaitMs = Math.max(8000, chunkText.length * 140);
            const safetyTimer = setTimeout(done, maxWaitMs);

            utterance.onstart = () => {
                if (token === this.currentSpeakToken) {
                    window.uiManager.setCoreState('RESPONDING');
                }
            };
            utterance.onend = done;
            utterance.onerror = done;

            this.synth.speak(utterance);
        });
    }

    async speakWithBrowserFallback(spokenText, token, onEndCallback) {
        if (!this.synth || token !== this.currentSpeakToken || this.isMuted) {
            if (onEndCallback) onEndCallback();
            return;
        }

        this.synth.cancel();
        const chunks = this.splitSpeechChunks(spokenText, 220);
        for (let i = 0; i < chunks.length; i++) {
            if (token !== this.currentSpeakToken || this.isMuted) break;
            const isLast = i === chunks.length - 1;
            await this.speakBrowserChunk(chunks[i], token, !isLast);
        }

        if (token === this.currentSpeakToken) {
            if (window.uiManager && window.uiManager.clearVoiceAnalyser) {
                window.uiManager.clearVoiceAnalyser();
            }
            window.uiManager.setCoreState('IDLE');
            if (onEndCallback) onEndCallback();
        }
    }

    async speak(text, onEndCallback) {
        if (this.isMuted) {
            if (onEndCallback) onEndCallback();
            return;
        }

        const spokenText = this.formatForSpeech(text);
        if (!spokenText) {
            if (onEndCallback) onEndCallback();
            return;
        }

        this.stop();
        const token = ++this.currentSpeakToken;
        const ctx = this.ensureAudioContext();

        if (ctx) {
            const chunks = this.splitSpeechChunks(spokenText, 420);
            let nextBufferPromise = this.fetchGeminiTtsBuffer(chunks[0], ctx);

            for (let i = 0; i < chunks.length; i++) {
                if (token !== this.currentSpeakToken || this.isMuted) break;

                try {
                    const audioBuffer = await nextBufferPromise;
                    if (token !== this.currentSpeakToken || this.isMuted) break;

                    // Pre-fetch next chunk while current chunk plays for zero-gap continuous speech
                    const isLast = i === chunks.length - 1;
                    nextBufferPromise = !isLast
                        ? this.fetchGeminiTtsBuffer(chunks[i + 1], ctx).catch(err => err)
                        : null;

                    await this.playUltronChunk(ctx, audioBuffer, token, isLast);
                    if (nextBufferPromise) {
                        const prefetched = await nextBufferPromise;
                        if (prefetched instanceof Error) throw prefetched;
                        nextBufferPromise = Promise.resolve(prefetched);
                    }
                } catch (err) {
                    console.warn('Gemini Ultron TTS fallback to male browser voice:', err.message);
                    const remaining = chunks.slice(i).join(' ');
                    await this.speakWithBrowserFallback(remaining, token, onEndCallback);
                    return;
                }
            }

            if (token === this.currentSpeakToken) {
                if (window.uiManager && window.uiManager.clearVoiceAnalyser) {
                    window.uiManager.clearVoiceAnalyser();
                }
                window.uiManager.setCoreState('IDLE');
                if (onEndCallback) onEndCallback();
            }
            return;
        }

        await this.speakWithBrowserFallback(spokenText, token, onEndCallback);
    }
}

window.speechSynth = new SpeechSynth();
