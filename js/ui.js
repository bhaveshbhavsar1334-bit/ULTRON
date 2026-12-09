// js/ui.js - UI State Management

class UIManager {
    constructor() {
        this.coreContainer = document.getElementById('ai-core');
        this.stateLabel = document.getElementById('ai-state-label');
        this.conversationArea = document.getElementById('conversation-area');
        this.waveformContainer = document.getElementById('waveform');
        
        this.initWaveform();
    }

    initWaveform() {
        // Create waveform bars for the RESPONDING state
        for (let i = 0; i < 5; i++) {
            const bar = document.createElement('div');
            bar.className = 'waveform-bar';
            this.waveformContainer.appendChild(bar);
        }
    }

    setCoreState(state) {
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

    formatMessageHtml(text) {
        const raw = String(text || '');
        const codeBlocks = [];

        // Extract fenced code blocks first so inner markdown/URLs are preserved verbatim
        const withPlaceholders = raw.replace(/```(?:\w+)?\n?([\s\S]*?)```/g, (_, code) => {
            const index = codeBlocks.length;
            codeBlocks.push(`<pre>${this.escapeHtml(code.trimEnd())}</pre>`);
            return `@@CODEBLOCK_${index}@@`;
        });

        let escaped = this.escapeHtml(withPlaceholders);

        // Inline code
        escaped = escaped.replace(/`([^`]+)`/g, '<code>$1</code>');
        // Bold text
        escaped = escaped.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        // Markdown links [label](https://...)
        escaped = escaped.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
        // Bare URLs
        escaped = escaped.replace(/(^|[\s(>])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');

        // Restore fenced code blocks
        codeBlocks.forEach((block, index) => {
            escaped = escaped.replace(`@@CODEBLOCK_${index}@@`, block);
        });

        return escaped;
    }

    addMessage(sender, text, isUser = false) {
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${isUser ? 'user-message' : 'system-message'}`;
        
        const senderSpan = document.createElement('span');
        senderSpan.className = 'sender';
        senderSpan.textContent = sender + ':';
        
        const textSpan = document.createElement('span');
        textSpan.className = 'text';
        if (isUser) {
            textSpan.textContent = text;
        } else {
            textSpan.innerHTML = this.formatMessageHtml(text);
        }
        
        messageDiv.appendChild(senderSpan);
        messageDiv.appendChild(textSpan);
        
        this.conversationArea.appendChild(messageDiv);
        
        // Auto scroll to bottom
        this.conversationArea.scrollTop = this.conversationArea.scrollHeight;
    }

    clearConversation() {
        this.conversationArea.innerHTML = '';
        this.addMessage('ULTRON', 'संवाद साफ़ कर दिया गया है। मैं तैयार हूँ।', false);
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
}

// Export instance
window.uiManager = new UIManager();
