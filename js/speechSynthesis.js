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

        this.hindiVoice = null;
        if (this.synth && this.synth.onvoiceschanged !== undefined) {
            this.synth.onvoiceschanged = () => this.initVoice(true);
        }
        setTimeout(() => this.initVoice(true), 300);
    }

    isKnownFemaleVoice(voice) {
        const name = (voice && voice.name) ? voice.name : '';
        return /(female|woman|zira|heera|kalpana|swara|neerja|hazel|susan|aria|jenny|samantha|victoria|karen|tessa|moira|fiona|serena|veena|lekha|kanya|alice|mei-jia|google us english|google हिन्दी|google hindi)/i.test(name);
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
        const hasDevanagari = /[\u0900-\u097F]/.test(text);
        return String(text)
            .replace(/```[\s\S]*?```/g, (block) => {
                if (block.length <= 140) {
                    return ' ' + block.replace(/```[a-zA-Z0-9_-]*\n?/, '').replace(/```/g, '') + ' ';
                }
                return hasDevanagari ? ' कोड स्क्रीन पर दिखाया गया है। ' : ' Code snippet displayed on screen. ';
            })
            .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
            .replace(/https?:\/\/\S+/g, hasDevanagari ? 'लिंक' : 'link')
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

        const sentences = cleaned.split(/(?<=[.!?।])\s+/);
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

        // Strictly single AudioBufferSourceNode — warm, deep, steady baritone narrator cadence
        const mainSource = ctx.createBufferSource();
        mainSource.buffer = audioBuffer;
        mainSource.playbackRate.value = this.roboticFxEnabled ? 0.95 : 1.0;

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
            const isHindi = /[\u0900-\u097F]/.test(chunkText);
            const utterance = new SpeechSynthesisUtterance(chunkText);
            if (isHindi && this.hindiVoice) {
                utterance.voice = this.hindiVoice;
                utterance.lang = 'hi-IN';
            } else if (this.voice) {
                utterance.voice = this.voice;
                utterance.lang = this.voice.lang || 'en-US';
            } else {
                utterance.lang = isHindi ? 'hi-IN' : 'en-US';
            }
            const selectedIsFemale = utterance.voice && this.isKnownFemaleVoice(utterance.voice);
            utterance.pitch = selectedIsFemale ? 0.52 : 0.72;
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
