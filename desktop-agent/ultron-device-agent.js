// desktop-agent/ultron-device-agent.js
// Restricted Local System-Command Service for ULTRON Device Control Center
// Runs strictly on 127.0.0.1:47777 with explicit allowlist, protected process guard,
// path authorization, confirmation gates, activity logging, and Emergency STOP.

const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const dns = require('dns');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');

const HOST = '127.0.0.1';
const PORT = 47777;
const SESSION_TOKEN = crypto.randomBytes(24).toString('hex');
const WORKSPACE_DIR = path.resolve(__dirname, '..');

const ALLOWED_ORIGINS = new Set([
    'https://ultron-123.vercel.app',
    'http://localhost:3000',
    'http://localhost:5000',
    'http://localhost:5173',
    'http://localhost:8080',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:5000',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:8080',
    'http://127.0.0.1:47777',
    'http://localhost:47777',
    'null'
]);

// Critical OS & security processes that MUST NEVER be terminated
const PROTECTED_PROCESSES = new Set([
    'system', 'idle', 'registry', 'smss', 'csrss', 'wininit', 'services', 'lsass',
    'lsm', 'svchost', 'winlogon', 'dwm', 'fontdrvhost', 'explorer', 'sihost',
    'taskhostw', 'ctfmon', 'audiodg', 'spoolsv', 'conhost', 'searchindexer',
    'msmpeng', 'securityhealthservice', 'securityhealthsystray', 'nissrv',
    'mpdefendercoreservice', 'smartscreen', 'windefend', 'runtimebroker',
    'shellexperiencehost', 'startmenuexperiencehost', 'applicationframehost',
    'nortonsecurity', 'mcafee', 'avp', 'bdagent', 'avguard', 'ekrn'
]);

// Explicit Application Allowlist (never passes raw user shell strings)
const APP_ALLOWLIST = {
    chrome: { label: 'Google Chrome', exe: 'chrome.exe', args: [] },
    edge: { label: 'Microsoft Edge', exe: 'msedge.exe', args: [] },
    notepad: { label: 'Notepad', exe: 'notepad.exe', args: [] },
    calculator: { label: 'Calculator', exe: 'calc.exe', args: [] },
    explorer: { label: 'File Explorer', exe: 'explorer.exe', args: [] },
    settings: { label: 'Windows Settings', exe: 'explorer.exe', args: ['ms-settings:'] },
    paint: { label: 'Paint', exe: 'mspaint.exe', args: [] },
    vscode: { label: 'Visual Studio Code', exe: 'code.cmd', args: [], shellFallbackExe: 'Code.exe' },
    cmd: { label: 'Command Prompt', exe: 'cmd.exe', args: [] },
    powershell: { label: 'PowerShell', exe: 'powershell.exe', args: [] },
    taskmanager: { label: 'Task Manager', exe: 'taskmgr.exe', args: [] },
    word: { label: 'Microsoft Word', exe: 'winword.exe', args: [] },
    excel: { label: 'Microsoft Excel', exe: 'excel.exe', args: [] },
    powerpoint: { label: 'Microsoft PowerPoint', exe: 'powerpnt.exe', args: [] },
    spotify: { label: 'Spotify', exe: 'spotify.exe', args: [] },
    vlc: { label: 'VLC Media Player', exe: 'vlc.exe', args: [] },
    snippingtool: { label: 'Snipping Tool', exe: 'snippingtool.exe', args: [] }
};

const ACTION_FEATURE_MAP = {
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

const DESTRUCTIVE_ACTIONS = new Set([
    'shutdown_computer',
    'restart_computer',
    'sleep_mode',
    'hibernate',
    'delete_item'
]);

const policy = {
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

const activityLog = [];
function addLog(entry) {
    activityLog.unshift({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toISOString(),
        ...entry
    });
    if (activityLog.length > 150) activityLog.length = 150;
}

function execFileAsync(cmd, args, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
        execFile(cmd, args, { windowsHide: true, timeout: timeoutMs, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
            if (err) {
                err.stdout = stdout;
                err.stderr = stderr;
                return reject(err);
            }
            resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
        });
    });
}

function runPowerShell(script, timeoutMs = 8000) {
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    return execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], timeoutMs);
}

// --- CPU sampling ---
function getCpuTimesSnapshot() {
    const cpus = os.cpus();
    let idle = 0;
    let total = 0;
    for (const c of cpus) {
        idle += c.times.idle;
        total += c.times.user + c.times.nice + c.times.sys + c.times.idle + c.times.irq;
    }
    return { idle, total, model: cpus[0]?.model || 'CPU', cores: cpus.length };
}

async function measureCpuPercent() {
    const s1 = getCpuTimesSnapshot();
    await new Promise(r => setTimeout(r, 180));
    const s2 = getCpuTimesSnapshot();
    const idleDiff = s2.idle - s1.idle;
    const totalDiff = s2.total - s1.total;
    const pct = totalDiff > 0 ? Math.round(((totalDiff - idleDiff) / totalDiff) * 100) : 0;
    return { percent: Math.max(0, Math.min(100, pct)), model: s1.model, cores: s1.cores };
}

