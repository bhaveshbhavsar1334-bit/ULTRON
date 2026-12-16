// js/ui.js - UI State Management

class UIManager {
    constructor() {
        this.coreContainer = document.getElementById('ai-core');
        this.stateLabel = document.getElementById('ai-state-label');
        this.conversationArea = document.getElementById('conversation-area');
        this.waveformContainer = document.getElementById('waveform');
        this.voiceCanvas = document.getElementById('voice-visualizer-canvas');
        this.voiceAnalyser = null;
        this.voiceFreqData = null;
        this.currentCoreState = 'IDLE';
        this.smoothedVoiceLevel = 0;

        this.initWaveform();
        this.initVoiceVisualizer();
    }

    initWaveform() {
        if (!this.waveformContainer) return;
        // Create waveform bars for the RESPONDING state
        for (let i = 0; i < 5; i++) {
            const bar = document.createElement('div');
            bar.className = 'waveform-bar';
            this.waveformContainer.appendChild(bar);
        }
    }

    setVoiceAnalyser(analyserNode) {
        this.voiceAnalyser = analyserNode || null;
        this.voiceFreqData = analyserNode ? new Uint8Array(analyserNode.frequencyBinCount) : null;
    }

    clearVoiceAnalyser() {
        this.voiceAnalyser = null;
        this.voiceFreqData = null;
    }

