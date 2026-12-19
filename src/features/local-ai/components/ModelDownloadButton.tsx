import type { LocalModelStatus } from "../types/model";
import { formatBytes } from "../utils/manifest";

interface ModelDownloadButtonProps {
  status: LocalModelStatus;
  sizeBytes: number;
  isSelected?: boolean;
  onDownload: () => void;
  onLoad: () => void;
  onUse: () => void;
  onUnload?: () => void;
  onCancel?: () => void;
  compact?: boolean;
}

export function ModelDownloadButton({
  status,
  sizeBytes,
  isSelected,
  onDownload,
  onLoad,
  onUse,
  onUnload,
  onCancel,
  compact = false,
}: ModelDownloadButtonProps) {
  const baseCls = compact
    ? "rounded-input px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider transition-colors"
    : "rounded-input px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider transition-colors";

  if (status === "unsupported") {
    return (
      <span className={`${baseCls} border border-border bg-elevated text-textMuted cursor-not-allowed`}>
        Unsupported
      </span>
    );
  }

  if (status === "downloading") {
    return (
      <button
        type="button"
        onClick={onCancel}
        className={`${baseCls} border border-rose-500/30 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20`}
      >
        Cancel
      </button>
    );
  }

  if (status === "loading") {
    return (
      <span className={`${baseCls} border border-primary/30 bg-primary/10 text-primary`}>
        Loading…
      </span>
    );
  }

  if (status === "ready") {
    return (
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onUse}
          className={`${baseCls} ${
            isSelected
              ? "bg-primary text-background"
              : "bg-primary/15 text-primary border border-primary/30 hover:bg-primary hover:text-background"
          }`}
        >
          {isSelected ? "Active" : "Use"}
        </button>
        {onUnload && (
          <button
            type="button"
            onClick={onUnload}
            className={`${baseCls} border border-border bg-elevated text-textSecondary hover:text-textPrimary`}
          >
            Unload
          </button>
        )}
      </div>
    );
  }

  if (status === "downloaded") {
    return (
      <button
        type="button"
        onClick={onLoad}
        className={`${baseCls} bg-primary text-background hover:bg-primaryHover`}
      >
        Load
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onDownload}
      className={`${baseCls} bg-primary text-background hover:bg-primaryHover`}
    >
      {status === "error" ? "Retry" : `Download (${formatBytes(sizeBytes)})`}
    </button>
  );
}
