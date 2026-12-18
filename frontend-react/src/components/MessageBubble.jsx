import { useState } from "react";
import { motion } from "framer-motion";
import { Check, Copy, FileText, Sparkles, User } from "lucide-react";
import { resolveBackendUrl } from "../services/api.js";
import GeneratedImage from "./GeneratedImage.jsx";
import { ReadAloudButton } from "./VoiceControls.jsx";

export default function MessageBubble({
  message,
  speechStatus,
  onPlaySpeech,
  onStopSpeech,
}) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === "user";
  const isGeneratedImage =
    !isUser && message.message_type === "image_generation" && message.image_url;
  const isUploadedImage = isUser && message.image_url;
  const attachments = Array.isArray(message.attachments) ? message.attachments : [];

  const handleCopy = async () => {
    if (!message.content) return;
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be unavailable in insecure contexts.
    }
  };

  return (
    <motion.div
      className={`message ${isUser ? "user-message" : "bot-message"}`}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
    >
      {!isUser && (
        <div className="message-avatar" aria-hidden="true">
          <Sparkles size={14} />
        </div>
      )}

      <div className="message-body">
        {attachments.length > 0 && isUser && (
          <div className="message-attachments">
            {attachments.map((att, idx) => (
              <span key={`${att.name || idx}-${idx}`} className="message-file-badge">
                <FileText size={13} />
                <span>{att.name || "Document"}</span>
              </span>
            ))}
          </div>
        )}

        {isUploadedImage && (
          <div className="user-image-attachment">
            <img
              src={resolveBackendUrl(message.image_url)}
              alt="Uploaded for analysis"
            />
          </div>
        )}

        <div className={`message-content ${message.isError ? "error-content" : ""}`}>
          {message.content && <p>{message.content}</p>}

          {isGeneratedImage && (
            <GeneratedImage
              imageUrl={message.image_url}
              prompt={message.metadata?.prompt}
            />
          )}
        </div>

        {!isUser && !message.isError && message.content && (
          <div className="message-actions">
            <ReadAloudButton
              status={speechStatus}
              onPlay={() => onPlaySpeech(message)}
              onStop={onStopSpeech}
            />

            <button
              type="button"
              className="copy-message-button"
              onClick={handleCopy}
              title="Copy response"
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>
          </div>
        )}
      </div>

      {isUser && (
        <div className="message-avatar user-avatar" aria-hidden="true">
          <User size={14} />
        </div>
      )}
    </motion.div>
  );
}
