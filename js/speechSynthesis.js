// js/speechSynthesis.js - ULTRON Robotic Hindi Neural Voice Engine

class SpeechSynth {
    constructor() {
        this.synth = window.speechSynthesis;
        this.voice = null;
        this.isMuted = false;
        this.roboticFxEnabled = true;

        this.ttsModels = [
            'gemini-3.8-flash-lite-tts',
            'gemini-3.8-flash-tts',
            'gemini-2.5-flash-preview-tts'
        ];
        this.ttsVoiceName = 'Fenrir'; // Deep authoritative male voice

        this.audioCtx = null;
        this.activeSources = [];
        this.currentSpeakToken = 0;

        if (this.synth && this.synth.onvoiceschanged !== undefined) {
            this.synth.onvoiceschanged = this.initVoice.bind(this);
        }
        setTimeout(() => this.initVoice(), 500);
    }

    initVoice() {
        if (this.voice || !this.synth) return;
        const voices = this.synth.getVoices();
        if (voices.length === 0) return;

        // Fallback browser voice preference: English male / English / Hindi
        this.voice =
            voices.find(v => v.name.includes('Google UK English Male')) ||
            voices.find(v => v.name.includes('Mark')) ||
            voices.find(v => v.lang.toLowerCase().startsWith('en')) ||
            voices.find(v => v.lang.toLowerCase().startsWith('hi')) ||
            voices[0];
    }

    ensureAudioContext() {
        if (!this.audioCtx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (AudioCtx) {
                this.audioCtx = new AudioCtx();
            }
        }
        if (this.audioCtx && this.audioCtx.state === 'suspended') {
            this.audioCtx.resume().catch(() => {});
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
        let cleaned = String(text)
            .replace(/```[\s\S]*?```/g, hasDevanagari ? ' कोड स्क्रीन पर दिखाया गया है। ' : ' Code snippet displayed on screen. ')
            .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
            .replace(/https?:\/\/\S+/g, hasDevanagari ? 'लिंक' : 'link')
            .replace(/\|/g, ' ')
            .replace(/[`*_~#>\-]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        // Keep TTS crisp and fast even for long written responses
        if (cleaned.length > 650) {
            const slice = cleaned.slice(0, 650);
            const lastStop = Math.max(slice.lastIndexOf('।'), slice.lastIndexOf('.'));
            const suffix = hasDevanagari ? ' पूरा विवरण स्क्रीन पर है।' : ' Full details are shown on screen.';
            cleaned = (lastStop > 200 ? slice.slice(0, lastStop + 1) : slice) + suffix;
        }
        return cleaned;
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

        for (const model of this.ttsModels) {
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
                });

                const data = await response.json().catch(() => ({}));
                if (!response.ok) {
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
                console.warn(`TTS model ${model} error:`, err.message);
            }
        }

        throw new Error('All Gemini TTS models unavailable.');
    }

    playWithUltronFx(ctx, audioBuffer, token, onEndCallback) {
        if (token !== this.currentSpeakToken) return;

        // Master output bus with compression + Ultron metallic EQ
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -16;
        compressor.ratio.value = 4;

        const lowBoost = ctx.createBiquadFilter();
        lowBoost.type = 'lowshelf';
        lowBoost.frequency.value = 160;
        lowBoost.gain.value = 6;

        const metalPresence = ctx.createBiquadFilter();
        metalPresence.type = 'peaking';
        metalPresence.frequency.value = 2300;
        metalPresence.Q.value = 1.6;
        metalPresence.gain.value = 4.5;

        const masterGain = ctx.createGain();
        masterGain.gain.value = 1.0;

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.78;

        lowBoost.connect(metalPresence);
        metalPresence.connect(compressor);
        compressor.connect(masterGain);
        masterGain.connect(analyser);
        analyser.connect(ctx.destination);

        if (window.uiManager && window.uiManager.setVoiceAnalyser) {
            window.uiManager.setVoiceAnalyser(analyser);
        }

        // Main deep imposing voice layer
        const mainSource = ctx.createBufferSource();
        mainSource.buffer = audioBuffer;
        mainSource.playbackRate.value = this.roboticFxEnabled ? 0.94 : 1.0;

        const mainGain = ctx.createGain();
        mainGain.gain.value = 0.95;
        mainSource.connect(mainGain);
        mainGain.connect(lowBoost);

        const sources = [mainSource];

        if (this.roboticFxEnabled) {
            // Subtle lower-pitched synthetic dual-core layer (keeps clarity while adding Ultron resonance)
            const subSource = ctx.createBufferSource();
            subSource.buffer = audioBuffer;
            subSource.playbackRate.value = 0.905;

            const subGain = ctx.createGain();
            subGain.gain.value = 0.18;
            subSource.connect(subGain);
            subGain.connect(lowBoost);
            sources.push(subSource);

            // Short metallic comb-filter resonator
            const delay = ctx.createDelay(0.1);
            delay.delayTime.value = 0.009;
            const feedback = ctx.createGain();
            feedback.gain.value = 0.28;
            const wetGain = ctx.createGain();
            wetGain.gain.value = 0.14;

            mainSource.connect(delay);
            delay.connect(feedback);
            feedback.connect(delay);
            delay.connect(wetGain);
            wetGain.connect(lowBoost);
        }

        this.activeSources = sources;

        window.uiManager.setCoreState('RESPONDING');
        mainSource.onended = () => {
            if (token === this.currentSpeakToken) {
                this.activeSources = [];
                if (window.uiManager && window.uiManager.clearVoiceAnalyser) {
                    window.uiManager.clearVoiceAnalyser();
                }
                window.uiManager.setCoreState('IDLE');
                if (onEndCallback) onEndCallback();
            }
        };

        const startAt = ctx.currentTime + 0.02;
        sources.forEach(s => s.start(startAt));
    }

    speakWithBrowserFallback(spokenText, token, onEndCallback) {
        if (!this.synth || token !== this.currentSpeakToken) {
            if (onEndCallback) onEndCallback();
            return;
        }

        this.synth.cancel();
        const utterance = new SpeechSynthesisUtterance(spokenText);
        if (this.voice) {
            utterance.voice = this.voice;
        }
        utterance.lang = /[\u0900-\u097F]/.test(spokenText) ? 'hi-IN' : 'en-US';
        utterance.pitch = 0.55;
        utterance.rate = 0.92;

        utterance.onstart = () => {
            if (token === this.currentSpeakToken) {
                window.uiManager.setCoreState('RESPONDING');
            }
        };
        utterance.onend = () => {
            if (token === this.currentSpeakToken) {
                window.uiManager.setCoreState('IDLE');
                if (onEndCallback) onEndCallback();
            }
        };
        utterance.onerror = () => {
            if (token === this.currentSpeakToken) {
                window.uiManager.setCoreState('IDLE');
                if (onEndCallback) onEndCallback();
            }
        };

        this.synth.speak(utterance);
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
            try {
                const audioBuffer = await this.fetchGeminiTtsBuffer(spokenText, ctx);
                if (token !== this.currentSpeakToken) return;
                this.playWithUltronFx(ctx, audioBuffer, token, onEndCallback);
                return;
            } catch (err) {
                console.warn('Gemini Ultron TTS fallback to browser voice:', err.message);
            }
        }

        this.speakWithBrowserFallback(spokenText, token, onEndCallback);
    }
}

window.speechSynth = new SpeechSynth();
