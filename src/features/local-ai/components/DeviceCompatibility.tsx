import type { DeviceCapabilities, DeviceCompatibility as CompatibilityResult } from "../types/runtime";
import { formatBytes } from "../utils/manifest";

interface DeviceCompatibilityProps {
  capabilities: DeviceCapabilities | null;
  compatibility?: CompatibilityResult;
  compact?: boolean;
}

export function DeviceCompatibility({
  capabilities,
  compatibility,
  compact = false,
}: DeviceCompatibilityProps) {
  if (!capabilities) {
    return (
      <div className="rounded-card border border-border bg-surface p-3 text-xs text-textMuted">
        Inspecting device capabilities…
      </div>
    );
  }

  const supported = compatibility ? compatibility.supported : capabilities.hasWebGPU;

  if (compact) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-[10px]">
        <span
          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold border ${
            capabilities.hasWebGPU
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
              : "border-rose-500/30 bg-rose-500/10 text-rose-400"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              capabilities.hasWebGPU ? "bg-emerald-400" : "bg-rose-400"
            }`}
          />
          {capabilities.hasWebGPU ? "WebGPU Ready" : "No WebGPU"}
        </span>
        {capabilities.hasWebGPU && (
          <span className="rounded border border-border bg-elevated px-1.5 py-0.5 text-textSecondary">
            {capabilities.hasShaderF16 ? "shader-f16" : "FP32 only"}
          </span>
        )}
        {capabilities.storageAvailableBytes !== null && (
          <span className="rounded border border-border bg-elevated px-1.5 py-0.5 text-textSecondary">
            {formatBytes(capabilities.storageAvailableBytes)} free
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-card border border-border bg-surface p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-textPrimary">
            Device Compatibility
          </h4>
          <p className="text-[11px] text-textMuted mt-0.5">
            Approximate browser capabilities for on-device inference.
          </p>
        </div>
        <span
          className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border ${
            supported
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
              : "border-amber-500/30 bg-amber-500/10 text-amber-400"
          }`}
        >
          {supported ? "Compatible" : "Cloud Recommended"}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
        <div className="rounded-input border border-border bg-elevated p-2.5">
          <div className="text-textMuted text-[10px] uppercase">WebGPU</div>
          <div className={`font-semibold mt-0.5 ${capabilities.hasWebGPU ? "text-emerald-400" : "text-rose-400"}`}>
            {capabilities.hasWebGPU ? "Available" : "Unavailable"}
          </div>
        </div>
        <div className="rounded-input border border-border bg-elevated p-2.5">
          <div className="text-textMuted text-[10px] uppercase">FP16 Shader</div>
          <div className="font-semibold text-textPrimary mt-0.5">
            {capabilities.hasShaderF16 ? "Supported" : "No"}
          </div>
        </div>
        <div className="rounded-input border border-border bg-elevated p-2.5">
          <div className="text-textMuted text-[10px] uppercase">Approx. RAM</div>
          <div className="font-semibold text-textPrimary mt-0.5">
            {capabilities.approximateMemoryGB !== null
              ? `~${capabilities.approximateMemoryGB} GB`
              : "Hidden"}
          </div>
        </div>
        <div className="rounded-input border border-border bg-elevated p-2.5">
          <div className="text-textMuted text-[10px] uppercase">Storage Free</div>
          <div className="font-semibold text-textPrimary mt-0.5">
            {capabilities.storageAvailableBytes !== null
              ? formatBytes(capabilities.storageAvailableBytes)
              : "Unknown"}
          </div>
        </div>
      </div>

      {compatibility?.reasons && compatibility.reasons.length > 0 && (
        <div className="rounded-input border border-rose-500/30 bg-rose-500/10 p-2.5 space-y-1">
          {compatibility.reasons.map((reason, idx) => (
            <p key={idx} className="text-[11px] text-rose-300 leading-relaxed">
              {reason}
            </p>
          ))}
        </div>
      )}

      {compatibility?.warnings && compatibility.warnings.length > 0 && (
        <div className="rounded-input border border-amber-500/30 bg-amber-500/10 p-2.5 space-y-1">
          {compatibility.warnings.map((warning, idx) => (
            <p key={idx} className="text-[11px] text-amber-300 leading-relaxed">
              {warning}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
