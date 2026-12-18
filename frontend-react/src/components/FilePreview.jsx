import { FileText, X } from "lucide-react";

function formatFileSize(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function FilePreview({ files = [], onRemove }) {
  return (
    <div id="selected-files" className={files.length > 0 ? "has-files" : ""}>
      {files.map((file, index) => (
        <div
          key={`${file.name}-${file.size}-${file.lastModified}`}
          className="selected-file-item file-chip"
        >
          <FileText size={14} className="file-chip-icon" />
          <span className="file-chip-name">
            {file.name} <small>({formatFileSize(file.size)})</small>
          </span>
          <button
            type="button"
            className="file-chip-remove"
            onClick={() => onRemove(index)}
            title={`Remove ${file.name}`}
            aria-label={`Remove ${file.name}`}
          >
            <X size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
