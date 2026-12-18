import { motion } from "framer-motion";
import { Sparkles } from "lucide-react";

export default function LoadingIndicator({ label = "DHARON is thinking..." }) {
  return (
    <motion.div
      className="message bot-message loading-message"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.2 }}
    >
      <div className="message-avatar" aria-hidden="true">
        <Sparkles size={14} />
      </div>
      <div className="message-body">
        <div className="message-content loading-bubble">
          <span className="loading-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <span className="loading-label">{label}</span>
        </div>
      </div>
    </motion.div>
  );
}
