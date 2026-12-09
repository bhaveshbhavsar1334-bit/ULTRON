// js/speechRecognition.js - Speech to Text

class SpeechRecognizer {
    constructor() {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        
        if (!SpeechRecognition) {
            console.error("Speech Recognition API not supported in this browser.");
            this.supported = false;
            return;
        }
        
        this.supported = true;
        this.recognition = new SpeechRecognition();
        this.recognition.continuous = false; // Stop after one phrase
        this.recognition.interimResults = false;
        this.recognition.lang = 'hi-IN';
        
        this.isListening = false;
        this.onResultCallback = null;

        this.recognition.onstart = () => {
            this.isListening = true;
            window.uiManager.setCoreState('LISTENING');
            window.uiManager.updateSensorStatus('mic-status', 'ONLINE');
        };

        this.recognition.onresult = (event) => {
            const transcript = event.results[0][0].transcript;
            if (this.onResultCallback) {
                this.onResultCallback(transcript);
            }
        };

        this.recognition.onerror = (event) => {
            console.error("Speech recognition error", event.error);
            window.uiManager.addMessage('SYSTEM', `Microphone Error: ${event.error}`);
            window.uiManager.setCoreState('ERROR');
            setTimeout(() => window.uiManager.setCoreState('IDLE'), 2000);
            this.stop();
        };

        this.recognition.onend = () => {
            this.isListening = false;
            // Core state will be managed by whatever handles the result
            if (window.uiManager.stateLabel.textContent === 'LISTENING') {
                window.uiManager.setCoreState('IDLE');
            }
        };
    }

    start(callback) {
        if (!this.supported) {
            window.uiManager.addMessage('SYSTEM', 'Speech recognition not supported in this browser.');
            return;
        }
        this.onResultCallback = callback;
        try {
            this.recognition.start();
        } catch(e) {
            console.error(e);
        }
    }

    stop() {
        if (!this.supported) return;
        this.recognition.stop();
        this.isListening = false;
        window.uiManager.updateSensorStatus('mic-status', 'OFFLINE');
    }
}

window.speechRecognizer = new SpeechRecognizer();