let cachedSlowMetrics = { ts: 0, battery: null, storage: null };
async function getSlowSystemMetrics() {
    const now = Date.now();
    if (now - cachedSlowMetrics.ts < 8000 && cachedSlowMetrics.battery && cachedSlowMetrics.storage) {
        return cachedSlowMetrics;
    }
    try {
        const ps = `
$bat = Get-CimInstance -ClassName Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1 EstimatedChargeRemaining, BatteryStatus
$disks = Get-CimInstance -ClassName Win32_LogicalDisk -Filter "DriveType=3" -ErrorAction SilentlyContinue | Select-Object DeviceID, VolumeName, Size, FreeSpace
@{ battery = $bat; disks = @($disks) } | ConvertTo-Json -Depth 3
`;
        const { stdout } = await runPowerShell(ps, 6000);
        const parsed = JSON.parse(stdout.trim() || '{}');
        const b = parsed.battery;
        const battery = b && typeof b.EstimatedChargeRemaining === 'number'
            ? {
                present: true,
                percent: b.EstimatedChargeRemaining,
                charging: b.BatteryStatus === 2 || b.BatteryStatus === 6 || b.BatteryStatus === 7
            }
            : { present: false, percent: null, status: 'AC / Desktop' };

        const disks = Array.isArray(parsed.disks) ? parsed.disks : (parsed.disks ? [parsed.disks] : []);
        const storage = disks.map(d => {
            const totalGb = d.Size ? +(d.Size / (1024 ** 3)).toFixed(1) : 0;
            const freeGb = d.FreeSpace ? +(d.FreeSpace / (1024 ** 3)).toFixed(1) : 0;
            const usedGb = +(Math.max(0, totalGb - freeGb)).toFixed(1);
            const usedPercent = totalGb > 0 ? Math.round((usedGb / totalGb) * 100) : 0;
            return { drive: d.DeviceID, label: d.VolumeName || 'Local Disk', totalGb, usedGb, freeGb, usedPercent };
        });

        cachedSlowMetrics = { ts: now, battery, storage };
    } catch {
        cachedSlowMetrics = {
            ts: now,
            battery: { present: false, percent: null, status: 'Unavailable' },
            storage: []
        };
    }
    return cachedSlowMetrics;
}

function checkInternetConnection() {
    return new Promise((resolve) => {
        const t0 = Date.now();
        dns.lookup('dns.google', (err) => {
            const ifaces = os.networkInterfaces();
            const active = [];
            for (const [name, list] of Object.entries(ifaces)) {
                for (const addr of (list || [])) {
                    if (addr.family === 'IPv4' && !addr.internal) {
                        active.push({ name, ip: addr.address });
                    }
                }
            }
            resolve({
                connected: !err && active.length > 0,
                latencyMs: err ? null : Date.now() - t0,
                interfaces: active
            });
        });
    });
}

// --- Authorized User File Scope ---
const HOME_DIR = os.homedir();
const ALLOWED_ROOTS = [
    path.join(HOME_DIR, 'Desktop'),
    path.join(HOME_DIR, 'Documents'),
    path.join(HOME_DIR, 'Downloads'),
    path.join(HOME_DIR, 'Pictures'),
    path.join(HOME_DIR, 'Music'),
    path.join(HOME_DIR, 'Videos'),
    WORKSPACE_DIR
].map(p => path.resolve(p));

const SHORTCUT_ALIASES = {
    '@desktop': path.join(HOME_DIR, 'Desktop'),
    '@documents': path.join(HOME_DIR, 'Documents'),
    '@downloads': path.join(HOME_DIR, 'Downloads'),
    '@pictures': path.join(HOME_DIR, 'Pictures'),
    '@music': path.join(HOME_DIR, 'Music'),
    '@videos': path.join(HOME_DIR, 'Videos'),
    '@workspace': WORKSPACE_DIR,
    'desktop': path.join(HOME_DIR, 'Desktop'),
    'documents': path.join(HOME_DIR, 'Documents'),
    'downloads': path.join(HOME_DIR, 'Downloads'),
    'pictures': path.join(HOME_DIR, 'Pictures'),
    'workspace': WORKSPACE_DIR,
    'ultron': WORKSPACE_DIR
};

function isProtectedPath(resolved) {
    const low = resolved.toLowerCase();
    const blockedFragments = [
        '\\windows\\', '\\program files', '\\programdata', '\\appdata\\',
        '\\.ssh', '\\.gnupg', '\\.aws', '\\.git', '\\$recycle.bin', '\\system volume information'
    ];
    if (low.endsWith('\\windows') || low.endsWith('.env') || low.endsWith('.env.local') || low.endsWith('secrets.local.js')) {
        return true;
    }
    return blockedFragments.some(f => low.includes(f));
}

function resolveSafePath(rawPath) {
    let p = String(rawPath || '').trim();
    if (!p) return path.join(HOME_DIR, 'Desktop');

    const lower = p.toLowerCase();
    if (SHORTCUT_ALIASES[lower]) {
        p = SHORTCUT_ALIASES[lower];
    } else if (/^@(desktop|documents|downloads|pictures|music|videos|workspace)[\\/]/i.test(p)) {
        const idx = p.search(/[\\/]/);
        const alias = p.slice(0, idx).toLowerCase();
        p = path.join(SHORTCUT_ALIASES[alias], p.slice(idx + 1));
    } else if (!path.isAbsolute(p)) {
        p = path.join(HOME_DIR, 'Desktop', p);
    }

    const resolved = path.resolve(p);
    if (isProtectedPath(resolved)) {
        throw new Error('Access denied: protected system or credential path.');
    }
    const inAllowedRoot = ALLOWED_ROOTS.some(root => {
        const rLow = root.toLowerCase();
        const tLow = resolved.toLowerCase();
        return tLow === rLow || tLow.startsWith(rLow + path.sep);
    });
    if (!inAllowedRoot) {
        throw new Error('Access denied: path must stay inside Desktop, Documents, Downloads, Pictures, Music, Videos, or Ultron workspace.');
    }
    return resolved;
}

// --- System Power, Audio, Brightness, Apps, Files Handlers ---
function launchDetached(cmd, args, useShell = false) {
    return new Promise((resolve, reject) => {
        try {
            const child = spawn(cmd, args, {
                detached: true,
                stdio: 'ignore',
                shell: useShell,
                windowsHide: useShell
            });
            let settled = false;
            child.once('error', (err) => {
                if (!settled) {
                    settled = true;
                    reject(err);
                }
            });
            setTimeout(() => {
                if (!settled) {
                    settled = true;
                    child.unref();
                    resolve(true);
                }
            }, 20);
        } catch (err) {
            reject(err);
        }
    });
}

let cachedInstalledApps = { ts: 0, startAppsTs: 0, apps: [] };
let catalogRefreshPromise = null;
let cachedAppPaths = new Map();
let appPathsWarmPromise = null;

