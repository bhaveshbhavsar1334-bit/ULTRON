// js/aquariumTheme.js - Pixel-Art Aquarium Chatbox Theme Engine for ULTRON HUD
// Faithfully implements the Aquarium Prompt visual experience without altering any ULTRON functionality.

(() => {
    const PX = 4; // CSS pixels per pixel-art tank cell
    const FISH_COUNT = 26;
    const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => v / 16 - 0.5);
    const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

    const SPECIES = [
        { body: [255, 128, 34], belly: [255, 170, 80], fin: [214, 82, 16], stripe: [255, 255, 255], len: 13, tall: 0.5, school: 3, speed: 1 },
        { body: [36, 92, 220], belly: [70, 140, 240], fin: [255, 214, 40], len: 14, tall: 0.55, school: 4, speed: 1.05 },
        { body: [255, 214, 32], belly: [255, 236, 110], fin: [240, 180, 0], len: 10, tall: 0.62, school: 4, speed: 1.1 },
        { body: [170, 206, 228], belly: [222, 240, 250], fin: [120, 160, 190], len: 7, tall: 0.38, school: 10, speed: 1.35 }
    ];

    function spawnFish(n, W, H) {
        const out = [];
        let s = 0;
        const safeW = Math.max(200, W);
        const safeH = Math.max(200, H);
        while (out.length < n) {
            const sp = SPECIES[s % SPECIES.length];
            const cx = 40 + Math.random() * (safeW - 80);
            const cy = 35 + Math.random() * (safeH - 80);
            const dir = Math.random() < 0.5 ? -1 : 1;
            for (let k = 0; k < sp.school && out.length < n; k++) {
                out.push({
                    x: cx + (Math.random() - 0.5) * 60,
                    y: cy + (Math.random() - 0.5) * 40,
                    vx: dir * (0.6 + Math.random() * 0.5),
                    vy: (Math.random() - 0.5) * 0.3,
                    s: s % SPECIES.length,
                    size: 0.85 + Math.random() * 0.3,
                    phase: Math.random() * 6.28,
                    dart: 0,
                    gone: 0
                });
            }
            s++;
        }
        return out;
    }

    function paintFish(buf, w, h, f) {
        const sp = SPECIES[f.s];
        const L = sp.len * f.size;
        const T = L * sp.tall;
        const cx = f.x / PX;
        const cy = f.y / PX;
        const facing = f.vx >= 0 ? 1 : -1;
        const tilt = clamp(Math.atan2(f.vy, Math.abs(f.vx) + 0.001), -0.6, 0.6) * facing;
        const ca = Math.cos(-tilt);
        const sa = Math.sin(-tilt);
        const wag = Math.sin(f.phase) * 0.35;
        const R = Math.ceil(L * 0.75);
        const alpha = 1 - f.gone;
        if (alpha <= 0.02) return;

        for (let py = Math.floor(cy - R); py <= cy + R; py++) {
            if (py < 0 || py >= h) continue;
            for (let px = Math.floor(cx - R); px <= cx + R; px++) {
                if (px < 0 || px >= w) continue;
                const dx = (px + 0.5 - cx) * facing;
                const dy = py + 0.5 - cy;
                const u = dx * ca - dy * sa * facing;
                const v = dx * sa * facing + dy * ca;
                let col = null;
                const bu = u / (L * 0.5);
                const bv = v / (T * 0.5);
                if (bu * bu + bv * bv <= 1) {
                    col = v > T * 0.12 ? sp.belly : v < -T * 0.22 ? sp.fin : sp.body;
                    if (sp.stripe && (Math.abs(u - L * 0.12) < 0.9 || Math.abs(u + L * 0.18) < 0.8)) col = sp.stripe;
                    if (Math.abs(u - L * 0.3) < 0.75 && Math.abs(v + T * 0.08) < 0.75) col = [18, 22, 30];
                } else {
                    const tu = -u - L * 0.42;
                    const tv = v - wag * tu;
                    if (tu > 0 && tu < L * 0.32 && Math.abs(tv) < tu * 0.95 + 0.4) {
                        col = sp.fin;
                    } else if (u > -L * 0.15 && u < L * 0.15 && v < -T * 0.45 && v > -T * 0.45 - (L * 0.15 - Math.abs(u)) * 0.9) {
                        col = sp.fin;
                    }
                }
                if (!col) continue;
                const i = (py * w + px) * 4;
                buf[i] = buf[i] + (col[0] - buf[i]) * alpha;
                buf[i + 1] = buf[i + 1] + (col[1] - buf[i + 1]) * alpha;
                buf[i + 2] = buf[i + 2] + (col[2] - buf[i + 2]) * alpha;
            }
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        const root = document.getElementById('hud-footer');
        const cv = document.getElementById('aquarium-chat-canvas');
        const input = document.getElementById('chat-input');
        const btnSend = document.getElementById('btn-send');
        const inputArea = document.querySelector('.input-area');
        if (!root || !cv) return;

        const ctx = cv.getContext('2d');
        const low = document.createElement('canvas');
        const lctx = low.getContext('2d', { willReadFrequently: true });
        if (!ctx || !lctx) return;

        const reduced = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

        const world = {
            fish: [],
            bubbles: [],
            ripples: [],
            ptr: { x: -999, y: -999, on: false, t: 0 },
            caret: { x: 0, y: 0, t: -99 },
            gulp: { x: 0, y: 0, t: -99 },
            W: 0,
            H: 0
        };

        let img = null;
        const size = () => {
            const dpr = Math.min(2, window.devicePixelRatio || 1);
            world.W = Math.max(1, root.clientWidth);
            world.H = Math.max(1, root.clientHeight);
            cv.width = Math.round(world.W * dpr);
            cv.height = Math.round(world.H * dpr);
            low.width = Math.max(1, Math.ceil(world.W / PX));
            low.height = Math.max(1, Math.ceil(world.H / PX));
            img = lctx.createImageData(low.width, low.height);
            if (!world.fish.length) {
                world.fish = spawnFish(FISH_COUNT, world.W, world.H);
            }
        };

        size();
        if (typeof ResizeObserver !== 'undefined') {
            const ro = new ResizeObserver(size);
            ro.observe(root);
        } else {
            window.addEventListener('resize', size);
        }

        // Measure input caret position for fish attraction & keystroke bubbles
        const measureCanvas = document.createElement('canvas').getContext('2d');
        const onCaretActivity = () => {
            if (!input || !measureCanvas) return;
            const cs = getComputedStyle(input);
            measureCanvas.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
            const before = input.value.slice(0, input.selectionStart ?? input.value.length);
            const r = input.getBoundingClientRect();
            const b = root.getBoundingClientRect();
            const padLeft = parseFloat(cs.paddingLeft) || 0;
            const x = r.left - b.left + padLeft + Math.min(measureCanvas.measureText(before).width - input.scrollLeft, Math.max(0, r.width - 20));
            const y = r.top - b.top + r.height / 2;
            world.caret = { x, y, t: performance.now() };
            world.bubbles.push({
                x: x + (Math.random() - 0.5) * 6,
                y: y - 10,
                r: 1 + Math.round(Math.random()),
                v: 0.5 + Math.random() * 0.4,
                wob: Math.random() * 6
            });
        };

        // Trigger fish gulp + floating bubble pill on message send
        let bubbleTimer = null;
        const spawnSentBubble = (msgText) => {
            if (!inputArea || !msgText) return;
            const existing = inputArea.querySelector('.aquarium-sent-bubble');
            if (existing) existing.remove();
            if (bubbleTimer) clearTimeout(bubbleTimer);

            const bubble = document.createElement('div');
            bubble.className = 'aquarium-sent-bubble';
            bubble.textContent = msgText;
            inputArea.appendChild(bubble);

            bubbleTimer = setTimeout(() => {
                bubble.remove();
            }, 2200);
        };

        const syncSendButtonVisual = () => {
            if (!btnSend || !input) return;
            const attachBar = document.getElementById('attachment-bar');
            const hasFiles = attachBar && attachBar.style.display !== 'none' && attachBar.children.length > 0;
            const active = Boolean(input.value.trim() || hasFiles);
            btnSend.classList.toggle('is-active', active);
        };

        const triggerSendGulp = () => {
            if (!input || !inputArea) return;
            const text = input.value.trim();
            if (!text) return;
            const b = root.getBoundingClientRect();
            const fr = inputArea.getBoundingClientRect();
            const rr = (btnSend || input).getBoundingClientRect();
            world.gulp = {
                x: (fr.left + fr.right) / 2 - b.left,
                y: rr.top + rr.height / 2 - b.top,
                t: performance.now()
            };
            spawnSentBubble(text);
            setTimeout(syncSendButtonVisual, 20);
        };

        if (input) {
            input.addEventListener('input', () => {
                onCaretActivity();
                syncSendButtonVisual();
            });
            input.addEventListener('click', onCaretActivity);
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                    triggerSendGulp();
                }
            });
            syncSendButtonVisual();
        }
        if (btnSend) {
            btnSend.addEventListener('click', triggerSendGulp, true);
        }

        // Pointer swim interaction & click ripples
        const toLocal = (e) => {
            const b = root.getBoundingClientRect();
            return { x: e.clientX - b.left, y: e.clientY - b.top };
        };
        root.addEventListener('pointermove', (e) => {
            const p = toLocal(e);
            world.ptr.x = p.x;
            world.ptr.y = p.y;
            world.ptr.on = true;
            world.ptr.t = performance.now();
        });
        root.addEventListener('pointerleave', () => {
            world.ptr.on = false;
        });
        root.addEventListener('pointerdown', (e) => {
            if (inputArea && inputArea.contains(e.target)) return;
            const p = toLocal(e);
            world.ripples.push({ x: p.x, y: p.y, t0: performance.now() });
        });

        let last = performance.now();
        const t0 = last;

        const step = (dt, now) => {
            const { fish, ptr, caret, gulp, W, H } = world;
            const typing = now - caret.t < 1600;
            const gulping = now - gulp.t < 1400;
            const k = dt * 60;

            for (let i = 0; i < fish.length; i++) {
                const f = fish[i];
                const sp = SPECIES[f.s];
                let ax = 0;
                let ay = 0;
                let cx = 0;
                let cy = 0;
                let avx = 0;
                let avy = 0;
                let n = 0;

                for (let j = 0; j < fish.length; j++) {
                    if (i === j) continue;
                    const o = fish[j];
                    const dx = o.x - f.x;
                    const dy = o.y - f.y;
                    const d2 = dx * dx + dy * dy;
                    const minD = (sp.len + SPECIES[o.s].len) * PX * 0.56;
                    if (d2 < minD * minD && d2 > 0.01) {
                        const d = Math.sqrt(d2);
                        ax -= (dx / d) * (minD - d) * 0.012;
                        ay -= (dy / d) * (minD - d) * 0.012;
                    }
                    if (o.s === f.s && d2 < 4900) {
                        cx += o.x;
                        cy += o.y;
                        avx += o.vx;
                        avy += o.vy;
                        n++;
                    }
                }
                if (n) {
                    ax += (cx / n - f.x) * 0.0005 + (avx / n - f.vx) * 0.022;
                    ay += (cy / n - f.y) * 0.0005 + (avy / n - f.vy) * 0.022;
                }

                const ts = now / 1000;
                const hx = W * (0.5 + 0.38 * Math.sin(ts * 0.07 + f.s * 1.9));
                const hy = H * (0.46 + 0.28 * Math.cos(ts * 0.09 + f.s * 2.7));
                ax += (hx - f.x) * 0.00035;
                ay += (hy - f.y) * 0.00035;

                f.phase += (0.18 + Math.hypot(f.vx, f.vy) * 0.12) * k;
                ax += Math.sin(now * 0.0007 + i * 1.7) * 0.012;
                ay += Math.cos(now * 0.0009 + i * 2.3) * 0.008;

                const m = 32;
                if (f.x < m) ax += (m - f.x) * 0.006;
                if (f.x > W - m) ax -= (f.x - (W - m)) * 0.006;
                if (f.y < m) ay += (m - f.y) * 0.006;
                if (f.y > H - m - 26) ay -= (f.y - (H - m - 26)) * 0.008;

                if (ptr.on && !gulping) {
                    const dx = f.x - ptr.x;
                    const dy = f.y - ptr.y;
                    const d = Math.hypot(dx, dy);
                    if (d < 110 && d > 0.1) {
                        const p = (110 - d) / 110;
                        ax += (dx / d) * p * 0.6;
                        ay += (dy / d) * p * 0.6;
                        f.dart = Math.max(f.dart, p);
                    }
                }

                for (const r of world.ripples) {
                    const age = (now - r.t0) / 1000;
                    if (age > 0.6) continue;
                    const dx = f.x - r.x;
                    const dy = f.y - r.y;
                    const d = Math.hypot(dx, dy) || 1;
                    if (d < 160) {
                        ax += (dx / d) * 0.5 * (1 - d / 160);
                        ay += (dy / d) * 0.5 * (1 - d / 160);
                        f.dart = 1;
                    }
                }

                if (typing && !gulping) {
                    const dx = caret.x - f.x;
                    const dy = caret.y - f.y;
                    const d = Math.hypot(dx, dy) || 1;
                    const want = 46 + (i % 5) * 9;
                    const pull = (d - want) * 0.0016 * (1 - (now - caret.t) / 1600);
                    ax += (dx / d) * pull;
                    ay += (dy / d) * pull;
                }

                if (gulping) {
                    const dx = gulp.x - f.x;
                    const dy = gulp.y - f.y;
                    const d = Math.hypot(dx, dy) || 1;
                    ax += (dx / d) * 0.32;
                    ay += (dy / d) * 0.32;
                    if (d < 26) f.gone = Math.min(1, f.gone + 0.12 * k);
                } else if (f.gone > 0) {
                    f.gone = Math.max(0, f.gone - 0.03 * k);
                    if (f.gone > 0.9) {
                        f.x = Math.random() < 0.5 ? -20 : W + 20;
                        f.y = 35 + Math.random() * Math.max(40, H - 100);
                        f.vx = f.x < 0 ? 1 : -1;
                    }
                }

                f.dart = Math.max(0, f.dart - 0.02 * k);
                const maxV = (reduced ? 0.6 : 1.25) * sp.speed * (1 + f.dart * 2.2 + (gulping ? 1.6 : 0));
                f.vx += ax * k;
                f.vy += ay * k;
                const v = Math.hypot(f.vx, f.vy);
                const minV = 0.35 * sp.speed;
                if (v > maxV) {
                    f.vx *= maxV / v;
                    f.vy *= maxV / v;
                } else if (v < minV) {
                    f.vx *= minV / Math.max(v, 0.01);
                    f.vy *= minV / Math.max(v, 0.01);
                }
                f.vy *= 0.985;
                f.x += f.vx * k;
                f.y += f.vy * k;
            }

            if (Math.random() < 0.04 * k) {
                world.bubbles.push({
                    x: W * (0.08 + Math.random() * 0.84),
                    y: H - 16,
                    r: 1 + Math.round(Math.random()),
                    v: 0.35 + Math.random() * 0.4,
                    wob: Math.random() * 6
                });
            }
            world.bubbles = world.bubbles.filter((b) => {
                b.y -= b.v * k;
                b.wob += 0.08 * k;
                return b.y > -10;
            });
            world.ripples = world.ripples.filter((r) => now - r.t0 < 1200);
        };

        const draw = (now) => {
            if (!img) return;
            const lw = low.width;
            const lh = low.height;
            const d = img.data;
            const t = (now - t0) / 1000;

            for (let y = 0; y < lh; y++) {
                const gy = y / lh;
                for (let x = 0; x < lw; x++) {
                    const i = (y * lw + x) * 4;
                    const c1 = Math.sin(x * 0.21 + t * 0.9 + Math.sin(y * 0.17 + t * 0.6) * 1.6) +
                        Math.sin(y * 0.19 - t * 0.7 + Math.sin(x * 0.13 - t * 0.5) * 1.4);
                    const caustic = c1 > 1.25 ? (reduced ? 0.6 : 1) * (1 - gy * 0.7) : 0;
                    const rays = Math.pow(Math.max(0, Math.sin((x - y * 0.55) * 0.09 + t * 0.15)), 6) * (1 - gy) * 0.5;
                    const dither = BAYER[(y & 3) * 4 + (x & 3)] * 0.09;
                    const g = clamp(gy + dither);
                    const level = Math.round(g * 6) / 6;
                    let r = 168 - 120 * level;
                    let gg = 236 - 62 * level;
                    let b = 242 - 46 * level;
                    const glow = caustic * 0.22 + rays * 0.35;
                    r += (255 - r) * glow;
                    gg += (255 - gg) * glow;
                    b += (255 - b) * glow;
                    d[i] = r;
                    d[i + 1] = gg;
                    d[i + 2] = b;
                    d[i + 3] = 255;
                }
            }

            const sandTop = Math.max(0, lh - 6);
            for (let y = sandTop; y < lh; y++) {
                for (let x = 0; x < lw; x++) {
                    const i = (y * lw + x) * 4;
                    const bump = Math.sin(x * 0.3) * 0.8 + Math.sin(x * 0.11) * 1.4;
                    if (y < sandTop + 2 + bump) continue;
                    const shade = ((x * 7 + y * 13) % 5 === 0 ? 18 : 0) + (y - sandTop) * 3;
                    d[i] = 236 - shade;
                    d[i + 1] = 214 - shade;
                    d[i + 2] = 170 - shade;
                }
            }

            for (let s = 0; s < lw; s += 11) {
                const base = s + ((s * 7) % 5);
                const tall = 8 + ((s * 13) % 9);
                for (let k = 0; k < tall; k++) {
                    const x = Math.round(base + Math.sin(t * 1.3 + s + k * 0.35) * (k * 0.12));
                    const y = sandTop - k + 2;
                    if (x < 0 || x >= lw || y < 0 || y >= lh) continue;
                    const i = (y * lw + x) * 4;
                    const dark = k % 3 === 0;
                    d[i] = dark ? 34 : 52;
                    d[i + 1] = dark ? 130 : 160;
                    d[i + 2] = dark ? 96 : 110;
                }
            }

            for (const b of world.bubbles) {
                const bx = Math.round((b.x + Math.sin(b.wob) * 3) / PX);
                const by = Math.round(b.y / PX);
                for (let yy = -b.r; yy <= b.r; yy++) {
                    for (let xx = -b.r; xx <= b.r; xx++) {
                        const x = bx + xx;
                        const y = by + yy;
                        if (x < 0 || y < 0 || x >= lw || y >= lh) continue;
                        const r2 = xx * xx + yy * yy;
                        if (r2 > b.r * b.r + 0.5) continue;
                        const i = (y * lw + x) * 4;
                        const rim = r2 >= b.r * b.r - 0.5 || b.r === 1;
                        const k = rim ? 0.75 : 0.25;
                        d[i] += (255 - d[i]) * k;
                        d[i + 1] += (255 - d[i + 1]) * k;
                        d[i + 2] += (255 - d[i + 2]) * k;
                    }
                }
            }

            for (const r of world.ripples) {
                const age = (now - r.t0) / 1000;
                const rad = (age * 140) / PX;
                const a = 0.6 * (1 - age / 1.2);
                const cx = r.x / PX;
                const cy = r.y / PX;
                const steps = Math.max(12, Math.round(rad * 6));
                for (let s = 0; s < steps; s++) {
                    const ang = (s / steps) * Math.PI * 2;
                    const x = Math.round(cx + Math.cos(ang) * rad);
                    const y = Math.round(cy + Math.sin(ang) * rad * 0.8);
                    if (x < 0 || y < 0 || x >= lw || y >= lh) continue;
                    const i = (y * lw + x) * 4;
                    d[i] += (255 - d[i]) * a;
                    d[i + 1] += (255 - d[i + 1]) * a;
                    d[i + 2] += (255 - d[i + 2]) * a;
                }
            }

            for (const f of world.fish) {
                paintFish(d, lw, lh, f);
            }

            lctx.putImageData(img, 0, 0);
            ctx.imageSmoothingEnabled = false;
            ctx.clearRect(0, 0, cv.width, cv.height);
            ctx.drawImage(low, 0, 0, lw * PX * (cv.width / world.W), lh * PX * (cv.height / world.H));
        };

        const frame = (now) => {
            const dt = Math.min(0.05, (now - last) / 1000);
            last = now;
            if (!document.hidden && world.W > 0 && world.H > 0) {
                step(dt, now);
                draw(now);
            }
            requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
    });
})();
