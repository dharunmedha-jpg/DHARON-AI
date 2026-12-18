import { Bot, Languages, PanelLeftOpen, Plus } from "lucide-react";

export default function ChatHeader({
  sidebarOpen,
  onToggleSidebar,
  onNewChat,
  title,
  isOnline,
  backendOnline,
  voiceLang,
  onChangeVoiceLang,
  mobileRobotExpanded,
  onToggleMobileRobot,
}) {
  const effectiveOnline = isOnline && backendOnline;

  return (
    <header className="chat-header">
      <div className="chat-header-left">
        {!sidebarOpen && (
          <button
            type="button"
            className="icon-btn"
            onClick={onToggleSidebar}
            title="Open sidebar"
            aria-label="Open sidebar"
          >
            <PanelLeftOpen size={18} />
          </button>
        )}

        <button
          type="button"
          className="icon-btn mobile-only-btn"
          onClick={onToggleSidebar}
          title="Open conversations"
          aria-label="Open conversations"
        >
          <PanelLeftOpen size={18} />
        </button>

        <div className="chat-header-title">
          <h2>{title || "DHARON AI"}</h2>
          <p>Conversational AI • Vision • Voice • Documents</p>
        </div>
      </div>

      <div className="chat-header-right">
        <button
          type="button"
          className="header-pill-btn mobile-only-btn"
          onClick={onToggleMobileRobot}
          title={mobileRobotExpanded ? "Minimize robot view" : "Show 3D robot"}
        >
          <Bot size={14} />
          <span>{mobileRobotExpanded ? "Hide 3D" : "Show 3D"}</span>
        </button>

        <button
          type="button"
          className="header-pill-btn"
          onClick={() => onChangeVoiceLang(voiceLang === "en" ? "ta" : "en")}
          title="Switch voice recognition & speech language (English / Tamil)"
        >
          <Languages size={14} />
          <span>{voiceLang === "ta" ? "தமிழ்" : "EN"}</span>
        </button>

        <button
          type="button"
          className="header-pill-btn mobile-new-chat"
          onClick={onNewChat}
          title="Start a new chat"
        >
          <Plus size={14} />
          <span>New</span>
        </button>

        <div
          className={`online-label ${effectiveOnline ? "online" : "offline"}`}
          title={effectiveOnline ? "Connected to DHARON AI backend" : "Offline or backend unreachable"}
        >
          <span className="status-dot" />
          <span>{effectiveOnline ? "SYSTEM ONLINE" : "OFFLINE"}</span>
        </div>
      </div>
    </header>
  );
}