function collectShortcutApps() {
    const items = [];
    const seen = new Set();
    const shortcutDirs = [
        path.join(HOME_DIR, 'Desktop'),
        path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
        path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs')
    ].filter(Boolean);

    const walkLinks = (dir, depth) => {
        if (depth > 3 || !fs.existsSync(dir)) return;
        let entries = [];
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
        for (const entry of entries) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                walkLinks(full, depth + 1);
            } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.lnk')) {
                const name = entry.name.replace(/\.lnk$/i, '').trim();
                const key = name.toLowerCase();
                if (!seen.has(key)) {
                    seen.add(key);
                    items.push({ name, shortcutPath: full, source: 'Shortcut' });
                }
            }
        }
    };
    for (const d of shortcutDirs) walkLinks(d, 0);
    items.sort((a, b) => a.name.localeCompare(b.name));
    return items;
}

async function warmAppPathsCache() {
    if (appPathsWarmPromise) return await appPathsWarmPromise;
    appPathsWarmPromise = (async () => {
        try {
            const ps = `
$map = @{}
foreach ($root in @('HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths', 'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths')) {
    if (Test-Path $root) {
        Get-ChildItem $root -ErrorAction SilentlyContinue | ForEach-Object {
            $exe = $_.PSChildName.ToLower()
            $val = (Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue).'(default)'
            if ($val) {
                $clean = ($val -replace '^\"|\"$','').Trim()
                if ($clean -and -not $map.ContainsKey($exe)) { $map[$exe] = $clean }
            }
        }
    }
}
$map | ConvertTo-Json -Depth 2
`;
            const { stdout } = await runPowerShell(ps, 10000);
            const raw = JSON.parse(stdout.trim() || '{}');
            const nextMap = new Map();
            for (const [k, v] of Object.entries(raw || {})) {
                if (typeof v === 'string' && v.trim()) {
                    nextMap.set(k.toLowerCase(), v.trim());
                }
            }
            if (nextMap.size > 0) cachedAppPaths = nextMap;
        } catch {
            // Optional registry cache
        } finally {
            appPathsWarmPromise = null;
        }
        return cachedAppPaths;
    })();
    return await appPathsWarmPromise;
}

async function refreshFullAppsCatalog() {
    if (catalogRefreshPromise) return await catalogRefreshPromise;
    catalogRefreshPromise = (async () => {
        const items = [];
        const seen = new Set();
        try {
            const ps = `Get-StartApps | Select-Object Name, AppID | Sort-Object Name | ConvertTo-Json -Depth 2`;
            const { stdout } = await runPowerShell(ps, 10000);
            const raw = JSON.parse(stdout.trim() || '[]');
            const list = Array.isArray(raw) ? raw : [raw];
            for (const a of list) {
                if (!a || !a.Name || !a.AppID) continue;
                const name = String(a.Name).trim();
                const key = name.toLowerCase();
                if (!seen.has(key)) {
                    seen.add(key);
                    items.push({ name, appId: String(a.AppID).trim(), source: 'StartApps' });
                }
            }
        } catch {
            // Ignore if StartApps unavailable
        }
        for (const sc of collectShortcutApps()) {
            const key = sc.name.toLowerCase();
            if (!seen.has(key)) {
                seen.add(key);
                items.push(sc);
            }
        }
        items.sort((a, b) => a.name.localeCompare(b.name));
        const now = Date.now();
        cachedInstalledApps = { ts: now, startAppsTs: now, apps: items };
        catalogRefreshPromise = null;
        return items;
    })();
    return await catalogRefreshPromise;
}

async function getInstalledAppsCatalog(forceRefresh = false) {
    const now = Date.now();
    if (!forceRefresh && cachedInstalledApps.apps.length > 0) {
        // Return cached immediately; refresh in background if older than 2 minutes
        if (now - cachedInstalledApps.ts > 120000 && !catalogRefreshPromise) {
            refreshFullAppsCatalog().catch(() => {});
        }
        return cachedInstalledApps.apps;
    }
    return await refreshFullAppsCatalog();
}

function findBestInstalledApp(catalog, queryText) {
    const q = String(queryText || '').trim().toLowerCase();
    if (!q) return null;
    const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const qNorm = norm(q);

    let hit = catalog.find(a => a.name.toLowerCase() === q);
    if (hit) return hit;

    hit = catalog.find(a => norm(a.name) === qNorm);
    if (hit) return hit;

    const friendlyAliases = {
        chrome: ['google chrome', 'chrome'],
        googlechrome: ['google chrome'],
        edge: ['microsoft edge', 'edge'],
        vscode: ['visual studio code', 'code'],
        vs: ['visual studio code'],
        word: ['word', 'microsoft word'],
        excel: ['excel', 'microsoft excel'],
        powerpoint: ['powerpoint', 'microsoft powerpoint'],
        calc: ['calculator'],
        taskmgr: ['task manager'],
        taskmanager: ['task manager'],
        settings: ['settings'],
        explorer: ['file explorer'],
        camera: ['camera'],
        clock: ['clock'],
        photos: ['photos'],
        store: ['microsoft store'],
        terminal: ['windows terminal', 'terminal', 'windows powershell'],
        powershell: ['windows powershell', 'powershell'],
        whatsapp: ['whatsapp'],
        chatgpt: ['chatgpt', 'chatgpt classic'],
        antigravity: ['antigravity ide', 'antigravity'],
        spotify: ['spotify'],
        vlc: ['vlc media player', 'vlc'],
        acrobat: ['adobe acrobat']
    };
    const aliases = friendlyAliases[qNorm] || [];
    for (const alias of aliases) {
        hit = catalog.find(a => a.name.toLowerCase() === alias || norm(a.name) === norm(alias));
        if (hit) return hit;
    }

    hit = catalog.find(a => a.name.toLowerCase().startsWith(q) || norm(a.name).startsWith(qNorm));
    if (hit) return hit;

    hit = catalog.find(a => a.name.toLowerCase().includes(q) || norm(a.name).includes(qNorm));
    return hit || null;
}

