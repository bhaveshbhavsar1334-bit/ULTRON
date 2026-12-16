// js/deviceControl.js - ULTRON Full Device Control & System Management Module
// Independent module managing Master ON/OFF, 7 Individual Feature Switches,
// allowlisted Local Desktop Agent communication (127.0.0.1:47777), confirmations,
// live monitoring, voice command parsing, activity logs, and Emergency STOP.

class UltronDeviceControl {
    constructor() {
        const sameLocalHost = typeof location !== 'undefined' && location.port === '47777' && ['localhost', '127.0.0.1'].includes(location.hostname);
        this.agentUrls = sameLocalHost
            ? [`http://${location.hostname}:47777`, 'http://127.0.0.1:47777', 'http://localhost:47777']
            : ['http://127.0.0.1:47777', 'http://localhost:47777'];
        this.agentUrls = [...new Set(this.agentUrls)];
        this.agentUrl = this.agentUrls[0];
        this.storageKey = 'ultron_device_control_policy_v1';
        this.token = '';
        this.agentOnline = false;
        this.modalOpen = false;
        this.monitorTimer = null;
        this.reconnectTimer = null;
        this.connectPromise = null;
        this.pendingConfirmation = null;
        this.lastMetrics = null;
        this.webMetrics = null;
        this.runningApps = [];
        this.installedApps = [];
        this.installedAppQuery = '';
        this.shortcuts = [];
        this.currentFolder = '@desktop';
        this.folderEntries = [];
        this.localLog = [];
        this.onUpdateCallbacks = [];

        this.policy = this.loadPolicy();
        this.logEvent('SYSTEM', 'module_init', 'security', 'OK', `Master=${this.policy.masterEnabled ? 'ON' : 'OFF'}`);

        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('focus', () => {
                if (!this.agentOnline && this.policy.masterEnabled && this.isWindowsClient()) {
                    this.connect().catch(() => {});
                }
            });
        }
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
            document.addEventListener('visibilitychange', () => {
                if (!document.hidden && !this.agentOnline && this.policy.masterEnabled && this.isWindowsClient()) {
                    this.connect().catch(() => {});
                }
            });
        }
    }

    isWindowsClient() {
        if (typeof navigator === 'undefined') return true;
        const ua = `${navigator.platform || ''} ${navigator.userAgent || ''}`;
        if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return false;
        if (typeof location !== 'undefined' && ['localhost', '127.0.0.1'].includes(location.hostname)) return true;
        return /Win/i.test(ua);
    }

    async collectWebMetrics() {
        if (typeof navigator === 'undefined') return null;
        let battery = { present: false, percent: null, charging: null };
        if (typeof navigator.getBattery === 'function') {
            try {
                const bat = await navigator.getBattery();
                battery = {
                    present: true,
                    percent: Math.round((bat.level || 0) * 100),
                    charging: Boolean(bat.charging)
                };
            } catch {
                // Ignore unsupported Battery API
            }
        }
        const metrics = {
            hostname: (typeof location !== 'undefined' && location.hostname) ? location.hostname : 'Web Device',
            platform: `${navigator.platform || 'Web'} (${/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') ? 'Mobile' : 'Desktop Browser'})`,
            battery,
            cpu: { percent: '--', cores: navigator.hardwareConcurrency || '-' },
            ram: { percent: '--', usedGb: '-', totalGb: navigator.deviceMemory || '-' },
            internet: { connected: navigator.onLine, latencyMs: null }
        };
        this.webMetrics = metrics;
        return metrics;
    }

    loadPolicy() {
        const defaults = {
            masterEnabled: true,
            features: {
                deviceControl: true,
                voiceControl: true,
                applicationControl: true,
                fileManagement: true,
                systemMonitoring: true,
                backgroundOperations: true,
                automation: true
            }
        };
        try {
            const raw = localStorage.getItem(this.storageKey);
            if (!raw) return defaults;
            const parsed = JSON.parse(raw);
            return {
                masterEnabled: typeof parsed.masterEnabled === 'boolean' ? parsed.masterEnabled : true,
                features: { ...defaults.features, ...(parsed.features || {}) }
            };
        } catch {
            return defaults;
        }
    }

    savePolicy() {
        try {
            localStorage.setItem(this.storageKey, JSON.stringify(this.policy));
        } catch {
            // Ignore storage errors
        }
    }

    subscribe(fn) {
        if (typeof fn === 'function') this.onUpdateCallbacks.push(fn);
    }

    notifyChange() {
        for (const fn of this.onUpdateCallbacks) {
            try { fn(this); } catch { /* ignore listener errors */ }
        }
        if (window.uiManager && window.uiManager.refreshDeviceControlModal) {
            window.uiManager.refreshDeviceControlModal();
        }
    }

    logEvent(source, action, feature, status, detail) {
        this.localLog.unshift({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: new Date().toISOString(),
            source,
            action,
            feature,
            status,
            detail
        });
        if (this.localLog.length > 100) this.localLog.length = 100;
    }

    async probeUrl(baseUrl) {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), 1600) : null;
        try {
            const res = await fetch(`${baseUrl}/api/device/status`, {
                method: 'GET',
                cache: 'no-store',
                signal: controller ? controller.signal : undefined
            });
            if (!res.ok) return null;
            const data = await res.json();
            if (data && data.online) return { baseUrl, data };
            return null;
        } catch {
            return null;
        } finally {
            if (timer) clearTimeout(timer);
        }
    }

    async connect() {
        if (this.connectPromise) return await this.connectPromise;
        this.connectPromise = (async () => {
            try {
                let matched = null;
                if (this.isWindowsClient()) {
                    const probes = this.agentUrls.map((u) =>
                        this.probeUrl(u).then((res) => (res ? res : Promise.reject(new Error('offline'))))
                    );
                    try {
                        matched = await Promise.any(probes);
                    } catch {
                        matched = null;
                    }
                }
                if (!matched) {
                    this.agentOnline = false;
                    this.token = '';
                    await this.collectWebMetrics();
                    if (this.isWindowsClient() && this.policy.masterEnabled && (this.modalOpen || this.policy.features.backgroundOperations)) {
                        this.startReconnectLoop();
                    }
                    this.notifyChange();
                    return false;
                }
                this.agentUrl = matched.baseUrl;
                this.agentOnline = true;
                this.token = matched.data.token || '';
                this.stopReconnectLoop();
                if (this.token) {
                    await this.syncPolicyToAgent();
                    if (this.policy.masterEnabled && this.policy.features.systemMonitoring && (this.modalOpen || this.policy.features.backgroundOperations)) {
                        this.startMonitoringLoop();
                    }
                }
                this.notifyChange();
                return true;
            } catch {
                this.agentOnline = false;
                this.token = '';
                await this.collectWebMetrics();
                this.notifyChange();
                return false;
            } finally {
                this.connectPromise = null;
            }
        })();
        return await this.connectPromise;
    }

    startReconnectLoop() {
        if (this.reconnectTimer || !this.isWindowsClient()) return;
        this.reconnectTimer = setInterval(() => {
            if (this.agentOnline || !this.policy.masterEnabled || (!this.modalOpen && !this.policy.features.backgroundOperations)) {
                this.stopReconnectLoop();
                return;
            }
            if (typeof document === 'undefined' || !document.hidden) {
                this.connect().catch(() => {});
            }
        }, 5000);
    }

    stopReconnectLoop() {
        if (this.reconnectTimer) {
            clearInterval(this.reconnectTimer);
            this.reconnectTimer = null;
        }
    }

    async syncPolicyToAgent() {
        if (!this.agentOnline || !this.token) return;
        try {
            await fetch(`${this.agentUrl}/api/device/policy`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Ultron-Token': this.token
                },
                body: JSON.stringify(this.policy)
            });
        } catch {
            // Agent disconnected
        }
    }

    async setMasterEnabled(enabled) {
        this.policy.masterEnabled = Boolean(enabled);
        this.savePolicy();

        if (!this.policy.masterEnabled) {
            this.stopMonitoringLoop();
            this.pendingConfirmation = null;
            this.logEvent('MASTER', 'system_off', 'master', 'DISABLED', 'All device operations, monitoring & voice device commands disabled.');
        } else {
            this.logEvent('MASTER', 'system_on', 'master', 'ENABLED', 'ULTRON SYSTEM CONTROL activated.');
            await this.connect();
            if (this.policy.features.systemMonitoring && (this.modalOpen || this.policy.features.backgroundOperations)) {
                this.startMonitoringLoop();
            }
        }

        await this.syncPolicyToAgent();
        this.notifyChange();
        return this.policy.masterEnabled;
    }

    async setFeatureEnabled(featureKey, enabled) {
        if (!Object.prototype.hasOwnProperty.call(this.policy.features, featureKey)) return false;
        this.policy.features[featureKey] = Boolean(enabled);
        this.savePolicy();
        this.logEvent('POLICY', `feature_${featureKey}`, featureKey, enabled ? 'ON' : 'OFF', `${featureKey} set to ${enabled ? 'ON' : 'OFF'}`);

        if (featureKey === 'systemMonitoring' || featureKey === 'backgroundOperations') {
            if (this.policy.masterEnabled && this.policy.features.systemMonitoring && (this.modalOpen || this.policy.features.backgroundOperations)) {
                this.startMonitoringLoop();
            } else {
                this.stopMonitoringLoop();
            }
        }

        await this.syncPolicyToAgent();
        this.notifyChange();
        return this.policy.features[featureKey];
    }

    async emergencyStop() {
        this.policy.masterEnabled = false;
        this.pendingConfirmation = null;
        this.stopMonitoringLoop();
        this.savePolicy();

        if (window.speechSynth && window.speechSynth.stop) {
            window.speechSynth.stop();
        }
        if (window.speechRecognizer && window.speechRecognizer.isListening && window.speechRecognizer.stop) {
            window.speechRecognizer.stop();
        }

        let agentStopped = false;
        if (this.agentOnline && this.token) {
            try {
                const res = await fetch(`${this.agentUrl}/api/device/emergency-stop`, {
                    method: 'POST',
                    headers: { 'X-Ultron-Token': this.token }
                });
                agentStopped = res.ok;
            } catch {
                // ignore
            }
        }

        this.logEvent('SECURITY', 'emergency_stop', 'master', 'STOPPED', `Emergency STOP triggered${agentStopped ? ' (agent notified & power countdown aborted)' : ''}.`);
        this.notifyChange();
        return { stopped: true, masterEnabled: false, agentNotified: agentStopped };
    }

    checkPermission(requiredFeature, source = 'UI') {
        if (!this.policy.masterEnabled) {
            return { allowed: false, reason: 'ULTRON SYSTEM CONTROL is OFF. Turn SYSTEM ON to execute device commands.' };
        }
        if (requiredFeature && !this.policy.features[requiredFeature]) {
            return { allowed: false, reason: `Feature "${requiredFeature}" is turned OFF in Device Control Center.` };
        }
        if (source === 'VOICE' && !this.policy.features.voiceControl) {
            return { allowed: false, reason: 'Voice Control switch is turned OFF.' };
        }
        if (source === 'AI' && !this.policy.features.automation) {
            return { allowed: false, reason: 'Automation switch is turned OFF.' };
        }
        return { allowed: true };
    }

    isDestructiveAction(action) {
        return ['shutdown_computer', 'restart_computer', 'sleep_mode', 'hibernate', 'delete_item'].includes(action);
    }

    describeConfirmation(action, params = {}) {
        switch (action) {
            case 'shutdown_computer': return 'Shut down your computer?';
            case 'restart_computer': return 'Restart your computer?';
            case 'sleep_mode': return 'Put your computer into Sleep Mode?';
            case 'hibernate': return 'Hibernate your computer?';
            case 'delete_item': return `Move "${params.path || 'selected item'}" to the Recycle Bin?`;
            default: return `Confirm sensitive operation: ${action}?`;
        }
    }

    requestConfirmation(action, params = {}, source = 'UI') {
        const item = {
            id: `${Date.now()}`,
            action,
            params,
            source,
            label: this.describeConfirmation(action, params),
            expiresAt: Date.now() + 45000
        };
        this.pendingConfirmation = item;
        this.logEvent(source, action, 'security', 'CONFIRM_REQUIRED', item.label);
        this.notifyChange();
        return item;
    }

    async confirmPending() {
        const pending = this.pendingConfirmation;
        if (!pending) return { ok: false, error: 'No pending operation to confirm.' };
        if (Date.now() > pending.expiresAt) {
            this.pendingConfirmation = null;
            this.notifyChange();
            return { ok: false, error: 'Confirmation expired. Please request the command again.' };
        }
        this.pendingConfirmation = null;
        this.notifyChange();
        return await this.execute(pending.action, pending.params, { source: pending.source, confirmed: true });
    }

    cancelPending() {
        if (!this.pendingConfirmation) return false;
        const cancelledAction = this.pendingConfirmation.action;
        this.pendingConfirmation = null;
        this.logEvent('SECURITY', cancelledAction, 'security', 'CANCELLED', 'User cancelled pending sensitive operation.');
        this.notifyChange();
        return true;
    }

    getFeatureForAction(action) {
        const map = {
            system_metrics: 'systemMonitoring',
            list_running_apps: 'applicationControl',
            list_installed_apps: 'applicationControl',
            open_app: 'applicationControl',
            close_app: 'applicationControl',
            switch_app: 'applicationControl',
            open_explorer: 'applicationControl',
            open_settings: 'applicationControl',
            list_shortcuts: 'applicationControl',
            launch_shortcut: 'applicationControl',
            lock_computer: 'deviceControl',
            sleep_mode: 'deviceControl',
            hibernate: 'deviceControl',
            restart_computer: 'deviceControl',
            shutdown_computer: 'deviceControl',
            abort_power_action: 'deviceControl',
            volume_control: 'deviceControl',
            brightness_control: 'deviceControl',
            list_folder: 'fileManagement',
            open_file: 'fileManagement',
            open_folder: 'fileManagement',
            create_folder: 'fileManagement',
            rename_item: 'fileManagement',
            move_item: 'fileManagement',
            copy_item: 'fileManagement',
            search_files: 'fileManagement',
            delete_item: 'fileManagement'
        };
        return map[action] || null;
    }

    async execute(action, params = {}, options = {}) {
        const source = options.source || 'UI';
        const confirmed = options.confirmed === true;
        const feature = this.getFeatureForAction(action);
        if (!feature) {
            this.logEvent(source, action, 'security', 'BLOCKED', 'Unknown command rejected by allowlist.');
            return { ok: false, error: `Unknown command rejected: "${action}".` };
        }

        const perm = this.checkPermission(feature, source);
        if (!perm.allowed) {
            this.logEvent(source, action, feature, 'BLOCKED', perm.reason);
            this.notifyChange();
            return { ok: false, blocked: true, error: perm.reason };
        }

        if (this.isDestructiveAction(action) && !confirmed) {
            const req = this.requestConfirmation(action, params, source);
            return { ok: false, requiresConfirmation: true, confirmation: req, message: `Confirmation required: ${req.label} Say "confirm" or click CONFIRM in Device Control Center.` };
        }

        if (!this.agentOnline || !this.token) {
            const reconnected = await this.connect();
            if (!reconnected) {
                const msg = 'Local Desktop Device Agent is offline (127.0.0.1:47777). Start ULTRON via launch_ultron.bat or run desktop-agent/start_ultron_agent.bat for OS control.';
                this.logEvent(source, action, feature, 'AGENT_OFFLINE', msg);
                this.notifyChange();
                return { ok: false, agentOffline: true, error: msg };
            }
        }

        try {
            const res = await fetch(`${this.agentUrl}/api/device/execute`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Ultron-Token': this.token
                },
                body: JSON.stringify({ action, params, source, confirmed })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                this.logEvent(source, action, feature, 'BLOCKED', data.error || `HTTP ${res.status}`);
                this.notifyChange();
                return { ok: false, error: data.error || `Command failed (${res.status})`, ...data };
            }

            const result = data.result || {};
            if (action === 'system_metrics') this.lastMetrics = result;
            if (action === 'list_running_apps' && Array.isArray(result.apps)) this.runningApps = result.apps;
            if (action === 'list_installed_apps' && Array.isArray(result.apps)) this.installedApps = result.apps;
            if (action === 'list_shortcuts' && Array.isArray(result.shortcuts)) this.shortcuts = result.shortcuts;
            if (action === 'list_folder' && Array.isArray(result.entries)) {
                this.currentFolder = result.path || this.currentFolder;
                this.folderEntries = result.entries;
            }

            this.logEvent(source, action, feature, 'EXECUTED', result.message || 'Success');
            this.notifyChange();
            return { ok: true, action, result };
        } catch (err) {
            this.agentOnline = false;
            this.logEvent(source, action, feature, 'ERROR', err.message || 'Connection lost');
            this.notifyChange();
            return { ok: false, agentOffline: true, error: 'Lost connection to Local Desktop Device Agent.' };
        }
    }

    async refreshDashboardData() {
        if (!this.policy.masterEnabled) return;
        if (!this.agentOnline) {
            await this.connect();
        }
        if (!this.agentOnline) return;

        const tasks = [];
        if (this.policy.features.systemMonitoring) {
            tasks.push(this.execute('system_metrics', {}, { source: 'MONITOR' }));
        }
        if (this.policy.features.applicationControl && this.modalOpen) {
            tasks.push(this.execute('list_running_apps', {}, { source: 'MONITOR' }));
        }
        await Promise.all(tasks);
    }

    startMonitoringLoop() {
        this.stopMonitoringLoop();
        if (!this.policy.masterEnabled || !this.policy.features.systemMonitoring) return;
        if (!this.modalOpen && !this.policy.features.backgroundOperations) return;

        this.refreshDashboardData().catch(() => {});
        this.monitorTimer = setInterval(() => {
            if (!this.policy.masterEnabled || !this.policy.features.systemMonitoring) {
                this.stopMonitoringLoop();
                return;
            }
            if (!this.modalOpen && !this.policy.features.backgroundOperations) {
                this.stopMonitoringLoop();
                return;
            }
            if (!document.hidden) {
                this.refreshDashboardData().catch(() => {});
            }
        }, 4000);
    }

    stopMonitoringLoop() {
        if (this.monitorTimer) {
            clearInterval(this.monitorTimer);
            this.monitorTimer = null;
        }
    }

    setModalOpen(open) {
        this.modalOpen = Boolean(open);
        if (open) {
            this.connect().then(ok => {
                if (ok && this.policy.masterEnabled) {
                    if (this.policy.features.systemMonitoring) this.startMonitoringLoop();
                    if (this.policy.features.fileManagement) this.execute('list_folder', { path: this.currentFolder }, { source: 'UI' });
                    if (this.policy.features.applicationControl) {
                        this.execute('list_installed_apps', {}, { source: 'UI' });
                        this.execute('list_shortcuts', {}, { source: 'UI' });
                    }
                }
            });
        } else if (!this.policy.features.backgroundOperations) {
            this.stopMonitoringLoop();
        }
    }

    async handleNaturalCommand(rawText, options = {}) {
        const fromVoice = Boolean(options.fromVoice);
        const source = fromVoice ? 'VOICE' : 'CHAT';
        const cleaned = String(rawText || '')
            .trim()
            .replace(/^(?:hey\s+|hi\s+|ok\s+|okay\s+)?ultron[\s,:-]+/i, '')
            .replace(/^(?:please\s+|kindly\s+|just\s+|can\s+you\s+|could\s+you\s+|would\s+you\s+|will\s+you\s+|go\s+ahead\s+and\s+)+/i, '')
            .trim();
        const lower = cleaned.toLowerCase();
        if (!lower || lower.length > 140) return null;

        // 1. Master ON / OFF & Emergency STOP & UI Open
        if (/^(emergency\s+stop|stop\s+all\s+operations|abort\s+everything)$/.test(lower)) {
            await this.emergencyStop();
            return 'Emergency STOP activated. Master System Control is now OFF and all device operations are halted.';
        }
        if (/^(?:turn\s+)?system\s+off$|^(disable|deactivate)\s+(device\s+control|system\s+control|ultron\s+system)$/.test(lower)) {
            await this.setMasterEnabled(false);
            return 'ULTRON SYSTEM CONTROL is now **OFF**. Device operations, monitoring, and voice device commands are disabled.';
        }
        if (/^(?:turn\s+)?system\s+on$|^(enable|activate)\s+(device\s+control|system\s+control|ultron\s+system)$/.test(lower)) {
            await this.setMasterEnabled(true);
            return `ULTRON SYSTEM CONTROL is now **ON** (${this.agentOnline ? 'Desktop Agent connected' : 'Open via launch_ultron.bat for OS execution'}).`;
        }
        if (/^(open|show)\s+(the\s+)?device\s+control(\s+center)?$/.test(lower)) {
            if (window.uiManager && window.uiManager.openDeviceControlModal) {
                window.uiManager.openDeviceControlModal();
            }
            return 'Device Control Center opened.';
        }

        // 2. Pending confirmation response
        if (this.pendingConfirmation) {
            if (/^(confirm|yes|yes confirm|proceed|execute|approve)$/.test(lower)) {
                const res = await this.confirmPending();
                return res.ok ? (res.result?.message || 'Confirmed and executed.') : `Action blocked: ${res.error}`;
            }
            if (/^(cancel|no|abort|stop|deny)$/.test(lower)) {
                this.cancelPending();
                return 'Pending sensitive operation cancelled.';
            }
        }

        // 3. Cancel pending shutdown/restart
        if (/^(cancel|abort|stop)\s+(the\s+)?(shutdown|shut down|restart|reboot)$/.test(lower)) {
            const res = await this.execute('abort_power_action', {}, { source });
            return res.ok ? res.result.message : res.error;
        }

        // 4. Open / Launch installed applications, explorer, settings, or shortcuts
        if (/^(?:show|list|scan)\s+(?:all\s+)?installed\s+(?:apps|applications|programs)$/.test(lower)) {
            const res = await this.execute('list_installed_apps', { refresh: true }, { source });
            if (!res.ok) return res.error;
            const list = (res.result.apps || []).slice(0, 18).map(a => `- **${a.name}**`);
            return list.length ? `Installed applications (${res.result.total} found):\n${list.join('\n')}` : 'No installed apps discovered.';
        }

        const openAnyMatch = cleaned.match(/^(?:open|launch|start)\s+(?:the\s+|my\s+)?(?:app\s+|application\s+|program\s+)?(.+?)(?:\s+(?:app|application|program|for\s+me|right\s+now|now|please))*$/i)
            || cleaned.match(/^(.+?)\s+(?:खोलो|खोलिए|चालू\s*करो|शुरू\s*करो|kholo|chalu\s+karo)$/i);
        if (openAnyMatch) {
            const rawTarget = openAnyMatch[1].replace(/^(?:the|my)\s+/i, '').trim();
            const tLow = rawTarget.toLowerCase();
            // Keep existing HUD panels, webcam, websites, timers, and folder commands routed to their dedicated handlers
            const reservedHudOrWeb = new Set([
                'camera', 'webcam', 'canvas', 'image studio', 'memory', 'brain', 'settings', 'calendar',
                'youtube', 'google', 'github', 'gmail', 'maps', 'wikipedia',
                'desktop', 'documents', 'downloads', 'pictures', 'music', 'videos', 'workspace',
                'desktop folder', 'documents folder', 'downloads folder', 'pictures folder', 'music folder', 'videos folder', 'workspace folder'
            ]);
            if (!reservedHudOrWeb.has(tLow) && !/^https?:\/\//i.test(rawTarget) && !/^file\s+/i.test(rawTarget) && !/\btimer\b/i.test(rawTarget)) {
                if (tLow === 'explorer' || tLow === 'file explorer') {
                    const res = await this.execute('open_explorer', {}, { source });
                    return res.ok ? res.result.message : res.error;
                }
                if (tLow === 'windows settings' || tLow === 'pc settings' || tLow === 'system settings') {
                    const res = await this.execute('open_settings', {}, { source });
                    return res.ok ? res.result.message : res.error;
                }
                if (tLow === 'windows camera') {
                    const res = await this.execute('open_app', { app: 'camera' }, { source });
                    return res.ok ? res.result.message : res.error;
                }
                const res = await this.execute('open_app', { app: rawTarget }, { source });
                return res.ok ? res.result.message : res.error;
            }
        }

        // 5. Close / Switch applications / Running apps
        const closeAppMatch = lower.match(/^(?:close|quit|exit)\s+([a-z0-9 ._-]{2,32})$/);
        if (closeAppMatch && !['chat', 'modal', 'camera', 'mic'].includes(closeAppMatch[1].trim())) {
            const res = await this.execute('close_app', { processName: closeAppMatch[1].trim() }, { source });
            return res.ok ? res.result.message : res.error;
        }
        const switchAppMatch = lower.match(/^(?:switch to|focus|bring up)\s+([a-z0-9 ._-]{2,32})$/);
        if (switchAppMatch) {
            const res = await this.execute('switch_app', { processName: switchAppMatch[1].trim() }, { source });
            return res.ok ? res.result.message : res.error;
        }
        if (/^(?:show|list|check|what are)\s+(?:my\s+)?running\s+(?:apps|applications|programs)$/.test(lower)) {
            const res = await this.execute('list_running_apps', {}, { source });
            if (!res.ok) return res.error;
            const list = (res.result.apps || []).slice(0, 12).map(a => `- **${a.name}** (${a.title})`);
            return list.length ? `Currently running applications:\n${list.join('\n')}` : 'No windowed applications found.';
        }

        // 6. Volume & Brightness controls
        if (/^(?:increase|raise|turn up)\s+(?:the\s+)?(?:system\s+)?volume$/.test(lower) || /^volume\s+up$/.test(lower)) {
            const res = await this.execute('volume_control', { mode: 'up' }, { source });
            return res.ok ? res.result.message : res.error;
        }
        if (/^(?:decrease|lower|reduce|turn down)\s+(?:the\s+)?(?:system\s+)?volume$/.test(lower) || /^volume\s+down$/.test(lower)) {
            const res = await this.execute('volume_control', { mode: 'down' }, { source });
            return res.ok ? res.result.message : res.error;
        }
        if (/^(?:mute)\s+(?:the\s+)?(?:system\s+)?volume$/.test(lower)) {
            const res = await this.execute('volume_control', { mode: 'mute' }, { source });
            return res.ok ? res.result.message : res.error;
        }
        if (/^(?:unmute)\s+(?:the\s+)?(?:system\s+)?volume$/.test(lower)) {
            const res = await this.execute('volume_control', { mode: 'unmute' }, { source });
            return res.ok ? res.result.message : res.error;
        }
        const volSetMatch = lower.match(/^(?:set\s+)?(?:system\s+)?volume\s+(?:to\s+)?(\d{1,3})\s*%?$/);
        if (volSetMatch) {
            const res = await this.execute('volume_control', { mode: 'set', level: Number(volSetMatch[1]) }, { source });
            return res.ok ? res.result.message : res.error;
        }

        if (/^(?:increase|raise|turn up)\s+(?:the\s+)?(?:screen\s+)?brightness$/.test(lower)) {
            const res = await this.execute('brightness_control', { mode: 'up' }, { source });
            return res.ok ? res.result.message : res.error;
        }
        if (/^(?:decrease|lower|reduce|turn down)\s+(?:the\s+)?(?:screen\s+)?brightness$/.test(lower)) {
            const res = await this.execute('brightness_control', { mode: 'down' }, { source });
            return res.ok ? res.result.message : res.error;
        }
        const brightSetMatch = lower.match(/^(?:set\s+)?(?:screen\s+)?brightness\s+(?:to\s+)?(\d{1,3})\s*%?$/);
        if (brightSetMatch) {
            const res = await this.execute('brightness_control', { mode: 'set', level: Number(brightSetMatch[1]) }, { source });
            return res.ok ? res.result.message : res.error;
        }

        // 7. Power commands (lock immediate; sleep/hibernate/restart/shutdown require confirmation)
        if (/^lock\s+(?:my\s+|the\s+)?(?:computer|pc|screen|workstation|laptop)$/.test(lower)) {
            const res = await this.execute('lock_computer', {}, { source });
            return res.ok ? res.result.message : res.error;
        }
        if (/^(?:put\s+(?:my\s+|the\s+)?(?:computer|pc|laptop)\s+(?:to|into)\s+sleep|sleep\s+(?:mode|computer|pc))$/.test(lower)) {
            const res = await this.execute('sleep_mode', {}, { source });
            return res.ok ? res.result.message : (res.message || res.error);
        }
        if (/^hibernate(?:\s+(?:my\s+|the\s+)?(?:computer|pc|laptop))?$/.test(lower)) {
            const res = await this.execute('hibernate', {}, { source });
            return res.ok ? res.result.message : (res.message || res.error);
        }
        if (/^(?:restart|reboot)\s+(?:my\s+|the\s+)?(?:computer|pc|laptop|system)$/.test(lower)) {
            const res = await this.execute('restart_computer', {}, { source });
            return res.ok ? res.result.message : (res.message || res.error);
        }
        if (/^(?:shut\s*down|power\s+off|turn\s+off)\s+(?:my\s+|the\s+)?(?:computer|pc|laptop|system)$/.test(lower)) {
            const res = await this.execute('shutdown_computer', {}, { source });
            return res.ok ? res.result.message : (res.message || res.error);
        }

        // 8. System info & monitoring commands
        if (/(?:battery\s+(?:percentage|level|status)|check\s+(?:my\s+)?battery|show\s+(?:my\s+)?battery)/.test(lower)) {
            const res = await this.execute('system_metrics', {}, { source });
            if (!res.ok) {
                if (res.agentOffline && navigator.getBattery) {
                    const bat = await navigator.getBattery().catch(() => null);
                    if (bat) return `Battery level is **${Math.round(bat.level * 100)}%** (${bat.charging ? 'Charging' : 'On battery'}).`;
                }
                return res.error;
            }
            const b = res.result.battery;
            return b && b.present
                ? `Battery percentage is **${b.percent}%** (${b.charging ? 'Charging' : 'Discharging'}).`
                : 'System is running on AC desktop power (no battery detected).';
        }
        if (/(?:ram\s+usage|memory\s+usage|check\s+(?:my\s+)?(?:ram|memory)|show\s+(?:my\s+)?(?:ram|memory))/.test(lower)) {
            const res = await this.execute('system_metrics', {}, { source });
            if (!res.ok) return res.error;
            const r = res.result.ram;
            return `RAM usage is **${r.percent}%** (**${r.usedGb} GB** used of **${r.totalGb} GB** total).`;
        }
        if (/(?:cpu\s+usage|processor\s+usage|check\s+(?:my\s+)?cpu|show\s+(?:my\s+)?cpu)/.test(lower)) {
            const res = await this.execute('system_metrics', {}, { source });
            if (!res.ok) return res.error;
            const c = res.result.cpu;
            return `CPU usage is **${c.percent}%** across **${c.cores} logical cores** (${c.model}).`;
        }
        if (/(?:storage\s+usage|disk\s+(?:usage|space)|check\s+(?:my\s+)?storage)/.test(lower)) {
            const res = await this.execute('system_metrics', {}, { source });
            if (!res.ok) return res.error;
            const drives = (res.result.storage || []).map(d => `- **${d.drive}** (${d.label}): ${d.usedGb} GB / ${d.totalGb} GB used (**${d.usedPercent}%**, ${d.freeGb} GB free)`);
            return drives.length ? `Storage usage:\n${drives.join('\n')}` : 'No fixed storage drives detected.';
        }
        if (/(?:internet\s+connection|network\s+status|check\s+(?:my\s+)?(?:internet|wifi|network))/.test(lower)) {
            const res = await this.execute('system_metrics', {}, { source });
            if (!res.ok) {
                return `Browser reports network status: **${navigator.onLine ? 'Online' : 'Offline'}**${res.agentOffline ? ' (Desktop agent offline)' : ''}.`;
            }
            const net = res.result.internet;
            const ifaces = (net.interfaces || []).map(i => `${i.name}: ${i.ip}`).join(', ');
            return `Internet connection is **${net.connected ? 'ONLINE' : 'OFFLINE'}**${net.latencyMs !== null ? ` (DNS latency: ${net.latencyMs}ms)` : ''}${ifaces ? `. Active interfaces: ${ifaces}` : ''}.`;
        }
        if (/(?:system\s+performance|check\s+(?:my\s+)?system|device\s+(?:info|information|status))/.test(lower)) {
            const res = await this.execute('system_metrics', {}, { source });
            if (!res.ok) return res.error;
            const m = res.result;
            return `**Device:** ${m.hostname} (${m.platform})\n- **CPU:** ${m.cpu.percent}% (${m.cpu.cores} cores)\n- **RAM:** ${m.ram.percent}% (${m.ram.usedGb} / ${m.ram.totalGb} GB)\n- **Battery:** ${m.battery?.present ? `${m.battery.percent}%` : 'AC / Desktop'}\n- **Internet:** ${m.internet?.connected ? 'Connected' : 'Offline'}`;
        }

        // 9. Quick File & Folder commands
        const openFolderMatch = lower.match(/^open\s+(desktop|documents|downloads|pictures|music|videos|workspace)\s*(?:folder)?$/);
        if (openFolderMatch) {
            const res = await this.execute('open_folder', { path: `@${openFolderMatch[1]}` }, { source });
            return res.ok ? res.result.message : res.error;
        }
        const createFolderMatch = cleaned.match(/^create\s+folder\s+['"]?([^'"\n]+?)['"]?(?:\s+(?:in|on)\s+(desktop|documents|downloads|pictures|workspace))?$/i);
        if (createFolderMatch) {
            const parentAlias = createFolderMatch[2] ? `@${createFolderMatch[2].toLowerCase()}` : '@desktop';
            const res = await this.execute('create_folder', { name: createFolderMatch[1].trim(), parentPath: parentAlias }, { source });
            return res.ok ? res.result.message : res.error;
        }
        const searchFilesMatch = cleaned.match(/^search\s+(?:for\s+)?files?\s+(?:named\s+|for\s+)?['"]?([^'"\n]+)['"]?$/i);
        if (searchFilesMatch) {
            const res = await this.execute('search_files', { rootPath: '@desktop', query: searchFilesMatch[1].trim() }, { source });
            if (!res.ok) return res.error;
            const matches = (res.result.matches || []).slice(0, 10).map(f => `- ${f.isDir ? '[Folder]' : '[File]'} ${f.name} (${f.path})`);
            return matches.length ? `Matching files:\n${matches.join('\n')}` : `No files matched "${searchFilesMatch[1].trim()}" in Desktop.`;
        }

        return null;
    }
}

window.deviceControl = new UltronDeviceControl();
