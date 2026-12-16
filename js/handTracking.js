// js/handTracking.js - MediaPipe Hands Integration

class HandTracker {
    constructor() {
        this.canvas = document.getElementById('tracking-canvas');
        this.ctx = this.canvas.getContext('2d');
        this.hands = null;
        this.camera = null;
        
        // Smoothing / Lerp variables
        this.targetX = 0;
        this.targetY = 0;
        this.targetZ = 1; // Scale factor based on z distance
        this.currentX = 0;
        this.currentY = 0;
        this.currentZ = 1;
        this.lerpAmount = 0.1; // Smoothing factor (lower is smoother but slower)
        this.isTracking = false;
        this.animationFrameId = null;
        this.mediaPipeLoadPromise = null;

        if (window.Hands) {
            this.init();
        }
    }

    loadScript(src) {
        return new Promise((resolve, reject) => {
            const existing = Array.from(document.scripts).find((s) => s.src === src);
            if (existing) {
                if (existing.dataset.loaded === 'true') return resolve();
                existing.addEventListener('load', () => resolve(), { once: true });
                existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), { once: true });
                return;
            }
            const script = document.createElement('script');
            script.src = src;
            script.crossOrigin = 'anonymous';
            script.async = true;
            script.onload = () => {
                script.dataset.loaded = 'true';
                resolve();
            };
            script.onerror = () => reject(new Error(`Failed to load ${src}`));
            document.head.appendChild(script);
        });
    }

    async ensureMediaPipeLoaded() {
        if (window.Hands && window.Camera) return true;
        if (!this.mediaPipeLoadPromise) {
            this.mediaPipeLoadPromise = Promise.all([
                this.loadScript('https://cdn.jsdelivr.net/npm/@mediapipe/camera_utils/camera_utils.js'),
                this.loadScript('https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js')
            ]).catch((err) => {
                this.mediaPipeLoadPromise = null;
                console.warn('MediaPipe load error:', err);
                return false;
            });
        }
        await this.mediaPipeLoadPromise;
        return Boolean(window.Hands && window.Camera);
    }

    init() {
        if (!window.Hands) {
            console.warn("MediaPipe Hands library not loaded yet.");
            return;
        }

        this.hands = new Hands({
            locateFile: (file) => {
                return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
            }
        });

        this.hands.setOptions({
            maxNumHands: 1,
            modelComplexity: 1,
            minDetectionConfidence: 0.5,
            minTrackingConfidence: 0.5
        });

        this.hands.onResults(this.onResults.bind(this));
    }

    async start(videoElement) {
        await this.ensureMediaPipeLoaded();
        if (!this.hands) this.init();
        if (!this.hands) return;
        
        this.canvas.width = videoElement.width;
        this.canvas.height = videoElement.height;
        
        if (!this.camera && window.Camera) {
            this.camera = new Camera(videoElement, {
                onFrame: async () => {
                    await this.hands.send({image: videoElement});
                },
                width: 640,
                height: 480
            });
            this.camera.start();
        }
        
        window.uiManager.updateSensorStatus('hand-status', 'ACTIVE');
        this.isTracking = true;
        this.animate();
    }

    stop() {
        if (this.camera) {
            this.camera.stop();
            this.camera = null;
        }
        this.isTracking = false;
        if (this.animationFrameId) {
            cancelAnimationFrame(this.animationFrameId);
        }
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }

    onResults(results) {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
            const landmarks = results.multiHandLandmarks[0];
            
            // Draw tracking point on index finger tip (landmark 8)
            const indexTip = landmarks[8];
            const x = indexTip.x * this.canvas.width;
            const y = indexTip.y * this.canvas.height;
            
            this.drawTrackingDot(x, y);

            // Update target positions for full screen movement
            // Map coordinates from [0, 1] to [-1, 1] range for center-relative movement
            // X is mirrored
            this.targetX = (indexTip.x - 0.5) * -2;
            this.targetY = (indexTip.y - 0.5) * 2;
            
            // Depth approximation for Zoom In/Out
            // Use distance between thumb tip (4) and index tip (8) for pinch-to-zoom effect
            const thumbTip = landmarks[4];
            const pinchDistance = Math.sqrt(Math.pow(thumbTip.x - indexTip.x, 2) + Math.pow(thumbTip.y - indexTip.y, 2));
            
            // Typical pinchDistance is ~0.0 to ~0.3. Map this to a scale factor.
            // When fingers are apart, it zooms in.
            this.targetZ = 0.5 + (pinchDistance * 5); // Scale between ~0.5 and ~2.0
            
            // Gesture Detection
            if (window.gestureRecognizer) {
                const gesture = window.gestureRecognizer.detect(landmarks);
                window.uiManager.updateGesture(gesture);
            }
        }
    }

    drawTrackingDot(x, y) {
        this.ctx.beginPath();
        this.ctx.arc(x, y, 6, 0, 2 * Math.PI);
        this.ctx.fillStyle = '#00ff87';
        this.ctx.fill();
        this.ctx.strokeStyle = 'rgba(0, 255, 135, 0.5)';
        this.ctx.lineWidth = 4;
        this.ctx.stroke();
        
        // Reticle crosshairs
        this.ctx.beginPath();
        this.ctx.moveTo(x - 15, y);
        this.ctx.lineTo(x + 15, y);
        this.ctx.moveTo(x, y - 15);
        this.ctx.lineTo(x, y + 15);
        this.ctx.strokeStyle = '#00ff87';
        this.ctx.lineWidth = 1;
        this.ctx.stroke();
    }

    animate() {
        if (!this.isTracking) return;
        
        // Lerp positions
        this.currentX += (this.targetX - this.currentX) * this.lerpAmount;
        this.currentY += (this.targetY - this.currentY) * this.lerpAmount;
        this.currentZ += (this.targetZ - this.currentZ) * this.lerpAmount;

        // Move the core across a large portion of the screen (cursor-like)
        const maxMoveX = window.innerWidth / 2.5;
        const maxMoveY = window.innerHeight / 2.5;
        
        const moveX = this.currentX * maxMoveX;
        const moveY = this.currentY * maxMoveY;
        
        window.uiManager.updateCoreTransform(moveX, moveY, this.currentZ);

        this.animationFrameId = requestAnimationFrame(this.animate.bind(this));
    }
}

// Wait for scripts to load before initializing
window.addEventListener('load', () => {
    window.handTracker = new HandTracker();
});
