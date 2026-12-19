import { formatBytes } from "../utils/manifest";

interface ModelDownloadProgressProps {
  progress: number; // 0..1
  loadedBytes: number;
  totalBytes: number;
  text?: string;
  onCancel?: () => void;
}

export function ModelDownloadProgress({
  progress,
  loadedBytes,
  totalBytes,
  text,
  onCancel,
}: ModelDownloadProgressProps) {
  const pct = Math.round(Math.max(0, Math.min(1, progress)) * 100);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[10px]">
        <span className="truncate text-textSecondary font-medium">
          {text || `Downloading… ${pct}%`}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <span className="font-mono text-textMuted">
            {formatBytes(loadedBytes)} / {formatBytes(totalBytes)} ({pct}%)
          </span>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="text-rose-400 hover:text-rose-300 font-semibold transition-colors"
            >
              Cancel
            </button>
          )}
        </div>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-elevated border border-border">
        <div
          className="h-full bg-primary transition-all duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