async function handleAction(action, params = {}) {
    switch (action) {
        case 'system_metrics': {
            const [cpu, slow, net] = await Promise.all([
                measureCpuPercent(),
                getSlowSystemMetrics(),
                checkInternetConnection()
            ]);
            const totalMem = os.totalmem();
            const freeMem = os.freemem();
            const usedMem = totalMem - freeMem;
            return {
                hostname: os.hostname(),
                platform: `${os.type()} ${os.release()} (${os.arch()})`,
                uptimeSeconds: Math.floor(os.uptime()),
                cpu,
                ram: {
                    totalGb: +(totalMem / (1024 ** 3)).toFixed(2),
                    usedGb: +(usedMem / (1024 ** 3)).toFixed(2),
                    freeGb: +(freeMem / (1024 ** 3)).toFixed(2),
                    percent: Math.round((usedMem / totalMem) * 100)
                },
                battery: slow.battery,
                storage: slow.storage,
                internet: net
            };
        }

        case 'lock_computer': {
            await execFileAsync('rundll32.exe', ['user32.dll,LockWorkStation']);
            return { message: 'Workstation locked.' };
        }

        case 'sleep_mode': {
            await execFileAsync('rundll32.exe', ['powrprof.dll,SetSuspendState', '0,1,0']);
            return { message: 'Entering sleep mode.' };
        }

        case 'hibernate': {
            await execFileAsync('shutdown.exe', ['/h']);
            return { message: 'Hibernating system.' };
        }

        case 'restart_computer': {
            await execFileAsync('shutdown.exe', ['/r', '/t', '8', '/c', 'ULTRON authorized system restart in 8 seconds.']);
            return { message: 'System restart scheduled in 8 seconds. Click Emergency STOP to abort.', scheduledSeconds: 8 };
        }

        case 'shutdown_computer': {
            await execFileAsync('shutdown.exe', ['/s', '/t', '8', '/c', 'ULTRON authorized system shutdown in 8 seconds.']);
            return { message: 'System shutdown scheduled in 8 seconds. Click Emergency STOP to abort.', scheduledSeconds: 8 };
        }

        case 'abort_power_action': {
            try {
                await execFileAsync('shutdown.exe', ['/a']);
                return { aborted: true, message: 'Pending shutdown/restart cancelled.' };
            } catch {
                return { aborted: false, message: 'No pending shutdown or restart was active.' };
            }
        }

        case 'volume_control': {
            const mode = String(params.mode || 'get').toLowerCase();
            const level = Math.max(0, Math.min(100, Number(params.level ?? 50)));
            const ps = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
    int RegisterControlChangeNotify(IntPtr pNotify);
    int UnregisterControlChangeNotify(IntPtr pNotify);
    int GetChannelCount(out uint pnChannelCount);
    int SetMasterVolumeLevel(float fLevelDB, Guid pguidEventContext);
    int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
    int GetMasterVolumeLevel(out float pfLevelDB);
    int GetMasterVolumeLevelScalar(out float pfLevel);
    int SetChannelVolumeLevel(uint nChannel, float fLevelDB, Guid pguidEventContext);
    int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, Guid pguidEventContext);
    int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
    int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
    int GetMute(out bool pbMute);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { int NotImpl1(); int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppDevice); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorComObject {}
public class UltronAudio {
    static IAudioEndpointVolume GetVol() {
        var enumerator = new MMDeviceEnumeratorComObject() as IMMDeviceEnumerator;
        IMMDevice dev = null;
        enumerator.GetDefaultAudioEndpoint(0, 1, out dev);
        var iid = typeof(IAudioEndpointVolume).GUID;
        object o;
        dev.Activate(ref iid, 23, IntPtr.Zero, out o);
        return (IAudioEndpointVolume)o;
    }
    public static int GetPercent() { float v; GetVol().GetMasterVolumeLevelScalar(out v); return (int)Math.Round(v * 100); }
    public static bool GetMute() { bool m; GetVol().GetMute(out m); return m; }
    public static void SetPercent(int p) { GetVol().SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(100, p)) / 100.0f, Guid.Empty); }
    public static void SetMute(bool m) { GetVol().SetMute(m, Guid.Empty); }
}
"@
$cur = [UltronAudio]::GetPercent()
$muted = [UltronAudio]::GetMute()
$mode = "${mode}"
if ($mode -eq "up") { [UltronAudio]::SetMute($false); [UltronAudio]::SetPercent([Math]::Min(100, $cur + 10)) }
elseif ($mode -eq "down") { [UltronAudio]::SetPercent([Math]::Max(0, $cur - 10)) }
elseif ($mode -eq "set") { [UltronAudio]::SetMute($false); [UltronAudio]::SetPercent(${level}) }
elseif ($mode -eq "mute") { [UltronAudio]::SetMute($true) }
elseif ($mode -eq "unmute") { [UltronAudio]::SetMute($false) }
@{ volume = [UltronAudio]::GetPercent(); muted = [UltronAudio]::GetMute() } | ConvertTo-Json
`;
            const { stdout } = await runPowerShell(ps, 10000);
            const res = JSON.parse(stdout.trim() || '{}');
            return { ...res, message: `Volume ${res.muted ? 'muted' : `at ${res.volume}%`}.` };
        }

        case 'brightness_control': {
            const mode = String(params.mode || 'get').toLowerCase();
            const level = Math.max(0, Math.min(100, Number(params.level ?? 70)));
            const ps = `
$curObj = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $curObj) {
    @{ supported = $false; message = "Brightness control is not supported on this monitor." } | ConvertTo-Json
    exit 0
}
$cur = [int]$curObj.CurrentBrightness
$target = $cur
$mode = "${mode}"
if ($mode -eq "up") { $target = [Math]::Min(100, $cur + 10) }
elseif ($mode -eq "down") { $target = [Math]::Max(5, $cur - 10) }
elseif ($mode -eq "set") { $target = [Math]::Max(0, [Math]::Min(100, ${level})) }
if ($mode -ne "get") {
    $m = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($m) { Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{ Timeout = 1; Brightness = [byte]$target } | Out-Null }
}
$after = (Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction SilentlyContinue | Select-Object -First 1).CurrentBrightness
@{ supported = $true; brightness = [int]$after; message = "Screen brightness is $after%." } | ConvertTo-Json
`;
            const { stdout } = await runPowerShell(ps, 8000);
            return JSON.parse(stdout.trim() || '{"supported":false,"message":"Brightness unavailable."}');
        }

        case 'list_running_apps': {
            const ps = `
