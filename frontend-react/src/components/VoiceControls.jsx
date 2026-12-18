import { Loader2, Mic, Square, Volume2, VolumeX } from "lucide-react";

export function VoiceRecordButton({ isRecording, disabled, onToggle }) {
  return (
    <button
      id="voice-button"
      type="button"
      className={isRecording ? "recording" : ""}
      disabled={disabled}
      onClick={onToggle}
      title={isRecording ? "Stop voice recording" : "Start voice input"}
      aria-label={isRecording ? "Stop voice recording" : "Start voice input"}
    >
      {isRecording ? <Square size={16} /> : <Mic size={18} />}
    </button>
  );
}

export function ReadAloudButton({ status, onPlay, onStop }) {
  const isPlaying = status === "playing";
  const isLoading = status === "loading";

  return (
    <button
      type="button"
      className={`read-aloud-button ${isPlaying ? "playing" : ""}`}
      onClick={isPlaying || isLoading ? onStop : onPlay}
      title={isPlaying ? "Stop reading aloud" : "Read response aloud"}
    >
      {isLoading ? (
        <>
          <Loader2 size={13} className="spin" />
          <span>Preparing...</span>
        </>
      ) : isPlaying ? (
        <>
          <VolumeX size={13} />
          <span>Stop Voice</span>
        </>
      ) : (
        <>
          <Volume2 size={13} />
          <span>Read Aloud</span>
        </>
      )}
    </button>
  );
}

export default VoiceRecordButton;
