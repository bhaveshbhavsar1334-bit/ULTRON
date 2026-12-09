// js/gestures.js - Basic Gesture Recognition

class GestureRecognizer {
    constructor() {
        this.currentGesture = 'NONE';
    }

    detect(landmarks) {
        if (!landmarks || landmarks.length === 0) {
            return 'NONE';
        }

        const thumbTip = landmarks[4];
        const indexTip = landmarks[8];
        const middleTip = landmarks[12];
        const ringTip = landmarks[16];
        const pinkyTip = landmarks[20];
        
        const wrist = landmarks[0];

        // Helper to check if a finger is extended (tip is further from wrist than the pip joint)
        const isExtended = (tipIndex, pipIndex) => {
            const tipDist = this.distance(landmarks[tipIndex], wrist);
            const pipDist = this.distance(landmarks[pipIndex], wrist);
            return tipDist > pipDist;
        };

        const thumbExtended = isExtended(4, 2);
        const indexExtended = isExtended(8, 6);
        const middleExtended = isExtended(12, 10);
        const ringExtended = isExtended(16, 14);
        const pinkyExtended = isExtended(20, 18);

        // Detect Pinch (Thumb and Index close together)
        const thumbIndexDist = this.distance(thumbTip, indexTip);
        if (thumbIndexDist < 0.05) {
            return 'PINCH';
        }

        // Detect Open Palm
        if (thumbExtended && indexExtended && middleExtended && ringExtended && pinkyExtended) {
            return 'OPEN PALM';
        }

        // Detect Fist
        if (!thumbExtended && !indexExtended && !middleExtended && !ringExtended && !pinkyExtended) {
            return 'FIST';
        }

        // Detect Index Finger pointing
        if (indexExtended && !middleExtended && !ringExtended && !pinkyExtended) {
            return 'INDEX FINGER';
        }

        // Detect Two Fingers (Peace / Switch mode)
        if (indexExtended && middleExtended && !ringExtended && !pinkyExtended) {
            return 'TWO FINGERS';
        }

        // Detect Thumbs Up (rough approximation)
        if (thumbExtended && !indexExtended && !middleExtended && !ringExtended && !pinkyExtended) {
            return 'THUMBS UP';
        }

        return 'UNKNOWN';
    }

    distance(p1, p2) {
        return Math.sqrt(Math.pow(p1.x - p2.x, 2) + Math.pow(p1.y - p2.y, 2));
    }
}

window.gestureRecognizer = new GestureRecognizer();
