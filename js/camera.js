// js/camera.js - Camera integration

class CameraManager {
    constructor() {
        this.videoElement = document.getElementById('camera-feed');
        this.previewContainer = document.querySelector('.camera-preview-container');
        this.stream = null;
        this.isActive = false;
        
        // Ensure video is ready for MediaPipe
        this.videoElement.width = 640;
        this.videoElement.height = 480;
    }

    async enable() {
        try {
            this.stream = await navigator.mediaDevices.getUserMedia({ 
                video: { width: 640, height: 480 },
                audio: false 
            });
            
            this.videoElement.srcObject = this.stream;
            this.previewContainer.style.display = 'block';
            this.isActive = true;
            
            window.uiManager.updateSensorStatus('camera-status', 'ONLINE');
            window.uiManager.addMessage('SYSTEM', 'Camera feed established.');
            
            // Notify HandTracker if it exists
            if (window.handTracker) {
                window.handTracker.start(this.videoElement);
            }
            
            return true;
        } catch (error) {
            console.error('Camera access denied or failed:', error);
            window.uiManager.addMessage('SYSTEM', 'ERROR: Camera permission denied or device not found.');
            window.uiManager.setCoreState('ERROR');
            setTimeout(() => window.uiManager.setCoreState('IDLE'), 3000);
            return false;
        }
    }

    disable() {
        if (this.stream) {
            this.stream.getTracks().forEach(track => track.stop());
            this.videoElement.srcObject = null;
            this.stream = null;
        }
        
        this.previewContainer.style.display = 'none';
        this.isActive = false;
        
        window.uiManager.updateSensorStatus('camera-status', 'OFFLINE');
        window.uiManager.updateSensorStatus('hand-status', 'OFFLINE');
        
        if (window.handTracker) {
            window.handTracker.stop();
        }
        
        // Reset core transform if hand tracking was moving it
        window.uiManager.updateCoreTransform(0, 0, 1);
        window.uiManager.updateGesture('NONE');
    }
}

window.cameraManager = new CameraManager();
