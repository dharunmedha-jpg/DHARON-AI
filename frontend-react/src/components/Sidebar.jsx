import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  MessageSquare,
  PanelLeftClose,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

function formatRelativeTime(isoString) {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function Sidebar({
  isOpen,
  conversations,
  activeConversationId,
  isOnline,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  onCloseSidebar,
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [draftTitle, setDraftTitle] = useState("");

  const filteredConversations = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return conversations;
    return conversations.filter(
      (c) =>
        (c.title || "").toLowerCase().includes(query) ||
        (c.preview || "").toLowerCase().includes(query)
    );
  }, [conversations, searchQuery]);

  const startEditing = (event, conv) => {
    event.stopPropagation();
    setEditingId(conv.id);
    setDraftTitle(conv.title || "New Chat");
  };

  const commitRename = async (event, convId) => {
    event?.stopPropagation();
    const trimmed = draftTitle.trim();
    if (trimmed) {
      await onRenameConversation(convId, trimmed);
    }
    setEditingId(null);
  };

  const cancelEditing = (event) => {
    event?.stopPropagation();
    setEditingId(null);
  };

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            className="sidebar-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onCloseSidebar}
          />
        )}
      </AnimatePresence>

      <aside
        className={`sidebar ${isOpen ? "open" : "collapsed"}`}
        aria-label="Conversation History"
      >
        <div className="sidebar-inner">
          <div className="sidebar-header">
            <div className="sidebar-brand">
              <div className="brand-mark">
                <Sparkles size={16} />
              </div>
              <div className="brand-text">
                <h1>DHARON AI</h1>
                <span>Personal Intelligence</span>
              </div>
            </div>

            <button
              type="button"
              className="icon-btn"
              onClick={onCloseSidebar}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose size={18} />
            </button>
          </div>

          <button
            type="button"
            className="new-chat-btn"
            onClick={onNewChat}
          >
            <Plus size={17} />
            <span>New Chat</span>
          </button>

          {conversations.length > 3 && (
            <div className="sidebar-search">
              <Search size={14} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search chats..."
                aria-label="Search conversations"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="search-clear-btn"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          )}

          <div className="sidebar-section-label">Recent Conversations</div>

          <div className="conversation-list">
            {filteredConversations.length === 0 ? (
              <div className="conversation-empty">
                {searchQuery
                  ? "No matching conversations."
                  : "Start a new conversation with DHARON."}
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const isActive = conv.id === activeConversationId;
                const isEditing = editingId === conv.id;

                return (
                  <div
                    key={conv.id}
                    className={`conversation-item ${isActive ? "active" : ""}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (!isEditing) onSelectConversation(conv.id);
                    }}
                    onKeyDown={(e) => {
                      if (!isEditing && (e.key === "Enter" || e.key === " ")) {
                        e.preventDefault();
                        onSelectConversation(conv.id);
                      }
                    }}
                  >
                    <MessageSquare size={15} className="conv-icon" />

                    {isEditing ? (
                      <div
                        className="conv-edit-row"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          value={draftTitle}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") commitRename(e, conv.id);
                            if (e.key === "Escape") cancelEditing(e);
                          }}
                          autoFocus
                        />
                        <button
                          type="button"
                          className="conv-action-btn"
                          onClick={(e) => commitRename(e, conv.id)}
                          aria-label="Save title"
                        >
                          <Check size={13} />
                        </button>
                        <button
                          type="button"
                          className="conv-action-btn"
                          onClick={cancelEditing}
                          aria-label="Cancel rename"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="conv-meta">
                          <span className="conv-title">{conv.title || "New Chat"}</span>
                          <span className="conv-sub">
                            {formatRelativeTime(conv.updated_at)}
                            {conv.message_count > 0 ? ` • ${conv.message_count} msgs` : ""}
                          </span>
                        </div>

                        <div className="conv-actions">
                          <button
                            type="button"
                            className="conv-action-btn"
                            onClick={(e) => startEditing(e, conv)}
                            title="Rename conversation"
                            aria-label="Rename conversation"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            className="conv-action-btn danger"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteConversation(conv.id);
                            }}
                            title="Delete conversation"
                            aria-label="Delete conversation"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="sidebar-footer">
            <div className={`sidebar-status ${isOnline ? "online" : "offline"}`}>
              <span className="status-dot" />
              <span>{isOnline ? "DHARON Backend Online" : "Offline Mode"}</span>
            </div>
            <span className="sidebar-lang-note">English &amp; தமிழ் Ready</span>
          </div>
        </div>
      </aside>
    </>
  );
}
