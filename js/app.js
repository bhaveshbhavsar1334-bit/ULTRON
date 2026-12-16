// js/app.js - Main Application Initialization

document.addEventListener('DOMContentLoaded', () => {
    // Initialize UI Clock
    setInterval(() => {
        window.uiManager.updateClock();
    }, 1000);
    window.uiManager.updateClock();

    // Setup input listeners & file attachments
    const chatInput = document.getElementById('chat-input');
    const btnSend = document.getElementById('btn-send');
    const btnAttach = document.getElementById('btn-attach');
    const fileAttachInput = document.getElementById('file-attach-input');
    const hudFooter = document.querySelector('.hud-footer');
    let pendingAttachments = [];

    const refreshAttachmentsUi = () => {
        window.uiManager.renderAttachments(pendingAttachments, (idx) => {
            pendingAttachments.splice(idx, 1);
            refreshAttachmentsUi();
        });
    };

    const readFilesIntoAttachments = async (fileList) => {
        const files = Array.from(fileList || []);
        for (const file of files) {
            if (file.size > 15 * 1024 * 1024) {
                window.uiManager.addMessage('SYSTEM', `File too large (>15MB): ${file.name}`);
                continue;
            }
            const isBinary = file.type.startsWith('image/') || file.type === 'application/pdf' || file.type.startsWith('audio/');
            if (isBinary) {
                const base64 = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
                    reader.onerror = () => reject(new Error('Failed reading file.'));
                    reader.readAsDataURL(file);
                });
                pendingAttachments.push({
                    kind: 'binary',
                    name: file.name,
                    mimeType: file.type || 'application/octet-stream',
                    base64
                });
            } else {
                const textContent = await file.text();
                pendingAttachments.push({
                    kind: 'text',
                    name: file.name,
                    mimeType: file.type || 'text/plain',
                    textContent
                });
            }
        }
        refreshAttachmentsUi();
    };

    if (btnAttach && fileAttachInput) {
        btnAttach.addEventListener('click', () => fileAttachInput.click());
        fileAttachInput.addEventListener('change', async (e) => {
            await readFilesIntoAttachments(e.target.files);
            fileAttachInput.value = '';
        });
    }
    if (hudFooter) {
        hudFooter.addEventListener('dragover', (e) => e.preventDefault());
        hudFooter.addEventListener('drop', async (e) => {
            e.preventDefault();
            if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                await readFilesIntoAttachments(e.dataTransfer.files);
            }
        });
    }

    const hudMain = document.querySelector('.hud-main');
    const btnMobilePanels = document.getElementById('btn-mobile-panels');
    if (btnMobilePanels && hudMain) {
        btnMobilePanels.addEventListener('click', () => {
            const opened = hudMain.classList.toggle('mobile-panels-open');
            btnMobilePanels.textContent = opened ? 'HIDE' : 'STATS';
        });
    }

    const btnExpandChat = document.getElementById('btn-expand-chat');
    if (btnExpandChat && hudFooter) {
        btnExpandChat.addEventListener('click', () => {
            const expanded = hudFooter.classList.toggle('chat-expanded');
            if (hudMain && window.innerWidth <= 768) {
                hudMain.classList.toggle('mobile-chat-hidden', expanded);
            }
            btnExpandChat.textContent = expanded ? 'COMPACT CHAT' : 'EXPAND CHAT';
        });
    }

    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', () => {
            const area = document.getElementById('conversation-area');
            if (area) area.scrollTop = area.scrollHeight;
        });
    }

    const processUserQuery = async (text, attachments = [], queryOptions = {}) => {
        if ((!text && attachments.length === 0) || window.aiService.isProcessing) return;

        window.speechSynth.unlockAudio();
        const displayLabel = attachments.length > 0
            ? `${text || 'Analyze attached file(s)'} [📎 ${attachments.map(a => a.name).join(', ')}]`
            : text;
        window.uiManager.addMessage('USER', displayLabel, true);

        const streamBubble = window.uiManager.createStreamingMessage('ULTRON', '...');
        let pendingRender = false;
        let latestPartial = '';

        const responseText = await window.aiService.askAI(text, attachments, (partial) => {
            latestPartial = partial;
            if (!pendingRender) {
                pendingRender = true;
                requestAnimationFrame(() => {
                    pendingRender = false;
                    if (latestPartial) {
                        window.uiManager.updateStreamingMessage(streamBubble, latestPartial);
                        if (window.speechSynth && window.speechSynth.prepareStreamingSpeech) {
                            window.speechSynth.prepareStreamingSpeech(latestPartial);
                        }
                    }
                });
            }
        }, queryOptions);

        if (responseText) {
            window.uiManager.finalizeStreamingMessage(streamBubble, responseText);
            window.speechSynth.speak(responseText);
        } else if (streamBubble && streamBubble.messageDiv) {
            streamBubble.messageDiv.remove();
        }
    };

    const handleSend = async () => {
        const text = chatInput.value.trim();
        if ((text || pendingAttachments.length > 0) && !window.aiService.isProcessing) {
            const currentAttachments = [...pendingAttachments];
            chatInput.value = '';
            pendingAttachments = [];
            refreshAttachmentsUi();
            await processUserQuery(text, currentAttachments);
        }
    };

    btnSend.addEventListener('click', handleSend);
    chatInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    });

    // Connect to actual CameraManager
    const btnCamera = document.getElementById('btn-camera');
    const btnHands = document.getElementById('btn-hands');
    btnCamera.removeAttribute('disabled');
    btnHands.removeAttribute('disabled');

    const toggleCameraAndTracking = async () => {
        if (window.cameraManager.isActive) {
            window.cameraManager.disable();
        } else {
            await window.cameraManager.enable();
        }
        window.aiService.syncControlButtons();
    };

    btnCamera.addEventListener('click', toggleCameraAndTracking);
    btnHands.addEventListener('click', toggleCameraAndTracking);
    
    // Connect Microphone
    const btnMic = document.getElementById('btn-mic');
    btnMic.removeAttribute('disabled');
    
    btnMic.addEventListener('click', () => {
        window.speechSynth.unlockAudio();
        if (window.speechRecognizer.isListening) {
            window.speechRecognizer.stop();
            btnMic.textContent = 'ENABLE MIC';
            window.uiManager.updateSensorStatus('mic-status', 'OFFLINE');
        } else {
            window.speechRecognizer.start(async (transcript) => {
                btnMic.textContent = 'ENABLE MIC';
                window.uiManager.updateSensorStatus('mic-status', 'OFFLINE');
                await processUserQuery(transcript, [], { fromVoice: true });
            });
            
            if (window.speechRecognizer.supported) {
                btnMic.textContent = 'LISTENING...';
            }
        }
    });

    // Voice output toggle & Clear chat buttons
    const btnVoiceToggle = document.getElementById('btn-voice-toggle');
    if (btnVoiceToggle) {
        btnVoiceToggle.addEventListener('click', () => {
            window.speechSynth.toggleMute();
            window.aiService.syncControlButtons();
        });
    }

    const btnClearChat = document.getElementById('btn-clear-chat');
    if (btnClearChat) {
        btnClearChat.addEventListener('click', () => {
            window.speechSynth.stop();
            window.aiService.resetHistory();
            window.uiManager.clearConversation();
        });
    }

    // Image Studio & Viewer Modal Controls
    const imageModal = document.getElementById('image-modal');
    const btnImageStudio = document.getElementById('btn-image-studio');
    const btnCloseImageModal = document.getElementById('btn-close-image-modal');
    const btnGenerateImage = document.getElementById('btn-generate-image');
    const btnConnectFlux = document.getElementById('btn-connect-flux');
    const btnRegenerateImage = document.getElementById('btn-regenerate-image');
    const btnDownloadImage = document.getElementById('btn-download-image');
    const imagePromptInput = document.getElementById('image-prompt-input');
    const imageStyleSelect = document.getElementById('image-style-select');
    const imageAspectSelect = document.getElementById('image-aspect-select');

    const syncFluxButton = () => {
        if (!btnConnectFlux) return;
        const ready = window.aiService.isPuterFluxReady();
        btnConnectFlux.textContent = ready ? 'FLUX HD: ON' : 'FLUX HD';
    };

    const runStudioImageGeneration = async (overrideParams = null) => {
        if (window.aiService.isProcessing) return;
        const prompt = overrideParams?.prompt ?? (imagePromptInput ? imagePromptInput.value.trim() : '');
        const style = overrideParams?.style ?? (imageStyleSelect ? imageStyleSelect.value : 'photorealistic');
        const aspectRatio = overrideParams?.aspectRatio ?? (imageAspectSelect ? imageAspectSelect.value : '1:1');

        if (!prompt) {
            window.uiManager.setImageModalLoading(true, 'Please enter a description to generate an image.');
            const placeholder = document.getElementById('image-modal-placeholder');
            if (placeholder) placeholder.style.display = 'block';
            if (btnGenerateImage) btnGenerateImage.disabled = false;
            return;
        }

        window.aiService.isProcessing = true;
        window.uiManager.setCoreState('PROCESSING');
        window.uiManager.updateSensorStatus('ai-status', 'PROCESSING');

        try {
            const res = await window.aiService.generateImage({
                prompt,
                style,
                aspectRatio,
                fromStudioClick: true
            });
            syncFluxButton();
            if (!res.success) {
                window.uiManager.setImageModalLoading(true, `ERROR: ${res.error}`);
                if (btnGenerateImage) btnGenerateImage.disabled = false;
                if (btnRegenerateImage) btnRegenerateImage.disabled = false;
                window.uiManager.addMessage('ULTRON', `Image generation failed: ${res.error}`, false);
            }
        } finally {
            window.aiService.isProcessing = false;
            window.uiManager.setCoreState('IDLE');
            window.uiManager.updateSensorStatus('ai-status', 'READY');
        }
    };

    if (btnImageStudio) {
        btnImageStudio.addEventListener('click', () => {
            syncFluxButton();
            window.uiManager.openImageStudio();
        });
    }
    if (btnConnectFlux) {
        btnConnectFlux.addEventListener('click', async () => {
            btnConnectFlux.disabled = true;
            btnConnectFlux.textContent = 'CONNECTING...';
            await window.aiService.connectFluxHD();
            btnConnectFlux.disabled = false;
            syncFluxButton();
        });
    }
    if (btnCloseImageModal) {
        btnCloseImageModal.addEventListener('click', () => window.uiManager.closeImageModal());
    }
    if (imageModal) {
        imageModal.addEventListener('click', (e) => {
            if (e.target === imageModal) window.uiManager.closeImageModal();
        });
    }
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            if (imageModal && imageModal.classList.contains('open')) window.uiManager.closeImageModal();
            if (canvasModal && canvasModal.classList.contains('open')) window.uiManager.closeCanvasModal();
            if (brainModal && brainModal.classList.contains('open')) window.uiManager.closeBrainModal();
            if (calendarModal && calendarModal.classList.contains('open')) window.uiManager.closeCalendarModal();
            const dcModal = document.getElementById('device-control-modal');
            if (dcModal && dcModal.classList.contains('open')) window.uiManager.closeDeviceControlModal();
        }
    });

    // Device Control Center Modal & Interactions
    const dcModal = document.getElementById('device-control-modal');
    const btnDeviceControl = document.getElementById('btn-device-control');
    const btnCloseDeviceControl = document.getElementById('btn-close-device-control');
    const dc = window.deviceControl;

    if (btnDeviceControl && dc) {
        btnDeviceControl.addEventListener('click', () => window.uiManager.openDeviceControlModal());
    }
    if (btnCloseDeviceControl) {
        btnCloseDeviceControl.addEventListener('click', () => window.uiManager.closeDeviceControlModal());
    }
    if (dcModal) {
        dcModal.addEventListener('click', (e) => {
            if (e.target === dcModal) window.uiManager.closeDeviceControlModal();
        });
    }

    if (dc) {
        const btnDcMaster = document.getElementById('btn-dc-master-toggle');
        const btnDcEstop = document.getElementById('btn-dc-estop');
        const btnDcConfirmYes = document.getElementById('btn-dc-confirm-yes');
        const btnDcConfirmNo = document.getElementById('btn-dc-confirm-no');
        const btnDcRefreshMetrics = document.getElementById('btn-dc-refresh-metrics');
        const btnDcRefreshApps = document.getElementById('btn-dc-refresh-apps');
        const dcAppSearch = document.getElementById('dc-app-search');
        const btnDcOpenApp = document.getElementById('btn-dc-open-app');
        const dcVolumeRange = document.getElementById('dc-volume-range');
        const btnDcVolMute = document.getElementById('btn-dc-vol-mute');
        const dcBrightRange = document.getElementById('dc-bright-range');
        const btnDcBrightApply = document.getElementById('btn-dc-bright-apply');
        const dcFileQuery = document.getElementById('dc-file-query');
        const btnDcNewFolder = document.getElementById('btn-dc-new-folder');
        const btnDcSearchFiles = document.getElementById('btn-dc-search-files');

        if (btnDcMaster) {
            btnDcMaster.addEventListener('click', () => dc.setMasterEnabled(!dc.policy.masterEnabled));
        }
        if (btnDcEstop) {
            btnDcEstop.addEventListener('click', async () => {
                await dc.emergencyStop();
                window.uiManager.addMessage('SYSTEM', 'EMERGENCY STOP ACTIVATED: ULTRON System Control is now OFF.', false);
            });
        }
        if (btnDcConfirmYes) {
            btnDcConfirmYes.addEventListener('click', async () => {
                const res = await dc.confirmPending();
                if (!res.ok) window.uiManager.addMessage('SYSTEM', res.error || 'Operation failed.', false);
            });
        }
        if (btnDcConfirmNo) {
            btnDcConfirmNo.addEventListener('click', () => dc.cancelPending());
        }

        document.querySelectorAll('[data-feature-btn]').forEach(btn => {
            btn.addEventListener('click', () => {
                const key = btn.getAttribute('data-feature-btn');
                dc.setFeatureEnabled(key, !dc.policy.features[key]);
            });
        });

        if (btnDcRefreshMetrics) {
            btnDcRefreshMetrics.addEventListener('click', () => dc.execute('system_metrics', {}, { source: 'UI' }));
        }
        if (btnDcRefreshApps) {
            btnDcRefreshApps.addEventListener('click', () => {
                dc.execute('list_running_apps', {}, { source: 'UI' });
                dc.execute('list_installed_apps', { refresh: true }, { source: 'UI' });
            });
        }
        if (dcAppSearch) {
            dcAppSearch.addEventListener('input', () => {
                dc.installedAppQuery = dcAppSearch.value;
                window.uiManager.refreshDeviceControlModal();
            });
            dcAppSearch.addEventListener('keypress', (e) => {
                if (e.key === 'Enter' && dcAppSearch.value.trim()) {
                    e.preventDefault();
                    dc.execute('open_app', { app: dcAppSearch.value.trim() }, { source: 'UI' });
                }
            });
        }
        if (btnDcOpenApp && dcAppSearch) {
            btnDcOpenApp.addEventListener('click', () => {
                const name = dcAppSearch.value.trim();
                if (name) dc.execute('open_app', { app: name }, { source: 'UI' });
            });
        }
        if (dcVolumeRange) {
            dcVolumeRange.addEventListener('change', () => dc.execute('volume_control', { mode: 'set', level: Number(dcVolumeRange.value) }, { source: 'UI' }));
        }
        if (btnDcVolMute) {
            btnDcVolMute.addEventListener('click', () => dc.execute('volume_control', { mode: 'mute' }, { source: 'UI' }));
        }
        if (btnDcBrightApply && dcBrightRange) {
            btnDcBrightApply.addEventListener('click', () => dc.execute('brightness_control', { mode: 'set', level: Number(dcBrightRange.value) }, { source: 'UI' }));
        }

        document.querySelectorAll('[data-dc-action]').forEach(btn => {
            btn.addEventListener('click', () => {
                const action = btn.getAttribute('data-dc-action');
                dc.execute(action, {}, { source: 'UI' });
            });
        });

        document.querySelectorAll('[data-dc-app]').forEach(btn => {
            btn.addEventListener('click', () => {
                const app = btn.getAttribute('data-dc-app');
                if (app === 'explorer') dc.execute('open_explorer', {}, { source: 'UI' });
                else if (app === 'settings') dc.execute('open_settings', {}, { source: 'UI' });
                else dc.execute('open_app', { app }, { source: 'UI' });
            });
        });

        document.querySelectorAll('[data-dc-folder]').forEach(btn => {
            btn.addEventListener('click', () => {
                const folder = btn.getAttribute('data-dc-folder');
                dc.execute('list_folder', { path: folder }, { source: 'UI' });
            });
        });

        if (btnDcNewFolder && dcFileQuery) {
            btnDcNewFolder.addEventListener('click', async () => {
                const name = dcFileQuery.value.trim();
                if (!name) return;
                const res = await dc.execute('create_folder', { name, parentPath: dc.currentFolder }, { source: 'UI' });
                if (res.ok) {
                    dcFileQuery.value = '';
                    dc.execute('list_folder', { path: dc.currentFolder }, { source: 'UI' });
                }
            });
        }
        if (btnDcSearchFiles && dcFileQuery) {
            btnDcSearchFiles.addEventListener('click', async () => {
                const q = dcFileQuery.value.trim();
                if (!q) return;
                const res = await dc.execute('search_files', { rootPath: dc.currentFolder, query: q }, { source: 'UI' });
                if (res.ok && res.result && Array.isArray(res.result.matches)) {
                    dc.folderEntries = res.result.matches;
                    window.uiManager.refreshDeviceControlModal();
                }
            });
        }

        dc.connect().catch(() => {});
    }

    // Canvas Workspace Controls
    const canvasModal = document.getElementById('canvas-modal');
    const btnCanvas = document.getElementById('btn-canvas');
    const btnCloseCanvas = document.getElementById('btn-close-canvas');
    const canvasTitleInput = document.getElementById('canvas-title-input');
    const canvasLangSelect = document.getElementById('canvas-lang-select');
    const canvasEditor = document.getElementById('canvas-editor');
    const btnCanvasPreview = document.getElementById('btn-canvas-preview');
    const btnCanvasUndo = document.getElementById('btn-canvas-undo');
    const btnCanvasCopy = document.getElementById('btn-canvas-copy');
    const btnCanvasDownload = document.getElementById('btn-canvas-download');

    const syncCanvasEditsFromDom = () => {
        if (!window.ultronCanvas) return;
        if (canvasTitleInput) window.ultronCanvas.title = canvasTitleInput.value;
        if (canvasLangSelect) window.ultronCanvas.language = canvasLangSelect.value;
        if (canvasEditor) window.ultronCanvas.content = canvasEditor.value;
    };

    if (btnCanvas) btnCanvas.addEventListener('click', () => window.uiManager.openCanvasModal());
    if (btnCloseCanvas) btnCloseCanvas.addEventListener('click', () => window.uiManager.closeCanvasModal());
    if (canvasModal) {
        canvasModal.addEventListener('click', (e) => {
            if (e.target === canvasModal) window.uiManager.closeCanvasModal();
        });
    }
    if (canvasEditor) {
        canvasEditor.addEventListener('input', () => {
            syncCanvasEditsFromDom();
            const previewEl = document.getElementById('canvas-preview-frame');
            if (previewEl && previewEl.style.display !== 'none') {
                previewEl.srcdoc = canvasEditor.value;
            }
        });
    }
    if (canvasTitleInput) canvasTitleInput.addEventListener('change', syncCanvasEditsFromDom);
    if (canvasLangSelect) canvasLangSelect.addEventListener('change', syncCanvasEditsFromDom);
    if (btnCanvasPreview) btnCanvasPreview.addEventListener('click', () => window.uiManager.toggleCanvasPreview());
    if (btnCanvasUndo) btnCanvasUndo.addEventListener('click', () => window.ultronCanvas.undo());
    if (btnCanvasCopy) {
        btnCanvasCopy.addEventListener('click', async () => {
            if (canvasEditor && navigator.clipboard) {
                await navigator.clipboard.writeText(canvasEditor.value).catch(() => {});
            }
        });
    }
    if (btnCanvasDownload) {
        btnCanvasDownload.addEventListener('click', () => {
            syncCanvasEditsFromDom();
            const extMap = { markdown: 'md', html: 'html', javascript: 'js', python: 'py', json: 'json' };
            const ext = extMap[window.ultronCanvas.language] || 'txt';
            const slug = (window.ultronCanvas.title || 'ultron-canvas').toLowerCase().replace(/[^a-z0-9]+/g, '-');
            const blob = new Blob([window.ultronCanvas.content || ''], { type: 'text/plain;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            window.uiManager.downloadImage(url, `${slug}.${ext}`);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        });
    }

    const bindCanvasAiAction = (btnId, instructionText) => {
        const btn = document.getElementById(btnId);
        if (!btn) return;
        btn.addEventListener('click', async () => {
            syncCanvasEditsFromDom();
            if (!window.ultronCanvas.content.trim() || window.aiService.isProcessing) return;
            window.uiManager.closeCanvasModal();
            await processUserQuery(`${instructionText} Current Canvas title: "${window.ultronCanvas.title}". Use manage_canvas(action="write", ...) to update Canvas directly.`);
        });
    };
    bindCanvasAiAction('btn-canvas-polish', 'Polish, improve clarity, and enhance the current Canvas document.');
    bindCanvasAiAction('btn-canvas-shorter', 'Make the current Canvas document concise and shorter while keeping key points.');
    bindCanvasAiAction('btn-canvas-fix', 'Review, fix bugs, and optimize the code or content in Canvas.');
    bindCanvasAiAction('btn-canvas-translate', 'Translate the Canvas content between Hindi and English cleanly.');

    // Brain, Memory, Custom Instructions & Saved Projects Controls
    const brainModal = document.getElementById('brain-modal');
    const btnBrain = document.getElementById('btn-brain');
    const btnCloseBrain = document.getElementById('btn-close-brain');
    const btnSaveBrainPrefs = document.getElementById('btn-save-brain-prefs');
    const btnAddMemory = document.getElementById('btn-add-memory');
    const btnSaveThread = document.getElementById('btn-save-thread');

    if (btnBrain) btnBrain.addEventListener('click', () => window.uiManager.openBrainModal());
    if (btnCloseBrain) btnCloseBrain.addEventListener('click', () => window.uiManager.closeBrainModal());
    if (brainModal) {
        brainModal.addEventListener('click', (e) => {
            if (e.target === brainModal) window.uiManager.closeBrainModal();
        });
    }
    if (btnSaveBrainPrefs) {
        btnSaveBrainPrefs.addEventListener('click', () => {
            const modeEl = document.getElementById('brain-mode-select');
            const langEl = document.getElementById('brain-lang-select');
            const apiKeyEl = document.getElementById('brain-api-key-input');
            const instrEl = document.getElementById('brain-instructions-input');
            if (modeEl) window.ultronBrain.setMode(modeEl.value);
            if (langEl) {
                window.ultronBrain.setLanguage(langEl.value);
                const meta = window.ultronBrain.getLanguageMeta(langEl.value);
                if (window.speechSynth && window.speechSynth.setPreferredLocaleHint) {
                    window.speechSynth.setPreferredLocaleHint(langEl.value === 'english' || langEl.value === 'auto' ? null : meta.bcp47);
                }
                if (window.speechRecognizer && window.speechRecognizer.recognition) {
                    window.speechRecognizer.recognition.lang = langEl.value === 'english' ? 'en-US' : meta.bcp47;
                }
            }
            if (apiKeyEl && apiKeyEl.value.trim()) {
                window.aiService.setApiKey(apiKeyEl.value.trim());
                window.uiManager.updateSensorStatus('ai-status', 'READY');
            }
            if (instrEl) window.ultronBrain.setCustomInstructions(instrEl.value);
            window.uiManager.addMessage('ULTRON', 'Brain settings, mode, and custom instructions saved.', false);
            window.uiManager.closeBrainModal();
        });
    }
    if (btnAddMemory) {
        btnAddMemory.addEventListener('click', () => {
            const input = document.getElementById('brain-memory-input');
            if (!input || !input.value.trim()) return;
            window.ultronBrain.addMemory(input.value.trim());
            input.value = '';
            window.uiManager.refreshBrainModal();
        });
    }
    if (btnSaveThread) {
        btnSaveThread.addEventListener('click', () => {
            const input = document.getElementById('brain-thread-input');
            const name = input ? input.value.trim() : '';
            window.ultronBrain.saveThread(name, window.aiService.history);
            if (input) input.value = '';
            window.uiManager.refreshBrainModal();
        });
    }

    // Calendar & Schedule Modal Controls
    const calendarModal = document.getElementById('calendar-modal');
    const btnCalendar = document.getElementById('btn-calendar');
    const btnCloseCalendar = document.getElementById('btn-close-calendar');
    const btnCalPrev = document.getElementById('btn-cal-prev');
    const btnCalNext = document.getElementById('btn-cal-next');
    const btnCalToday = document.getElementById('btn-cal-today');
    const btnCalAdd = document.getElementById('btn-cal-add');
    const btnCalExport = document.getElementById('btn-cal-export');
    const calTitleInput = document.getElementById('cal-title-input');

    const handleAddCalendarEvent = () => {
        const title = calTitleInput ? calTitleInput.value.trim() : '';
        if (!title) return;
        const timeEl = document.getElementById('cal-time-input');
        const catEl = document.getElementById('cal-category-select');
        const dateKey = window.uiManager.selectedCalendarDate || window.ultronCalendar.formatDateKey(new Date());

        const res = window.ultronCalendar.addEvent({
            date: dateKey,
            time: timeEl ? timeEl.value : '',
            title,
            category: catEl ? catEl.value : 'personal'
        });
        if (res.success) {
            if (calTitleInput) calTitleInput.value = '';
            if (timeEl) timeEl.value = '';
            window.uiManager.refreshCalendarModal(dateKey);
        }
    };

    if (btnCalendar) btnCalendar.addEventListener('click', () => window.uiManager.openCalendarModal());
    if (btnCloseCalendar) btnCloseCalendar.addEventListener('click', () => window.uiManager.closeCalendarModal());
    if (calendarModal) {
        calendarModal.addEventListener('click', (e) => {
            if (e.target === calendarModal) window.uiManager.closeCalendarModal();
        });
    }
    if (btnCalPrev) btnCalPrev.addEventListener('click', () => window.uiManager.shiftCalendarMonth(-1));
    if (btnCalNext) btnCalNext.addEventListener('click', () => window.uiManager.shiftCalendarMonth(1));
    if (btnCalToday) btnCalToday.addEventListener('click', () => window.uiManager.jumpCalendarToday());
    if (btnCalAdd) btnCalAdd.addEventListener('click', handleAddCalendarEvent);
    if (calTitleInput) {
        calTitleInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                handleAddCalendarEvent();
            }
        });
    }
    if (btnCalExport) {
        btnCalExport.addEventListener('click', () => {
            const ics = window.ultronCalendar.exportToIcs();
            const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            window.uiManager.downloadImage(url, 'ultron-schedule.ics');
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        });
    }
    if (btnGenerateImage) {
        btnGenerateImage.addEventListener('click', () => runStudioImageGeneration());
    }
    if (imagePromptInput) {
        imagePromptInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                runStudioImageGeneration();
            }
        });
    }
    if (btnRegenerateImage) {
        btnRegenerateImage.addEventListener('click', () => {
            const last = window.aiService.lastGeneratedImage;
            if (last) {
                runStudioImageGeneration({
                    prompt: last.prompt,
                    style: last.style || 'auto',
                    aspectRatio: last.aspectRatio || '1:1'
                });
            } else {
                runStudioImageGeneration();
            }
        });
    }
    if (btnDownloadImage) {
        btnDownloadImage.addEventListener('click', () => {
            const current = window.uiManager.currentImageData || window.aiService.lastGeneratedImage;
            if (current) {
                window.uiManager.downloadImage(current.src, current.filename);
            }
        });
    }

    // Scroll Expansion Hero Theme Controller
    const heroStage = document.getElementById('hero-expansion-stage');
    const heroBgLayer = document.getElementById('hero-bg-layer');
    const heroMediaCard = document.getElementById('hero-media-card');
    const heroMediaOverlay = document.getElementById('hero-media-overlay');
    const heroTitleLeft = document.getElementById('hero-title-left');
    const heroTitleRight = document.getElementById('hero-title-right');
    const heroDateLabel = document.getElementById('hero-date-label');
    const heroScrollLabel = document.getElementById('hero-scroll-label');
    const btnHeroLaunch = document.getElementById('btn-hero-launch');
    const btnHeroReplay = document.getElementById('btn-hero-replay');
    const hudContainer = document.getElementById('hud-container');

    if (heroStage && heroMediaCard && hudContainer) {
        let heroProgress = 0;
        let heroExpanded = false;
        let heroTouchY = 0;

        const applyHeroProgress = (p) => {
            heroProgress = Math.min(Math.max(p, 0), 1);
            const isMobile = window.innerWidth < 768;
            const width = 300 + heroProgress * (isMobile ? 650 : 1250);
            const height = 400 + heroProgress * (isMobile ? 200 : 400);
            const textTranslateX = heroProgress * (isMobile ? 180 : 150);

            heroMediaCard.style.width = `${width}px`;
            heroMediaCard.style.height = `${height}px`;
            if (heroBgLayer) heroBgLayer.style.opacity = String(1 - heroProgress);
            if (heroMediaOverlay) heroMediaOverlay.style.opacity = String(0.7 - heroProgress * 0.3);
            if (heroTitleLeft) heroTitleLeft.style.transform = `translateX(-${textTranslateX}vw)`;
            if (heroTitleRight) heroTitleRight.style.transform = `translateX(${textTranslateX}vw)`;
            if (heroDateLabel) heroDateLabel.style.transform = `translateX(-${textTranslateX}vw)`;
            if (heroScrollLabel) heroScrollLabel.style.transform = `translateX(${textTranslateX}vw)`;

            if (heroProgress >= 0.75) {
                hudContainer.classList.remove('hud-reveal-pending');
            } else {
                hudContainer.classList.add('hud-reveal-pending');
            }

            if (heroProgress >= 1) {
                heroExpanded = true;
                heroStage.classList.add('hero-hidden');
            } else {
                heroExpanded = false;
                heroStage.classList.remove('hero-hidden');
            }
        };

        const animateHeroTo = (target) => {
            const step = () => {
                const diff = target - heroProgress;
                if (Math.abs(diff) < 0.02) {
                    applyHeroProgress(target);
                    return;
                }
                applyHeroProgress(heroProgress + diff * 0.18);
                requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
        };

        heroStage.addEventListener('wheel', (e) => {
            if (!heroExpanded) {
                e.preventDefault();
                applyHeroProgress(heroProgress + e.deltaY * 0.0009);
            }
        }, { passive: false });

        heroStage.addEventListener('touchstart', (e) => {
            if (!heroExpanded && e.touches[0]) {
                heroTouchY = e.touches[0].clientY;
            }
        }, { passive: false });

        heroStage.addEventListener('touchmove', (e) => {
            if (!heroExpanded && heroTouchY && e.touches[0]) {
                e.preventDefault();
                const touchY = e.touches[0].clientY;
                const deltaY = heroTouchY - touchY;
                const factor = deltaY < 0 ? 0.008 : 0.005;
                applyHeroProgress(heroProgress + deltaY * factor);
                heroTouchY = touchY;
            }
        }, { passive: false });

        heroStage.addEventListener('touchend', () => {
            heroTouchY = 0;
        });

        window.addEventListener('resize', () => {
            if (!heroExpanded) applyHeroProgress(heroProgress);
        });

        if (btnHeroLaunch) {
            btnHeroLaunch.addEventListener('click', () => {
                window.speechSynth.unlockAudio();
                animateHeroTo(1);
            });
        }
        if (btnHeroReplay) {
            btnHeroReplay.addEventListener('click', () => {
                const heroBgImg = document.getElementById('hero-bg-img');
                if (heroBgImg && heroBgImg.dataset.src && !heroBgImg.getAttribute('src')) {
                    heroBgImg.src = heroBgImg.dataset.src;
                }
                applyHeroProgress(0);
            });
        }

        // Open directly into the live ULTRON HUD with zero intro/loading screen
        applyHeroProgress(1);
    }

    window.aiService.syncControlButtons();

    (async () => {
        if (window.aiService.getApiKey()) {
            window.uiManager.updateSensorStatus('ai-status', 'READY');
            return;
        }
        const hasServerProxy = await window.aiService.checkServerProxy();
        if (hasServerProxy) {
            window.uiManager.updateSensorStatus('ai-status', 'READY');
        } else {
            window.uiManager.updateSensorStatus('ai-status', 'ERROR');
            window.uiManager.addMessage(
                'SYSTEM',
                'Gemini API key not detected on this deployment. Add `GEMINI_API_KEY` in Vercel Environment Variables and redeploy, OR click **BRAIN & MEMORY** to paste your Gemini API key directly.',
                false
            );
        }
    })();
});