Get-Process | Where-Object { $_.MainWindowTitle -and $_.MainWindowTitle.Trim().Length -gt 0 } |
Select-Object -First 30 @{n='name';e={$_.ProcessName}}, @{n='pid';e={$_.Id}}, @{n='title';e={$_.MainWindowTitle}} |
ConvertTo-Json -Depth 2
`;
            const { stdout } = await runPowerShell(ps, 8000);
            const raw = JSON.parse(stdout.trim() || '[]');
            const list = (Array.isArray(raw) ? raw : [raw]).filter(Boolean).map(p => ({
                ...p,
                protected: PROTECTED_PROCESSES.has(String(p.name || '').toLowerCase())
            }));
            return { apps: list };
        }

        case 'list_installed_apps': {
            const apps = await getInstalledAppsCatalog(Boolean(params.refresh));
            const q = String(params.query || '').trim().toLowerCase();
            const filtered = q ? apps.filter(a => a.name.toLowerCase().includes(q)) : apps;
            return { apps: filtered.slice(0, 120), total: filtered.length };
        }

        case 'open_app': {
            const rawTarget = String(params.app || '').trim();
            const appIdParam = String(params.appId || '').trim();

            if (appIdParam && /^[a-zA-Z0-9.!_{}\-:\/\\ ]+$/.test(appIdParam)) {
                await launchDetached('explorer.exe', [`shell:AppsFolder\\${appIdParam}`]);
                return { opened: true, app: rawTarget || appIdParam, message: `Opened ${rawTarget || appIdParam}.` };
            }

            if (!rawTarget) {
                throw new Error('Application name is required.');
            }

            // Fast path 1: Allowlisted apps & cached Windows App Paths (zero PowerShell overhead)
            const appKey = rawTarget.toLowerCase().replace(/\s+/g, '');
            const aliasMap = {
                googlechrome: 'chrome', microsoftedge: 'edge', fileexplorer: 'explorer',
                windowssettings: 'settings', visualstudiocode: 'vscode', code: 'vscode',
                calc: 'calculator', taskmgr: 'taskmanager', terminal: 'powershell'
            };
            const key = aliasMap[appKey] || appKey;
            const allowEntry = APP_ALLOWLIST[key];
            if (allowEntry) {
                if (allowEntry.exe === 'explorer.exe') {
                    await launchDetached('explorer.exe', allowEntry.args);
                    return { opened: true, app: allowEntry.label, message: `Opened ${allowEntry.label}.` };
                }
                const exeKey = (allowEntry.shellFallbackExe || allowEntry.exe).toLowerCase();
                const knownPath = cachedAppPaths.get(exeKey) || cachedAppPaths.get(allowEntry.exe.toLowerCase());
                if (knownPath && fs.existsSync(knownPath)) {
                    await launchDetached(knownPath, allowEntry.args || []);
                    return { opened: true, app: allowEntry.label, message: `Opened ${allowEntry.label}.` };
                }
                // Try direct PATH executable first (calc.exe, notepad.exe, mspaint.exe, taskmgr.exe, cmd.exe, powershell.exe)
                try {
                    await launchDetached(allowEntry.exe, allowEntry.args || []);
                    return { opened: true, app: allowEntry.label, message: `Opened ${allowEntry.label}.` };
                } catch {
                    // Fall through to catalog / App Paths lookup
                }
            }

            // Fast path 2: Already-warmed installed apps cache OR instant filesystem .lnk scan (avoids PowerShell stall)
            const fastCatalog = cachedInstalledApps.apps.length > 0 ? cachedInstalledApps.apps : collectShortcutApps();
            let matched = findBestInstalledApp(fastCatalog, rawTarget);
            if (!matched && cachedInstalledApps.apps.length === 0) {
                const fullCatalog = await getInstalledAppsCatalog(false);
                matched = findBestInstalledApp(fullCatalog, rawTarget);
            } else if (cachedInstalledApps.apps.length === 0 && !catalogRefreshPromise) {
                refreshFullAppsCatalog().catch(() => {});
            }

            if (matched) {
                if (matched.appId) {
                    await launchDetached('explorer.exe', [`shell:AppsFolder\\${matched.appId}`]);
                    return { opened: true, app: matched.name, message: `Opened ${matched.name}.` };
                }
                if (matched.shortcutPath && fs.existsSync(matched.shortcutPath)) {
                    await launchDetached('explorer.exe', [matched.shortcutPath], false);
                    return { opened: true, app: matched.name, message: `Opened ${matched.name}.` };
                }
            }

            if (!allowEntry) {
                throw new Error(`Application "${rawTarget}" was not found among installed apps on this computer.`);
            }

            // Last-resort PowerShell App Paths lookup if exe wasn't in PATH or pre-warmed cache yet
            const exeName = (allowEntry.shellFallbackExe || allowEntry.exe).replace(/'/g, '');
            const ps = `
$target = '${exeName}'
$appPath = (Get-ItemProperty "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\$target","HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\$target" -ErrorAction SilentlyContinue | Select-Object -First 1).'(default)'
if ($appPath -and (Test-Path $appPath)) { Start-Process -FilePath $appPath; @{ ok = $true; path = $appPath } | ConvertTo-Json; exit 0 }
try { Start-Process -FilePath $target -ErrorAction Stop; @{ ok = $true } | ConvertTo-Json }
catch { @{ ok = $false; err = $_.Exception.Message } | ConvertTo-Json }
`;
            const { stdout } = await runPowerShell(ps, 8000);
            const res = JSON.parse(stdout.trim() || '{}');
            if (!res.ok) {
                throw new Error(`Could not open ${allowEntry.label}: ${res.err || 'Executable not found'}`);
            }
            if (res.path) {
                cachedAppPaths.set(exeName.toLowerCase(), String(res.path).replace(/^"|"$/g, '').trim());
            }
            return { opened: true, app: allowEntry.label, message: `Opened ${allowEntry.label}.` };
        }

        case 'close_app': {
            const target = String(params.processName || '').trim().replace(/\.exe$/i, '');
            if (!target || !/^[a-zA-Z0-9._ -]+$/.test(target)) {
                throw new Error('Invalid application process name.');
            }
            if (PROTECTED_PROCESSES.has(target.toLowerCase())) {
                throw new Error(`Security Guard: "${target}" is a protected Windows/security process and cannot be terminated.`);
            }
            const safeName = target.replace(/'/g, '');
            const ps = `
