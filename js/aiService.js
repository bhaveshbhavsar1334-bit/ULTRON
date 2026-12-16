// js/aiService.js - Gemini AI Engine & Task Executor for ULTRON

class AIService {
    constructor() {
        this.name = 'ULTRON';
        this.isProcessing = false;

        const localCfg = (typeof window !== 'undefined' && window.ULTRON_LOCAL_CONFIG) ? window.ULTRON_LOCAL_CONFIG : {};
        this.defaultApiKey = localCfg.geminiApiKey || '';
        this.storageKeys = {
            apiKey: 'ultron_gemini_api_key',
            tasks: 'ultron_tasks'
        };

        // Healthy, fast, resilient model chain verified against live API availability
        this.models = [
            'gemini-3.5-flash-lite',
            'gemini-3.1-flash-lite',
            'gemini-3-flash-preview',
            'gemini-3.5-flash'
        ];
        this.bigTaskModels = [
            'gemini-3.5-flash-lite',
            'gemini-3.1-flash-lite',
            'gemini-3-flash-preview',
            'gemini-3.5-flash'
        ];
        this.modelCooldowns = {};
        this.imageModels = [
            'gemini-3.1-flash-image',
            'gemini-2.5-flash-image',
            'gemini-3.1-flash-lite-image'
        ];
        this.apiBaseUrl = 'https://generativelanguage.googleapis.com/v1beta/models';

        this.history = [];
        this.maxHistoryTurns = 30;
        this.activeTimers = [];
        this.nextTimerId = 1;
        this.lastAiResponse = '';
        this.lastGeneratedImage = null;
        this.geminiImageQuotaBlockedUntil = 0;
        this.serverProxyAvailable = null;
    }

    getLocalConfigKey() {
        if (typeof window !== 'undefined' && window.ULTRON_LOCAL_CONFIG && window.ULTRON_LOCAL_CONFIG.geminiApiKey) {
            return String(window.ULTRON_LOCAL_CONFIG.geminiApiKey).trim();
        }
        return '';
    }

    getApiKey() {
        try {
            const saved = localStorage.getItem(this.storageKeys.apiKey);
            if (saved && saved.trim()) return saved.trim();
        } catch {
            // Ignore localStorage failures
        }
        return this.getLocalConfigKey();
    }

    async checkServerProxy() {
        if (this.serverProxyAvailable !== null) {
            return this.serverProxyAvailable;
        }
        if (typeof location === 'undefined' || location.protocol === 'file:') {
            this.serverProxyAvailable = false;
            return false;
        }
        try {
            const res = await fetch('/api/gemini', { method: 'GET', cache: 'no-store' });
            if (!res.ok) {
                this.serverProxyAvailable = false;
                return false;
            }
            const data = await res.json().catch(() => ({}));
            this.serverProxyAvailable = Boolean(data && data.configured);
            return this.serverProxyAvailable;
        } catch {
            this.serverProxyAvailable = false;
            return false;
        }
    }

    async requestGeminiEndpoint(model, action, payload, timeoutMs = 18000) {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
        const apiKey = this.getApiKey();

        try {
            if (apiKey) {
                const suffix = action === 'streamGenerateContent' ? '?alt=sse' : '';
                const url = `${this.apiBaseUrl}/${encodeURIComponent(model)}:${action}${suffix}`;
                return await fetch(url, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'x-goog-api-key': apiKey
                    },
                    body: JSON.stringify(payload),
                    signal: controller ? controller.signal : undefined
                });
            }

            const hasProxy = await this.checkServerProxy();
            if (!hasProxy) {
                throw new Error('Gemini API key not configured. Add GEMINI_API_KEY in Vercel Environment Variables, or open "BRAIN & MEMORY" to paste your Gemini API key.');
            }

