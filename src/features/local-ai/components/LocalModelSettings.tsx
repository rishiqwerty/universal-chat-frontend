import { useLocalModels } from "../hooks/useLocalModels";
import { formatBytes } from "../utils/manifest";
import { DeviceCompatibility } from "./DeviceCompatibility";
import { LocalModelCard } from "./LocalModelCard";

export function LocalModelSettings() {
  const {
    capabilities,
    models,
    loadedModelId,
    totalStoredBytes,
    isInitializing,
    downloadModel,
    cancelDownload,
    loadModel,
    unloadModel,
    deleteModel,
    refresh,
  } = useLocalModels();

  const defaultCompat = models[0]?.compatibility;

  return (
    <div className="space-y-5">
      <div className="rounded-card border border-border bg-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-textPrimary">On-Device AI Runtime</h3>
          <p className="text-xs text-textMuted mt-0.5 leading-relaxed">
            Download small models to run privately inside your browser. Local prompts never leave your device unless you switch to a cloud model.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-wider text-textMuted">Stored</div>
            <div className="text-xs font-mono font-bold text-textPrimary">
              {formatBytes(totalStoredBytes)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => refresh()}
            className="rounded-input border border-border bg-elevated px-3 py-1.5 text-[11px] font-semibold text-textSecondary hover:text-textPrimary transition-colors"
          >
            Refresh
          </button>
        </div>
      </div>

      <DeviceCompatibility capabilities={capabilities} compatibility={defaultCompat} />

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-textSecondary">
            Available Local Models
          </h4>
          {loadedModelId && (
            <button
              type="button"
              onClick={() => unloadModel()}
              className="text-[11px] font-semibold text-textMuted hover:text-primary transition-colors"
            >
              Unload Active Model
            </button>
          )}
        </div>

        {isInitializing ? (
          <div className="rounded-card border border-border bg-surface p-4 text-xs text-textMuted">
            Checking local storage and model manifests…
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {models.map((entry) => (
              <LocalModelCard
                key={entry.manifest.id}
                entry={entry}
                isSelected={loadedModelId === entry.manifest.id}
                onDownload={downloadModel}
                onCancel={cancelDownload}
                onLoad={loadModel}
                onUnload={unloadModel}
                onDelete={deleteModel}
                onSelect={loadModel}
              />
            ))}
          </div>
        )}
      </div>

      <p className="text-[11px] text-textMuted leading-relaxed">
        Note: Browser storage is not guaranteed permanently and may be evicted under low disk space. Conversation sync and telemetry settings apply separately if enabled for your account.
      </p>
    </div>
  );
}
