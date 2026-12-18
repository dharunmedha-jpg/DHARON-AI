
import {
    setRobotState
} from "./animation.js";

const API = "http://127.0.0.1:5000";

let mediaRecorder = null;
let audioChunks = [];
let audioStream = null;
let currentAudio = null;
let isRecording = false;
let playbackContext = null;
let playbackSource = null;
let playbackAnalyser = null;
let playbackFrame = 0;

function setStatus(message) {
    window.dispatchEvent(
        new CustomEvent("dharon-voice-status", {
            detail: message
        })
    );
}

// Convert recorded browser audio into WAV.
async function convertToWav(blob) {
    const AudioContextClass =
        window.AudioContext || window.webkitAudioContext;

    const context = new AudioContextClass();

    try {
        const arrayBuffer = await blob.arrayBuffer();
        const audioBuffer = await context.decodeAudioData(arrayBuffer);

        const channels = audioBuffer.numberOfChannels;
        const sampleRate = audioBuffer.sampleRate;
        const frames = audioBuffer.length;

        const bytesPerSample = 2;
        const dataSize = frames * channels * bytesPerSample;

        const buffer = new ArrayBuffer(44 + dataSize);
        const view = new DataView(buffer);

        function writeString(offset, string) {
            for (let i = 0; i < string.length; i++) {
                view.setUint8(offset + i, string.charCodeAt(i));
            }
        }

        writeString(0, "RIFF");
        view.setUint32(4, 36 + dataSize, true);
        writeString(8, "WAVE");
        writeString(12, "fmt ");
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true);
        view.setUint16(22, channels, true);
        view.setUint32(24, sampleRate, true);
        view.setUint32(28, sampleRate * channels * 2, true);
        view.setUint16(32, channels * 2, true);
        view.setUint16(34, 16, true);
        writeString(36, "data");
        view.setUint32(40, dataSize, true);

        let offset = 44;

        for (let i = 0; i < frames; i++) {
            for (let channel = 0; channel < channels; channel++) {
                let sample = audioBuffer.getChannelData(channel)[i];

                sample = Math.max(-1, Math.min(1, sample));

                const pcm = sample < 0
                    ? sample * 0x8000
                    : sample * 0x7FFF;

                view.setInt16(offset, pcm, true);
                offset += 2;
            }
        }

        return new Blob([buffer], { type: "audio/wav" });

    } finally {
        await context.close();
    }
}

// Start microphone recording.
export async function startRecording() {
    if (isRecording) return;

    try {
        audioStream = await navigator.mediaDevices.getUserMedia({
            audio: true
        });

        audioChunks = [];

        const mimeType = [
            "audio/webm;codecs=opus",
            "audio/webm",
            "audio/mp4"
        ].find(type => MediaRecorder.isTypeSupported(type));

        mediaRecorder = mimeType
            ? new MediaRecorder(audioStream, { mimeType })
            : new MediaRecorder(audioStream);

        mediaRecorder.ondataavailable = event => {
            if (event.data.size > 0) {
                audioChunks.push(event.data);
            }
        };

        mediaRecorder.onstop = async () => {
            try {
                setStatus("Converting voice...");

                const recordedBlob = new Blob(audioChunks, {
                    type: mediaRecorder.mimeType
                });

                const wavBlob = await convertToWav(recordedBlob);

                const formData = new FormData();
                formData.append("audio", wavBlob, "recording.wav");
                formData.append("language", "en-IN");

                setStatus("Understanding your voice...");

                const response = await fetch(
                    `${API}/api/speech-to-text`,
                    {
                        method: "POST",
                        body: formData
                    }
                );

                const data = await response.json();

                if (!response.ok) {
                    throw new Error(data.error || "Speech recognition failed.");
                }

                const transcript =
                    data.text || data.transcription || data.transcript;

                if (!transcript) {
                    throw new Error("No speech was recognized.");
                }

                window.dispatchEvent(
                    new CustomEvent("dharon-voice-transcript", {
                        detail: transcript
                    })
                );

                setStatus("Voice recognized.");

            } catch (error) {
                console.error("Voice recording error:", error);
                setStatus(error.message || "Voice recognition failed.");
            } finally {
                audioStream?.getTracks().forEach(track => track.stop());
                audioStream = null;
                isRecording = false;
                setRobotState("idle");
            }
        };

        mediaRecorder.start();
        isRecording = true;

        setRobotState("listening");
        setStatus("Listening... Click microphone to stop.");

    } catch (error) {
        console.error("Microphone error:", error);
        setStatus("Microphone permission denied or unavailable.");
        setRobotState("idle");
    }
}

