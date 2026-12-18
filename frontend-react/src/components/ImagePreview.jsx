import { X } from "lucide-react";

export default function ImagePreview({ previewUrl, fileName, onRemove }) {
  return (
    <div id="image-preview-area" hidden={!previewUrl}>
      <div className="image-preview-wrapper">
        <img
          id="image-preview"
          src={previewUrl || ""}
          alt={fileName || "Selected image"}
        />
        <button
          id="remove-image"
          type="button"
          onClick={onRemove}
          title="Remove selected image"
          aria-label="Remove selected image"
        >
          <X size={14} />
        </button>
      </div>
      {previewUrl && (
        <div className="image-preview-meta">
          <span className="image-preview-name">{fileName || "Attached image"}</span>
          <span className="image-preview-hint">Ask a question below or send to analyze</span>
        </div>
      )}
    </div>
  );
}
