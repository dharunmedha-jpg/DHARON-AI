import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, FileText, Image as ImageIcon, Languages, Sparkles } from "lucide-react";
import LoadingIndicator from "./LoadingIndicator.jsx";
import MessageBubble from "./MessageBubble.jsx";

const STARTER_CARDS = [
  {
    icon: Languages,
    title: "Ask in English or Tamil",
    description: "Explain quantum computing step by step simply.",
    action: "prompt",
    prompt: "Explain quantum computing step by step in simple terms.",
  },
  {
    icon: FileText,
    title: "Analyze Documents",
    description: "Upload PDF, DOCX, TXT, or CSV files for Q&A.",
    action: "upload-file",
  },
  {
    icon: ImageIcon,
    title: "Understand Images",
    description: "Upload photos or use your camera for instant analysis.",
    action: "upload-image",
  },
  {
    icon: Sparkles,
    title: "Generate AI Artwork",
    description: "Turn a natural-language prompt into an image.",
    action: "generate-image",
  },
];

export default function ChatWindow({
  messages,
  loadingLabel,
  speakingMessageId,
  speechStatus,
  onPlaySpeech,
  onStopSpeech,
  onStarterAction,
}) {
  const containerRef = useRef(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const checkScrollState = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const hasOverflow = el.scrollHeight > el.clientHeight + 24;
    setShowScrollBottom(hasOverflow && distance >= 100);
  }, []);

  const scrollToBottom = useCallback(
    (smooth = true) => {
      const el = containerRef.current;
      if (!el) return;
      el.scrollTo({
        top: el.scrollHeight,
        behavior: smooth ? "smooth" : "auto",
      });
      setTimeout(checkScrollState, 120);
    },
    [checkScrollState]
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distance < 160) {
      requestAnimationFrame(() => scrollToBottom(false));
    } else {
      checkScrollState();
    }
  }, [messages, loadingLabel, scrollToBottom, checkScrollState]);

  useEffect(() => {
    window.addEventListener("resize", checkScrollState);
    return () => window.removeEventListener("resize", checkScrollState);
  }, [checkScrollState]);

  const showWelcome = messages.length === 0 && !loadingLabel;

  return (
    <div className="chat-window-wrapper">
      <div id="chat-messages" ref={containerRef} onScroll={checkScrollState}>
        {showWelcome ? (
          <div className="welcome-hero">
            <div className="welcome-badge">
              <Sparkles size={15} />
              <span>DHARON AI</span>
            </div>
            <h3>Hello! I&apos;m DHARON. How can I help you today?</h3>
            <p>
              Ask questions in English or Tamil, upload documents for TF-IDF Q&amp;A,
              analyze photos, capture from camera, use voice input, or create AI images.
            </p>

            <div className="starter-grid">
              {STARTER_CARDS.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.title}
                    type="button"
                    className="starter-card"
                    onClick={() => onStarterAction(card)}
                  >
                    <div className="starter-card-icon">
                      <Icon size={17} />
                    </div>
                    <div className="starter-card-body">
                      <strong>{card.title}</strong>
                      <span>{card.description}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const msgKey = msg.id ?? msg.clientId;
            const currentSpeechState =
              speakingMessageId === msgKey ? speechStatus : "idle";

            return (
              <MessageBubble
                key={msgKey}
                message={msg}
                speechStatus={currentSpeechState}
                onPlaySpeech={onPlaySpeech}
                onStopSpeech={onStopSpeech}
              />
            );
          })
        )}

        {loadingLabel && <LoadingIndicator label={loadingLabel} />}
      </div>

      <button
        id="scroll-bottom-button"
        type="button"
        hidden={!showScrollBottom}
        onClick={() => scrollToBottom(true)}
        title="Scroll to latest message"
        aria-label="Scroll to latest message"
      >
        <ArrowDown size={17} />
      </button>
    </div>
  );
}
