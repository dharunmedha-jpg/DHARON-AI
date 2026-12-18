import { useCallback, useEffect, useRef, useState } from "react";
import ChatHeader from "./components/ChatHeader.jsx";
import ChatWindow from "./components/ChatWindow.jsx";
import CameraModal from "./components/CameraModal.jsx";
import MessageComposer from "./components/MessageComposer.jsx";
import RobotPanel from "./components/RobotPanel.jsx";
import Sidebar from "./components/Sidebar.jsx";
import {
  analyzeImage,
  checkStatus,
  deleteConversation,
  generateImage,
  getConversation,
  listConversations,
  renameConversation,
  sendChatMessage,
} from "./services/api.js";
import { setRobotState } from "./services/robotBridge.js";
import {
  cleanupVoiceRecording,
  playSpeech,
  startVoiceRecording,
  stopSpeech,
  stopVoiceRecording,
} from "./services/voiceService.js";

function makeClientId() {
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function App() {
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true
  );
  const [mobileRobotExpanded, setMobileRobotExpanded] = useState(true);

  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [activeTitle, setActiveTitle] = useState("DHARON AI");
  const [messages, setMessages] = useState([]);

  const [inputValue, setInputValue] = useState("");
  const [pendingFiles, setPendingFiles] = useState([]);
  const [pendingImage, setPendingImage] = useState(null);
  const [imageGenMode, setImageGenMode] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);

  const [busy, setBusy] = useState(false);
  const [loadingLabel, setLoadingLabel] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState("");
  const [voiceLang, setVoiceLang] = useState("en");

  const [speakingMessageId, setSpeakingMessageId] = useState(null);
  const [speechStatus, setSpeechStatus] = useState("idle");

  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [backendOnline, setBackendOnline] = useState(true);
  const [robotAnimState, setRobotAnimState] = useState("idle");

  const fileInputRef = useRef(null);
  const imageInputRef = useRef(null);
  const textareaRef = useRef(null);
  const pendingImageRef = useRef(null);
  const voiceTimerRef = useRef(null);

  pendingImageRef.current = pendingImage;

  const setTransientVoiceStatus = useCallback((msg, autoClearMs = 3200) => {
    clearTimeout(voiceTimerRef.current);
    setVoiceStatus(msg);
    if (msg && autoClearMs > 0) {
      voiceTimerRef.current = setTimeout(() => {
        setVoiceStatus("");
      }, autoClearMs);
    }
  }, []);

  const refreshConversations = useCallback(async () => {
    try {
      const data = await listConversations();
      setConversations(data.conversations || []);
      setBackendOnline(true);
    } catch {
      // Keep UI usable even if backend is temporarily offline.
    }
  }, []);

  const handleSelectConversation = useCallback(async (conversationId) => {
    if (!conversationId) return;
    stopSpeech();
    setSpeakingMessageId(null);
    setSpeechStatus("idle");

    try {
      const data = await getConversation(conversationId);
      const conv = data.conversation;
      if (conv) {
        setActiveConversationId(conv.id);
        setActiveTitle(conv.title || "DHARON AI");
        setMessages(conv.messages || []);
      }
      if (window.innerWidth < 1024) {
        setSidebarOpen(false);
      }
    } catch (error) {
      console.error("Load conversation failed:", error);
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    async function bootstrap() {
      try {
        await checkStatus();
        if (mounted) setBackendOnline(true);
      } catch {
        if (mounted) setBackendOnline(false);
      }

      try {
        const data = await listConversations();
        if (!mounted) return;
        const list = data.conversations || [];
        setConversations(list);
        if (list.length > 0 && list[0].message_count > 0) {
          const detail = await getConversation(list[0].id);
          if (mounted && detail.conversation) {
            setActiveConversationId(detail.conversation.id);
            setActiveTitle(detail.conversation.title || "DHARON AI");
            setMessages(detail.conversation.messages || []);
          }
        }
      } catch {
        if (mounted) setBackendOnline(false);
      }
    }

    bootstrap();

    const handleOnline = () => {
      setIsOnline(true);
      checkStatus()
        .then(() => {
          setBackendOnline(true);
          refreshConversations();
        })
        .catch(() => setBackendOnline(false));
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    const handleAnimState = (event) => {
      setRobotAnimState(event.detail || "idle");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("dharon-animation-state", handleAnimState);

    return () => {
      mounted = false;
      clearTimeout(voiceTimerRef.current);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("dharon-animation-state", handleAnimState);
      stopSpeech();
      cleanupVoiceRecording();
      if (pendingImageRef.current?.previewUrl?.startsWith("blob:")) {
        URL.revokeObjectURL(pendingImageRef.current.previewUrl);
      }
    };
  }, [refreshConversations]);

  const clearPendingImage = useCallback(() => {
    setPendingImage((prev) => {
      if (prev?.previewUrl?.startsWith("blob:")) {
        URL.revokeObjectURL(prev.previewUrl);
      }
      return null;
    });
  }, []);

  const handleSelectImageFile = useCallback((file) => {
    if (!file || !file.type.startsWith("image/")) {
      setTransientVoiceStatus("Please select a valid image file.", 3000);
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    setPendingImage((prev) => {
      if (prev?.previewUrl?.startsWith("blob:")) {
        URL.revokeObjectURL(prev.previewUrl);
      }
      return { file, previewUrl, name: file.name || "image.jpg" };
    });
    setImageGenMode(false);
    setTimeout(() => textareaRef.current?.focus(), 60);
  }, [setTransientVoiceStatus]);

  const handleFilesSelected = useCallback((newFiles) => {
    if (!newFiles?.length) return;
    setPendingFiles((prev) => {
      const next = [...prev];
      newFiles.forEach((file) => {
        const exists = next.some(
          (item) =>
            item.name === file.name &&
            item.size === file.size &&
            item.lastModified === file.lastModified
        );
        if (!exists) next.push(file);
      });
      return next;
    });
    setImageGenMode(false);
    setTimeout(() => textareaRef.current?.focus(), 60);
  }, []);

  const handleRemoveFile = useCallback((index) => {
    setPendingFiles((prev) => prev.filter((_, idx) => idx !== index));
  }, []);

  const handleNewChat = useCallback(() => {
    stopSpeech();
    setSpeakingMessageId(null);
    setSpeechStatus("idle");
    setActiveConversationId(null);
    setActiveTitle("DHARON AI");
    setMessages([]);
    setPendingFiles([]);
    clearPendingImage();
    setImageGenMode(false);
    setInputValue("");
    if (window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
    setTimeout(() => textareaRef.current?.focus(), 60);
  }, [clearPendingImage]);

  const handleRenameConversation = useCallback(
    async (convId, newTitle) => {
      try {
        const res = await renameConversation(convId, newTitle);
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, title: res.conversation.title } : c))
        );
        if (activeConversationId === convId) {
          setActiveTitle(res.conversation.title);
        }
      } catch (error) {
        console.error("Rename failed:", error);
      }
    },
    [activeConversationId]
  );

  const handleDeleteConversation = useCallback(
    async (convId) => {
      try {
        await deleteConversation(convId);
        setConversations((prev) => prev.filter((c) => c.id !== convId));
        if (activeConversationId === convId) {
          handleNewChat();
        }
      } catch (error) {
        console.error("Delete failed:", error);
      }
    },
    [activeConversationId, handleNewChat]
  );

  const executeSubmission = useCallback(
    async (overridePrompt = null) => {
      if (busy) return;

      const typedText = (overridePrompt !== null ? overridePrompt : inputValue).trim();
      const filesToSend = [...pendingFiles];
      const imageToSend = pendingImage;

      if (!typedText && filesToSend.length === 0 && !imageToSend) {
        return;
      }

      stopSpeech();
      setSpeakingMessageId(null);
      setSpeechStatus("idle");
      setMenuOpen(false);
      setBusy(true);

      if (overridePrompt === null) {
        setInputValue("");
      }

      // 1. IMAGE GENERATION FLOW
      if (imageGenMode && typedText && !imageToSend && filesToSend.length === 0) {
        const tempUserId = makeClientId();
        setMessages((prev) => [
          ...prev,
          {
            clientId: tempUserId,
            role: "user",
            content: `Create an image: ${typedText}`,
            message_type: "image_generation",
          },
        ]);
        setLoadingLabel("DHARON is creating your image...");
        setRobotState("thinking");

        try {
          const data = await generateImage({
            prompt: typedText,
            conversationId: activeConversationId,
          });
          if (data.conversation_id) {
            setActiveConversationId(data.conversation_id);
          }
          const assistantMsg = data.assistant_message || {
            clientId: makeClientId(),
            role: "assistant",
            content: data.message || "Here is your generated image.",
            message_type: "image_generation",
            image_url: data.image_url,
            metadata: { prompt: typedText },
          };
          setMessages((prev) => [...prev, assistantMsg]);
          setImageGenMode(false);
          refreshConversations();
        } catch (error) {
          setMessages((prev) => [
            ...prev,
            {
              clientId: makeClientId(),
              role: "assistant",
              content: `Image generation error: ${error.message}`,
              isError: true,
            },
          ]);
          if (overridePrompt === null) setInputValue(typedText);
        } finally {
          setBusy(false);
          setLoadingLabel("");
          setRobotState("idle");
          textareaRef.current?.focus();
        }
        return;
      }

      // 2. IMAGE ANALYSIS FLOW
      if (imageToSend) {
        const question = typedText || "Describe this image.";
        const tempUserId = makeClientId();
        const localPreviewUrl = imageToSend.previewUrl;

        setMessages((prev) => [
          ...prev,
          {
            clientId: tempUserId,
            role: "user",
            content: question,
            message_type: "image_analysis",
            image_url: localPreviewUrl,
          },
        ]);
        setLoadingLabel("DHARON is analyzing your image...");
        setRobotState("thinking");

        try {
          const data = await analyzeImage({
            imageFile: imageToSend.file,
            prompt: question,
            conversationId: activeConversationId,
          });
          if (data.conversation_id) {
            setActiveConversationId(data.conversation_id);
          }
          setMessages((prev) => {
            const updated = prev.map((m) =>
              m.clientId === tempUserId && data.user_message ? data.user_message : m
            );
            const assistantMsg = data.assistant_message || {
              clientId: makeClientId(),
              role: "assistant",
              content: data.response || "Image analysis completed.",
              message_type: "image_analysis",
            };
            return [...updated, assistantMsg];
          });
          clearPendingImage();
          refreshConversations();
        } catch (error) {
          setMessages((prev) => [
            ...prev,
            {
              clientId: makeClientId(),
              role: "assistant",
              content: `Image analysis error: ${error.message}`,
              isError: true,
            },
          ]);
          if (overridePrompt === null) setInputValue(typedText);
        } finally {
          setBusy(false);
          setLoadingLabel("");
          setRobotState("idle");
          textareaRef.current?.focus();
        }
        return;
      }

      // 3. STANDARD CHAT + DOCUMENT TF-IDF FLOW
      const tempUserId = makeClientId();
      const displayUserText = typedText || "Please read the attached document.";
      const tempAttachments = filesToSend.map((f) => ({ name: f.name, size: f.size }));

      setMessages((prev) => [
        ...prev,
        {
          clientId: tempUserId,
          role: "user",
          content: displayUserText,
          message_type: tempAttachments.length > 0 ? "document" : "text",
          attachments: tempAttachments,
        },
      ]);

      setLoadingLabel(
        filesToSend.length > 0
          ? "DHARON is reading your documents..."
          : "DHARON is thinking..."
      );
      setRobotState("thinking");

      try {
        const data = await sendChatMessage({
          message: typedText,
          files: filesToSend,
          conversationId: activeConversationId,
        });

        if (data.conversation_id) {
          setActiveConversationId(data.conversation_id);
          if (!activeTitle || activeTitle === "DHARON AI") {
            setActiveTitle(displayUserText.slice(0, 56));
          }
        }

        setMessages((prev) => {
          const updated = prev.map((m) =>
            m.clientId === tempUserId && data.user_message ? data.user_message : m
          );
          const assistantMsg = data.assistant_message || {
            clientId: makeClientId(),
            role: "assistant",
            content: data.response || "I couldn't generate a response.",
          };
          return [...updated, assistantMsg];
        });

        setPendingFiles([]);
        refreshConversations();
      } catch (error) {
        setMessages((prev) => [
          ...prev,
          {
            clientId: makeClientId(),
            role: "assistant",
            content: `Error: ${error.message}`,
            isError: true,
          },
        ]);
        if (overridePrompt === null) setInputValue(typedText);
      } finally {
        setBusy(false);
        setLoadingLabel("");
        setRobotState("idle");
        textareaRef.current?.focus();
      }
    },
    [
      activeConversationId,
      activeTitle,
      busy,
      clearPendingImage,
      imageGenMode,
      inputValue,
      pendingFiles,
      pendingImage,
      refreshConversations,
    ]
  );

  const submissionRef = useRef(executeSubmission);
  submissionRef.current = executeSubmission;

  const handleToggleRecording = useCallback(async () => {
    if (!isRecording) {
      stopSpeech();
      setSpeakingMessageId(null);
      setSpeechStatus("idle");

      try {
        setIsRecording(true);
        await startVoiceRecording({
          language: voiceLang === "ta" ? "ta-IN" : "en-IN",
          onStatus: (msg) => setTransientVoiceStatus(msg, 0),
          onTranscript: (transcript) => {
            setIsRecording(false);
            setTransientVoiceStatus("Voice recognized.", 2600);
            setInputValue(transcript);
            setTimeout(() => {
              submissionRef.current(transcript);
            }, 40);
          },
          onError: (errMsg) => {
            setIsRecording(false);
            setTransientVoiceStatus(errMsg, 4000);
          },
        });
      } catch (error) {
        setIsRecording(false);
        setTransientVoiceStatus(
          error.message || "Microphone permission denied or unavailable.",
          4000
        );
      }
    } else {
      setIsRecording(false);
      stopVoiceRecording();
    }
  }, [isRecording, setTransientVoiceStatus, voiceLang]);

  const handlePlaySpeech = useCallback(
    (message) => {
      const msgKey = message.id ?? message.clientId;
      playSpeech({
        text: message.content,
        language: voiceLang,
        onLoading: () => {
          setSpeakingMessageId(msgKey);
          setSpeechStatus("loading");
        },
        onStart: () => {
          setSpeakingMessageId(msgKey);
          setSpeechStatus("playing");
        },
        onEnd: () => {
          setSpeakingMessageId(null);
          setSpeechStatus("idle");
        },
        onError: (errMsg) => {
          setSpeakingMessageId(null);
          setSpeechStatus("idle");
          setTransientVoiceStatus(errMsg, 3500);
        },
      });
    },
    [setTransientVoiceStatus, voiceLang]
  );

  const handleStopSpeech = useCallback(() => {
    stopSpeech();
    setSpeakingMessageId(null);
    setSpeechStatus("idle");
  }, []);

  const handleStarterAction = useCallback(
    (card) => {
      if (card.action === "prompt" && card.prompt) {
        executeSubmission(card.prompt);
      } else if (card.action === "upload-file") {
        fileInputRef.current?.click();
      } else if (card.action === "upload-image") {
        imageInputRef.current?.click();
      } else if (card.action === "generate-image") {
        setImageGenMode(true);
        textareaRef.current?.focus();
      }
    },
    [executeSubmission]
  );

  return (
    <div className="app-shell">
      <Sidebar
        isOpen={sidebarOpen}
        conversations={conversations}
        activeConversationId={activeConversationId}
        isOnline={isOnline && backendOnline}
        onNewChat={handleNewChat}
        onSelectConversation={handleSelectConversation}
        onRenameConversation={handleRenameConversation}
        onDeleteConversation={handleDeleteConversation}
        onCloseSidebar={() => setSidebarOpen(false)}
      />

      <main className="main-workspace">
        <RobotPanel
          isOnline={isOnline}
          robotAnimationState={robotAnimState}
          mobileExpanded={mobileRobotExpanded}
        />

        <section className="chat-area" aria-label="DHARON AI Conversation">
          <ChatHeader
            sidebarOpen={sidebarOpen}
            onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
            onNewChat={handleNewChat}
            title={activeTitle}
            isOnline={isOnline}
            backendOnline={backendOnline}
            voiceLang={voiceLang}
            onChangeVoiceLang={setVoiceLang}
            mobileRobotExpanded={mobileRobotExpanded}
            onToggleMobileRobot={() => setMobileRobotExpanded((prev) => !prev)}
          />

          <ChatWindow
            messages={messages}
            loadingLabel={loadingLabel}
            speakingMessageId={speakingMessageId}
            speechStatus={speechStatus}
            onPlaySpeech={handlePlaySpeech}
            onStopSpeech={handleStopSpeech}
            onStarterAction={handleStarterAction}
          />

          <MessageComposer
            inputValue={inputValue}
            onInputChange={setInputValue}
            onSend={() => executeSubmission()}
            busy={busy}
            pendingFiles={pendingFiles}
            onFilesSelected={handleFilesSelected}
            onRemoveFile={handleRemoveFile}
            pendingImageUrl={pendingImage?.previewUrl || ""}
            pendingImageName={pendingImage?.name || ""}
            onImageSelected={handleSelectImageFile}
            onRemoveImage={clearPendingImage}
            onOpenCamera={() => setCameraOpen(true)}
            imageGenMode={imageGenMode}
            onToggleImageGenMode={setImageGenMode}
            menuOpen={menuOpen}
            onToggleMenu={() => setMenuOpen((prev) => !prev)}
            onCloseMenu={() => setMenuOpen(false)}
            isRecording={isRecording}
            onToggleRecording={handleToggleRecording}
            voiceStatus={voiceStatus}
            fileInputRef={fileInputRef}
            imageInputRef={imageInputRef}
            textareaRef={textareaRef}
          />
        </section>
      </main>

      <CameraModal
        isOpen={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => {
          setCameraOpen(false);
          handleSelectImageFile(file);
        }}
      />
    </div>
  );
}
