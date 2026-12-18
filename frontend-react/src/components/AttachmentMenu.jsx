import { AnimatePresence, motion } from "framer-motion";
import { Camera, FileText, Image as ImageIcon, Sparkles } from "lucide-react";

export default function AttachmentMenu({
  isOpen,
  onUploadFile,
  onUploadImage,
  onOpenCamera,
  onGenerateImage,
}) {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          id="attachment-menu"
          role="menu"
          initial={{ opacity: 0, y: 8, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.96 }}
          transition={{ duration: 0.16, ease: "easeOut" }}
        >
          <button
            id="upload-file-option"
            type="button"
            role="menuitem"
            onClick={onUploadFile}
          >
            <FileText size={16} />
            <div className="menu-item-text">
              <span>Upload File</span>
              <small>PDF, DOCX, TXT, CSV</small>
            </div>
          </button>

          <button
            id="upload-image-option"
            type="button"
            role="menuitem"
            onClick={onUploadImage}
          >
            <ImageIcon size={16} />
            <div className="menu-item-text">
              <span>Upload Image</span>
              <small>Analyze photos with vision</small>
            </div>
          </button>

          <button
            id="camera-option"
            type="button"
            role="menuitem"
            onClick={onOpenCamera}
          >
            <Camera size={16} />
            <div className="menu-item-text">
              <span>Camera</span>
              <small>Capture &amp; analyze live</small>
            </div>
          </button>

          <button
            id="create-image-option"
            type="button"
            role="menuitem"
            onClick={onGenerateImage}
          >
            <Sparkles size={16} />
            <div className="menu-item-text">
              <span>Generate Image</span>
              <small>Create AI artwork</small>
            </div>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