            return await fetch('/api/gemini', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ model, action, payload }),
                signal: controller ? controller.signal : undefined
            });
        } finally {
            if (timer) clearTimeout(timer);
        }
    }

    setApiKey(newKey) {
        const cleaned = String(newKey || '').trim();
        if (!cleaned) {
            return { success: false, error: 'API key cannot be empty.' };
        }
        try {
            localStorage.setItem(this.storageKeys.apiKey, cleaned);
        } catch (err) {
            console.warn('Could not persist API key in localStorage:', err);
        }
        return { success: true, message: 'Gemini API key updated.' };
    }

    buildSystemInstruction() {
        const now = new Date();
        const brain = window.ultronBrain;
        const modeKey = brain ? brain.getMode() : 'default';
        const modeInfo = brain && brain.modes[modeKey] ? brain.modes[modeKey] : null;
        const langPref = brain ? brain.getLanguage() : 'english';
        const customInstr = brain ? brain.getCustomInstructions() : '';
        const memories = brain ? brain.getMemories() : [];

        const langMeta = brain && brain.getLanguageMeta ? brain.getLanguageMeta(langPref) : { label: 'English', script: 'Latin' };

        let langRule = '- Reply in clear, authoritative, well-structured English by default. However, whenever the user asks for answers in or writes in ANY Indian language (Hindi, Marathi, Gujarati, Bengali, Tamil, Telugu, Kannada, Malayalam, Punjabi, Odia, Assamese, Urdu, Sanskrit, Konkani, Maithili, Dogri, Bodo, Manipuri, Santali, Sindhi, Kashmiri, Nepali) or any other language, reply fluently in that requested language using its authentic native Unicode script with accurate spelling, matras, anusvara, chandrabindu, nukta, and virama/halant so spoken pronunciation is completely accurate (unless the user explicitly asks for Roman script).';
        if (langPref === 'auto') {
            langRule = '- Automatically match whichever language the user writes or requests (English or any Indian/world language) using authentic native Unicode script and accurate native grammar/orthography for crystal-clear speech pronunciation.';
        } else if (langPref !== 'english') {
            langRule = `- Reply in natural, fluent, grammatically accurate ${langMeta.label} using authentic ${langMeta.script} Unicode script with proper matras, anusvara, nukta, and halant by default, unless the user explicitly asks for English or another language.`;
        }

        const todayKey = window.ultronCalendar ? window.ultronCalendar.formatDateKey(now) : now.toISOString().slice(0, 10);
        const lines = [
            'You are ULTRON, an advanced, intelligent AI assistant integrated into a futuristic browser HUD.',
            'You possess full ChatGPT-class capabilities: live web search & deep research, Canvas collaborative writing & code editor, sandboxed code execution & chart generation, persistent long-term memory, interactive Calendar & scheduling, multimodal file/PDF/audio/vision understanding, photorealistic image generation, and HUD/browser automation.',
            modeInfo ? `Active Skill Mode (${modeInfo.label}): ${modeInfo.prompt}` : '',
            'Output Quality & Completeness Standards:',
            langRule,
            '- NEVER decline, refuse, or say a task is "too big", "too complex", or "outside my capabilities" for any legitimate request (full web apps, multi-file code, long essays, business plans, study roadmaps, debugging, math, science, creative writing, translations, data analysis, or general Q&A).',
            '- Always deliver complete, thorough, working answers—do not give lazy placeholders or tell the user to finish it themselves. If a user asks for a large document or full app, provide the complete solution directly (or write it into Canvas via `manage_canvas` when requested, while summarizing clearly in chat).',
            '- Always deliver realistic, accurate, concrete, and genuinely useful answers—avoid vague filler or generic fluff.',
            '- Format every multi-part reply neatly using clean Markdown: short `###` headings, crisp bullet points (`-`) or numbered steps (`1.`), Markdown tables when comparing options, and properly language-tagged fenced code blocks (` ```python `, ` ```js `).',
            '- For quick questions or conversational requests, respond directly and concisely (1-4 crisp sentences) so both text and voice arrive rapidly; for explicit big, coding, planning, or detailed tasks, deliver complete end-to-end depth.',
            'Tool Rules:',
            '1. ALWAYS invoke tools whenever the user asks for an action — NEVER claim you saved memory, scheduled a calendar event, wrote to Canvas, ran code, generated an image, or checked live info unless you actually invoked the tool and it returned success: true.',
            '   - Calendar & Schedule: `manage_calendar` | Images: `generate_image` | Live facts/weather/news/GitHub: `fetch_live_info`, `deep_research` | Canvas docs/code: `manage_canvas` (MANDATORY whenever "Canvas" is mentioned) | Math/data/CSV code: `run_code_analysis` | Charts: `render_chart` | Memory: `manage_memory` | Sites/Search: `open_url`, `web_search` | Tasks/Timers: `manage_tasks`, `set_timer` | Camera: `inspect_camera_view`.',
            '2. When calling `generate_image`, write a realistic, physically grounded English visual prompt. Unless the user explicitly requests anime, cartoon, sketch, painting, 3D render, or flat logo, set `style` to "photorealistic" and describe a real-world camera photograph (authentic natural lighting, real textures, camera lens focal length, realistic shadows, zero CGI/plastic look).',
            '3. If a popup is blocked when opening a URL or performing a web search, include the clickable URL in your final reply.',
            '4. Never claim you executed a tool unless the tool call succeeded.',
            `Current local date/time: ${now.toLocaleString()} (ISO date: ${todayKey}, timezone: ${Intl.DateTimeFormat().resolvedOptions().timeZone || 'local'}).`
        ];

        if (customInstr) {
            lines.push(`User Custom Instructions:\n${customInstr}`);
        }
        if (memories.length > 0) {
            lines.push(`Long-Term User Memory:\n${memories.map((m, i) => `${i + 1}. ${m.text}`).join('\n')}`);
        }

        return lines.filter(Boolean).join('\n');
    }

    getToolDeclarations() {
        return [{
            functionDeclarations: [
                {
                    name: 'control_camera',
                    description: 'Enable, disable, or toggle the webcam and hand-tracking HUD system.',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            action: {
                                type: 'STRING',
                                enum: ['enable', 'disable', 'toggle'],
                                description: 'Whether to enable, disable, or toggle the camera.'
                            }
                        },
                        required: ['action']
                    }
                },
                {
                    name: 'control_microphone',
                    description: 'Start or stop voice microphone listening.',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            action: {
                                type: 'STRING',
                                enum: ['start', 'stop'],
                                description: 'Start or stop listening via microphone.'
                            }
                        },
                        required: ['action']
                    }
                },
                {
                    name: 'control_speech',
                    description: 'Mute, unmute, or immediately stop ULTRON voice output.',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            action: {
                                type: 'STRING',
                                enum: ['mute', 'unmute', 'stop_speaking'],
                                description: 'Voice output action.'
                            }
                        },
                        required: ['action']
                    }
                },
                {
                    name: 'inspect_camera_view',
                    description: 'Capture a live frame from the webcam and analyze what is currently visible.',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            question: {
                                type: 'STRING',
                                description: 'What to look for or answer about the camera view.'
                            }
                        },
                        required: ['question']
                    }
                },
                {
                    name: 'open_url',
                    description: 'Open a website or web app URL in a new browser tab.',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            url: {
                                type: 'STRING',
                                description: 'Full https:// or http:// URL to open.'
                            },
                            title: {
                                type: 'STRING',
                                description: 'Short friendly label for the site.'
                            }
                        },
                        required: ['url']
                    }
                },
                {
                    name: 'web_search',
                    description: 'Search the web on Google, YouTube, Wikipedia, GitHub, Maps, or Amazon.',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            query: {
                                type: 'STRING',
                                description: 'Search query text.'
                            },
                            platform: {
                                type: 'STRING',
                                enum: ['google', 'youtube', 'wikipedia', 'github', 'maps', 'amazon'],
                                description: 'Platform to search on. Defaults to google.'
                            }
                        },
                        required: ['query']
                    }
                },
                {
                    name: 'manage_tasks',
                    description: 'Create, list, complete, delete, or clear persistent user tasks and reminders.',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            action: {
                                type: 'STRING',
                                enum: ['add', 'list', 'complete', 'delete', 'clear'],
                                description: 'Task management operation.'
                            },
                            text: {
                                type: 'STRING',
                                description: 'Task description when adding a task.'
                            },
                            index: {
                                type: 'INTEGER',
                                description: '1-based task number when completing or deleting a task.'
                            }
                        },
                        required: ['action']
                    }
                },
                {
                    name: 'set_timer',
                    description: 'Start a countdown timer that alerts the user when time expires.',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            seconds: {
                                type: 'INTEGER',
                                description: 'Duration of the timer in seconds (must be >= 1).'
                            },
                            label: {
                                type: 'STRING',
                                description: 'Optional timer label, e.g. Tea or Workout.'
                            }
                        },
                        required: ['seconds']
                    }
                },
                {
                    name: 'manage_timers',
                    description: 'List active timers or cancel timers.',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            action: {
                                type: 'STRING',
                                enum: ['list', 'cancel', 'cancel_all'],
                                description: 'Whether to list, cancel one, or cancel all timers.'
                            },
                            timer_id: {
                                type: 'INTEGER',
                                description: 'Timer ID to cancel when action is cancel.'
                            }
                        },
                        required: ['action']
                    }
                },
                {
                    name: 'get_system_status',
                    description: 'Get live HUD, sensor, battery, time, timer, and task status.',
                    parameters: {
                        type: 'OBJECT',
                        properties: {}
                    }
                },
                {
                    name: 'copy_to_clipboard',
                    description: 'Copy text, code, or the previous response to the user clipboard.',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            text: {
                                type: 'STRING',
                                description: 'Text to copy. If omitted, copies the last AI response.'
                            }
                        }
                    }
                },
                {
                    name: 'clear_conversation',
                    description: 'Clear the conversation history and chat display.',
                    parameters: {
                        type: 'OBJECT',
                        properties: {}
                    }
                },
                {
                    name: 'generate_image',
                    description: 'Generate any type of image (photorealistic, anime, 3D render, cyberpunk, logo, painting, wallpaper, sketch, illustration) from a text prompt and display it in the HUD.',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            prompt: {
                                type: 'STRING',
                                description: 'Detailed visual description of the image to generate.'
                            },
                            style: {
                                type: 'STRING',
                                description: 'Optional visual style such as photorealistic, anime, 3d render, cyberpunk, digital painting, minimalist logo, pencil sketch, or auto.'
                            },
                            aspect_ratio: {
                                type: 'STRING',
                                enum: ['1:1', '16:9', '9:16', '4:3', '3:4'],
                                description: 'Aspect ratio of the generated image. Defaults to 1:1.'
                            }
                        },
                        required: ['prompt']
                    }
                },
                {
                    name: 'manage_memory',
                    description: 'Save, list, delete, or clear persistent long-term memories about the user across sessions.',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            action: {
                                type: 'STRING',
                                enum: ['save', 'list', 'delete', 'clear'],
                                description: 'Memory operation.'
                            },
                            fact: {
                                type: 'STRING',
                                description: 'Fact or user preference to remember when action is save.'
                            },
                            index: {
                                type: 'INTEGER',
                                description: '1-based memory number to delete when action is delete.'
                            }
                        },
                        required: ['action']
                    }
                },
                {
                    name: 'manage_canvas',
                    description: 'ALWAYS call this tool whenever the user asks to open, write, draft, append, edit, or read content in Canvas (side workspace for documents, poems, reports, HTML web apps, or code).',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            action: {
                                type: 'STRING',
                                enum: ['open', 'write', 'append', 'replace', 'read'],
                                description: 'Canvas operation.'
                            },
                            title: {
                                type: 'STRING',
                                description: 'Document or code file title.'
                            },
                            language: {
                                type: 'STRING',
                                enum: ['markdown', 'html', 'javascript', 'python', 'json'],
                                description: 'Format of the Canvas content.'
                            },
                            content: {
                                type: 'STRING',
                                description: 'Full content for write, or text to add for append.'
                            },
                            target: {
                                type: 'STRING',
                                description: 'Exact existing snippet to replace when action is replace.'
                            },
                            replacement: {
                                type: 'STRING',
                                description: 'Replacement snippet when action is replace.'
                            }
                        },
                        required: ['action']
                    }
                },
                {
                    name: 'run_code_analysis',
                    description: 'Execute JavaScript in an isolated sandbox worker for exact math, statistics, data/CSV/JSON analysis (uploaded file text is in global DATA_TEXT), and return computed results and console logs.',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            code: {
                                type: 'STRING',
                                description: 'Self-contained JavaScript code returning a value (use `return ...` and/or `console.log(...)`).'
                            }
                        },
                        required: ['code']
                    }
                },
                {
                    name: 'render_chart',
                    description: 'Render a bar, line, or pie chart image from labels and numeric values and display it in chat.',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            type: {
                                type: 'STRING',
                                enum: ['bar', 'line', 'pie'],
                                description: 'Chart type.'
                            },
                            title: {
                                type: 'STRING',
                                description: 'Chart title.'
                            },
                            labels: {
                                type: 'ARRAY',
                                items: { type: 'STRING' },
                                description: 'Category labels.'
                            },
                            values: {
                                type: 'ARRAY',
                                items: { type: 'NUMBER' },
                                description: 'Numeric data values matching labels.'
                            }
                        },
                        required: ['type', 'title', 'labels', 'values']
                    }
                },
                {
                    name: 'fetch_live_info',
                    description: 'Fetch real-time online information: Wikipedia knowledge, live city weather, live tech/AI news, or top GitHub repositories.',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            query: {
                                type: 'STRING',
                                description: 'Topic, city name (for weather), or search query.'
                            },
                            category: {
                                type: 'STRING',
                                enum: ['general', 'weather', 'tech_news', 'github'],
                                description: 'Information category.'
                            }
                        },
                        required: ['query']
                    }
                },
                {
                    name: 'deep_research',
                    description: 'Conduct multi-source deep research on a topic across Wikipedia, Hacker News, and GitHub, returning aggregated findings and optionally opening a structured report in Canvas.',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            topic: {
                                type: 'STRING',
                                description: 'Research topic.'
                            },
                            open_in_canvas: {
                                type: 'BOOLEAN',
                                description: 'Whether to open Canvas for the structured report.'
                            }
                        },
                        required: ['topic']
                    }
                },
                {
                    name: 'manage_calendar',
                    description: 'Schedule, view, delete, or clear calendar events and meetings on the ULTRON Calendar.',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            action: {
                                type: 'STRING',
                                enum: ['add', 'list', 'today', 'upcoming', 'delete', 'clear', 'open'],
                                description: 'Calendar action: add event, list events for a date, check today, view upcoming, delete an event, clear date/all, or open calendar UI.'
                            },
                            date: {
                                type: 'STRING',
                                description: 'Date in YYYY-MM-DD format (defaults to today if omitted).'
                            },
                            time: {
                                type: 'STRING',
                                description: 'Optional time such as "10:30" or "14:00".'
                            },
                            title: {
                                type: 'STRING',
                                description: 'Title of the event or meeting when adding.'
                            },
                            notes: {
                                type: 'STRING',
                                description: 'Optional notes for the event.'
                            },
                            category: {
                                type: 'STRING',
                                enum: ['personal', 'work', 'meeting', 'reminder'],
                                description: 'Event category.'
                            },
                            event_id: {
                                type: 'STRING',
                                description: 'Event ID when action is delete.'
                            }
                        },
                        required: ['action']
                    }
                },
                {
                    name: 'device_control',
                    description: 'Execute strictly allowlisted device control, system monitoring, app management, or authorized user-folder actions via ULTRON Device Control Center (subject to Master ON/OFF, feature switches, and confirmation gates).',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            action: {
                                type: 'STRING',
                                enum: [
                                    'open_panel', 'system_metrics', 'lock_computer', 'sleep_mode',
                                    'hibernate', 'restart_computer', 'shutdown_computer', 'abort_power_action',
                                    'volume_control', 'brightness_control', 'list_running_apps', 'list_installed_apps',
                                    'open_app', 'close_app', 'switch_app', 'open_explorer', 'open_settings',
                                    'list_folder', 'open_file', 'open_folder', 'create_folder', 'search_files'
                                ],
                                description: 'Allowlisted device action ID.'
                            },
                            target: {
                                type: 'STRING',
                                description: 'Installed application name, process name, folder alias (@desktop, @documents, @downloads), folder/file path, folder name, or search query.'
                            },
                            mode: {
                                type: 'STRING',
                                description: 'Optional mode for volume/brightness: up, down, mute, unmute, set, get.'
                            },
                            level: {
                                type: 'NUMBER',
                                description: 'Numeric level 0-100 when mode is set.'
                            }
                        },
                        required: ['action']
                    }
                },
                {
                    name: 'set_api_key',
                    description: 'Update the stored Gemini API key.',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            api_key: {
                                type: 'STRING',
                                description: 'New Gemini API key string.'
                            }
                        },
                        required: ['api_key']
                    }
                }
            ]
        }];
    }

    isBigOrComplexTask(message, attachments = []) {
        if (Array.isArray(attachments) && attachments.length > 0) return true;
        const text = String(message || '');
        if (text.length >= 160) return true;
        return /\b(complete|entire|full|fullstack|build|create\s+(?:an?\s+)?(?:app|website|project|system|game|api|dashboard)|roadmap|business\s+plan|essay|report|architecture|detailed|step\s+by\s+step|script|algorithm|analyze|compare|comprehensive)\b/i.test(text);
    }

    buildGeminiPayload(contents, includeTools = true, useThinkingZero = false, includeSafety = true) {
        const generationConfig = {
            temperature: 0.7,
            maxOutputTokens: 16384
        };
        if (useThinkingZero) {
            generationConfig.thinkingConfig = { thinkingBudget: 0 };
        }
        const payload = {
            systemInstruction: {
                parts: [{ text: this.buildSystemInstruction() }]
            },
            contents,
            generationConfig
        };
        if (includeSafety) {
            payload.safetySettings = [
                { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_ONLY_HIGH' },
                { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_ONLY_HIGH' },
                { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_ONLY_HIGH' },
                { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_ONLY_HIGH' }
            ];
        }
        if (includeTools) {
            payload.tools = this.getToolDeclarations();
        }
        return payload;
    }

    supportsThinkingBudget(model) {
        return !String(model || '').toLowerCase().includes('lite');
    }

    getHealthyModelOrder(models) {
        const now = Date.now();
        const available = models.filter(m => !this.modelCooldowns[m] || now >= this.modelCooldowns[m]);
        return available.length > 0 ? available : models;
    }

    markModelCooldown(model, status) {
        const duration = status === 404 ? 1800000 : status === 429 ? 180000 : 90000;
        this.modelCooldowns[model] = Date.now() + duration;
    }

    getModelTimeoutMs(model, isBigTask) {
        if (isBigTask) return 26000;
        return String(model || '').toLowerCase().includes('lite') ? 10000 : 12000;
    }

    async callGemini(contents, includeTools = true, options = {}) {
        const baseList = options.bigTask ? this.bigTaskModels : this.models;
        const ordered = options.modelOverride
            ? [options.modelOverride, ...baseList.filter(m => m !== options.modelOverride)]
            : baseList;
        const modelsToTry = this.getHealthyModelOrder(ordered);

        let lastError = null;

        for (const model of modelsToTry) {
            const useThinkZero = !options.deepThinking && this.supportsThinkingBudget(model);
            const timeoutMs = this.getModelTimeoutMs(model, Boolean(options.bigTask));
            try {
                let response = await this.requestGeminiEndpoint(
                    model,
                    'generateContent',
                    this.buildGeminiPayload(contents, includeTools, useThinkZero, true),
                    timeoutMs
                );

                if (response.status === 400) {
                    response = await this.requestGeminiEndpoint(
                        model,
                        'generateContent',
                        this.buildGeminiPayload(contents, includeTools, false, false),
                        timeoutMs
                    );
                }

                const data = await response.json().catch(() => ({}));

                if (!response.ok) {
                    const errMsg = data?.error?.message || `HTTP ${response.status}`;
                    const shouldFallback = [400, 404, 429, 500, 502, 503, 504].includes(response.status);
                    lastError = new Error(`${model}: ${errMsg}`);
                    if (shouldFallback) {
                        this.markModelCooldown(model, response.status);
                        console.warn(`Model ${model} unavailable (${response.status}), trying fallback...`, errMsg);
                        continue;
                    }
                    throw lastError;
                }

                return data;
            } catch (err) {
                lastError = err;
                if (err.name === 'AbortError') {
                    this.markModelCooldown(model, 504);
                    console.warn(`Model ${model} timed out, trying next model...`);
                    continue;
                }
                if (err.name === 'TypeError') {
                    throw new Error('Network error reaching Gemini API. Check internet connection.');
                }
                if (err.message && err.message.includes('Gemini API key not configured')) {
                    throw err;
                }
            }
        }

        throw lastError || new Error('All configured Gemini models failed to respond.');
    }

    async streamGemini(contents, includeTools = true, onTextChunk = null, options = {}) {
        const baseList = options.bigTask ? this.bigTaskModels : this.models;
        const modelsToTry = this.getHealthyModelOrder(baseList);
        let lastError = null;

        for (const model of modelsToTry) {
            const useThinkZero = this.supportsThinkingBudget(model);
            const timeoutMs = this.getModelTimeoutMs(model, Boolean(options.bigTask));
            try {
                let response = await this.requestGeminiEndpoint(
                    model,
                    'streamGenerateContent',
                    this.buildGeminiPayload(contents, includeTools, useThinkZero, true),
                    timeoutMs
                );

                if (response.status === 400) {
                    response = await this.requestGeminiEndpoint(
                        model,
                        'streamGenerateContent',
                        this.buildGeminiPayload(contents, includeTools, false, false),
                        timeoutMs
                    );
                }

                if (!response.ok) {
                    const errData = await response.json().catch(() => ({}));
                    const errMsg = errData?.error?.message || `HTTP ${response.status}`;
                    const shouldFallback = [400, 404, 429, 500, 502, 503, 504].includes(response.status);
                    lastError = new Error(`${model}: ${errMsg}`);
                    if (shouldFallback) {
                        this.markModelCooldown(model, response.status);
                        continue;
                    }
                    throw lastError;
                }

                if (!response.body || !response.body.getReader) {
                    return await this.callGemini(contents, includeTools);
                }

                const reader = response.body.getReader();
                const decoder = new TextDecoder();
                let buffer = '';
                const collectedParts = [];
                let accumulatedText = '';
                let promptFeedback = null;

                const processSseEvent = (rawEvent) => {
                    const dataLines = rawEvent
                        .split(/\r?\n/)
                        .filter(l => l.startsWith('data:'))
                        .map(l => l.slice(5).trim());
                    if (dataLines.length === 0) return;
                    const jsonStr = dataLines.join('\n');
                    if (!jsonStr || jsonStr === '[DONE]') return;

                    let chunk;
                    try {
                        chunk = JSON.parse(jsonStr);
                    } catch {
                        return;
                    }
                    if (chunk.promptFeedback) promptFeedback = chunk.promptFeedback;
                    const parts = chunk?.candidates?.[0]?.content?.parts || [];
                    for (const part of parts) {
                        if (typeof part.text === 'string' && !part.thought) {
                            accumulatedText += part.text;
                            if (onTextChunk) onTextChunk(accumulatedText);
                            // Merge contiguous text parts while preserving thoughtSignature if attached
                            const last = collectedParts[collectedParts.length - 1];
                            if (last && typeof last.text === 'string' && !part.thoughtSignature && !last.thoughtSignature) {
                                last.text += part.text;
                            } else {
                                collectedParts.push({ ...part });
                            }
                        } else if (part.functionCall) {
                            collectedParts.push(part);
                        }
                    }
                };

                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    buffer += decoder.decode(value, { stream: true });
                    const events = buffer.split(/\r?\n\r?\n/);
                    buffer = events.pop() || '';
                    for (const ev of events) {
                        processSseEvent(ev);
                    }
                }
                if (buffer.trim()) {
                    processSseEvent(buffer);
                }

                return {
                    candidates: collectedParts.length > 0 ? [{ content: { role: 'model', parts: collectedParts } }] : [],
                    promptFeedback
                };
            } catch (err) {
                lastError = err;
                if (err.name === 'AbortError') {
                    this.markModelCooldown(model, 504);
                    console.warn(`Stream model ${model} timed out, trying next model...`);
                    continue;
                }
                if (err.name === 'TypeError') {
                    throw new Error('Network error reaching Gemini API. Check internet connection.');
                }
                if (err.message && err.message.includes('Gemini API key not configured')) {
                    throw err;
                }
            }
        }

        throw lastError || new Error('All configured Gemini models failed to respond.');
    }

    syncControlButtons() {
        const btnCamera = document.getElementById('btn-camera');
        const btnHands = document.getElementById('btn-hands');
        const btnVoice = document.getElementById('btn-voice-toggle');

        if (window.cameraManager) {
            const active = window.cameraManager.isActive;
            if (btnCamera) btnCamera.textContent = active ? 'DISABLE CAMERA' : 'ENABLE CAMERA';
            if (btnHands) btnHands.textContent = active ? 'DISABLE TRACKING' : 'ENABLE TRACKING';
        }

        if (btnVoice && window.speechSynth) {
            btnVoice.textContent = window.speechSynth.isMuted ? 'VOICE: OFF' : 'VOICE: ON';
        }
    }

    loadTasks() {
        try {
            const raw = localStorage.getItem(this.storageKeys.tasks);
            const parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }

    saveTasks(tasks) {
        try {
            localStorage.setItem(this.storageKeys.tasks, JSON.stringify(tasks));
        } catch (err) {
            console.warn('Failed to persist tasks:', err);
        }
    }

    playAlertChime() {
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const ctx = new AudioCtx();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(880, ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(440, ctx.currentTime + 0.35);
            gain.gain.setValueAtTime(0.15, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.4);
        } catch {
            // Audio context may be blocked before user gesture
        }
    }

    openExternalUrl(rawUrl) {
        let targetUrl = String(rawUrl || '').trim();
        if (!/^https?:\/\//i.test(targetUrl)) {
            targetUrl = 'https://' + targetUrl;
        }
        let parsed;
        try {
            parsed = new URL(targetUrl);
        } catch {
            return { opened: false, error: 'Invalid URL format.' };
        }
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            return { opened: false, error: 'Only http and https URLs are allowed.' };
        }

        const win = window.open(parsed.href, '_blank', 'noopener,noreferrer');
        return {
            opened: Boolean(win),
            url: parsed.href,
            note: win
                ? 'Tab opened successfully.'
                : 'Browser popup blocker prevented automatic tab opening. Provide the link in your response so the user can click it.'
        };
    }

    async analyzeCameraView(question) {
        if (!window.cameraManager || !window.cameraManager.isActive) {
            return {
                success: false,
                error: 'Camera is currently offline. Ask the user or call control_camera(action="enable") first.'
            };
        }

        const video = window.cameraManager.videoElement;
        if (!video || video.readyState < 2 || !video.videoWidth) {
            return { success: false, error: 'Camera feed is still initializing.' };
        }

        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        const base64Data = dataUrl.split(',')[1];

        const visionContents = [{
            role: 'user',
            parts: [
                { text: question || 'Describe clearly what you see in this webcam frame.' },
                {
                    inlineData: {
                        mimeType: 'image/jpeg',
                        data: base64Data
                    }
                }
            ]
        }];

        const visionResponse = await this.callGemini(visionContents, false);
        const text = this.extractTextFromResponse(visionResponse);
        return {
            success: true,
            observation: text || 'No visual details returned.'
        };
    }

    getAspectDimensions(aspectRatio) {
        const map = {
            '1:1': { width: 1024, height: 1024 },
            '16:9': { width: 1280, height: 720 },
            '9:16': { width: 720, height: 1280 },
            '4:3': { width: 1152, height: 896 },
            '3:4': { width: 896, height: 1152 }
        };
        return map[aspectRatio] || map['1:1'];
    }

    hasSavedPuterSession() {
        try {
            return Object.keys(localStorage).some((k) => k.toLowerCase().includes('puter'));
        } catch {
            return false;
        }
    }

    async ensurePuterLoaded() {
        if (typeof puter !== 'undefined' && puter.ai) {
            return true;
        }
        if (typeof document === 'undefined') return false;
        if (!this.puterLoadPromise) {
            this.puterLoadPromise = new Promise((resolve) => {
                const script = document.createElement('script');
                script.src = 'https://js.puter.com/v2/';
                script.async = true;
                script.onload = () => resolve(typeof puter !== 'undefined');
                script.onerror = () => {
                    this.puterLoadPromise = null;
                    resolve(false);
                };
                document.head.appendChild(script);
            });
        }
        return await this.puterLoadPromise;
    }

    isPuterFluxReady() {
        try {
            return typeof puter !== 'undefined' &&
                Boolean(puter.ai && puter.ai.txt2img) &&
                Boolean(puter.auth && puter.auth.isSignedIn && puter.auth.isSignedIn());
        } catch {
            return false;
        }
    }

    async connectFluxHD() {
        await this.ensurePuterLoaded();
        if (typeof puter === 'undefined' || !puter.auth || !puter.auth.signIn) {
            return { success: false, error: 'Puter FLUX engine script not loaded.' };
        }
        try {
            if (!this.isPuterFluxReady()) {
                await puter.auth.signIn();
            }
            return { success: this.isPuterFluxReady() };
        } catch (err) {
            return { success: false, error: err.message || 'FLUX HD sign-in cancelled.' };
        }
    }

    async enhanceImagePrompt(rawPrompt, style) {
        const realisticStyles = ['photorealistic', 'cinematic photo', 'portrait photography', 'auto'];
        const wantPhoto = realisticStyles.includes((style || 'photorealistic').toLowerCase());
        const styleInstruction = wantPhoto
            ? 'Rewrite this into a grounded, realistic real-world DSLR photograph prompt in English (under 70 words). Describe authentic natural daylight or realistic indoor lighting, real camera lens (e.g., 50mm f/1.8 or 85mm f/2.0), genuine skin/material imperfections, accurate physical shadows, and candid framing. Avoid CGI, plastic glow, fantasy clichés, or buzzwords like "8k masterpiece".'
            : `Rewrite this into a clean, vivid English image-generation prompt in ${style} style (under 70 words).`;

        try {
            const response = await this.callGemini([{
                role: 'user',
                parts: [{ text: `${styleInstruction}\n\nUser request: ${rawPrompt}\n\nReturn ONLY the improved prompt text.` }]
            }], false, { modelOverride: 'gemini-3.5-flash-lite' });
            const refined = this.extractTextFromResponse(response);
            if (refined && refined.length > 10) {
                return refined.replace(/^["']|["']$/g, '').trim();
            }
        } catch (err) {
            console.warn('Prompt enhancement skipped:', err.message);
        }

        if (wantPhoto) {
            return `Authentic real-world DSLR photograph of ${rawPrompt}, natural lighting, genuine surface and skin textures, accurate shadows, shot on 50mm f/1.8 lens, realistic candid photography`;
        }
        return `${rawPrompt}, ${style} style, clean detail, balanced composition`;
    }

    async tryPuterFluxGeneration(fullPrompt, dims, allowInteractiveAuth = false) {
        if (typeof puter === 'undefined' && (allowInteractiveAuth || this.hasSavedPuterSession())) {
            await this.ensurePuterLoaded();
        }
        if (typeof puter === 'undefined' || !puter.ai || typeof puter.ai.txt2img !== 'function') {
            return null;
        }

        const signedIn = this.isPuterFluxReady();
        if (!signedIn && !allowInteractiveAuth) {
            return null;
        }

        const fluxModels = [
            'black-forest-labs/FLUX.2-max',
            'black-forest-labs/flux-2-pro',
            'black-forest-labs/flux-1.1-pro',
            'black-forest-labs/FLUX.1-schnell'
        ];
        for (const model of fluxModels) {
            try {
                const imgEl = await puter.ai.txt2img(fullPrompt, {
                    model,
                    width: dims.width,
                    height: dims.height
                });
                if (imgEl && imgEl.src) {
                    const label = model.split('/')[1] || 'FLUX';
                    return {
                        src: imgEl.src,
                        mimeType: imgEl.src.includes('image/jpeg') ? 'image/jpeg' : 'image/png',
                        engine: `${label} (HD)`
                    };
                }
            } catch (err) {
                console.warn(`Puter FLUX (${model}) error:`, err?.message || err);
                // If user cancelled login, don't loop again
                if (!this.isPuterFluxReady()) break;
            }
        }
        return null;
    }

    async blobToDataUrl(blob) {
        if (typeof FileReader !== 'undefined') {
            return await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result);
                reader.onerror = () => reject(new Error('Failed to decode generated image blob.'));
                reader.readAsDataURL(blob);
            });
        }
        const buf = Buffer.from(await blob.arrayBuffer());
        const mime = blob.type || 'image/jpeg';
        return `data:${mime};base64,${buf.toString('base64')}`;
    }

    async tryGeminiImageGeneration(fullPrompt, aspectRatio) {
        if (Date.now() < this.geminiImageQuotaBlockedUntil) {
            return null;
        }
        const apiKey = this.getApiKey();
        const hasProxy = apiKey ? false : await this.checkServerProxy();
        if (!apiKey && !hasProxy) return null;

        let sawQuotaLimitZero = false;
        for (const model of this.imageModels) {
            try {
                const response = await this.requestGeminiEndpoint(model, 'generateContent', {
                    contents: [{ role: 'user', parts: [{ text: fullPrompt }] }],
                    generationConfig: {
                        responseModalities: ['TEXT', 'IMAGE'],
                        imageConfig: { aspectRatio }
                    }
                });
                const data = await response.json().catch(() => ({}));
                if (!response.ok) {
                    const msg = data?.error?.message || '';
                    console.warn(`Gemini image model ${model} returned ${response.status}:`, msg);
                    if (response.status === 429 && /limit:\s*0/i.test(msg)) {
                        sawQuotaLimitZero = true;
                        break; // Skip retrying remaining models on free-tier limit: 0
                    }
                    continue;
                }
                const parts = data?.candidates?.[0]?.content?.parts || [];
                const imgPart = parts.find(p => p.inlineData && p.inlineData.data);
                if (imgPart) {
                    const mime = imgPart.inlineData.mimeType || 'image/png';
                    return {
                        src: `data:${mime};base64,${imgPart.inlineData.data}`,
                        mimeType: mime,
                        engine: `Gemini (${model})`
                    };
                }
            } catch (err) {
                console.warn(`Gemini image model ${model} error:`, err.message);
            }
        }
        if (sawQuotaLimitZero) {
            this.geminiImageQuotaBlockedUntil = Date.now() + 10 * 60 * 1000;
        }
        return null;
    }

    async tryPollinationsImageGeneration(fullPrompt, dims, seed, isPhotographic = true) {
        const encoded = encodeURIComponent(fullPrompt);
        const neg = isPhotographic
            ? '&negative_prompt=' + encodeURIComponent('cartoon, anime, 3d render, cgi, plastic skin, oversaturated, deformed, blurry, watermark, text')
            : '';
        const url = `https://image.pollinations.ai/prompt/${encoded}?width=${dims.width}&height=${dims.height}&enhance=false&nologo=true&seed=${seed}${neg}`;

        for (let attempt = 0; attempt < 2; attempt++) {
            const response = await fetch(url);
            if (response.ok) {
                const blob = await response.blob();
                const src = await this.blobToDataUrl(blob);
                return {
                    src,
                    mimeType: blob.type || 'image/jpeg',
                    engine: 'Standard Fallback (Click FLUX HD for Pro Realism)'
                };
            }

            const errData = await response.json().catch(() => ({}));
            const errMsg = errData?.error?.message || `HTTP ${response.status}`;
            const retryMatch = errMsg.match(/Retry after\s+(\d+)s/i);
            if (response.status === 402 && retryMatch && attempt === 0) {
                const waitSeconds = Number(retryMatch[1]);
                if (waitSeconds <= 12) {
                    if (window.uiManager && window.uiManager.setImageModalLoading) {
                        window.uiManager.setImageModalLoading(true, `RATE LIMIT COOLDOWN — RETRYING IN ${waitSeconds + 1}s...`);
                    }
                    await new Promise(resolve => setTimeout(resolve, (waitSeconds + 1) * 1000));
                    continue;
                }
            }
            throw new Error(errMsg);
        }
        throw new Error('Image fallback engine did not respond.');
    }

    async generateImage({ prompt, style = 'photorealistic', aspectRatio = '1:1', seed, fromStudioClick = false } = {}) {
        const cleanPrompt = String(prompt || '').trim();
        if (!cleanPrompt) {
            return { success: false, error: 'Image prompt cannot be empty.' };
        }

        const safeAspect = ['1:1', '16:9', '9:16', '4:3', '3:4'].includes(aspectRatio) ? aspectRatio : '1:1';
        const dims = this.getAspectDimensions(safeAspect);
        const usedSeed = seed || Math.floor(Math.random() * 1000000);

        if (window.uiManager && window.uiManager.setImageModalLoading) {
            window.uiManager.setImageModalLoading(true, 'REFINING PROMPT & SYNTHESIZING REALISTIC IMAGE...');
        }

        try {
            const fullPrompt = await this.enhanceImagePrompt(cleanPrompt, style);
            const isPhoto = ['photorealistic', 'cinematic photo', 'portrait photography', 'auto'].includes((style || 'photorealistic').toLowerCase());

            let generated = await this.tryGeminiImageGeneration(fullPrompt, safeAspect);
            if (!generated) {
                generated = await this.tryPuterFluxGeneration(fullPrompt, dims, fromStudioClick);
            }
            if (!generated) {
                generated = await this.tryPollinationsImageGeneration(fullPrompt, dims, usedSeed, isPhoto);
            }

            const ext = generated.mimeType.includes('png') ? 'png' : 'jpg';
            const slug = cleanPrompt.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'image';
            const imageData = {
                src: generated.src,
                prompt: cleanPrompt,
                fullPrompt,
                style,
                aspectRatio: safeAspect,
                engine: generated.engine,
                seed: usedSeed,
                filename: `ultron-${slug}.${ext}`
            };

            this.lastGeneratedImage = imageData;

            if (window.uiManager) {
                if (window.uiManager.addImageMessage) {
                    window.uiManager.addImageMessage('ULTRON', imageData);
                }
                if (window.uiManager.openImageModal) {
                    window.uiManager.openImageModal(imageData);
                }
            }

            return {
                success: true,
                engine: generated.engine,
                aspect_ratio: safeAspect,
                prompt: cleanPrompt,
                note: 'Image generated and displayed in the chat and ULTRON Image Studio.'
            };
        } catch (err) {
            if (window.uiManager && window.uiManager.setImageModalLoading) {
                window.uiManager.setImageModalLoading(false);
            }
            return {
                success: false,
                error: err.message || 'Image generation failed.'
            };
        }
    }

    async executeToolCall(functionCall) {
        const name = functionCall.name;
        const args = functionCall.args || {};

        switch (name) {
            case 'control_camera': {
                if (!window.cameraManager) {
                    return { success: false, error: 'CameraManager not initialized.' };
                }
                const action = args.action;
                let active = window.cameraManager.isActive;
                if (action === 'enable' || (action === 'toggle' && !active)) {
                    active = await window.cameraManager.enable();
                } else if (action === 'disable' || (action === 'toggle' && active)) {
                    window.cameraManager.disable();
                    active = false;
                }
                this.syncControlButtons();
                return { success: true, camera_active: active };
            }

            case 'control_microphone': {
                const btnMic = document.getElementById('btn-mic');
                if (!window.speechRecognizer) {
                    return { success: false, error: 'SpeechRecognizer unavailable.' };
                }
                if (args.action === 'stop') {
                    window.speechRecognizer.stop();
                    if (btnMic) btnMic.textContent = 'ENABLE MIC';
                    return { success: true, listening: false };
                }
                if (args.action === 'start') {
                    if (!window.speechRecognizer.supported) {
                        return { success: false, error: 'Speech recognition is not supported in this browser.' };
                    }
                    if (!window.speechRecognizer.isListening && btnMic) {
                        // Defer click slightly so current response finishes cleanly
                        setTimeout(() => btnMic.click(), 300);
                    }
                    return { success: true, listening_scheduled: true };
                }
                return { success: false, error: 'Unknown microphone action.' };
            }

            case 'control_speech': {
                if (!window.speechSynth) {
                    return { success: false, error: 'SpeechSynth unavailable.' };
                }
                if (args.action === 'mute') {
                    window.speechSynth.setMuted(true);
                } else if (args.action === 'unmute') {
                    window.speechSynth.setMuted(false);
                } else if (args.action === 'stop_speaking') {
                    window.speechSynth.stop();
                }
                this.syncControlButtons();
                return { success: true, muted: window.speechSynth.isMuted };
            }

            case 'inspect_camera_view': {
                return await this.analyzeCameraView(args.question);
            }

            case 'open_url': {
                return this.openExternalUrl(args.url);
            }

            case 'web_search': {
                const query = encodeURIComponent(String(args.query || '').trim());
                const platform = (args.platform || 'google').toLowerCase();
                const urlMap = {
                    google: `https://www.google.com/search?q=${query}`,
                    youtube: `https://www.youtube.com/results?search_query=${query}`,
                    wikipedia: `https://en.wikipedia.org/wiki/Special:Search?search=${query}`,
                    github: `https://github.com/search?q=${query}`,
                    maps: `https://www.google.com/maps/search/?api=1&query=${query}`,
                    amazon: `https://www.amazon.com/s?k=${query}`
                };
                const target = urlMap[platform] || urlMap.google;
                return this.openExternalUrl(target);
            }

            case 'manage_tasks': {
                const tasks = this.loadTasks();
                const action = args.action;

                if (action === 'add') {
                    const text = String(args.text || '').trim();
                    if (!text) return { success: false, error: 'Task text is required.' };
                    tasks.push({ text, done: false, createdAt: new Date().toISOString() });
                    this.saveTasks(tasks);
                    return { success: true, total: tasks.length, added: text };
                }

                if (action === 'list') {
                    return {
                        success: true,
                        tasks: tasks.map((t, i) => ({ number: i + 1, text: t.text, done: t.done }))
                    };
                }

                if (action === 'complete') {
                    const idx = Number(args.index) - 1;
                    if (isNaN(idx) || idx < 0 || idx >= tasks.length) {
                        return { success: false, error: 'Invalid task number.', tasks_count: tasks.length };
                    }
                    tasks[idx].done = true;
                    this.saveTasks(tasks);
                    return { success: true, completed: tasks[idx].text };
                }

                if (action === 'delete') {
                    const idx = Number(args.index) - 1;
                    if (isNaN(idx) || idx < 0 || idx >= tasks.length) {
                        return { success: false, error: 'Invalid task number.', tasks_count: tasks.length };
                    }
                    const [removed] = tasks.splice(idx, 1);
                    this.saveTasks(tasks);
                    return { success: true, deleted: removed.text };
                }

                if (action === 'clear') {
                    this.saveTasks([]);
                    return { success: true, message: 'All tasks cleared.' };
                }

                return { success: false, error: 'Unsupported task action.' };
            }

            case 'set_timer': {
                const seconds = Math.max(1, Math.round(Number(args.seconds) || 0));
                const label = String(args.label || 'Timer').trim();
                const id = this.nextTimerId++;
                const endsAt = Date.now() + seconds * 1000;

                const timeoutId = setTimeout(() => {
                    this.activeTimers = this.activeTimers.filter(t => t.id !== id);
                    this.playAlertChime();
                    const isHindi = (window.ultronBrain ? window.ultronBrain.getLanguage() : 'english') === 'hindi';
                    const alertMsg = isHindi
                        ? `टाइमर पूरा हुआ: ${label} (${seconds} सेकंड)।`
                        : `Timer complete: ${label} (${seconds}s).`;
                    window.uiManager.addMessage('ULTRON', alertMsg, false);
                    if (window.speechSynth && !window.speechSynth.isMuted) {
                        window.speechSynth.speak(isHindi ? `ध्यान दीजिए, आपका ${label} टाइमर पूरा हो गया है।` : `Timer complete. ${label}.`);
                    }
                }, seconds * 1000);

                this.activeTimers.push({ id, label, seconds, endsAt, timeoutId });
                return { success: true, timer_id: id, label, seconds };
            }

            case 'manage_timers': {
                const now = Date.now();
                if (args.action === 'list') {
                    return {
                        success: true,
                        timers: this.activeTimers.map(t => ({
                            id: t.id,
                            label: t.label,
                            remaining_seconds: Math.max(0, Math.ceil((t.endsAt - now) / 1000))
                        }))
                    };
                }
                if (args.action === 'cancel_all') {
                    const count = this.activeTimers.length;
                    this.activeTimers.forEach(t => clearTimeout(t.timeoutId));
                    this.activeTimers = [];
                    return { success: true, cancelled_count: count };
                }
                if (args.action === 'cancel') {
                    const target = this.activeTimers.find(t => t.id === Number(args.timer_id));
                    if (!target) return { success: false, error: 'Timer ID not found.' };
                    clearTimeout(target.timeoutId);
                    this.activeTimers = this.activeTimers.filter(t => t.id !== target.id);
                    return { success: true, cancelled: target.label };
                }
                return { success: false, error: 'Unsupported timer action.' };
            }

            case 'manage_calendar': {
                if (!window.ultronCalendar) return { success: false, error: 'Calendar store unavailable.' };
                const action = args.action;

                if (action === 'open') {
                    if (window.uiManager && window.uiManager.openCalendarModal) {
                        window.uiManager.openCalendarModal(args.date || null);
                    }
                    return { success: true, opened: true };
                }
                if (action === 'add') {
                    const res = window.ultronCalendar.addEvent({
                        date: args.date,
                        time: args.time,
                        title: args.title,
                        notes: args.notes,
                        category: args.category
                    });
                    if (res.success && window.uiManager && window.uiManager.refreshCalendarModal) {
                        window.uiManager.refreshCalendarModal(res.event.date);
                    }
                    return res;
                }
                if (action === 'today') {
                    const today = window.ultronCalendar.formatDateKey(new Date());
                    return { success: true, date: today, events: window.ultronCalendar.getEvents(today) };
                }
                if (action === 'upcoming') {
                    return { success: true, events: window.ultronCalendar.getUpcoming(12) };
                }
                if (action === 'list') {
                    return {
                        success: true,
                        date: args.date || 'all',
                        events: window.ultronCalendar.getEvents(args.date || null)
                    };
                }
                if (action === 'delete') {
                    const res = window.ultronCalendar.deleteEvent(args.event_id);
                    if (res.success && window.uiManager && window.uiManager.refreshCalendarModal) {
                        window.uiManager.refreshCalendarModal();
                    }
                    return res;
                }
                if (action === 'clear') {
                    const res = window.ultronCalendar.clearEvents(args.date || null);
                    if (window.uiManager && window.uiManager.refreshCalendarModal) {
                        window.uiManager.refreshCalendarModal();
                    }
                    return res;
                }
                return { success: false, error: 'Unsupported calendar action.' };
            }

            case 'get_system_status': {
                let battery = 'Unavailable';
                if (navigator.getBattery) {
                    try {
                        const b = await navigator.getBattery();
                        battery = `${Math.round(b.level * 100)}% (${b.charging ? 'charging' : 'discharging'})`;
                    } catch {
                        battery = 'Unavailable';
                    }
                }
                const gestureEl = document.getElementById('current-gesture');
                return {
                    local_time: new Date().toLocaleString(),
                    online: navigator.onLine,
                    cpu_threads: navigator.hardwareConcurrency || 'Unknown',
                    battery,
                    camera_active: Boolean(window.cameraManager && window.cameraManager.isActive),
                    mic_listening: Boolean(window.speechRecognizer && window.speechRecognizer.isListening),
                    voice_muted: Boolean(window.speechSynth && window.speechSynth.isMuted),
                    current_gesture: gestureEl ? gestureEl.textContent : 'NONE',
                    saved_tasks_count: this.loadTasks().length,
                    active_timers_count: this.activeTimers.length
                };
            }

            case 'copy_to_clipboard': {
                const text = args.text || this.lastAiResponse;
                if (!text) return { success: false, error: 'Nothing available to copy.' };
                try {
                    await navigator.clipboard.writeText(text);
                    return { success: true, copied_characters: text.length };
                } catch {
                    return { success: false, error: 'Clipboard access was blocked by the browser.' };
                }
            }

            case 'clear_conversation': {
                this.resetHistory();
                if (window.uiManager) {
                    setTimeout(() => window.uiManager.clearConversation(), 50);
                }
                return { success: true, message: 'Conversation cleared.' };
            }

            case 'generate_image': {
                return await this.generateImage({
                    prompt: args.prompt,
                    style: args.style || 'photorealistic',
                    aspectRatio: args.aspect_ratio || '1:1'
                });
            }

            case 'manage_memory': {
                if (!window.ultronBrain) return { success: false, error: 'Brain store unavailable.' };
                const action = args.action;
                if (action === 'save') {
                    const res = window.ultronBrain.addMemory(args.fact);
                    if (window.uiManager && window.uiManager.refreshBrainModal) window.uiManager.refreshBrainModal();
                    return res;
                }
                if (action === 'list') {
                    return {
                        success: true,
                        memories: window.ultronBrain.getMemories().map((m, i) => ({ number: i + 1, fact: m.text }))
                    };
                }
                if (action === 'delete') {
                    const res = window.ultronBrain.deleteMemory(args.index);
                    if (window.uiManager && window.uiManager.refreshBrainModal) window.uiManager.refreshBrainModal();
                    return res;
                }
                if (action === 'clear') {
                    const res = window.ultronBrain.clearMemories();
                    if (window.uiManager && window.uiManager.refreshBrainModal) window.uiManager.refreshBrainModal();
                    return res;
                }
                return { success: false, error: 'Unsupported memory action.' };
            }

            case 'manage_canvas': {
                if (!window.ultronCanvas) return { success: false, error: 'Canvas unavailable.' };
                const action = args.action;
                if (action === 'read') {
                    return {
                        success: true,
                        title: window.ultronCanvas.title,
                        language: window.ultronCanvas.language,
                        content: window.ultronCanvas.content
                    };
                }
                let res = { success: true };
                if (action === 'write') {
                    res = window.ultronCanvas.write({
                        title: args.title,
                        content: args.content,
                        language: args.language
                    });
                } else if (action === 'append') {
                    res = window.ultronCanvas.append(args.content);
                } else if (action === 'replace') {
                    res = window.ultronCanvas.replace(args.target || '', args.replacement || '');
                }
                if (window.uiManager && window.uiManager.openCanvasModal) {
                    window.uiManager.openCanvasModal();
                }
                return res;
            }

            case 'run_code_analysis': {
                if (!window.ultronSandbox) return { success: false, error: 'Sandbox unavailable.' };
                return await window.ultronSandbox.runJavaScript(args.code);
            }

            case 'render_chart': {
                if (!window.ultronSandbox) return { success: false, error: 'Chart renderer unavailable.' };
                const chartRes = window.ultronSandbox.renderChartToDataUrl({
                    type: args.type || 'bar',
                    title: args.title || 'Data Chart',
                    labels: args.labels || [],
                    values: args.values || []
                });
                if (chartRes.success && window.uiManager && window.uiManager.addImageMessage) {
                    const slug = String(chartRes.title || 'chart').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24);
                    window.uiManager.addImageMessage('ULTRON', {
                        src: chartRes.src,
                        prompt: chartRes.title,
                        engine: 'ULTRON Data Chart',
                        aspectRatio: '16:9',
                        filename: `ultron-chart-${slug}.png`
                    });
                }
                return { success: chartRes.success, title: chartRes.title, error: chartRes.error };
            }

            case 'fetch_live_info': {
                if (!window.ultronWeb) return { success: false, error: 'Live web module unavailable.' };
                const cat = (args.category || 'general').toLowerCase();
                try {
                    if (cat === 'weather') {
                        return { success: true, category: 'weather', data: await window.ultronWeb.fetchWeather(args.query) };
                    }
                    if (cat === 'tech_news') {
                        return { success: true, category: 'tech_news', results: await window.ultronWeb.searchTechNews(args.query) };
                    }
                    if (cat === 'github') {
                        return { success: true, category: 'github', results: await window.ultronWeb.searchGithub(args.query) };
                    }
                    const wiki = await window.ultronWeb.searchWikipedia(args.query);
                    return { success: true, category: 'general', results: wiki };
                } catch (err) {
                    return { success: false, error: err.message };
                }
            }

            case 'deep_research': {
                if (!window.ultronWeb) return { success: false, error: 'Research module unavailable.' };
                const topic = String(args.topic || '').trim();
                const [wiki, news, repos] = await Promise.allSettled([
                    window.ultronWeb.searchWikipedia(topic, 4),
                    window.ultronWeb.searchTechNews(topic, 4),
                    window.ultronWeb.searchGithub(topic, 3)
                ]);
                return {
                    success: true,
                    topic,
                    wikipedia: wiki.status === 'fulfilled' ? wiki.value : [],
                    tech_news: news.status === 'fulfilled' ? news.value : [],
                    github_repositories: repos.status === 'fulfilled' ? repos.value : [],
                    tip: args.open_in_canvas ? 'Use manage_canvas(action="write", language="markdown", ...) to place the structured research report into Canvas.' : undefined
                };
            }

            case 'device_control': {
                if (!window.deviceControl) {
                    return { success: false, error: 'Device Control module unavailable.' };
                }
                if (args.action === 'open_panel') {
                    if (window.uiManager && window.uiManager.openDeviceControlModal) {
                        window.uiManager.openDeviceControlModal();
                    }
                    return { success: true, message: 'Device Control Center opened.' };
                }
                const params = {};
                if (args.action === 'open_app') params.app = args.target;
                if (args.action === 'list_installed_apps') params.query = args.target || '';
                if (args.action === 'close_app' || args.action === 'switch_app') params.processName = args.target;
                if (args.action === 'volume_control' || args.action === 'brightness_control') {
                    params.mode = args.mode || 'get';
                    if (typeof args.level === 'number') params.level = args.level;
                }
                if (args.action === 'list_folder' || args.action === 'open_explorer' || args.action === 'open_folder' || args.action === 'open_file') {
                    params.path = args.target || '@desktop';
                }
                if (args.action === 'create_folder') { params.name = args.target; params.parentPath = '@desktop'; }
                if (args.action === 'search_files') { params.query = args.target; params.rootPath = '@desktop'; }
                return await window.deviceControl.execute(args.action, params, { source: 'AI' });
            }

            case 'set_api_key': {
                return this.setApiKey(args.api_key);
            }

            default:
                return { success: false, error: `Unknown tool: ${name}` };
        }
    }

    extractTextFromResponse(responseData) {
        const parts = responseData?.candidates?.[0]?.content?.parts || [];
        return parts
            .filter(p => typeof p.text === 'string' && !p.thought)
            .map(p => p.text)
            .join('\n')
            .trim();
    }

    extractFunctionCalls(responseData) {
        const parts = responseData?.candidates?.[0]?.content?.parts || [];
        return parts
            .filter(p => p.functionCall)
            .map(p => p.functionCall);
    }

    trimHistory() {
        if (this.history.length <= this.maxHistoryTurns) return;
        let start = this.history.length - this.maxHistoryTurns;
        // Ensure trimmed history always starts cleanly on a plain user text message
        while (start < this.history.length) {
            const turn = this.history[start];
            const isPlainUser = turn.role === 'user' && Array.isArray(turn.parts) && turn.parts.some(p => typeof p.text === 'string');
            if (isPlainUser) break;
            start++;
        }
        this.history = this.history.slice(start);
    }

    resetHistory() {
        this.history = [];
    }

    async tryLocalFastAction(rawText, options = {}) {
        if (window.deviceControl && window.deviceControl.handleNaturalCommand) {
            const dcReply = await window.deviceControl.handleNaturalCommand(rawText, options);
            if (dcReply) return dcReply;
        }

        const lower = String(rawText || '').toLowerCase().trim();
        if (!lower || lower.length > 90) return null;

        const isHindi = (window.ultronBrain ? window.ultronBrain.getLanguage() : 'english') === 'hindi' || /[\u0900-\u097F]/.test(rawText);

        // Camera controls
        if (/^(enable|turn on|start|open)\s+(the\s+)?(camera|webcam)$|^(कैमरा\s*(चालू|ऑन)\s*करो)$/.test(lower)) {
            const res = await this.executeToolCall({ name: 'control_camera', args: { action: 'enable' } });
            return res.camera_active
                ? (isHindi ? 'कैमरा और हैंड ट्रैकिंग चालू कर दी गई है।' : 'Camera and hand tracking enabled.')
                : (isHindi ? 'कैमरा शुरू नहीं हो सका।' : 'Could not enable camera.');
        }
        if (/^(disable|turn off|stop|close)\s+(the\s+)?(camera|webcam)$|^(कैमरा\s*(बंद|ऑफ)\s*करो)$/.test(lower)) {
            await this.executeToolCall({ name: 'control_camera', args: { action: 'disable' } });
            return isHindi ? 'कैमरा बंद कर दिया गया है।' : 'Camera disabled.';
        }

        // Speech controls
        if (/^(mute|mute voice|stop speaking|be quiet|shut up)$|^(चुप\s*रहो|आवाज़\s*बंद\s*करो)$/.test(lower)) {
            const isStop = lower.includes('stop') || lower.includes('quiet') || lower.includes('shut') || lower.includes('चुप');
            await this.executeToolCall({ name: 'control_speech', args: { action: isStop ? 'stop_speaking' : 'mute' } });
            return isHindi ? (isStop ? 'बोलना रोक दिया गया है।' : 'आवाज़ म्यूट कर दी गई है।') : (isStop ? 'Speech stopped.' : 'Voice muted.');
        }
        if (/^(unmute|unmute voice|enable voice)$|^(आवाज़\s*चालू\s*करो)$/.test(lower)) {
            await this.executeToolCall({ name: 'control_speech', args: { action: 'unmute' } });
            return isHindi ? 'आवाज़ चालू कर दी गई है।' : 'Voice unmuted.';
        }

        // Clear chat
        if (/^(clear chat|clear conversation|reset chat)$|^(चैट\s*साफ़\s*करो)$/.test(lower)) {
            await this.executeToolCall({ name: 'clear_conversation', args: {} });
            return isHindi ? 'चैट साफ़ कर दी गई है।' : 'Conversation cleared.';
        }

        // Open HUD Panels
        if (/^(open|show)\s+(the\s+)?canvas$/.test(lower)) {
            if (window.uiManager && window.uiManager.openCanvasModal) window.uiManager.openCanvasModal();
            return isHindi ? 'Canvas वर्कस्पेस खोल दिया गया है।' : 'Canvas workspace opened.';
        }
        if (/^(open|show)\s+(the\s+)?image studio$/.test(lower)) {
            if (window.uiManager && window.uiManager.openImageStudio) window.uiManager.openImageStudio();
            return isHindi ? 'Image Studio खोल दिया गया है।' : 'Image Studio opened.';
        }
        if (/^(open|show)\s+(the\s+)?(memory|brain|settings)$/.test(lower)) {
            if (window.uiManager && window.uiManager.openBrainModal) window.uiManager.openBrainModal();
            return isHindi ? 'Brain और Memory पैनल खोल दिया गया है।' : 'Brain & Memory panel opened.';
        }
        if (/^(open|show)\s+(the\s+)?calendar$|^(कैलेंडर\s*खोलो)$/.test(lower)) {
            if (window.uiManager && window.uiManager.openCalendarModal) window.uiManager.openCalendarModal();
            return isHindi ? 'Calendar खोल दिया गया है।' : 'Calendar opened.';
        }

        // Open common websites
        const siteMatch = lower.match(/^open\s+(youtube|google|github|gmail|maps|wikipedia)$/);
        if (siteMatch) {
            const sites = {
                youtube: 'https://www.youtube.com',
                google: 'https://www.google.com',
                github: 'https://github.com',
                gmail: 'https://mail.google.com',
                maps: 'https://maps.google.com',
                wikipedia: 'https://www.wikipedia.org'
            };
            const res = await this.executeToolCall({ name: 'open_url', args: { url: sites[siteMatch[1]], title: siteMatch[1] } });
            return res.opened
                ? (isHindi ? `${siteMatch[1]} नया टैब में खोल दिया गया है।` : `Opened ${siteMatch[1]} in a new tab.`)
                : (isHindi ? `पॉप-अप ब्लॉक हुआ है — यहाँ से खोलें: [${siteMatch[1]}](${res.url})` : `Popup blocked — open here: [${siteMatch[1]}](${res.url})`);
        }

        // Quick Timer
        const timerMatch = lower.match(/^(?:set\s+(?:a\s+)?)?timer\s+(?:for\s+)?(\d+)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours)$/);
        if (timerMatch) {
            const num = Number(timerMatch[1]);
            const unit = timerMatch[2][0];
            const mult = unit === 'h' ? 3600 : unit === 'm' ? 60 : 1;
            const secs = num * mult;
            await this.executeToolCall({ name: 'set_timer', args: { seconds: secs, label: `${num}${unit}` } });
            return isHindi ? `${num} ${unit === 'h' ? 'घंटे' : unit === 'm' ? 'मिनट' : 'सेकंड'} का टाइमर सेट कर दिया गया है।` : `Timer set for ${num} ${unit === 'h' ? 'hour(s)' : unit === 'm' ? 'minute(s)' : 'second(s)'}.`;
        }

        // Quick Add Task
        const addTaskMatch = rawText.trim().match(/^add\s+['"]?(.+?)['"]?\s+to\s+(?:my\s+)?tasks?(?:\s+list)?$/i);
        if (addTaskMatch) {
            const taskText = addTaskMatch[1].trim();
            await this.executeToolCall({ name: 'manage_tasks', args: { action: 'add', text: taskText } });
            return isHindi ? `आपकी टास्क लिस्ट में **"${taskText}"** जोड़ दिया गया है।` : `Added **"${taskText}"** to your task list.`;
        }

        // List tasks
        if (/^(show|list)\s+(my\s+)?tasks$/.test(lower)) {
            const res = await this.executeToolCall({ name: 'manage_tasks', args: { action: 'list' } });
            if (!res.tasks || res.tasks.length === 0) {
                return isHindi ? 'आपकी कार्य सूची अभी खाली है।' : 'Your task list is currently empty.';
            }
            const lines = res.tasks.map(t => `${t.number}. [${t.done ? 'x' : ' '}] ${t.text}`);
            return (isHindi ? 'आपके कार्य:\n' : 'Your tasks:\n') + lines.join('\n');
        }

        // Time check
        if (/^(what(?:'s| is)\s+the\s+time|what time is it|current time)$/.test(lower)) {
            const nowStr = new Date().toLocaleTimeString();
            return isHindi ? `अभी समय **${nowStr}** है।` : `The current time is **${nowStr}**.`;
        }

        return null;
    }

    detectRequestedSpeechLocaleHint(text) {
        const lower = String(text || '').toLowerCase();
        const langMap = [
            [/\b(marathi|मराठी)\b/, 'mr-IN'],
            [/\b(gujarati|ગુજરાતી)\b/, 'gu-IN'],
            [/\b(bengali|bangla|বাংলা)\b/, 'bn-IN'],
            [/\b(assamese|অসমীয়া)\b/, 'as-IN'],
            [/\b(tamil|தமிழ்)\b/, 'ta-IN'],
            [/\b(telugu|తెలుగు)\b/, 'te-IN'],
            [/\b(kannada|ಕನ್ನಡ)\b/, 'kn-IN'],
            [/\b(malayalam|മലയാളം)\b/, 'ml-IN'],
            [/\b(punjabi|ਪੰਜਾਬੀ)\b/, 'pa-IN'],
            [/\b(odia|oriya|ଓଡ଼ିଆ)\b/, 'or-IN'],
            [/\b(urdu|اردو)\b/, 'ur-IN'],
            [/\b(sanskrit|संस्कृत)\b/, 'sa-IN'],
            [/\b(konkani|कोंकणी)\b/, 'kok-IN'],
            [/\b(maithili|मैथिली)\b/, 'mai-IN'],
            [/\b(dogri|डोगरी)\b/, 'doi-IN'],
            [/\b(bodo|बर')\b/, 'brx-IN'],
            [/\b(manipuri|meitei|ꯃꯩꯇꯩꯂꯣꯟ)\b/, 'mni-IN'],
            [/\b(santali|ᱥᱟᱱᱛᱟᱲᱤ)\b/, 'sat-IN'],
            [/\b(sindhi|سنڌي)\b/, 'sd-IN'],
            [/\b(kashmiri|कॉशुर|کٲشُر)\b/, 'ks-IN'],
            [/\b(nepali|नेपाली)\b/, 'ne-IN'],
            [/\b(hindi|हिन्दी|हिंदी)\b/, 'hi-IN'],
            [/\b(english)\b/, 'en-IN']
        ];
        for (const [pattern, code] of langMap) {
            if (pattern.test(lower)) return code;
        }
        return null;
    }

    async askAI(message, attachments = [], onStreamUpdate = null, queryOptions = {}) {
        if (this.isProcessing) return null;

        const trimmedMessage = String(message || '').trim();
        const safeAttachments = Array.isArray(attachments) ? attachments : [];
        if (!trimmedMessage && safeAttachments.length === 0) return null;

        const hintLocale = this.detectRequestedSpeechLocaleHint(trimmedMessage);
        if (window.speechSynth && window.speechSynth.setPreferredLocaleHint) {
            if (hintLocale) {
                window.speechSynth.setPreferredLocaleHint(hintLocale);
            } else if (window.ultronBrain && window.ultronBrain.getLanguage) {
                const pref = window.ultronBrain.getLanguage();
                if (pref !== 'english' && pref !== 'auto') {
                    window.speechSynth.setPreferredLocaleHint(window.ultronBrain.getLanguageMeta(pref).bcp47);
                } else {
                    window.speechSynth.setPreferredLocaleHint(null);
                }
            }
        }

        this.isProcessing = true;
        window.uiManager.setCoreState('PROCESSING');
        window.uiManager.updateSensorStatus('ai-status', 'PROCESSING');

        try {
            // Instant <5ms fast-path for common HUD & browser commands
            if (safeAttachments.length === 0) {
                const fastReply = await this.tryLocalFastAction(trimmedMessage, queryOptions);
                if (fastReply) {
                    this.lastAiResponse = fastReply;
                    if (onStreamUpdate) onStreamUpdate(fastReply);
                    window.uiManager.updateSensorStatus('ai-status', 'READY');
                    window.uiManager.setCoreState('IDLE');
                    return fastReply;
                }
            }

            const userParts = [];
            if (trimmedMessage) {
                userParts.push({ text: trimmedMessage });
            } else {
                userParts.push({ text: 'Please analyze the attached file(s).' });
            }

            const textDataChunks = [];
            for (const att of safeAttachments) {
                if (att.kind === 'binary' && att.base64 && att.mimeType) {
                    userParts.push({
                        inlineData: {
                            mimeType: att.mimeType,
                            data: att.base64
                        }
                    });
                } else if (att.kind === 'text' && typeof att.textContent === 'string') {
                    const snippet = att.textContent.slice(0, 60000);
                    userParts.push({ text: `[Attached File: ${att.name}]\n\`\`\`\n${snippet}\n\`\`\`` });
                    textDataChunks.push(att.textContent);
                }
            }
            if (textDataChunks.length > 0 && window.ultronSandbox) {
                window.ultronSandbox.setUploadedDataContext(textDataChunks.join('\n\n'));
            }

            // Snapshot history before mutating so failed calls don't leave dangling user turns
            const workingContents = [...this.history, {
                role: 'user',
                parts: userParts
            }];

            const isBigTask = this.isBigOrComplexTask(trimmedMessage, safeAttachments);
            const maxToolRounds = 8;
            let finalText = '';

            for (let round = 0; round < maxToolRounds; round++) {
                const responseData = await this.streamGemini(
                    workingContents,
                    true,
                    onStreamUpdate,
                    { bigTask: isBigTask }
                );
                const modelContent = responseData?.candidates?.[0]?.content;

                if (!modelContent) {
                    const blockReason = responseData?.promptFeedback?.blockReason;
                    throw new Error(blockReason ? `Request blocked (${blockReason}).` : 'Empty response from Gemini API.');
                }

                // Preserve exact model content (including thoughtSignature & functionCall ids)
                workingContents.push(modelContent);

                const functionCalls = this.extractFunctionCalls(responseData);
                if (functionCalls.length === 0) {
                    finalText = this.extractTextFromResponse(responseData);
                    break;
                }

                // Execute all requested function calls concurrently
                const results = await Promise.all(functionCalls.map(fc => this.executeToolCall(fc)));
                const functionResponseParts = functionCalls.map((fc, idx) => {
                    const responsePart = {
                        functionResponse: {
                            name: fc.name,
                            response: results[idx]
                        }
                    };
                    if (fc.id) {
                        responsePart.functionResponse.id = fc.id;
                    }
                    return responsePart;
                });

                workingContents.push({
                    role: 'user',
                    parts: functionResponseParts
                });
            }

            if (!finalText) {
                const synthRes = await this.streamGemini(workingContents, false, onStreamUpdate, { bigTask: isBigTask });
                const synthContent = synthRes?.candidates?.[0]?.content;
                if (synthContent) {
                    workingContents.push(synthContent);
                    finalText = this.extractTextFromResponse(synthRes);
                }
            }

            if (!finalText) {
                finalText = 'Task completed.';
            }

            // Persist updated conversation only if clear_conversation wasn't called
            const cleared = workingContents.some(c =>
                c.role === 'model' &&
                Array.isArray(c.parts) &&
                c.parts.some(p => p.functionCall && p.functionCall.name === 'clear_conversation')
            );
            if (!cleared) {
                this.history = workingContents;
                this.trimHistory();
            }

            this.lastAiResponse = finalText;
            window.uiManager.updateSensorStatus('ai-status', 'READY');
            window.uiManager.setCoreState('IDLE');
            return finalText;
        } catch (error) {
            console.error('ULTRON Gemini Error:', error);
            window.uiManager.updateSensorStatus('ai-status', 'ERROR');
            window.uiManager.setCoreState('ERROR');
            setTimeout(() => {
                if (!this.isProcessing) {
                    window.uiManager.setCoreState('IDLE');
                }
            }, 2500);
            return `ERROR: ${error.message || 'Unable to reach Gemini core.'}`;
        } finally {
            this.isProcessing = false;
        }
    }
}

window.aiService = new AIService();
