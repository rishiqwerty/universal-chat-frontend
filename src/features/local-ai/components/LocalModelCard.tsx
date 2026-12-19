import type { LocalModelEntry } from "../hooks/useLocalModels";
import { formatBytes } from "../utils/manifest";
import { ModelDownloadButton } from "./ModelDownloadButton";
import { ModelDownloadProgress } from "./ModelDownloadProgress";

interface LocalModelCardProps {
  entry: LocalModelEntry;
  isSelected?: boolean;
  compact?: boolean;
  onDownload: (modelId: string) => void;
  onCancel: (modelId: string) => void;
  onLoad: (modelId: string) => void;
  onUnload: () => void;
  onDelete: (modelId: string) => void;
  onSelect: (modelId: string) => void;
}

const STATUS_STYLES: Record<LocalModelEntry["status"], { label: string; cls: string }> = {
  not_downloaded: { label: "Not downloaded", cls: "text-textMuted border-border bg-elevated" },
  downloading: { label: "Downloading", cls: "text-primary border-primary/30 bg-primary/10" },
  downloaded: { label: "Downloaded", cls: "text-emerald-400 border-emerald-500/30 bg-emerald-500/10" },
  loading: { label: "Loading", cls: "text-primary border-primary/30 bg-primary/10" },
  ready: { label: "Ready", cls: "text-emerald-400 border-emerald-500/30 bg-emerald-500/10" },
  unsupported: { label: "Unsupported", cls: "text-rose-400 border-rose-500/30 bg-rose-500/10" },
  error: { label: "Error", cls: "text-rose-400 border-rose-500/30 bg-rose-500/10" },
};

export function LocalModelCard({
  entry,
  isSelected = false,
  compact = false,
  onDownload,
  onCancel,
  onLoad,
  onUnload,
  onDelete,
  onSelect,
}: LocalModelCardProps) {
  const { manifest, status, compatibility, progress, progressText, loadedBytes, error } = entry;
  const badge = STATUS_STYLES[status];

  return (
    <div
      className={`rounded-card border p-3 transition-colors space-y-2.5 ${
        isSelected
          ? "border-primary/50 bg-elevated"
          : "border-border bg-surface hover:border-border/80"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h4 className="text-xs font-bold text-textPrimary truncate">{manifest.name}</h4>
            {manifest.recommended && (
              <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-primary border border-primary/30">
                Recommended
              </span>
            )}
          </div>
          {!compact && (
            <p className="text-[11px] text-textSecondary mt-1 leading-relaxed">
              {manifest.description}
            </p>
          )}
        </div>
        <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase ${badge.cls}`}>
          {badge.label}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-textMuted">
        <span
          className="rounded border border-primary/40 bg-primary/15 px-1.5 py-0.5 font-mono font-bold text-primary"
          title="Total model download size"
        >
          {formatBytes(manifest.downloadSizeBytes)} download
        </span>
        {manifest.requirements.estimatedVramMB && (
          <span
            className="rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 font-mono font-semibold text-amber-300"
            title="Estimated GPU/WebGPU VRAM required to load this model"
          >
            ~{manifest.requirements.estimatedVramMB >= 1024
              ? `${(manifest.requirements.estimatedVramMB / 1024).toFixed(1)} GB`
              : `${manifest.requirements.estimatedVramMB} MB`} VRAM
          </span>
        )}
        {manifest.requirements.minimumMemoryMB && (
          <span
            className="rounded border border-border bg-elevated px-1.5 py-0.5 font-mono font-semibold text-textSecondary"
            title="Recommended minimum system memory"
          >
            Min {manifest.requirements.minimumMemoryMB >= 1024
              ? `${(manifest.requirements.minimumMemoryMB / 1024).toFixed(1)} GB`
              : `${manifest.requirements.minimumMemoryMB} MB`} RAM
          </span>
        )}
        {manifest.quantization && (
          <span className="rounded border border-border bg-elevated px-1.5 py-0.5 uppercase">
            {manifest.quantization}
          </span>
        )}
        <span className="rounded border border-border bg-elevated px-1.5 py-0.5 uppercase">
          {manifest.engine}
        </span>
        {!compact && (
          <span className="rounded border border-border bg-elevated px-1.5 py-0.5">
            {manifest.license}
          </span>
        )}
        {!compact &&
          manifest.capabilities.map((cap) => (
            <span key={cap} className="rounded border border-border bg-elevated px-1.5 py-0.5 capitalize">
              {cap}
            </span>
          ))}
      </div>

      {(status === "downloading" || status === "loading") && (
        <ModelDownloadProgress
          progress={progress}
          loadedBytes={loadedBytes}
          totalBytes={manifest.downloadSizeBytes}
          text={progressText}
          onCancel={status === "downloading" ? () => onCancel(manifest.id) : undefined}
        />
      )}

      {status === "unsupported" && compatibility.reasons.length > 0 && (
        <p className="text-[10px] text-rose-400 leading-relaxed">
          {compatibility.reasons[0]}
        </p>
      )}

      {error && (
        <p className="text-[10px] text-rose-400 leading-relaxed">
          {error}
        </p>
      )}

      <div className="flex items-center justify-between gap-2 pt-1">
        <ModelDownloadButton
          status={status}
          sizeBytes={manifest.downloadSizeBytes}
          isSelected={isSelected}
          compact={compact}
          onDownload={() => onDownload(manifest.id)}
          onLoad={() => onLoad(manifest.id)}
          onUse={() => onSelect(manifest.id)}
          onUnload={status === "ready" ? onUnload : undefined}
          onCancel={() => onCancel(manifest.id)}
        />

        {(status === "downloaded" || status === "ready") && (
          <button
            type="button"
            onClick={() => onDelete(manifest.id)}
            className="text-[10px] font-semibold text-textMuted hover:text-rose-400 transition-colors"
          >
            Delete
          </button>
        )}
      </div>
    </div>
  );
}