$procs = Get-Process -Name '${safeName}' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 }
if (-not $procs) { $procs = Get-Process -Name '${safeName}' -ErrorAction SilentlyContinue }
if (-not $procs) { @{ closed = $false; message = "No running window found for ${safeName}." } | ConvertTo-Json; exit 0 }
foreach ($p in $procs) {
    if (-not $p.CloseMainWindow()) { Stop-Process -Id $p.Id -ErrorAction Stop }
}
@{ closed = $true; count = @($procs).Count; message = "Closed ${safeName}." } | ConvertTo-Json
`;
            const { stdout } = await runPowerShell(ps, 8000);
            return JSON.parse(stdout.trim() || '{}');
        }

        case 'switch_app': {
            const target = String(params.processName || '').trim().replace(/\.exe$/i, '');
            if (!target || !/^[a-zA-Z0-9._ -]+$/.test(target)) {
                throw new Error('Invalid application name for switching.');
            }
            const safeName = target.replace(/'/g, '');
            const ps = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WinFocus {
    [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@
$p = Get-Process -Name '${safeName}' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $p) { @{ switched = $false; message = "No active window found for ${safeName}." } | ConvertTo-Json; exit 0 }
[WinFocus]::ShowWindowAsync($p.MainWindowHandle, 9) | Out-Null
$ok = [WinFocus]::SetForegroundWindow($p.MainWindowHandle)
@{ switched = $true; title = $p.MainWindowTitle; message = "Switched focus to $($p.MainWindowTitle)." } | ConvertTo-Json
`;
            const { stdout } = await runPowerShell(ps, 8000);
            return JSON.parse(stdout.trim() || '{}');
        }

        case 'open_explorer': {
            const targetDir = params.path ? resolveSafePath(params.path) : '';
            const args = targetDir ? [targetDir] : [];
            const child = spawn('explorer.exe', args, { detached: true, stdio: 'ignore' });
            child.unref();
            return { opened: true, path: targetDir || 'This PC', message: `Opened File Explorer${targetDir ? ` at ${targetDir}` : ''}.` };
        }

        case 'open_settings': {
            const child = spawn('explorer.exe', ['ms-settings:'], { detached: true, stdio: 'ignore' });
            child.unref();
            return { opened: true, message: 'Opened Windows Settings.' };
        }

        case 'list_shortcuts': {
            const dirs = [
                path.join(HOME_DIR, 'Desktop'),
                path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs')
            ].filter(Boolean);
            const found = [];
            for (const d of dirs) {
                if (!fs.existsSync(d)) continue;
                for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
                    if (entry.isFile() && entry.name.toLowerCase().endsWith('.lnk')) {
                        found.push({
                            name: entry.name.replace(/\.lnk$/i, ''),
                            path: path.join(d, entry.name)
                        });
                    }
                }
            }
            return { shortcuts: found.slice(0, 40) };
        }

        case 'launch_shortcut': {
            const target = path.resolve(String(params.path || ''));
            const allowedShortcutRoots = [
                path.resolve(path.join(HOME_DIR, 'Desktop')),
                path.resolve(path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs'))
            ];
            if (!target.toLowerCase().endsWith('.lnk') || !allowedShortcutRoots.some(r => target.toLowerCase().startsWith(r.toLowerCase() + path.sep))) {
                throw new Error('Unauthorized shortcut path.');
            }
            if (!fs.existsSync(target)) throw new Error('Shortcut file not found.');
            const child = spawn('explorer.exe', [target], { detached: true, stdio: 'ignore' });
            child.unref();
            return { launched: true, message: `Launched shortcut ${path.basename(target, '.lnk')}.` };
        }

        case 'list_folder': {
            const safeDir = resolveSafePath(params.path || '@desktop');
            const entries = fs.readdirSync(safeDir, { withFileTypes: true })
                .filter(e => !e.name.startsWith('.'))
                .slice(0, 100)
                .map(e => {
                    const full = path.join(safeDir, e.name);
                    let size = 0;
                    try { if (e.isFile()) size = fs.statSync(full).size; } catch {}
                    return { name: e.name, path: full, isDir: e.isDirectory(), size };
                })
                .sort((a, b) => Number(b.isDir) - Number(a.isDir) || a.name.localeCompare(b.name));
            return { path: safeDir, entries };
        }

        case 'open_file':
        case 'open_folder': {
            const safeTarget = resolveSafePath(params.path);
            if (!fs.existsSync(safeTarget)) throw new Error('Target path does not exist.');
            const child = spawn('explorer.exe', [safeTarget], { detached: true, stdio: 'ignore' });
            child.unref();
            return { opened: true, path: safeTarget, message: `Opened ${path.basename(safeTarget)}.` };
        }

        case 'create_folder': {
            const parent = resolveSafePath(params.parentPath || '@desktop');
            const folderName = String(params.name || '').replace(/[<>:"/\\|?*]/g, '').trim();
            if (!folderName) throw new Error('Folder name is required.');
            const target = resolveSafePath(path.join(parent, folderName));
            fs.mkdirSync(target, { recursive: true });
            return { created: true, path: target, message: `Created folder "${folderName}".` };
        }

        case 'rename_item': {
            const src = resolveSafePath(params.path);
            const newName = String(params.newName || '').replace(/[<>:"/\\|?*]/g, '').trim();
            if (!newName) throw new Error('New name is required.');
            if (!fs.existsSync(src)) throw new Error('Source item does not exist.');
            const dest = resolveSafePath(path.join(path.dirname(src), newName));
            fs.renameSync(src, dest);
            return { renamed: true, from: src, to: dest, message: `Renamed to "${newName}".` };
        }

        case 'move_item': {
            const src = resolveSafePath(params.sourcePath);
            const destDir = resolveSafePath(params.destDir);
            if (!fs.existsSync(src)) throw new Error('Source item does not exist.');
            if (!fs.existsSync(destDir) || !fs.statSync(destDir).isDirectory()) throw new Error('Destination folder does not exist.');
            const dest = resolveSafePath(path.join(destDir, path.basename(src)));
            try {
                fs.renameSync(src, dest);
            } catch {
                fs.cpSync(src, dest, { recursive: true });
                fs.rmSync(src, { recursive: true, force: true });
            }
            return { moved: true, from: src, to: dest, message: `Moved "${path.basename(src)}" to ${destDir}.` };
        }

        case 'copy_item': {
            const src = resolveSafePath(params.sourcePath);
            const destDir = resolveSafePath(params.destDir);
            if (!fs.existsSync(src)) throw new Error('Source item does not exist.');
            if (!fs.existsSync(destDir) || !fs.statSync(destDir).isDirectory()) throw new Error('Destination folder does not exist.');
            const dest = resolveSafePath(path.join(destDir, path.basename(src)));
            fs.cpSync(src, dest, { recursive: true });
            return { copied: true, from: src, to: dest, message: `Copied "${path.basename(src)}" to ${destDir}.` };
        }

        case 'search_files': {
            const rootDir = resolveSafePath(params.rootPath || '@desktop');
            const query = String(params.query || '').toLowerCase().trim();
            if (!query) throw new Error('Search query is required.');
            const matches = [];
            const walk = (dir, depth) => {
                if (depth > 4 || matches.length >= 40) return;
                let items = [];
                try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
                for (const item of items) {
                    if (item.name.startsWith('.') || item.name === 'node_modules') continue;
                    const full = path.join(dir, item.name);
                    if (item.name.toLowerCase().includes(query)) {
                        matches.push({ name: item.name, path: full, isDir: item.isDirectory() });
                    }
                    if (item.isDirectory() && matches.length < 40) {
                        walk(full, depth + 1);
                    }
                }
            };
            walk(rootDir, 0);
            return { root: rootDir, query, matches };
        }

        case 'delete_item': {
            const target = resolveSafePath(params.path);
            if (!fs.existsSync(target)) throw new Error('Target item does not exist.');
            const escaped = target.replace(/'/g, "''");
            const isDir = fs.statSync(target).isDirectory();
            const ps = isDir
                ? `Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory('${escaped}', 'OnlyErrorDialogs', 'SendToRecycleBin')`
                : `Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile('${escaped}', 'OnlyErrorDialogs', 'SendToRecycleBin')`;
            await runPowerShell(ps, 10000);
            return { deleted: true, recycled: true, path: target, message: `Moved "${path.basename(target)}" to Recycle Bin.` };
        }

        default:
            throw new Error(`Unknown action: ${action}`);
    }
}

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.svg': 'image/svg+xml'
};

const ALLOWED_PUBLIC_PREFIXES = ['css/', 'js/', 'images/'];

function hydrateLocalApiKeys() {
    try {
        const secretsPath = path.join(WORKSPACE_DIR, 'js', 'secrets.local.js');
        if (fs.existsSync(secretsPath)) {
            const raw = fs.readFileSync(secretsPath, 'utf8');
            const gemMatch = raw.match(/geminiApiKey\s*:\s*['"]([^'"]+)['"]/);
            const elMatch = raw.match(/elevenLabsApiKey\s*:\s*['"]([^'"]+)['"]/);
            if (gemMatch && !process.env.GEMINI_API_KEY) process.env.GEMINI_API_KEY = gemMatch[1].trim();
            if (elMatch && !process.env.ELEVENLABS_API_KEY) process.env.ELEVENLABS_API_KEY = elMatch[1].trim();
        }
    } catch {
        // Optional local secrets file
    }
}

function createProxyRes(res) {
    return {
        statusCode: 200,
        headersSent: false,
        setHeader(k, v) { res.setHeader(k, v); },
        writeHead(code, headers) { this.statusCode = code; this.headersSent = true; res.writeHead(code, headers); },
        status(code) { this.statusCode = code; res.statusCode = code; return this; },
        json(obj) { this.headersSent = true; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(obj)); },
        send(body) { this.headersSent = true; res.end(body); },
        write(chunk) { this.headersSent = true; res.write(chunk); },
        end(data) { this.headersSent = true; res.end(data); }
    };
}

// --- HTTP Server ---
function isOriginAllowed(origin) {
    if (!origin) return false;
    if (ALLOWED_ORIGINS.has(origin)) return true;
    if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
    if (/^https:\/\/ultron-123(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(origin)) return true;
    return false;
}

function setCors(req, res) {
    const origin = req.headers.origin;
    if (isOriginAllowed(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
    } else if (!origin) {
        res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Ultron-Token');
    // Required by Chrome Private Network Access when https://ultron-123.vercel.app calls 127.0.0.1
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    res.setHeader('Access-Control-Max-Age', '86400');
    res.setHeader('Cache-Control', 'no-store');
}

function readJson(req) {
    return new Promise((resolve, reject) => {
        let raw = '';
        req.on('data', chunk => {
            raw += chunk;
            if (raw.length > 512 * 1024) {
                reject(new Error('Payload too large'));
                req.destroy();
            }
        });
        req.on('end', () => {
            try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(new Error('Invalid JSON')); }
        });
    });
}

function sendJson(res, status, obj) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
    setCors(req, res);
    if (req.method === 'OPTIONS') {
        res.statusCode = 204;
        return res.end();
    }

    const url = new URL(req.url, `http://${HOST}:${PORT}`);

    // Localhost web UI & API proxy routes so http://127.0.0.1:47777 & http://localhost:47777 work directly anytime
    if (url.pathname === '/api/gemini') {
        hydrateLocalApiKeys();
        const handler = require(path.join(WORKSPACE_DIR, 'api', 'gemini.js'));
        return await handler(req, createProxyRes(res));
    }

    if (url.pathname === '/api/elevenlabs') {
        hydrateLocalApiKeys();
        const handler = require(path.join(WORKSPACE_DIR, 'api', 'elevenlabs.js'));
        return await handler(req, createProxyRes(res));
    }

    if (req.method === 'GET' && !url.pathname.startsWith('/api/')) {
        const rel = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '');
        const normalized = rel.replace(/\\/g, '/');
        const isSafePublic = normalized === 'index.html' || ALLOWED_PUBLIC_PREFIXES.some((p) => normalized.startsWith(p));
        if (isSafePublic && !normalized.includes('..')) {
            const targetFile = path.resolve(WORKSPACE_DIR, normalized);
            if (targetFile.startsWith(WORKSPACE_DIR) && fs.existsSync(targetFile) && fs.statSync(targetFile).isFile()) {
                const ext = path.extname(targetFile).toLowerCase();
                res.statusCode = 200;
                res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
                return fs.createReadStream(targetFile).pipe(res);
            }
        }
    }

    if (req.method === 'GET' && url.pathname === '/api/device/status') {
        return sendJson(res, 200, {
            online: true,
            host: HOST,
            port: PORT,
            token: SESSION_TOKEN,
            policy,
            allowlistedActions: Object.keys(ACTION_FEATURE_MAP),
            security: {
                loopbackOnly: true,
                explicitAllowlist: true,
                noArbitraryShell: true,
                protectedProcessCount: PROTECTED_PROCESSES.size
            }
        });
    }

    const providedToken = req.headers['x-ultron-token'];
    if (providedToken !== SESSION_TOKEN) {
        return sendJson(res, 401, { error: 'Unauthorized: missing or invalid X-Ultron-Token.' });
    }

    if (req.method === 'GET' && url.pathname === '/api/device/logs') {
        return sendJson(res, 200, { logs: activityLog });
    }

    if (req.method === 'POST' && url.pathname === '/api/device/policy') {
        try {
            const body = await readJson(req);
            if (typeof body.masterEnabled === 'boolean') {
                policy.masterEnabled = body.masterEnabled;
            }
            if (body.features && typeof body.features === 'object') {
                for (const key of Object.keys(policy.features)) {
                    if (typeof body.features[key] === 'boolean') {
                        policy.features[key] = body.features[key];
                    }
                }
            }
            addLog({ source: 'POLICY', action: 'sync_policy', feature: 'master', status: 'OK', detail: `Master=${policy.masterEnabled ? 'ON' : 'OFF'}` });
            return sendJson(res, 200, { ok: true, policy });
        } catch (err) {
            return sendJson(res, 400, { error: err.message });
        }
    }

    if (req.method === 'POST' && url.pathname === '/api/device/emergency-stop') {
        policy.masterEnabled = false;
        let powerAborted = false;
        try {
            await execFileAsync('shutdown.exe', ['/a']);
            powerAborted = true;
        } catch {
            // No pending power countdown
        }
        addLog({ source: 'SECURITY', action: 'emergency_stop', feature: 'master', status: 'STOPPED', detail: `Master forced OFF${powerAborted ? '; cancelled pending power timer' : ''}` });
        return sendJson(res, 200, { ok: true, masterEnabled: false, powerAborted, policy });
    }

    if (req.method === 'POST' && url.pathname === '/api/device/execute') {
        let body = {};
        try {
            body = await readJson(req);
        } catch (err) {
            return sendJson(res, 400, { error: err.message });
        }

        const action = String(body.action || '').trim();
        const source = String(body.source || 'UI');
        const params = body.params && typeof body.params === 'object' ? body.params : {};
        const confirmed = body.confirmed === true;

        if (!ACTION_FEATURE_MAP[action]) {
            addLog({ source, action: action || 'unknown', feature: 'security', status: 'BLOCKED', detail: 'Unknown command rejected by allowlist.' });
            return sendJson(res, 403, { error: `Unknown or unauthorized command rejected by allowlist: "${action}".` });
        }

        const requiredFeature = ACTION_FEATURE_MAP[action];
        if (!policy.masterEnabled) {
            addLog({ source, action, feature: requiredFeature, status: 'BLOCKED', detail: 'MASTER SYSTEM CONTROL is OFF.' });
            return sendJson(res, 403, { error: 'ULTRON SYSTEM CONTROL is OFF. Turn SYSTEM ON to execute device commands.' });
        }

        if (!policy.features[requiredFeature]) {
            addLog({ source, action, feature: requiredFeature, status: 'BLOCKED', detail: `Feature "${requiredFeature}" is OFF.` });
            return sendJson(res, 403, { error: `Feature "${requiredFeature}" is currently turned OFF.` });
        }

        if (source === 'VOICE' && !policy.features.voiceControl) {
            addLog({ source, action, feature: 'voiceControl', status: 'BLOCKED', detail: 'Voice Control switch is OFF.' });
            return sendJson(res, 403, { error: 'Voice Control is currently turned OFF.' });
        }

        if (source === 'AI' && !policy.features.automation) {
            addLog({ source, action, feature: 'automation', status: 'BLOCKED', detail: 'Automation switch is OFF.' });
            return sendJson(res, 403, { error: 'Automation is currently turned OFF.' });
        }

        if (DESTRUCTIVE_ACTIONS.has(action) && !confirmed) {
            addLog({ source, action, feature: requiredFeature, status: 'CONFIRM_REQUIRED', detail: 'Explicit confirmation required.' });
            return sendJson(res, 428, { requiresConfirmation: true, action, error: `Action "${action}" requires explicit user confirmation.` });
        }

        try {
            const result = await handleAction(action, params);
            addLog({ source, action, feature: requiredFeature, status: 'EXECUTED', detail: result.message || 'Completed' });
            return sendJson(res, 200, { ok: true, action, result });
        } catch (err) {
            addLog({ source, action, feature: requiredFeature, status: 'ERROR', detail: err.message });
            return sendJson(res, 400, { error: err.message });
        }
    }

    return sendJson(res, 404, { error: 'Not found' });
});

if (require.main === module) {
    server.listen(PORT, HOST, () => {
        addLog({ source: 'SYSTEM', action: 'agent_started', feature: 'security', status: 'OK', detail: `Listening strictly on http://${HOST}:${PORT}` });
        console.log(`ULTRON Device Control Agent active at http://${HOST}:${PORT}`);
        console.log(`Allowlisted actions: ${Object.keys(ACTION_FEATURE_MAP).length} | Protected processes: ${PROTECTED_PROCESSES.size}`);
        // Pre-warm App Paths and Installed Apps catalog immediately in background for instant app launching
        warmAppPathsCache().catch(() => {});
        refreshFullAppsCatalog().catch(() => {});
    });
}

module.exports = { server, policy, activityLog, resolveSafePath, getInstalledAppsCatalog, findBestInstalledApp, PROTECTED_PROCESSES, APP_ALLOWLIST, ACTION_FEATURE_MAP, DESTRUCTIVE_ACTIONS };