    initVoiceVisualizer() {
        if (!this.voiceCanvas || !this.voiceCanvas.getContext) return;
        const size = 340;
        this.voiceCanvas.width = size;
        this.voiceCanvas.height = size;
        const ctx = this.voiceCanvas.getContext('2d');
        const cx = size / 2;
        const cy = size / 2;
        const baseRadius = 86;
        const barCount = 64;

        const renderFrame = (timeMs) => {
            const t = timeMs * 0.001;
            ctx.clearRect(0, 0, size, size);

            let avgEnergy = 0;
            if (this.voiceAnalyser && this.voiceFreqData) {
                this.voiceAnalyser.getByteFrequencyData(this.voiceFreqData);
                let sum = 0;
                const bins = Math.min(32, this.voiceFreqData.length);
                for (let i = 0; i < bins; i++) sum += this.voiceFreqData[i];
                avgEnergy = sum / (bins * 255);
            } else if (this.currentCoreState === 'RESPONDING') {
                avgEnergy = 0.35 + 0.25 * Math.abs(Math.sin(t * 7.5) * Math.cos(t * 3.2));
            } else if (this.currentCoreState === 'LISTENING') {
                avgEnergy = 0.22 + 0.14 * Math.sin(t * 4.5);
            } else if (this.currentCoreState === 'PROCESSING') {
                avgEnergy = 0.18 + 0.1 * Math.sin(t * 6.0);
            } else {
                avgEnergy = 0.04 + 0.03 * Math.sin(t * 1.8);
            }

            this.smoothedVoiceLevel += (avgEnergy - this.smoothedVoiceLevel) * 0.28;
            if (this.coreContainer && this.coreContainer.style) {
                this.coreContainer.style.setProperty('--voice-level', this.smoothedVoiceLevel.toFixed(3));
            }

            // Draw glowing 360-degree acoustic rays behind the orb
            ctx.save();
            for (let i = 0; i < barCount; i++) {
                const angle = (i / barCount) * Math.PI * 2 - Math.PI / 2 + t * 0.18;
                let norm = 0;
                if (this.voiceAnalyser && this.voiceFreqData) {
                    const idx = Math.floor((i % 32) * (this.voiceFreqData.length / 32));
                    norm = this.voiceFreqData[idx] / 255;
                } else {
                    const wave = Math.sin(i * 0.45 + t * (this.currentCoreState === 'RESPONDING' ? 9 : 3)) * 0.5 + 0.5;
                    norm = this.smoothedVoiceLevel * (0.45 + wave * 0.9);
                }

                const rayLen = 8 + norm * 48;
                const r1 = baseRadius;
                const r2 = baseRadius + rayLen;
                const x1 = cx + Math.cos(angle) * r1;
                const y1 = cy + Math.sin(angle) * r1;
                const x2 = cx + Math.cos(angle) * r2;
                const y2 = cy + Math.sin(angle) * r2;

                let stroke = 'rgba(0, 210, 255, 0.55)';
                if (this.currentCoreState === 'LISTENING') {
                    stroke = `rgba(0, 255, 135, ${0.28 + norm * 0.65})`;
                } else if (this.currentCoreState === 'PROCESSING') {
                    stroke = `rgba(168, 85, 247, ${0.3 + norm * 0.65})`;
                } else if (this.currentCoreState === 'ERROR') {
                    stroke = `rgba(239, 35, 60, ${0.35 + norm * 0.6})`;
                } else {
                    stroke = i % 3 === 0
                        ? `rgba(168, 85, 247, ${0.24 + norm * 0.68})`
                        : i % 3 === 1
                            ? `rgba(0, 255, 170, ${0.2 + norm * 0.65})`
                            : `rgba(0, 210, 255, ${0.28 + norm * 0.7})`;
                }

                ctx.strokeStyle = stroke;
                ctx.lineWidth = 2.4;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(x1, y1);
                ctx.lineTo(x2, y2);
                ctx.stroke();
            }

            // Continuous harmonic wave ring behind the orb
            ctx.beginPath();
            for (let i = 0; i <= 72; i++) {
                const a = (i / 72) * Math.PI * 2;
                const ripple = Math.sin(a * 6 + t * 5) * (2 + this.smoothedVoiceLevel * 12);
                const rr = baseRadius + 10 + this.smoothedVoiceLevel * 16 + ripple;
                const px = cx + Math.cos(a) * rr;
                const py = cy + Math.sin(a) * rr;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.strokeStyle = this.currentCoreState === 'LISTENING'
                ? 'rgba(0, 255, 135, 0.45)'
                : `rgba(0, 210, 255, ${0.22 + this.smoothedVoiceLevel * 0.55})`;
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.restore();

            requestAnimationFrame(renderFrame);
        };

        requestAnimationFrame(renderFrame);
    }

    setCoreState(state) {
        this.currentCoreState = state || 'IDLE';
        // Remove existing state classes
        this.coreContainer.className = 'ai-core-container';
        
        // Add new state class if not idle
        if (state !== 'IDLE') {
            this.coreContainer.classList.add(`state-${state.toLowerCase()}`);
        }
        
        this.stateLabel.textContent = state;
    }

    updateClock() {
        const clockElement = document.getElementById('clock');
        const now = new Date();
        const timeString = now.toLocaleTimeString('en-US', { hour12: false });
        clockElement.textContent = timeString;
    }

    escapeHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    formatInlineMarkdown(escapedLine) {
        let out = escapedLine;
        out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
        out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        out = out.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
        out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
        out = out.replace(/(^|[\s(>])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
        return out;
    }

    formatMessageHtml(text) {
        const raw = String(text || '').replace(/\r\n/g, '\n');
        const codeBlocks = [];

        // Extract fenced code blocks first so inner markdown/URLs are preserved verbatim
        const withPlaceholders = raw.replace(/```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g, (_, lang, code) => {
            const index = codeBlocks.length;
            const label = (lang || 'code').toUpperCase();
            codeBlocks.push(
                `<div class="code-block-wrap">` +
                `<div class="code-block-head"><span>${this.escapeHtml(label)}</span><button type="button" class="code-copy-btn">COPY</button></div>` +
                `<pre>${this.escapeHtml(code.trimEnd())}</pre>` +
                `</div>`
            );
            return `\n@@CODEBLOCK_${index}@@\n`;
        });

        const lines = withPlaceholders.split('\n');
        const htmlParts = [];
        let listType = null;
        let tableRows = [];

        const flushList = () => {
            if (listType) {
                htmlParts.push(`</${listType}>`);
                listType = null;
            }
        };

        const flushTable = () => {
            if (tableRows.length === 0) return;
            const rows = tableRows.filter(r => !/^\s*\|?[\s:-]+\|[\s|:-]*$/.test(r));
            if (rows.length > 0) {
                let tbl = '<table class="md-table">';
                rows.forEach((rowStr, idx) => {
                    const cells = rowStr.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
                    const tag = idx === 0 ? 'th' : 'td';
                    tbl += `<tr>${cells.map(c => `<${tag}>${this.formatInlineMarkdown(this.escapeHtml(c))}</${tag}>`).join('')}</tr>`;
                });
                tbl += '</table>';
                htmlParts.push(tbl);
            }
            tableRows = [];
        };

        for (const line of lines) {
            const trimmed = line.trim();

            if (/^@@CODEBLOCK_\d+@@$/.test(trimmed)) {
                flushList();
                flushTable();
                htmlParts.push(trimmed);
                continue;
            }

            if (/^\|.+\|$/.test(trimmed)) {
                flushList();
                tableRows.push(trimmed);
                continue;
            }
            flushTable();

            if (!trimmed) {
                flushList();
                continue;
            }

            if (/^[-*_]{3,}$/.test(trimmed)) {
                flushList();
                htmlParts.push('<hr class="md-hr">');
                continue;
            }

            const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
            if (headingMatch) {
                flushList();
                const level = Math.min(4, headingMatch[1].length);
                const tag = level <= 2 ? 'h3' : 'h4';
                htmlParts.push(`<${tag} class="md-h">${this.formatInlineMarkdown(this.escapeHtml(headingMatch[2]))}</${tag}>`);
                continue;
            }

            const quoteMatch = trimmed.match(/^>\s?(.*)$/);
            if (quoteMatch) {
                flushList();
                htmlParts.push(`<blockquote class="md-quote">${this.formatInlineMarkdown(this.escapeHtml(quoteMatch[1]))}</blockquote>`);
                continue;
            }

            const ulMatch = line.match(/^\s*[-*•]\s+(.+)$/);
            if (ulMatch) {
                if (listType !== 'ul') {
                    flushList();
                    listType = 'ul';
                    htmlParts.push('<ul class="md-list">');
                }
                htmlParts.push(`<li>${this.formatInlineMarkdown(this.escapeHtml(ulMatch[1]))}</li>`);
                continue;
            }

            const olMatch = line.match(/^\s*\d+[.)]\s+(.+)$/);
            if (olMatch) {
                if (listType !== 'ol') {
                    flushList();
                    listType = 'ol';
                    htmlParts.push('<ol class="md-list">');
                }
                htmlParts.push(`<li>${this.formatInlineMarkdown(this.escapeHtml(olMatch[1]))}</li>`);
                continue;
            }

            flushList();
            htmlParts.push(`<p class="md-p">${this.formatInlineMarkdown(this.escapeHtml(trimmed))}</p>`);
        }

        flushList();
        flushTable();

        let result = htmlParts.join('');
        codeBlocks.forEach((block, index) => {
            result = result.replace(`@@CODEBLOCK_${index}@@`, block);
        });
        return result;
    }

    bindCodeCopyButtons(container) {
        container.querySelectorAll('.code-copy-btn').forEach(btn => {
            btn.addEventListener('click', async () => {
                const pre = btn.closest('.code-block-wrap')?.querySelector('pre');
                if (pre && navigator.clipboard) {
                    await navigator.clipboard.writeText(pre.textContent || '').catch(() => {});
                    btn.textContent = 'COPIED';
                    setTimeout(() => { btn.textContent = 'COPY'; }, 1500);
                }
            });
        });
    }

    createStreamingMessage(sender = 'ULTRON', initialText = 'Thinking...') {
        const messageDiv = document.createElement('div');
        messageDiv.className = 'message system-message';

        const senderSpan = document.createElement('span');
        senderSpan.className = 'sender';
        senderSpan.textContent = sender + ':';

        const textSpan = document.createElement('div');
        textSpan.className = 'text';
        textSpan.textContent = initialText;

        messageDiv.appendChild(senderSpan);
        messageDiv.appendChild(textSpan);
        this.conversationArea.appendChild(messageDiv);
        this.conversationArea.scrollTop = this.conversationArea.scrollHeight;

        return { messageDiv, textSpan };
    }

    updateStreamingMessage(streamObj, text) {
        if (!streamObj || !streamObj.textSpan) return;
        streamObj.textSpan.innerHTML = this.formatMessageHtml(text);
        this.conversationArea.scrollTop = this.conversationArea.scrollHeight;
    }

    finalizeStreamingMessage(streamObj, text) {
        if (!streamObj || !streamObj.textSpan) return;
        streamObj.textSpan.innerHTML = this.formatMessageHtml(text);
        this.bindCodeCopyButtons(streamObj.textSpan);
        this.conversationArea.scrollTop = this.conversationArea.scrollHeight;
    }

    addMessage(sender, text, isUser = false) {
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${isUser ? 'user-message' : 'system-message'}`;
        
        const senderSpan = document.createElement('span');
        senderSpan.className = 'sender';
        senderSpan.textContent = sender + ':';
        
        const textSpan = document.createElement('div');
        textSpan.className = 'text';
        if (isUser) {
            textSpan.textContent = text;
        } else {
            textSpan.innerHTML = this.formatMessageHtml(text);
            this.bindCodeCopyButtons(textSpan);
        }
        
        messageDiv.appendChild(senderSpan);
        messageDiv.appendChild(textSpan);
        
        this.conversationArea.appendChild(messageDiv);
        
        // Auto scroll to bottom
        this.conversationArea.scrollTop = this.conversationArea.scrollHeight;
    }

    clearConversation() {
        this.conversationArea.innerHTML = '';
        this.addMessage('ULTRON', 'Conversation cleared. Ready for your command.', false);
    }

    downloadImage(src, filename = 'ultron-generated.png') {
        if (!src) return;
        const link = document.createElement('a');
        link.href = src;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
    }

    addImageMessage(sender, imageData) {
        const messageDiv = document.createElement('div');
        messageDiv.className = 'message system-message';

        const senderSpan = document.createElement('span');
        senderSpan.className = 'sender';
        senderSpan.textContent = sender + ':';

        const contentWrapper = document.createElement('span');
        contentWrapper.className = 'text';

        const caption = document.createElement('div');
        caption.textContent = `Generated image (${imageData.engine || 'AI'}): "${imageData.prompt}"`;
        contentWrapper.appendChild(caption);

        const card = document.createElement('div');
        card.className = 'generated-image-card';

        const img = document.createElement('img');
        img.className = 'generated-image-thumb';
        img.src = imageData.src;
        img.alt = imageData.prompt || 'Generated image';
        img.addEventListener('click', () => this.openImageModal(imageData));

        const actions = document.createElement('div');
        actions.className = 'generated-image-actions';

        const viewBtn = document.createElement('button');
        viewBtn.className = 'hud-btn mini';
        viewBtn.textContent = 'VIEW FULL';
        viewBtn.addEventListener('click', () => this.openImageModal(imageData));

        const dlBtn = document.createElement('button');
        dlBtn.className = 'hud-btn mini';
        dlBtn.textContent = 'DOWNLOAD';
        dlBtn.addEventListener('click', () => this.downloadImage(imageData.src, imageData.filename));

        actions.appendChild(viewBtn);
        actions.appendChild(dlBtn);

        if (imageData.engine && !/flux|gemini|chart/i.test(imageData.engine)) {
            const fluxBtn = document.createElement('button');
            fluxBtn.className = 'hud-btn mini';
            fluxBtn.textContent = 'FLUX.2 HD';
            fluxBtn.title = 'Re-generate this image with FLUX.2 Max/Pro photorealistic engine';
            fluxBtn.addEventListener('click', async () => {
                if (!window.aiService || window.aiService.isProcessing) return;
                fluxBtn.disabled = true;
                fluxBtn.textContent = 'LOADING...';
                await window.aiService.generateImage({
                    prompt: imageData.prompt,
                    style: imageData.style || 'photorealistic',
                    aspectRatio: imageData.aspectRatio || '1:1',
                    fromStudioClick: true
                });
                fluxBtn.disabled = false;
                fluxBtn.textContent = 'FLUX.2 HD';
            });
            actions.appendChild(fluxBtn);
        }

        card.appendChild(img);
        card.appendChild(actions);
        contentWrapper.appendChild(card);

        messageDiv.appendChild(senderSpan);
        messageDiv.appendChild(contentWrapper);
        this.conversationArea.appendChild(messageDiv);
        this.conversationArea.scrollTop = this.conversationArea.scrollHeight;
    }

    openImageStudio() {
        const modal = document.getElementById('image-modal');
        if (!modal) return;
        modal.classList.add('open');
        modal.setAttribute('aria-hidden', 'false');
        const promptInput = document.getElementById('image-prompt-input');
        if (promptInput) promptInput.focus();
    }

    setImageModalLoading(isLoading, statusText = 'SYNTHESIZING IMAGE...') {
        const modal = document.getElementById('image-modal');
        const placeholder = document.getElementById('image-modal-placeholder');
        const preview = document.getElementById('image-modal-preview');
        const footer = document.getElementById('image-modal-footer');
        const genBtn = document.getElementById('btn-generate-image');
        const regenBtn = document.getElementById('btn-regenerate-image');

        if (modal && isLoading) {
            modal.classList.add('open');
            modal.setAttribute('aria-hidden', 'false');
        }
        if (placeholder) {
            placeholder.textContent = statusText;
            placeholder.style.display = isLoading ? 'block' : 'none';
        }
        if (preview && isLoading) {
            preview.style.display = 'none';
        }
        if (footer && isLoading) {
            footer.style.display = 'none';
        }
        if (genBtn) genBtn.disabled = isLoading;
        if (regenBtn) regenBtn.disabled = isLoading;
    }

    openImageModal(imageData) {
        const modal = document.getElementById('image-modal');
        const placeholder = document.getElementById('image-modal-placeholder');
        const preview = document.getElementById('image-modal-preview');
        const footer = document.getElementById('image-modal-footer');
        const meta = document.getElementById('image-modal-meta');
        const promptInput = document.getElementById('image-prompt-input');

        if (!modal) return;
        this.currentImageData = imageData;

        if (promptInput && imageData.prompt) {
            promptInput.value = imageData.prompt;
        }
        if (placeholder) placeholder.style.display = 'none';
        if (preview) {
            preview.src = imageData.src;
            preview.alt = imageData.prompt || 'Generated image';
            preview.style.display = 'block';
        }
        if (meta) {
            meta.textContent = `Engine: ${imageData.engine || 'AI'} | Aspect: ${imageData.aspectRatio || '1:1'}`;
        }
        if (footer) footer.style.display = 'flex';

        modal.classList.add('open');
        modal.setAttribute('aria-hidden', 'false');
    }

    closeImageModal() {
        const modal = document.getElementById('image-modal');
        if (!modal) return;
        modal.classList.remove('open');
        modal.setAttribute('aria-hidden', 'true');
    }

    openCanvasModal() {
        const modal = document.getElementById('canvas-modal');
        if (!modal) return;
        if (window.ultronCanvas) {
            this.syncCanvasPanel(window.ultronCanvas);
        }
        modal.classList.add('open');
        modal.setAttribute('aria-hidden', 'false');
    }

    closeCanvasModal() {
        const modal = document.getElementById('canvas-modal');
        if (!modal) return;
        modal.classList.remove('open');
        modal.setAttribute('aria-hidden', 'true');
    }

    syncCanvasPanel(canvasState) {
        const titleEl = document.getElementById('canvas-title-input');
        const langEl = document.getElementById('canvas-lang-select');
        const editorEl = document.getElementById('canvas-editor');
        const previewEl = document.getElementById('canvas-preview-frame');
        if (titleEl) titleEl.value = canvasState.title || 'Untitled Document';
        if (langEl && canvasState.language) langEl.value = canvasState.language;
        if (editorEl) editorEl.value = canvasState.content || '';
        if (previewEl && previewEl.style.display !== 'none') {
            previewEl.srcdoc = canvasState.content || '';
        }
    }

    toggleCanvasPreview(forceShow = null) {
        const editorEl = document.getElementById('canvas-editor');
        const previewEl = document.getElementById('canvas-preview-frame');
        const btn = document.getElementById('btn-canvas-preview');
        if (!previewEl || !editorEl) return;

        const show = forceShow !== null ? forceShow : previewEl.style.display === 'none';
        if (show) {
            previewEl.srcdoc = editorEl.value;
            previewEl.style.display = 'block';
            if (btn) btn.textContent = 'HIDE PREVIEW';
        } else {
            previewEl.style.display = 'none';
            if (btn) btn.textContent = 'LIVE PREVIEW';
        }
    }

    openBrainModal() {
        const modal = document.getElementById('brain-modal');
        if (!modal) return;
        this.refreshBrainModal();
        modal.classList.add('open');
        modal.setAttribute('aria-hidden', 'false');
    }

    closeBrainModal() {
        const modal = document.getElementById('brain-modal');
        if (!modal) return;
        modal.classList.remove('open');
        modal.setAttribute('aria-hidden', 'true');
    }

    refreshBrainModal() {
        const brain = window.ultronBrain;
        if (!brain) return;

        const modeEl = document.getElementById('brain-mode-select');
        const langEl = document.getElementById('brain-lang-select');
        const apiKeyEl = document.getElementById('brain-api-key-input');
        const instrEl = document.getElementById('brain-instructions-input');
        const memListEl = document.getElementById('brain-memory-list');
        const threadListEl = document.getElementById('brain-thread-list');

        if (modeEl) modeEl.value = brain.getMode();
        if (langEl) langEl.value = brain.getLanguage();
        if (apiKeyEl && window.aiService) apiKeyEl.value = window.aiService.getApiKey();
        if (instrEl) instrEl.value = brain.getCustomInstructions();

        if (memListEl) {
            memListEl.innerHTML = '';
            const memories = brain.getMemories();
            if (memories.length === 0) {
                memListEl.innerHTML = '<div class="brain-list-item"><span>No saved memories yet.</span></div>';
            } else {
                memories.forEach((m, idx) => {
                    const row = document.createElement('div');
                    row.className = 'brain-list-item';
                    const txt = document.createElement('span');
                    txt.textContent = `${idx + 1}. ${m.text}`;
                    const delBtn = document.createElement('button');
                    delBtn.className = 'hud-btn mini';
                    delBtn.textContent = 'DEL';
                    delBtn.addEventListener('click', () => {
                        brain.deleteMemory(idx + 1);
                        this.refreshBrainModal();
                    });
                    row.appendChild(txt);
                    row.appendChild(delBtn);
                    memListEl.appendChild(row);
                });
            }
        }

        if (threadListEl) {
            threadListEl.innerHTML = '';
            const threads = brain.getThreads();
            if (threads.length === 0) {
                threadListEl.innerHTML = '<div class="brain-list-item"><span>No saved chats yet.</span></div>';
            } else {
                threads.forEach((t) => {
                    const row = document.createElement('div');
                    row.className = 'brain-list-item';
                    const txt = document.createElement('span');
                    txt.textContent = t.title;
                    const actions = document.createElement('div');
                    actions.className = 'brain-item-actions';

                    const loadBtn = document.createElement('button');
                    loadBtn.className = 'hud-btn mini';
                    loadBtn.textContent = 'LOAD';
                    loadBtn.addEventListener('click', () => {
                        this.loadSavedThread(t);
                        this.closeBrainModal();
                    });

                    const delBtn = document.createElement('button');
                    delBtn.className = 'hud-btn mini';
                    delBtn.textContent = 'DEL';
                    delBtn.addEventListener('click', () => {
                        brain.deleteThread(t.id);
                        this.refreshBrainModal();
                    });

                    actions.appendChild(loadBtn);
                    actions.appendChild(delBtn);
                    row.appendChild(txt);
                    row.appendChild(actions);
                    threadListEl.appendChild(row);
                });
            }
        }
    }

    loadSavedThread(thread) {
        if (!thread || !window.aiService) return;
        window.aiService.history = Array.isArray(thread.history) ? [...thread.history] : [];
        this.conversationArea.innerHTML = '';
        this.addMessage('ULTRON', `प्रोजेक्ट लोड किया गया: **${thread.title}**`, false);
        for (const turn of window.aiService.history) {
            if (!turn || !Array.isArray(turn.parts)) continue;
            const text = turn.parts
                .filter(p => typeof p.text === 'string' && !p.thought)
                .map(p => p.text)
                .join('\n')
                .trim();
            if (!text) continue;
            if (turn.role === 'user') {
                this.addMessage('USER', text, true);
            } else if (turn.role === 'model') {
                this.addMessage('ULTRON', text, false);
            }
        }
    }

    renderAttachments(attachments, onRemove) {
        const bar = document.getElementById('attachment-bar');
        if (!bar) return;
        bar.innerHTML = '';
        if (!attachments || attachments.length === 0) {
            bar.style.display = 'none';
            return;
        }
        bar.style.display = 'flex';
        attachments.forEach((att, idx) => {
            const chip = document.createElement('div');
            chip.className = 'attachment-chip';
            const label = document.createElement('span');
            label.textContent = `${att.name} (${att.kind === 'binary' ? att.mimeType.split('/')[0] : 'text'})`;
            const rm = document.createElement('button');
            rm.type = 'button';
            rm.textContent = '×';
            rm.addEventListener('click', () => onRemove(idx));
            chip.appendChild(label);
            chip.appendChild(rm);
            bar.appendChild(chip);
        });
    }

    openCalendarModal(dateStr = null) {
        const modal = document.getElementById('calendar-modal');
        if (!modal) return;
        this.refreshCalendarModal(dateStr);
        modal.classList.add('open');
        modal.setAttribute('aria-hidden', 'false');
    }

    closeCalendarModal() {
        const modal = document.getElementById('calendar-modal');
        if (!modal) return;
        modal.classList.remove('open');
        modal.setAttribute('aria-hidden', 'true');
    }

    shiftCalendarMonth(delta) {
        const now = new Date();
        const cur = this.calendarViewDate || new Date(now.getFullYear(), now.getMonth(), 1);
        this.calendarViewDate = new Date(cur.getFullYear(), cur.getMonth() + delta, 1);
        this.refreshCalendarModal(this.selectedCalendarDate);
    }

    jumpCalendarToday() {
        const now = new Date();
        this.calendarViewDate = new Date(now.getFullYear(), now.getMonth(), 1);
        const todayKey = window.ultronCalendar ? window.ultronCalendar.formatDateKey(now) : null;
        this.refreshCalendarModal(todayKey);
    }

    renderCalendarEventList(container, events, emptyText, showDate = false) {
        if (!container) return;
        container.innerHTML = '';
        if (!events || events.length === 0) {
            container.innerHTML = `<div class="brain-list-item"><span>${emptyText}</span></div>`;
            return;
        }
        for (const ev of events) {
            const row = document.createElement('div');
            row.className = 'brain-list-item';

            const txt = document.createElement('span');
            const badge = document.createElement('span');
            badge.className = 'cal-badge';
            badge.textContent = ev.category || 'event';
            txt.appendChild(badge);

            const prefix = showDate ? `${ev.date} ` : '';
            const timePart = ev.time ? `${ev.time} — ` : '';
            txt.appendChild(document.createTextNode(`${prefix}${timePart}${ev.title}`));

            const delBtn = document.createElement('button');
            delBtn.className = 'hud-btn mini';
            delBtn.type = 'button';
            delBtn.textContent = 'DEL';
            delBtn.addEventListener('click', () => {
                if (window.ultronCalendar) {
                    window.ultronCalendar.deleteEvent(ev.id);
                    this.refreshCalendarModal(this.selectedCalendarDate);
                }
            });

            row.appendChild(txt);
            row.appendChild(delBtn);
            container.appendChild(row);
        }
    }

    refreshCalendarModal(dateStr = null) {
        const store = window.ultronCalendar;
        if (!store) return;

        const now = new Date();
        const todayKey = store.formatDateKey(now);
        if (dateStr) {
            this.selectedCalendarDate = store.normalizeDate(dateStr);
            const [y, m] = this.selectedCalendarDate.split('-').map(Number);
            this.calendarViewDate = new Date(y, m - 1, 1);
        } else {
            if (!this.selectedCalendarDate) this.selectedCalendarDate = todayKey;
            if (!this.calendarViewDate) this.calendarViewDate = new Date(now.getFullYear(), now.getMonth(), 1);
        }

        const viewYear = this.calendarViewDate.getFullYear();
        const viewMonth = this.calendarViewDate.getMonth();
        const monthLabel = document.getElementById('cal-month-label');
        if (monthLabel) {
            monthLabel.textContent = this.calendarViewDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
        }

        const daysGrid = document.getElementById('cal-days-grid');
        if (daysGrid) {
            daysGrid.innerHTML = '';
            const allEvents = store.getEvents();
            const countsByDate = new Map();
            for (const ev of allEvents) {
                countsByDate.set(ev.date, (countsByDate.get(ev.date) || 0) + 1);
            }

            const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
            const startDate = new Date(viewYear, viewMonth, 1 - firstWeekday);

            for (let i = 0; i < 42; i++) {
                const cellDate = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
                const key = store.formatDateKey(cellDate);
                const isOutside = cellDate.getMonth() !== viewMonth;

                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'cal-day';
                if (isOutside) btn.classList.add('cal-outside');
                if (key === todayKey) btn.classList.add('cal-today');
                if (key === this.selectedCalendarDate) btn.classList.add('cal-selected');

                const num = document.createElement('span');
                num.textContent = String(cellDate.getDate());
                btn.appendChild(num);

                const count = countsByDate.get(key) || 0;
                if (count > 0) {
                    const dotRow = document.createElement('div');
                    dotRow.className = 'cal-dot-row';
                    for (let d = 0; d < Math.min(3, count); d++) {
                        const dot = document.createElement('span');
                        dot.className = 'cal-event-dot';
                        dotRow.appendChild(dot);
                    }
                    btn.appendChild(dotRow);
                }

                btn.addEventListener('click', () => {
                    this.refreshCalendarModal(key);
                });
                daysGrid.appendChild(btn);
            }
        }

        const selectedLabel = document.getElementById('cal-selected-date-label');
        if (selectedLabel) {
            const [sy, sm, sd] = this.selectedCalendarDate.split('-').map(Number);
            const dt = new Date(sy, sm - 1, sd);
            selectedLabel.textContent = dt.toLocaleDateString('en-US', {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                year: 'numeric'
            });
        }

        this.renderCalendarEventList(
            document.getElementById('cal-events-list'),
            store.getEvents(this.selectedCalendarDate),
            'No events scheduled for this date.',
            false
        );
        this.renderCalendarEventList(
            document.getElementById('cal-upcoming-list'),
            store.getUpcoming(8),
            'No upcoming events.',
            true
        );
    }

    updateSensorStatus(sensorId, status) {
        const element = document.querySelector(`#${sensorId} .value`);
        if (element) {
            element.textContent = status.toUpperCase();
            element.className = `value ${status.toLowerCase()}`;
        }
    }

    updateGesture(gesture) {
        const indicator = document.getElementById('gesture-indicator');
        const gestureText = document.getElementById('current-gesture');
        
        if (gesture === 'NONE') {
            indicator.style.display = 'none';
        } else {
            indicator.style.display = 'block';
            gestureText.textContent = gesture;
        }
    }

    updateCoreTransform(x, y, scale = 1) {
        // Calculate tilt based on x and y to make the robot head "look" around
        const maxRotation = 35; // degrees
        
        // Approximate normalization based on typical movement bounds
        const normalizedX = Math.max(-1, Math.min(1, x / (window.innerWidth / 2.5)));
        const normalizedY = Math.max(-1, Math.min(1, y / (window.innerHeight / 2.5)));
        
        const rotateY = normalizedX * maxRotation; 
        const rotateX = -normalizedY * maxRotation; 

        // Apply smooth CSS transform to the AI Core container with 3D rotation
        this.coreContainer.style.transform = `translate(${x}px, ${y}px) scale(${scale}) perspective(800px) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`;
    }

    openDeviceControlModal() {
        const modal = document.getElementById('device-control-modal');
        if (!modal) return;
        modal.classList.add('open');
        modal.setAttribute('aria-hidden', 'false');
        if (window.deviceControl) {
            window.deviceControl.setModalOpen(true);
        }
        this.refreshDeviceControlModal();
    }

    closeDeviceControlModal() {
        const modal = document.getElementById('device-control-modal');
        if (!modal) return;
        modal.classList.remove('open');
        modal.setAttribute('aria-hidden', 'true');
        if (window.deviceControl) {
            window.deviceControl.setModalOpen(false);
        }
    }

    refreshDeviceControlModal() {
        const dc = window.deviceControl;
        if (!dc) return;

        // 1. Agent badge & Master switch
        const badge = document.getElementById('dc-agent-badge');
        const isWinClient = dc.isWindowsClient ? dc.isWindowsClient() : true;
        if (badge) {
            if (dc.agentOnline) {
                badge.textContent = 'WINDOWS AGENT: ONLINE (127.0.0.1)';
                badge.className = 'dc-badge online';
            } else if (!isWinClient) {
                badge.textContent = 'CLOUD MODE: ONLINE (WEB DEVICE)';
                badge.className = 'dc-badge online';
            } else {
                badge.textContent = 'WINDOWS AGENT: RECONNECTING...';
                badge.className = 'dc-badge offline';
            }
        }

        const masterBtn = document.getElementById('btn-dc-master-toggle');
        const masterDesc = document.getElementById('dc-master-desc');
        if (masterBtn) {
            masterBtn.textContent = dc.policy.masterEnabled ? 'SYSTEM ON' : 'SYSTEM OFF';
            masterBtn.className = `dc-master-btn ${dc.policy.masterEnabled ? 'is-on' : 'is-off'}`;
        }
        if (masterDesc) {
            masterDesc.textContent = dc.policy.masterEnabled
                ? 'Master control active — individual feature switches govern permissions.'
                : 'SYSTEM OFF — all ULTRON device operations, monitoring & voice device commands disabled.';
        }

        // 2. Individual Feature Switches
        document.querySelectorAll('[data-feature-btn]').forEach(btn => {
            const key = btn.getAttribute('data-feature-btn');
            const isOn = Boolean(dc.policy.features[key]);
            btn.textContent = isOn ? 'ON' : 'OFF';
            btn.classList.toggle('is-on', isOn);
            btn.classList.toggle('is-overridden', !dc.policy.masterEnabled && isOn);
        });

        // 3. Confirmation banner
        const confirmBar = document.getElementById('dc-confirm-bar');
        const confirmText = document.getElementById('dc-confirm-text');
        if (confirmBar && confirmText) {
            if (dc.pendingConfirmation) {
                confirmBar.style.display = 'flex';
                confirmText.textContent = `CONFIRMATION REQUIRED: ${dc.pendingConfirmation.label}`;
            } else {
                confirmBar.style.display = 'none';
            }
        }

        // 4. Device Info & Performance Metrics
        const m = dc.lastMetrics || dc.webMetrics;
        const setText = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.textContent = val;
        };
        const setBar = (id, pct) => {
            const el = document.getElementById(id);
            if (el) el.style.width = `${Math.max(0, Math.min(100, Number(pct) || 0))}%`;
        };
        if (m) {
            setText('dc-val-host', m.hostname || '--');
            setText('dc-val-os', m.platform || '--');
            setText('dc-val-battery', m.battery?.present ? `${m.battery.percent}% (${m.battery.charging ? 'Charging' : 'Battery'})` : 'AC / Desktop');
            setText('dc-val-net', m.internet?.connected
                ? (m.internet.latencyMs != null ? `ONLINE (${m.internet.latencyMs}ms)` : 'ONLINE (Web)')
                : 'OFFLINE');
            const cpuPct = typeof m.cpu?.percent === 'number' ? `${m.cpu.percent}%` : '--';
            setText('dc-val-cpu', `${cpuPct} (${m.cpu?.cores ?? '-'} cores)`);
            setBar('dc-bar-cpu', typeof m.cpu?.percent === 'number' ? m.cpu.percent : 0);
            const ramPct = typeof m.ram?.percent === 'number' ? `${m.ram.percent}%` : '--';
            setText('dc-val-ram', `${ramPct} (${m.ram?.usedGb ?? '-'} / ${m.ram?.totalGb ?? '-'} GB)`);
            setBar('dc-bar-ram', typeof m.ram?.percent === 'number' ? m.ram.percent : 0);
            const firstDisk = Array.isArray(m.storage) && m.storage[0];
            if (firstDisk) {
                setText('dc-val-storage', `${firstDisk.drive} ${firstDisk.usedGb}/${firstDisk.totalGb} GB (${firstDisk.usedPercent}%)`);
                setBar('dc-bar-storage', firstDisk.usedPercent);
            } else {
                setText('dc-val-storage', isWinClient ? 'Waiting for agent...' : 'Web Sandbox');
                setBar('dc-bar-storage', 0);
            }
        } else {
            setText('dc-val-net', navigator.onLine ? 'ONLINE' : 'OFFLINE');
        }

        // 5. Installed & Running Applications
        const installedBox = document.getElementById('dc-installed-apps');
        if (installedBox) {
            installedBox.innerHTML = '';
            const query = String(dc.installedAppQuery || '').trim().toLowerCase();
            const list = (dc.installedApps || []).filter(a => !query || a.name.toLowerCase().includes(query));
            if (list.length === 0) {
                const empty = document.createElement('div');
                empty.className = 'dc-empty';
                empty.textContent = dc.agentOnline
                    ? 'Click SCAN APPS to discover all installed apps.'
                    : 'Run ULTRON Desktop Launcher or desktop-agent/start_ultron_agent.bat to access installed apps.';
                installedBox.appendChild(empty);
            } else {
                list.slice(0, 40).forEach(app => {
                    const row = document.createElement('div');
                    row.className = 'dc-list-row';
                    const lbl = document.createElement('span');
                    lbl.className = 'dc-list-label';
                    lbl.textContent = `${app.name} [${app.source || 'App'}]`;
                    const openBtn = document.createElement('button');
                    openBtn.className = 'dc-btn mini';
                    openBtn.type = 'button';
                    openBtn.textContent = 'OPEN';
                    openBtn.addEventListener('click', () => dc.execute('open_app', { app: app.name, appId: app.appId || '' }, { source: 'UI' }));
                    row.appendChild(lbl);
                    row.appendChild(openBtn);
                    installedBox.appendChild(row);
                });
            }
        }

        const appsBox = document.getElementById('dc-running-apps');
        if (appsBox) {
            appsBox.innerHTML = '';
            if (!dc.runningApps || dc.runningApps.length === 0) {
                const empty = document.createElement('div');
                empty.className = 'dc-empty';
                empty.textContent = dc.agentOnline ? 'Click SCAN APPS to list running applications.' : 'Start Desktop Agent to view & control running applications.';
                appsBox.appendChild(empty);
            } else {
                dc.runningApps.forEach(app => {
                    const row = document.createElement('div');
                    row.className = 'dc-list-row';
                    const lbl = document.createElement('span');
                    lbl.className = 'dc-list-label';
                    lbl.textContent = `${app.name} — ${app.title}`;
                    const acts = document.createElement('div');
                    acts.className = 'dc-list-actions';

                    const focusBtn = document.createElement('button');
                    focusBtn.className = 'dc-btn mini';
                    focusBtn.type = 'button';
                    focusBtn.textContent = 'SWITCH';
                    focusBtn.addEventListener('click', () => dc.execute('switch_app', { processName: app.name }, { source: 'UI' }));
                    acts.appendChild(focusBtn);

                    const closeBtn = document.createElement('button');
                    closeBtn.className = 'dc-btn mini danger';
                    closeBtn.type = 'button';
                    closeBtn.textContent = app.protected ? 'GUARDED' : 'CLOSE';
                    closeBtn.disabled = Boolean(app.protected);
                    if (!app.protected) {
                        closeBtn.addEventListener('click', async () => {
                            await dc.execute('close_app', { processName: app.name }, { source: 'UI' });
                            dc.execute('list_running_apps', {}, { source: 'UI' });
                        });
                    }
                    acts.appendChild(closeBtn);
                    row.appendChild(lbl);
                    row.appendChild(acts);
                    appsBox.appendChild(row);
                });
            }
        }

        // 6. Folder Contents
        const pathLabel = document.getElementById('dc-current-path');
        if (pathLabel) pathLabel.textContent = dc.currentFolder || '@desktop';
        const folderBox = document.getElementById('dc-folder-list');
        if (folderBox) {
            folderBox.innerHTML = '';
            if (!dc.folderEntries || dc.folderEntries.length === 0) {
                const empty = document.createElement('div');
                empty.className = 'dc-empty';
                empty.textContent = dc.agentOnline ? 'Folder is empty or not scanned yet.' : 'Start Desktop Agent to browse & manage authorized folders.';
                folderBox.appendChild(empty);
            } else {
                dc.folderEntries.slice(0, 30).forEach(entry => {
                    const row = document.createElement('div');
                    row.className = 'dc-list-row';
                    const lbl = document.createElement('span');
                    lbl.className = 'dc-list-label';
                    lbl.textContent = `${entry.isDir ? '[DIR]' : '[FILE]'} ${entry.name}`;
                    const acts = document.createElement('div');
                    acts.className = 'dc-list-actions';

                    const openBtn = document.createElement('button');
                    openBtn.className = 'dc-btn mini';
                    openBtn.type = 'button';
                    openBtn.textContent = 'OPEN';
                    openBtn.addEventListener('click', () => {
                        if (entry.isDir) {
                            dc.execute('list_folder', { path: entry.path }, { source: 'UI' });
                        } else {
                            dc.execute('open_file', { path: entry.path }, { source: 'UI' });
                        }
                    });
                    acts.appendChild(openBtn);

                    const renBtn = document.createElement('button');
                    renBtn.className = 'dc-btn mini';
                    renBtn.type = 'button';
                    renBtn.textContent = 'RENAME';
                    renBtn.addEventListener('click', async () => {
                        const newName = window.prompt(`Rename "${entry.name}" to:`, entry.name);
                        if (newName && newName.trim() && newName.trim() !== entry.name) {
                            await dc.execute('rename_item', { path: entry.path, newName: newName.trim() }, { source: 'UI' });
                            dc.execute('list_folder', { path: dc.currentFolder }, { source: 'UI' });
                        }
                    });
                    acts.appendChild(renBtn);

                    const delBtn = document.createElement('button');
                    delBtn.className = 'dc-btn mini danger';
                    delBtn.type = 'button';
                    delBtn.textContent = 'DEL';
                    delBtn.addEventListener('click', () => dc.execute('delete_item', { path: entry.path }, { source: 'UI' }));
                    acts.appendChild(delBtn);

                    row.appendChild(lbl);
                    row.appendChild(acts);
                    folderBox.appendChild(row);
                });
            }
        }

        // 7. Activity Log
        const logBox = document.getElementById('dc-activity-log');
        if (logBox) {
            logBox.innerHTML = '';
            dc.localLog.slice(0, 25).forEach(item => {
                const row = document.createElement('div');
                row.className = 'dc-list-row';
                const lbl = document.createElement('span');
                lbl.className = 'dc-list-label';
                const tStr = item.timestamp ? new Date(item.timestamp).toLocaleTimeString() : '';
                lbl.textContent = `[${tStr}] [${item.source}] ${item.action} -> ${item.status}: ${item.detail}`;
                row.appendChild(lbl);
                logBox.appendChild(row);
            });
        }
    }
}

// Export instance
window.uiManager = new UIManager();
