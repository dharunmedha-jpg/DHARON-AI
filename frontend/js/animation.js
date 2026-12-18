
const VALID_STATES = [
    "idle",
    "thinking",
    "speaking",
    "listening",
    "greeting",
    "explaining",
    "excited",
    "empathetic"
];

const VALID_MOODS = [
    "neutral",
    "happy",
    "sad",
    "angry",
    "curious",
    "excited",
    "empathetic",
    "confused",
    "surprised"
];

export function setRobotState(state) {
    if (!VALID_STATES.includes(state)) {
        state = "idle";
    }

    window.DHARON?.setState?.(state);

    window.dispatchEvent(
        new CustomEvent("dharon-animation-state", {
            detail: state
        })
    );
}

export function setRobotMood(mood) {
    if (!VALID_MOODS.includes(mood)) {
        mood = "neutral";
    }

    window.DHARON?.setMood?.(mood);

    window.dispatchEvent(
        new CustomEvent("dharon-animation-mood", {
            detail: mood
        })
    );
}

export function setRobotNetworkStatus(online) {
    window.DHARON?.setNetworkStatus?.(online);
}

export function setRobotAudioLevel(level) {
    const safeLevel = Math.max(0, Math.min(1, Number(level) || 0));

    window.DHARON?.setAudioLevel?.(safeLevel);

    window.dispatchEvent(
        new CustomEvent("dharon-audio-level", {
            detail: safeLevel
        })
    );
}

export function setRobotGestureEnabled(enabled) {
    window.DHARON?.setGestureEnabled?.(Boolean(enabled));
}

export function setRobotEmotion(emotion) {
    setRobotMood(emotion);
}

export function setRobotGesture(gesture) {
    window.DHARON?.setGesture?.(gesture);
}

export function setRobotSpeaking(isSpeaking) {
    if (isSpeaking) {
        setRobotState("speaking");
    } else {
        setRobotAudioLevel(0);
        setRobotState("idle");
    }
}

export function resetRobot() {
    setRobotAudioLevel(0);
    setRobotState("idle");
    setRobotMood("neutral");
}
