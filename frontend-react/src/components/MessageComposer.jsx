import { useEffect, useRef } from "react";
import { Plus, Send, Sparkles, X } from "lucide-react";
import AttachmentMenu from "./AttachmentMenu.jsx";
import FilePreview from "./FilePreview.jsx";
import ImagePreview from "./ImagePreview.jsx";
import VoiceRecordButton from "./VoiceControls.jsx";

export default function MessageComposer({
  inputValue,
  onInputChange,
  onSend,
  busy,
  pendingFiles,
  onFilesSelected,
  onRemoveFile,
  pendingImageUrl,
  pendingImageName,
  onImageSelected,
  onRemoveImage,
  onOpenCamera,
  imageGenMode,
  onToggleImageGenMode,
  menuOpen,
  onToggleMenu,
  onCloseMenu,
  isRecording,
  onToggleRecording,
  voiceStatus,
  fileInputRef,
  imageInputRef,
  textareaRef,
}) {
  const composerAreaRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        menuOpen &&
        composerAreaRef.current &&
        !composerAreaRef.current.contains(event.target)
      ) {
        onCloseMenu();
      }
    };

    const handleEscape = (event) => {
      if (event.key === "Escape" && menuOpen) {
        onCloseMenu();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [menuOpen, onCloseMenu]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [inputValue, textareaRef]);

  const canSend =
    !busy &&
    (Boolean(inputValue.trim()) || pendingFiles.length > 0 || Boolean(pendingImageUrl));

  const placeholder = imageGenMode
    ? "Describe the image you want DHARON to generate..."
    : pendingImageUrl
    ? "Ask DHARON about this image... (or press Send to describe)"
    : pendingFiles.length > 0
    ? "Ask a question about the uploaded files..."
    : "Message DHARON...";

  return (
    <div className="composer-shell" ref={composerAreaRef}>
      {voiceStatus && (
        <div className={`voice-status-banner ${isRecording ? "active" : ""}`}>
          <span className="voice-dot" />
          <span>{voiceStatus}</span>
        </div>
      )}

      {imageGenMode && (
        <div className="mode-pill-bar">
          <div className="mode-pill">
            <Sparkles size={14} />
            <span>Image Generation Mode</span>
          </div>
          <button
            type="button"
            className="mode-exit-btn"
            onClick={() => onToggleImageGenMode(false)}
            aria-label="Exit image generation mode"
          >
            <X size={14} />
            <span>Cancel</span>
          </button>
        </div>
      )}

      <FilePreview files={pendingFiles} onRemove={onRemoveFile} />

      <ImagePreview
        previewUrl={pendingImageUrl}
        fileName={pendingImageName}
        onRemove={onRemoveImage}
      />

      <div className="chat-input-area">
        <AttachmentMenu
          isOpen={menuOpen}
          onUploadFile={() => {
            onCloseMenu();
            fileInputRef.current?.click();
          }}
          onUploadImage={() => {
            onCloseMenu();
            imageInputRef.current?.click();
          }}
          onOpenCamera={() => {
            onCloseMenu();
            onOpenCamera();
          }}
          onGenerateImage={() => {
            onCloseMenu();
            onToggleImageGenMode(true);
            textareaRef.current?.focus();
          }}
        />

        <input
          ref={fileInputRef}
          type="file"
          id="file-input"
          accept=".pdf,.docx,.txt,.csv"
          multiple
          hidden
          onChange={(e) => {
            onFilesSelected(Array.from(e.target.files || []));
            e.target.value = "";
          }}
        />

        <input
          ref={imageInputRef}
          type="file"
          id="image-input"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onImageSelected(file);
            e.target.value = "";
          }}
        />

        <button
          id="image-button"
          type="button"
          className={menuOpen ? "menu-open" : ""}
          aria-expanded={String(menuOpen)}
          disabled={busy}
          onClick={onToggleMenu}
          title="Attachments & Tools"
          aria-label="Attachments & Tools"
        >
          <Plus size={20} />
        </button>

        <textarea
          ref={textareaRef}
          id="message-input"
          value={inputValue}
          onChange={(e) => onInputChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (canSend) onSend();
            }
          }}
          placeholder={placeholder}
          rows={1}
          disabled={busy}
        />

        <VoiceRecordButton
          isRecording={isRecording}
          disabled={busy && !isRecording}
          onToggle={onToggleRecording}
        />

        <button
          id="send-button"
          type="button"
          disabled={!canSend}
          onClick={onSend}
          title="Send message"
          aria-label="Send message"
        >
          <Send size={18} />
        </button>
      </div>
    </div>
  );
}