// Stop recording and submit it for recognition.
export function stopRecording() {
    if (!mediaRecorder || !isRecording) return;

    mediaRecorder.stop();
    setRobotState("thinking");
}

// Read DHARON's response aloud.
export async function speakText(text, language = "en") {
    if (!text || !text.trim()) return;

    try {
        stopSpeaking();
        setStatus("Preparing voice...");

        const response = await fetch(`${API}/api/text-to-speech`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                text,
                language
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Voice generation failed.");
        }

        if (!data.audio_url) {
            throw new Error("Audio URL missing from server response.");
        }

        currentAudio = new Audio(
            new URL(data.audio_url, API).href
        );

        currentAudio.onplay = () => {
            setRobotState("speaking");
            setStatus("DHARON is speaking...");
            startLipSync(currentAudio);
        };

        currentAudio.onended = () => {
            stopLipSync();
            setRobotState("idle");
            setStatus("Voice playback completed.");
            currentAudio = null;
        };

        currentAudio.onerror = () => {
            stopLipSync();
            setRobotState("idle");
            setStatus("Audio playback failed.");
            currentAudio = null;
        };

        await currentAudio.play();

    } catch (error) {
        console.error("Text-to-speech error:", error);
        setRobotState("idle");
        setStatus(error.message || "Unable to play voice.");
    }
}

function startLipSync(audio) {
    stopLipSync();
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass || !audio) return;

    try {
        playbackContext = new AudioContextClass();
        playbackAnalyser = playbackContext.createAnalyser();
        playbackAnalyser.fftSize = 512;
        playbackAnalyser.smoothingTimeConstant = 0.72;
        playbackSource = playbackContext.createMediaElementSource(audio);
        playbackSource.connect(playbackAnalyser);
        playbackAnalyser.connect(playbackContext.destination);

        const samples = new Uint8Array(playbackAnalyser.frequencyBinCount);
        const tick = () => {
            if (!playbackAnalyser || audio.paused || audio.ended) return;
            playbackAnalyser.getByteTimeDomainData(samples);
            let sum = 0;
            for (let i = 0; i < samples.length; i++) {
                const value = (samples[i] - 128) / 128;
                sum += value * value;
            }
            const rms = Math.sqrt(sum / samples.length);
            window.DHARON?.setAudioLevel(Math.min(1, rms * 5.5));
            playbackFrame = requestAnimationFrame(tick);
        };
        playbackFrame = requestAnimationFrame(tick);
    } catch (error) {
        console.warn("Audio-reactive lip sync unavailable:", error);
    }
}

function stopLipSync() {
    if (playbackFrame) cancelAnimationFrame(playbackFrame);
    playbackFrame = 0;
    window.DHARON?.setAudioLevel(0);
    try { playbackSource?.disconnect(); } catch (_) {}
    try { playbackAnalyser?.disconnect(); } catch (_) {}
    playbackSource = null;
    playbackAnalyser = null;
    if (playbackContext && playbackContext.state !== "closed") {
        playbackContext.close().catch(() => {});
    }
    playbackContext = null;
}

export function stopSpeaking() {
    stopLipSync();
    if (currentAudio) {
        currentAudio.pause();
        currentAudio.currentTime = 0;
        currentAudio = null;
    }

    setRobotState("idle");
}
