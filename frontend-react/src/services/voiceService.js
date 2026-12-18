import {
  requestTextToSpeech,
  resolveBackendUrl,
  transcribeAudio,
} from "./api.js";
import { setRobotState } from "./robotBridge.js";

let mediaRecorder = null;
let audioChunks = [];
let audioStream = null;
let isRecording = false;

let currentAudio = null;
let playbackToken = 0;

async function convertToWav(blob) {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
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

    function writeString(offset, text) {
      for (let i = 0; i < text.length; i += 1) {
        view.setUint8(offset + i, text.charCodeAt(i));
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
    for (let i = 0; i < frames; i += 1) {
      for (let ch = 0; ch < channels; ch += 1) {
        let sample = audioBuffer.getChannelData(ch)[i];
        sample = Math.max(-1, Math.min(1, sample));
        const pcm = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
        view.setInt16(offset, pcm, true);
        offset += 2;
      }
    }

    return new Blob([buffer], { type: "audio/wav" });
  } finally {
    await context.close();
  }
}

export async function startVoiceRecording({
  language = "en-IN",
  onStatus,
  onTranscript,
  onError,
}) {
  if (isRecording) return;

  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Microphone capture requires localhost or HTTPS.");
  }

  audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  audioChunks = [];

  const mimeType = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
  ].find((type) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type));

  mediaRecorder = mimeType
    ? new MediaRecorder(audioStream, { mimeType })
    : new MediaRecorder(audioStream);

  mediaRecorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      audioChunks.push(event.data);
    }
  };

  mediaRecorder.onstop = async () => {
    try {
      onStatus?.("Converting audio...");
      const recordedBlob = new Blob(audioChunks, {
        type: mediaRecorder?.mimeType || "audio/webm",
      });

      const wavBlob = await convertToWav(recordedBlob);
      onStatus?.("Understanding your voice...");

      const data = await transcribeAudio({ audioBlob: wavBlob, language });
      const transcript = (data.text || "").trim();
      if (!transcript) {
        throw new Error("No speech was recognized.");
      }

      onStatus?.("Voice recognized.");
      onTranscript?.(transcript);
    } catch (error) {
      onError?.(error.message || "Voice recognition failed.");
    } finally {
      audioStream?.getTracks().forEach((track) => track.stop());
      audioStream = null;
      isRecording = false;
      setRobotState("idle");
    }
  };

  mediaRecorder.start();
  isRecording = true;
  setRobotState("listening");
  onStatus?.("Listening... Click microphone to stop.");
}

export function stopVoiceRecording() {
  if (!mediaRecorder || !isRecording) return;
  if (mediaRecorder.state !== "inactive") {
    mediaRecorder.stop();
  }
  setRobotState("thinking");
}

export function cleanupVoiceRecording() {
  if (mediaRecorder && isRecording && mediaRecorder.state !== "inactive") {
    mediaRecorder.onstop = null;
    mediaRecorder.stop();
  }
  audioStream?.getTracks().forEach((track) => track.stop());
  audioStream = null;
  isRecording = false;
}

export async function playSpeech({
  text,
  language = "en",
  onLoading,
  onStart,
  onEnd,
  onError,
}) {
  if (!text || !text.trim()) return;

  stopSpeech();
  const token = ++playbackToken;

  try {
    onLoading?.();
    const data = await requestTextToSpeech({ text, language });

    if (token !== playbackToken) {
      return;
    }

    if (!data.audio_url) {
      throw new Error("Audio URL missing from server response.");
    }

    const audio = new Audio(resolveBackendUrl(data.audio_url));
    currentAudio = audio;

    audio.onplay = () => {
      if (token !== playbackToken) {
        audio.pause();
        return;
      }
      setRobotState("speaking");
      onStart?.();
    };

    audio.onended = () => {
      if (currentAudio === audio) {
        currentAudio = null;
      }
      setRobotState("idle");
      onEnd?.();
    };

    audio.onerror = () => {
      if (currentAudio === audio) {
        currentAudio = null;
      }
      setRobotState("idle");
      onError?.("Audio playback failed.");
    };

    await audio.play();
  } catch (error) {
    if (token === playbackToken) {
      setRobotState("idle");
      onError?.(error.message || "Unable to play voice.");
    }
  }
}

export function stopSpeech() {
  playbackToken += 1;
  if (currentAudio) {
    currentAudio.onplay = null;
    currentAudio.onended = null;
    currentAudio.onerror = null;
    currentAudio.pause();
    currentAudio.currentTime = 0;
    currentAudio = null;
  }
  setRobotState("idle");
}
