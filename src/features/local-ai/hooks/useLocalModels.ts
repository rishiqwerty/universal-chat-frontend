import { useCallback, useEffect, useRef, useState } from "react";
import { getLocalRuntime } from "../runtime";
import type { InstalledModelRecord, LocalModelManifest, LocalModelStatus } from "../types/model";
import type { DeviceCapabilities, DeviceCompatibility } from "../types/runtime";
import { evaluateCompatibility } from "../utils/compatibility";

export interface LocalModelEntry {
  manifest: LocalModelManifest;
  status: LocalModelStatus;
  compatibility: DeviceCompatibility;
  progress: number; // 0..1
  progressText: string;
  loadedBytes: number;
  error: string | null;
  installed: InstalledModelRecord | null;
}

export function useLocalModels() {
  const runtimeRef = useRef(getLocalRuntime());
  const abortControllersRef = useRef<Record<string, AbortController>>({});

  const [capabilities, setCapabilities] = useState<DeviceCapabilities | null>(null);
  const [models, setModels] = useState<LocalModelEntry[]>([]);
  const [loadedModelId, setLoadedModelId] = useState<string | null>(
    () => runtimeRef.current.getLoadedModelId()
  );
  const [totalStoredBytes, setTotalStoredBytes] = useState<number>(0);
  const [isInitializing, setIsInitializing] = useState<boolean>(true);

  const refresh = useCallback(async () => {
    const runtime = runtimeRef.current;
    const caps = await runtime.getCapabilities();
    setCapabilities(caps);

    const manifests = runtime.registry.listModels();
    const installedList = await runtime.storage.listInstalled();
    const installedMap = new Map(installedList.map((item) => [item.modelId, item]));
    const currentLoaded = runtime.getLoadedModelId();
    setLoadedModelId(currentLoaded);
    setTotalStoredBytes(
      installedList.reduce((sum, item) => sum + (item.totalSizeBytes || 0), 0)
    );

    const entries: LocalModelEntry[] = await Promise.all(
      manifests.map(async (manifest) => {
        const compat = evaluateCompatibility(caps, manifest);
        const present = await runtime.isModelDownloaded(manifest.id);
        const installed = present ? installedMap.get(manifest.id) ?? null : null;

        let status: LocalModelStatus = "not_downloaded";
        if (!compat.supported && !present) {
          status = "unsupported";
        } else if (currentLoaded === manifest.id) {
          status = "ready";
        } else if (present) {
          status = "downloaded";
        }

        return {
          manifest,
          status,
          compatibility: compat,
          progress: present ? 1 : 0,
          progressText: currentLoaded === manifest.id ? "Ready" : present ? "Downloaded" : "",
          loadedBytes: present ? manifest.downloadSizeBytes : 0,
          error: null,
          installed,
        };
      })
    );

    // Sort compatible models to the top:
    // 1. Ready  2. Downloaded  3. Compatible (recommended, then smallest)  4. Unsupported
    const statusRank: Record<LocalModelStatus, number> = {
      ready: 0,
      loading: 1,
      downloading: 2,
      downloaded: 3,
      not_downloaded: 4,
      error: 5,
      unsupported: 6,
    };
    entries.sort((a, b) => {
      if (a.compatibility.supported !== b.compatibility.supported) {
        return a.compatibility.supported ? -1 : 1;
      }
      const rankDiff = statusRank[a.status] - statusRank[b.status];
      if (rankDiff !== 0) return rankDiff;
      if (Boolean(a.manifest.recommended) !== Boolean(b.manifest.recommended)) {
        return a.manifest.recommended ? -1 : 1;
      }
      return a.manifest.downloadSizeBytes - b.manifest.downloadSizeBytes;
    });

    setModels(entries);
    setIsInitializing(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const updateModelEntry = useCallback(
    (modelId: string, updater: (prev: LocalModelEntry) => LocalModelEntry) => {
      setModels((prev) =>
        prev.map((item) => (item.manifest.id === modelId ? updater(item) : item))
      );
    },
    []
  );

  const downloadModel = useCallback(
    async (modelId: string) => {
      const runtime = runtimeRef.current;
      const controller = new AbortController();
      abortControllersRef.current[modelId] = controller;

      updateModelEntry(modelId, (entry) => ({
        ...entry,
        status: "downloading",
        progress: 0,
        progressText: "Preparing download…",
        loadedBytes: 0,
        error: null,
      }));

      try {
        await runtime.downloadModel(
          modelId,
          (progress, detail) => {
            updateModelEntry(modelId, (entry) => ({
              ...entry,
              status: "downloading",
              progress,
              loadedBytes: detail?.loadedBytes ?? Math.round(entry.manifest.downloadSizeBytes * progress),
              progressText: detail?.currentFile || `Downloading… ${Math.round(progress * 100)}%`,
            }));
          },
          controller.signal
        );
        await refresh();
      } catch (err) {
        const isAbort = err instanceof Error && err.name === "AbortError";
        updateModelEntry(modelId, (entry) => ({
          ...entry,
          status: isAbort ? "not_downloaded" : "error",
          progress: 0,
          progressText: "",
          error: isAbort
            ? null
            : err instanceof Error
              ? err.message
              : "Failed to download model.",
        }));
      } finally {
        delete abortControllersRef.current[modelId];
      }
    },
    [refresh, updateModelEntry]
  );

  const cancelDownload = useCallback((modelId: string) => {
    abortControllersRef.current[modelId]?.abort();
    delete abortControllersRef.current[modelId];
  }, []);

  const loadModel = useCallback(
    async (modelId: string) => {
      const runtime = runtimeRef.current;
      updateModelEntry(modelId, (entry) => ({
        ...entry,
        status: "loading",
        progress: 0,
        progressText: "Initializing runtime…",
        error: null,
      }));

      try {
        await runtime.loadModel(modelId, (p) => {
          updateModelEntry(modelId, (entry) => ({
            ...entry,
            status: "loading",
            progress: p.progress,
            progressText: p.text,
          }));
        });
        await refresh();
      } catch (err) {
        updateModelEntry(modelId, (entry) => ({
          ...entry,
          status: "error",
          progressText: "",
          error: err instanceof Error ? err.message : "Failed to load model into runtime.",
        }));
      }
    },
    [refresh, updateModelEntry]
  );

  const unloadModel = useCallback(async () => {
    const runtime = runtimeRef.current;
    await runtime.unloadModel();
    await refresh();
  }, [refresh]);

  const deleteModel = useCallback(
    async (modelId: string) => {
      const runtime = runtimeRef.current;
      await runtime.deleteModel(modelId);
      await refresh();
    },
    [refresh]
  );

  return {
    runtime: runtimeRef.current,
    capabilities,
    models,
    loadedModelId,
    totalStoredBytes,
    isInitializing,
    refresh,
    downloadModel,
    cancelDownload,
    loadModel,
    unloadModel,
    deleteModel,
  };
}
