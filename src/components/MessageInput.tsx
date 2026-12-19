import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { type ProviderModels, type OpenRouterModel, searchOpenRouterModels } from "../api/api";
import PremiumModelModal from "./PremiumModelModal";
import { isPremiumModel, mergeProviderModels, normalizeProviderName, getModelPolicy } from "../utils/modelUtils";
import { useLocalModels } from "../features/local-ai/hooks/useLocalModels";
import { LocalModelCard } from "../features/local-ai/components/LocalModelCard";
import { DeviceCompatibility } from "../features/local-ai/components/DeviceCompatibility";
import { isLocalProvider, LOCAL_PROVIDER_ID } from "../features/local-ai/runtime/ChatExecutor";

type MessageInputProps = {
  inputRef?: React.RefObject<MessageInputHandle> | React.MutableRefObject<MessageInputHandle | null>;
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  onStop?: () => void;
  disabled?: boolean;
  isStreaming?: boolean;
  isLoadingModels?: boolean;
  availableModels: ProviderModels[];
  selectedProvider: string | null;
  selectedModel: string | null;
  onModelChange: (provider: string, model: string) => void;
  isTempMode?: boolean;
  isAuthenticated?: boolean;
  showDisclaimer?: boolean;
  localMetrics?: {
    tokensPerSec: number | null;
    tokenCount: number;
    jsHeapMB: number | null;
    estimatedVramMB: number | null;
  };
};

export interface MessageInputHandle {
  openPicker: () => void;
  focus: () => void;
  triggerGlow: () => void;
}

export default function MessageInput({
  inputRef: outerRef,
  value,
  onChange,
  onSend,
  onStop,
  disabled,
  isStreaming,
  isLoadingModels,
  availableModels,
  selectedProvider,
  selectedModel,
  onModelChange,
  isTempMode,
  isAuthenticated = true,
  showDisclaimer = false,
  localMetrics,
}: MessageInputProps) {
  const [showPicker, setShowPicker] = useState(false);
  const [premiumModalData, setPremiumModalData] = useState<{ provider: string; model: string } | null>(null);
  const [isGlowing, setIsGlowing] = useState(false);
  const [modelSearch, setModelSearch] = useState("");
  const [searchResults, setSearchResults] = useState<OpenRouterModel[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [isMultiline, setIsMultiline] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const modelSelectorRef = useRef<HTMLDivElement>(null);
  const lastModelWidthRef = useRef<number>(120);
  const singleLineWidthRef = useRef<number>(220);

  // Helper to measure text pixel width accurately matching textarea typography
  const measureTextWidth = (text: string): number => {
    if (typeof document === "undefined") return text.length * 8;
    const canvas = (measureTextWidth as any).canvas || ((measureTextWidth as any).canvas = document.createElement("canvas"));
    const ctx = canvas.getContext("2d");
    if (!ctx) return text.length * 8;
    if (textareaRef.current) {
      const computed = window.getComputedStyle(textareaRef.current);
      ctx.font = `${computed.fontSize || "14px"} ${computed.fontFamily || "system-ui, sans-serif"}`;
    } else {
      ctx.font = "14px system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
    }
    return ctx.measureText(text).width;
  };

  const isInputBlocked = disabled || isStreaming || (Boolean(isLoadingModels) && !isTempMode);

  // Auto-resize textarea height with smooth bidirectional expansion/reduction
  const updateHeightAndMultiline = useCallback((val: string) => {
    if (!textareaRef.current) {
      setIsMultiline(false);
      return;
    }

    if (!val || val.length === 0) {
      setIsMultiline(false);
      textareaRef.current.style.height = "26px";
      return;
    }

    const hasNewline = val.includes("\n");
    if (hasNewline) {
      setIsMultiline(true);
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(Math.max(textareaRef.current.scrollHeight, 44), 180)}px`;
      return;
    }

    // Capture model selector width when mounted
    if (modelSelectorRef.current && modelSelectorRef.current.offsetWidth > 0) {
      lastModelWidthRef.current = modelSelectorRef.current.offsetWidth;
    }

    // Calculate dynamic available single-line width using live DOM measurements
    if (containerRef.current) {
      const containerW = containerRef.current.clientWidth;
      const modelW =
        modelSelectorRef.current?.offsetWidth ||
        lastModelWidthRef.current ||
        (window.innerWidth < 640 ? 110 : 160);
      const sendW = 40;
      const paddingW = 24;
      singleLineWidthRef.current = Math.max(containerW - modelW - sendW - paddingW, 100);
    }

    const singleLineWidth = singleLineWidthRef.current;
    const textWidth = measureTextWidth(val);

    setIsMultiline((prev) => {
      let nextMultiline = prev;

      if (!prev) {
        // In single-line mode: expand if text exceeds single-line capacity, wraps, or has newline
        const scrollH = textareaRef.current ? textareaRef.current.scrollHeight : 0;
        if (hasNewline || scrollH > 28 || textWidth >= singleLineWidth - 6) {
          nextMultiline = true;
        }
      } else {
        // In multiline mode: collapse back to single line when text fits with small hysteresis buffer
        if (!hasNewline && textWidth < singleLineWidth - 18) {
          nextMultiline = false;
        }
      }

      // Update height accordingly
      if (textareaRef.current) {
        if (nextMultiline) {
          textareaRef.current.style.height = "auto";
          const sH = textareaRef.current.scrollHeight;
          textareaRef.current.style.height = `${Math.min(Math.max(sH, 44), 180)}px`;
        } else {
          textareaRef.current.style.height = "26px";
        }
      }

      return nextMultiline;
    });
  }, [isTempMode]);

  useEffect(() => {
    updateHeightAndMultiline(value);
  }, [value, selectedModel, isTempMode, updateHeightAndMultiline]);

  useEffect(() => {
    if (outerRef) {
      (outerRef as React.MutableRefObject<MessageInputHandle | null>).current = {
        openPicker: () => setShowPicker(true),
        focus: () => textareaRef.current?.focus(),
        triggerGlow: () => {
          setIsGlowing(true);
          setTimeout(() => setIsGlowing(false), 1200);
        }
      };
    }
  }, [outerRef]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Element;
      if (target && target.closest && target.closest('[data-model-selector="true"]')) {
        return;
      }
      if (pickerRef.current && !pickerRef.current.contains(target as Node)) {
        setShowPicker(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Favorite models stored in localStorage
  const [favoriteModels, setFavoriteModels] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem("favorite_chat_models");
      return stored ? JSON.parse(stored) : ["gpt-4o", "claude-3-5-sonnet", "gemini-2.0-flash", "deepseek-chat"];
    } catch {
      return ["gpt-4o", "claude-3-5-sonnet", "gemini-2.0-flash", "deepseek-chat"];
    }
  });

  const toggleFavoriteModel = useCallback((modelId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setFavoriteModels((prev) => {
      const exists = prev.includes(modelId);
      const next = exists ? prev.filter((id) => id !== modelId) : [...prev, modelId];
      try {
        localStorage.setItem("favorite_chat_models", JSON.stringify(next));
      } catch { }
      return next;
    });
  }, []);

  const [viewedProvider, setViewedProvider] = useState<string | null>(null);
  const localModelsState = useLocalModels();

  const normalizedModels = useMemo(() => {
    // In Temporary / Incognito mode, only expose Temp Cloud (existing /chat/temp) and On-Device Local models
    if (isTempMode) {
      return [
        {
          provider: "temp",
          display_name: "Cloud (Temp)",
          is_free: true,
          text_models: ["Cloud Auto"],
          status: "online" as const,
          reachable: true,
        },
        {
          provider: LOCAL_PROVIDER_ID,
          display_name: "On-Device",
          is_free: true,
          text_models: localModelsState.models.map((m) => m.manifest.id),
          status: "online" as const,
          reachable: true,
        },
      ];
    }

    const merged = mergeProviderModels(availableModels);
    const hasLocal = merged.some((p) => isLocalProvider(p.provider));
    if (!hasLocal) {
      merged.push({
        provider: LOCAL_PROVIDER_ID,
        display_name: "On-Device",
        is_free: true,
        text_models: localModelsState.models.map((m) => m.manifest.id),
        status: "online",
        reachable: true,
      });
    }
    return merged;
  }, [isTempMode, availableModels, localModelsState.models]);
  const activeProvider = useMemo(() => {
    const provToUse = viewedProvider || selectedProvider;
    if (!provToUse) return normalizedModels[0]?.provider || "";
    const norm = normalizeProviderName(provToUse);
    const found = normalizedModels.find((p) => p.provider === norm || p.provider === provToUse);
    return found ? found.provider : (normalizedModels[0]?.provider || provToUse);
  }, [viewedProvider, selectedProvider, normalizedModels]);

  const currentProviderData = useMemo(() => {
    return normalizedModels.find((p) => p.provider === activeProvider) || normalizedModels[0];
  }, [normalizedModels, activeProvider]);

  const isImageModel = currentProviderData?.image_models?.includes(selectedModel || "");
  const isOpenRouter = activeProvider === "openrouter";
  const isOpenRouterBYOK = isOpenRouter && !currentProviderData?.is_free;

  // Debounced search for OpenRouter models
  const handleModelSearch = useCallback((query: string) => {
    setModelSearch(query);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    if (!isOpenRouterBYOK || query.length < 2) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }
    setIsSearching(true);
    searchTimerRef.current = setTimeout(async () => {
      try {
        const results = await searchOpenRouterModels(query);
        setSearchResults(results);
      } catch (err) {
        console.error("Model search failed:", err);
        setSearchResults([]);
      } finally {
        setIsSearching(false);
      }
    }, 300);
  }, [isOpenRouterBYOK]);

  // Reset search and preview when picker closes or provider changes
  useEffect(() => {
    if (!showPicker) {
      setModelSearch("");
      setSearchResults([]);
      setViewedProvider(null);
    }
  }, [showPicker, selectedProvider]);

  const renderModelSelector = (compact?: boolean) => {
    if (!isTempMode && isLoadingModels && normalizedModels.length === 0) {
      return (
        <div className="flex items-center gap-1 rounded-xl px-2 py-1 text-[10px] sm:text-[11px] font-semibold text-textMuted bg-elevated/40 border border-border/30">
          <div className="h-2 w-2 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <span className="hidden sm:inline">Loading...</span>
        </div>
      );
    }
    const isCurrentModelPremium = isPremiumModel(activeProvider, selectedModel || "", currentProviderData);
    const activePolicy = getModelPolicy(activeProvider, selectedModel, currentProviderData);

    return (
      <button
        type="button"
        data-model-selector="true"
        onClick={() => setShowPicker((prev) => !prev)}
        disabled={isStreaming || normalizedModels.length === 0}
        className={`group flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold tracking-wide transition-all ${
          isImageModel 
            ? 'bg-primary/10 text-primary ring-1 ring-primary/30 hover:bg-primary/20' 
            : 'bg-elevated/60 text-textSecondary hover:bg-elevated hover:text-textPrimary border border-border/20'
        } disabled:opacity-30`}
        title={
          activePolicy.collectsData
            ? `Select model (${activePolicy.notice || 'Provider collects data'})`
            : `Select model (${activePolicy.notice || 'Zero data retention'})`
        }
      >
        {isImageModel ? (
          <svg className="h-3 w-3 animate-pulse text-primary shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <polyline points="21 15 16 10 5 21" />
          </svg>
        ) : (
          <div className="h-1.5 w-1.5 rounded-full bg-primary/70 group-hover:bg-primary transition-colors shrink-0" />
        )}
        <span className={`${compact ? "max-w-[70px] sm:max-w-[130px]" : "max-w-[120px] sm:max-w-[180px]"} truncate`}>
          {isTempMode && !isLocalProvider(selectedProvider)
            ? "Cloud Auto"
            : selectedModel || "Select Model"}
        </span>
        {isLocalProvider(selectedProvider) && (
          <span className="rounded bg-yellow-400/15 px-1 py-0.2 text-[8px] font-black uppercase tracking-wider text-yellow-400 border border-yellow-400/30 shrink-0">
            ON-DEVICE
          </span>
        )}
        {!isTempMode && !isLocalProvider(selectedProvider) && isCurrentModelPremium && (
          <span className="rounded bg-primary/20 px-1 py-0.2 text-[8px] font-black uppercase tracking-wider text-primary border border-primary/30 shrink-0">
            PRO
          </span>
        )}

        {/* Data Privacy Status Icon - only shown if collectsData is true */}
        {activePolicy.collectsData && (
          <span
            className="flex items-center text-amber-400 shrink-0 opacity-80 group-hover:opacity-100 transition-opacity"
            title={activePolicy.notice || "Data Collection Active"}
          >
            <svg className="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
            </svg>
          </span>
        )}

        <svg className={`h-2.5 w-2.5 shrink-0 text-textMuted transition-transform ${showPicker ? 'rotate-180' : ''}`} viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
        </svg>
      </button>
    );
  };

  const renderSendButton = () => {
    if (isStreaming) {
      return (
        <button
          type="button"
          onClick={onStop}
          className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/15 px-3 text-xs font-bold uppercase tracking-wider text-red-400 shadow-[0_0_10px_rgba(239,68,68,0.2)] transition-all hover:bg-red-500 hover:text-white"
          title="Stop generating AI response"
        >
          <span className="h-2 w-2 rounded-sm bg-current" />
          <span>Stop</span>
        </button>
      );
    }
    return (
      <button
        type="button"
        onClick={onSend}
        disabled={isInputBlocked || !value.trim()}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-background shadow-[0_0_12px_rgba(217,255,0,0.25)] transition-all hover:bg-primaryHover hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:scale-100"
        title="Send message (Enter)"
      >
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <line x1="5" y1="12" x2="19" y2="12" />
          <polyline points="12 5 19 12 12 19" />
        </svg>
      </button>
    );
  };

  return (
    <div className="w-full">
      <div className="mx-auto flex max-w-4xl flex-col gap-1.5 relative">
        <motion.div
          ref={containerRef}
          animate={isGlowing ? { 
            boxShadow: [
              "0 0 0 0px rgba(217, 255, 0, 0)",
              "0 0 0 4px rgba(217, 255, 0, 0.4)",
              "0 0 0 0px rgba(217, 255, 0, 0)"
            ] 
          } : {}}
          transition={{ duration: 0.6, repeat: 1 }}
          className={`relative rounded-2xl border border-border/60 bg-surface/95 shadow-sm backdrop-blur-md transition-all focus-within:border-primary/50 focus-within:ring-1 focus-within:ring-primary/40 focus-within:shadow-[0_0_20px_rgba(217,255,0,0.06)] ${
            isMultiline ? "flex flex-col gap-1.5 p-2 sm:p-2.5" : "flex items-center gap-1.5 p-1.5 sm:gap-2 sm:p-2"
          }`}
        >
          {/* When single-line: Model selector on the left */}
          {!isMultiline && (
            <div ref={modelSelectorRef} className="shrink-0 flex items-center">
              {renderModelSelector(true)}
            </div>
          )}

          {/* SINGLE PERSISTENT TEXTAREA: Never unmounts, preserving focus & cursor */}
          <div className={isMultiline ? "w-full px-1 pt-1" : "flex-1 min-w-0 flex items-center"}>
            <textarea
              ref={textareaRef}
              rows={1}
              value={value}
              onChange={(e) => {
                onChange(e.target.value);
                updateHeightAndMultiline(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  if (window.innerWidth >= 640) {
                    e.preventDefault();
                    if (!isInputBlocked && value.trim()) {
                      onSend();
                    }
                  }
                }
              }}
              placeholder={
                isLoadingModels && !isTempMode
                  ? "Loading models..."
                  : "Message Neural Architect..."
              }
              disabled={isInputBlocked}
              className={`max-h-[180px] min-h-[26px] w-full resize-none bg-transparent text-[14px] sm:text-sm text-textPrimary placeholder:text-textMuted focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed ${
                isMultiline
                  ? "overflow-y-auto custom-scrollbar leading-relaxed py-0.5"
                  : "overflow-hidden h-[26px] leading-snug px-1 py-0.5"
              }`}
            />
          </div>

          {/* When single-line: Send button on the right */}
          {!isMultiline && (
            <div className="shrink-0 flex items-center">
              {renderSendButton()}
            </div>
          )}

          {/* When multi-line: Bottom toolbar with Model on left and Send on right */}
          {isMultiline && (
            <div className="flex items-center justify-between gap-2 border-t border-border/20 pt-1.5">
              <div className="flex items-center">
                {renderModelSelector(false)}
              </div>

              <div className="flex items-center">
                {renderSendButton()}
              </div>
            </div>
          )}
        </motion.div>

        {/* Picker Popover */}
        <AnimatePresence>
          {showPicker && (
            <>
              {/* Mobile Backdrop */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowPicker(false)}
                className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm sm:hidden"
              />

              <motion.div
                ref={pickerRef}
                initial={{ opacity: 0, y: 12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.96 }}
                transition={{ duration: 0.2 }}
                className="fixed inset-x-2 bottom-14 sm:absolute sm:bottom-full sm:inset-x-auto sm:left-0 sm:right-auto sm:mb-2 z-50 w-auto sm:w-[440px] max-w-[calc(100vw-16px)] sm:max-w-lg max-h-[82vh] sm:max-h-[80vh] overflow-hidden rounded-2xl border border-border/50 bg-sidebar shadow-2xl ring-1 ring-black/40 sm:rounded-card flex flex-col"
              >
                {/* Mobile Header Bar */}
                <div className="flex items-center justify-between border-b border-border/20 px-3.5 py-2 sm:hidden bg-elevated/40 shrink-0">
                  <div className="flex items-center gap-2">
                    <div className="h-2 w-2 rounded-full bg-primary animate-pulse" />
                    <span className="text-xs font-bold uppercase tracking-wider text-textPrimary">Select AI Model</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPicker(false)}
                    className="rounded-lg p-1 text-textMuted hover:bg-elevated hover:text-textPrimary transition-colors"
                    aria-label="Close picker"
                  >
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                </div>

                <div className="flex h-[280px] sm:h-[360px] max-h-[50vh] sm:max-h-[55vh] min-h-[220px] flex-1 min-w-0">
                  {/* Providers Column (Responsive width) */}
                  <div className="w-[125px] xs:w-[135px] sm:w-[155px] shrink-0 border-r border-border/20 bg-elevated/20 p-1.5 overflow-y-auto custom-scrollbar">
                    <p className="mb-2 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest text-textMuted">Providers</p>
                    <div className="space-y-1">
                      {(() => {
                        const sortedProviders = [...normalizedModels].sort((a, b) => {
                          const aFree = a.is_free || a.is_byok_configured;
                          const bFree = b.is_free || b.is_byok_configured;
                          if (aFree && !bFree) return -1;
                          if (!aFree && bFree) return 1;
                          return 0;
                        });

                        return sortedProviders.map((p) => {
                          const isPrem = !p.is_free && !p.is_byok_configured;
                          const isLocal = p.provider.toLowerCase() === "local";
                          const isOnline = p.status !== "offline" && p.reachable !== false;
                          const isFast = p.speed_tier === "fast" || (!p.speed_tier && (p.latency_ms || 0) < 300);
                          const isModerate = p.speed_tier === "moderate" || (!p.speed_tier && (p.latency_ms || 0) >= 300 && (p.latency_ms || 0) < 800);
                          const isSelected = activeProvider === p.provider;

                          return (
                            <button
                              key={p.provider}
                              type="button"
                              onClick={() => {
                                setViewedProvider(p.provider);
                              }}
                              className={`flex items-center justify-between w-full rounded-lg px-2 py-2 sm:py-1.5 text-left text-xs sm:text-[11px] font-semibold transition-colors group ${
                                isSelected ? 'bg-primary text-background font-bold shadow-sm' : 'text-textSecondary hover:bg-elevated'
                              }`}
                            >
                              <div className="flex items-center gap-1 min-w-0 pr-1">
                                <span className="truncate">
                                  {isLocal
                                    ? "On-Device"
                                    : p.provider.charAt(0).toUpperCase() + p.provider.slice(1)}
                                </span>
                                {isLocal ? (
                                  <span className={`text-[7px] font-black uppercase px-1 py-0.2 rounded shrink-0 ${
                                    isSelected ? 'bg-background/20 text-background' : 'bg-yellow-400/10 text-yellow-400 border border-yellow-400/20'
                                  }`}>
                                    PRIVATE
                                  </span>
                                ) : isPrem ? (
                                  <span className={`text-[7px] font-black uppercase px-1 py-0.2 rounded shrink-0 ${
                                    isSelected ? 'bg-background/20 text-background' : 'bg-primary/10 text-primary border border-primary/20'
                                  }`}>
                                    PRO
                                  </span>
                                ) : null}
                              </div>
                              {/* Speed & Reachability Badge */}
                              <div className="flex items-center gap-1 shrink-0">
                                {p.latency_ms ? (
                                  <span
                                    className={`text-[8px] font-mono font-bold px-1 py-0.2 rounded border ${
                                      isFast
                                        ? isSelected
                                          ? 'text-background bg-black/20 border-black/30'
                                          : 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
                                        : isModerate
                                        ? isSelected
                                          ? 'text-background bg-black/20 border-black/30'
                                          : 'text-amber-400 border-amber-500/30 bg-amber-500/10'
                                        : isSelected
                                        ? 'text-background bg-black/20 border-black/30'
                                        : 'text-rose-400 border-rose-500/30 bg-rose-500/10'
                                    }`}
                                    title={`Latency: ${p.latency_ms}ms • Est: ~${p.est_tps || 60} tokens/sec`}
                                  >
                                    {p.latency_ms}ms
                                  </span>
                                ) : null}
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    isOnline
                                      ? isFast
                                        ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]'
                                        : 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.8)]'
                                      : 'bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.8)]'
                                  }`}
                                />
                              </div>
                            </button>
                          );
                        });
                      })()}
                    </div>
                  </div>

                  {/* Models Column */}
                  <div className="flex-1 flex flex-col overflow-hidden">
                    {/* Universal Search Bar */}
                    <div className="shrink-0 border-b border-border/20 p-2">
                      <div className="relative">
                        <svg className="absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-textMuted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <circle cx="11" cy="11" r="8" />
                          <path d="m21 21-4.35-4.35" />
                        </svg>
                        <input
                          type="text"
                          value={modelSearch}
                          onChange={(e) => handleModelSearch(e.target.value)}
                          placeholder={isOpenRouterBYOK ? "Search 200+ models..." : `Filter ${activeProvider ? activeProvider.charAt(0).toUpperCase() + activeProvider.slice(1) : ''} models...`}
                          className="h-8 w-full rounded-lg border border-border/30 bg-elevated/50 pl-8 pr-7 text-xs sm:text-[11px] text-textPrimary placeholder:text-textMuted focus:border-primary/40 focus:outline-none focus:ring-1 focus:ring-primary/30"
                        />
                        {modelSearch && !isSearching && (
                          <button
                            type="button"
                            onClick={() => {
                              setModelSearch("");
                              setSearchResults([]);
                            }}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-textMuted hover:text-textPrimary"
                          >
                            <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                            </svg>
                          </button>
                        )}
                        {isSearching && (
                          <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                            <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex-1 overflow-y-auto custom-scrollbar p-2">
                      {currentProviderData?.provider.toLowerCase() === "local" ? (
                        <div className="space-y-2.5 p-1">
                          <div className="flex items-center justify-between px-1">
                            <span className="text-[9px] font-bold uppercase tracking-widest text-yellow-400">
                              On-Device Models (Private)
                            </span>
                          </div>
                          <div className="rounded-input border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[10.5px] leading-relaxed text-amber-200">
                            <span className="font-bold text-amber-300">Lightweight models:</span> These run locally on your device, so answers won&apos;t be as accurate or capable as larger cloud models.
                          </div>
                          <DeviceCompatibility
                            capabilities={localModelsState.capabilities}
                            compatibility={localModelsState.models[0]?.compatibility}
                            compact
                          />
                          <div className="space-y-2">
                            {localModelsState.models.map((entry) => (
                              <LocalModelCard
                                key={entry.manifest.id}
                                entry={entry}
                                compact
                                isSelected={
                                  isLocalProvider(selectedProvider) &&
                                  selectedModel === entry.manifest.id
                                }
                                onDownload={localModelsState.downloadModel}
                                onCancel={localModelsState.cancelDownload}
                                onLoad={async (id) => {
                                  await localModelsState.loadModel(id);
                                  onModelChange(LOCAL_PROVIDER_ID, id);
                                  setShowPicker(false);
                                }}
                                onUnload={localModelsState.unloadModel}
                                onDelete={localModelsState.deleteModel}
                                onSelect={async (id) => {
                                  if (entry.status !== "ready") {
                                    await localModelsState.loadModel(id);
                                  }
                                  onModelChange(LOCAL_PROVIDER_ID, id);
                                  setShowPicker(false);
                                }}
                              />
                            ))}
                          </div>
                          <p className="px-1 text-[10px] text-textMuted leading-relaxed">
                            Runs locally in your browser via WebGPU. Local prompts are never sent to cloud inference APIs.
                          </p>
                        </div>
                      ) : modelSearch.trim() ? (
                        <div className="space-y-4">
                          {/* Remote OpenRouter Search Results */}
                          {isOpenRouterBYOK && searchResults.length > 0 && (
                            <div>
                              <div className="mb-1.5 flex items-center gap-1.5 px-2 py-1 text-[9px] font-bold uppercase tracking-widest text-primary">
                                <svg className="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                  <circle cx="11" cy="11" r="8" />
                                  <path d="m21 21-4.35-4.35" />
                                </svg>
                                OpenRouter Catalog
                              </div>
                              <div className="space-y-1">
                                {searchResults.map((m) => {
                                  const isPrem = isPremiumModel(activeProvider, m.id);
                                  const isFav = favoriteModels.includes(m.id);
                                  return (
                                    <div
                                      key={m.id}
                                      onClick={() => {
                                        if (isPrem) {
                                          setPremiumModalData({ provider: activeProvider || "openrouter", model: m.id });
                                        } else {
                                          onModelChange(activeProvider, m.id);
                                          setShowPicker(false);
                                        }
                                      }}
                                      className={`group flex items-center justify-between w-full rounded-lg px-2.5 py-2 sm:py-1.5 text-left text-xs sm:text-[11px] transition-colors cursor-pointer ${
                                        selectedModel === m.id ? 'bg-elevated text-primary font-bold shadow-sm' : 'text-textSecondary hover:bg-elevated/50'
                                      }`}
                                    >
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <span className="truncate">{m.id}</span>
                                        {isPrem && (
                                          <span className="rounded bg-primary/15 px-1 py-0.2 text-[8px] font-black uppercase tracking-wider text-primary border border-primary/20 shrink-0">
                                            PRO
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-2 shrink-0 ml-1.5">
                                        {m.context_length && (
                                          <span className="text-[9px] text-textMuted">{Math.round(m.context_length / 1000)}k</span>
                                        )}
                                        <button
                                          type="button"
                                          onClick={(e) => toggleFavoriteModel(m.id, e)}
                                          className={`p-1 rounded transition-all ${
                                            isFav ? 'text-primary' : 'text-textMuted/40 hover:text-primary hover:scale-110'
                                          }`}
                                          title={isFav ? "Unpin from favorites" : "Pin to favorites"}
                                        >
                                          <svg className={`h-3.5 w-3.5 ${isFav ? 'fill-primary text-primary' : 'fill-none stroke-currentColor'}`} viewBox="0 0 24 24" strokeWidth="2">
                                            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                                          </svg>
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Local matching models */}
                          {(() => {
                            const query = modelSearch.toLowerCase();
                            const allLocal = [
                              ...(currentProviderData?.text_models || []),
                              ...(currentProviderData?.image_models || [])
                            ];
                            const filtered = allLocal.filter((m) => m.toLowerCase().includes(query));

                            if (filtered.length === 0 && (!isOpenRouterBYOK || searchResults.length === 0)) {
                              return (
                                <div className="p-4 text-center text-xs text-textMuted">
                                  No models matching "{modelSearch}"
                                </div>
                              );
                            }

                            if (filtered.length === 0) return null;

                            return (
                              <div>
                                <div className="mb-1.5 flex items-center gap-1.5 px-2 py-1 text-[9px] font-bold uppercase tracking-widest text-textMuted">
                                  Matching {activeProvider ? activeProvider.charAt(0).toUpperCase() + activeProvider.slice(1) : ''} Models
                                </div>
                                <div className="space-y-1">
                                  {filtered.map((m) => {
                                    const isPrem = isPremiumModel(currentProviderData?.provider || activeProvider, m, currentProviderData);
                                    const isFav = favoriteModels.includes(m);
                                    return (
                                      <div
                                        key={m}
                                        onClick={() => {
                                          if (isPrem) {
                                            setPremiumModalData({ provider: activeProvider, model: m });
                                          } else {
                                            onModelChange(activeProvider, m);
                                            setShowPicker(false);
                                          }
                                        }}
                                        className={`group flex items-center justify-between w-full rounded-lg px-2.5 py-2 sm:py-1.5 text-left text-xs sm:text-[11px] transition-colors cursor-pointer ${
                                          selectedModel === m ? 'bg-elevated text-primary font-bold shadow-sm' : 'text-textSecondary hover:bg-elevated/50'
                                        }`}
                                      >
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          <span className="truncate">{m}</span>
                                          {isPrem && (
                                            <span className="rounded bg-primary/15 px-1 py-0.2 text-[8px] font-black uppercase tracking-wider text-primary border border-primary/20 shrink-0">
                                              PRO
                                            </span>
                                          )}
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0 ml-1.5">
                                          <button
                                            type="button"
                                            onClick={(e) => toggleFavoriteModel(m, e)}
                                            className={`p-1 rounded transition-all ${
                                              isFav ? 'text-primary' : 'text-textMuted/40 hover:text-primary hover:scale-110'
                                            }`}
                                            title={isFav ? "Unpin from favorites" : "Pin to favorites"}
                                          >
                                            <svg className={`h-3.5 w-3.5 ${isFav ? 'fill-primary text-primary' : 'fill-none stroke-currentColor'}`} viewBox="0 0 24 24" strokeWidth="2">
                                              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                                            </svg>
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      ) : (
                        /* Default Model List with Favorites, Standard, Premium & Image Models */
                        <>
                          {/* 1. Pinned / Favorites Section */}
                          {(() => {
                            const allProvModels = [
                              ...(currentProviderData?.text_models || []),
                              ...(currentProviderData?.image_models || [])
                            ];
                            const providerFavorites = favoriteModels.filter((m) => allProvModels.includes(m));

                            if (providerFavorites.length === 0) return null;

                            return (
                              <div className="mb-4">
                                <div className="mb-1.5 flex items-center justify-between px-2 py-1">
                                  <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest text-primary">
                                    <svg className="h-2.5 w-2.5 fill-primary text-primary" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                                    </svg>
                                    Pinned Favorites
                                  </div>
                                </div>
                                <div className="space-y-1">
                                  {providerFavorites.map((m) => {
                                    const isPrem = isPremiumModel(currentProviderData?.provider || activeProvider, m, currentProviderData);
                                    const isReachable =
                                      !currentProviderData?.reachable_models ||
                                      currentProviderData.reachable_models.length === 0 ||
                                      currentProviderData.reachable_models.includes(m);

                                    return (
                                      <div
                                        key={`fav-${m}`}
                                        onClick={() => {
                                          if (isPrem) {
                                            setPremiumModalData({ provider: activeProvider, model: m });
                                          } else {
                                            onModelChange(activeProvider, m);
                                            setShowPicker(false);
                                          }
                                        }}
                                        className={`group flex items-center justify-between w-full rounded-lg px-2.5 py-2 sm:py-1.5 text-left text-xs sm:text-[11px] transition-colors cursor-pointer ${
                                          selectedModel === m ? 'bg-elevated text-primary font-bold shadow-sm' : 'text-textSecondary hover:bg-elevated/50'
                                        }`}
                                      >
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          <span className="truncate">{m}</span>
                                          {isPrem && (
                                            <span className="rounded bg-primary/15 px-1 py-0.2 text-[8px] font-black uppercase tracking-wider text-primary border border-primary/20 shrink-0">
                                              PRO
                                            </span>
                                          )}
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0 ml-1.5">
                                          <span
                                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                              isReachable
                                                ? 'bg-emerald-400/90 shadow-[0_0_5px_rgba(52,211,153,0.7)]'
                                                : 'bg-rose-500/90 shadow-[0_0_5px_rgba(244,63,94,0.7)]'
                                            }`}
                                            title={isReachable ? 'Model active and operational' : 'Model currently unavailable'}
                                          />
                                          <button
                                            type="button"
                                            onClick={(e) => toggleFavoriteModel(m, e)}
                                            className="p-0.5 rounded text-primary hover:scale-110 transition-transform"
                                            title="Unpin from favorites"
                                          >
                                            <svg className="h-3 w-3 fill-primary text-primary" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                                            </svg>
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })()}

                          {/* 2. Standard Models Section */}
                          {(() => {
                            const textModels = currentProviderData?.text_models || [];
                            const standardModels = textModels.filter(
                              (m) => !isPremiumModel(currentProviderData?.provider || activeProvider, m, currentProviderData)
                            );
                            const premiumModels = textModels.filter(
                              (m) => isPremiumModel(currentProviderData?.provider || activeProvider, m, currentProviderData)
                            );

                            return (
                              <>
                                {standardModels.length > 0 && (
                                  <div className="mb-4">
                                    <div className="mb-1.5 flex items-center gap-1.5 px-2 py-1 text-[9px] font-bold uppercase tracking-widest text-textMuted">
                                      <svg className="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                                      </svg>
                                      {isOpenRouter ? "Featured Models" : "Standard Models"}
                                    </div>
                                    <div className="space-y-1">
                                      {standardModels.map((m) => {
                                        const isReachable =
                                          !currentProviderData?.reachable_models ||
                                          currentProviderData.reachable_models.length === 0 ||
                                          currentProviderData.reachable_models.includes(m);
                                        const isFav = favoriteModels.includes(m);
                                        return (
                                          <div
                                            key={m}
                                            onClick={() => {
                                              onModelChange(activeProvider, m);
                                              setShowPicker(false);
                                            }}
                                            className={`group flex items-center justify-between w-full rounded-lg px-2.5 py-2 sm:py-1.5 text-left text-xs sm:text-[11px] transition-colors cursor-pointer ${
                                              selectedModel === m ? 'bg-elevated text-primary font-bold shadow-sm' : 'text-textSecondary hover:bg-elevated/50'
                                            }`}
                                          >
                                            <span className="truncate">{m}</span>
                                            <div className="flex items-center gap-2 shrink-0 ml-1.5">
                                              <span
                                                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                                  isReachable
                                                    ? 'bg-emerald-400/90 shadow-[0_0_5px_rgba(52,211,153,0.7)]'
                                                    : 'bg-rose-500/90 shadow-[0_0_5px_rgba(244,63,94,0.7)]'
                                                }`}
                                                title={isReachable ? 'Model active and operational' : 'Model currently unavailable'}
                                              />
                                              <button
                                                type="button"
                                                onClick={(e) => toggleFavoriteModel(m, e)}
                                                className={`p-1 rounded transition-all ${
                                                  isFav ? 'text-primary' : 'text-textMuted/40 hover:text-primary hover:scale-110'
                                                }`}
                                                title={isFav ? "Unpin from favorites" : "Pin to favorites"}
                                              >
                                                <svg className={`h-3.5 w-3.5 ${isFav ? 'fill-primary text-primary' : 'fill-none stroke-currentColor'}`} viewBox="0 0 24 24" strokeWidth="2">
                                                  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                                                </svg>
                                              </button>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}

                                {/* 3. Premium Frontier Models Section */}
                                {premiumModels.length > 0 && (
                                  <div className="mb-4">
                                    <div className="mb-1.5 flex items-center justify-between px-2 py-1">
                                      <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest text-primary">
                                        <svg className="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                                        </svg>
                                        Premium Frontier
                                      </div>
                                      <span className="rounded bg-primary/15 border border-primary/25 px-1.5 py-0.2 text-[8px] font-black uppercase tracking-wider text-primary">
                                        PRO / BYOK
                                      </span>
                                    </div>
                                    <div className="space-y-1">
                                      {premiumModels.map((m) => {
                                        const isReachable =
                                          !currentProviderData?.reachable_models ||
                                          currentProviderData.reachable_models.length === 0 ||
                                          currentProviderData.reachable_models.includes(m);
                                        const isFav = favoriteModels.includes(m);
                                        return (
                                          <div
                                            key={m}
                                            onClick={() => {
                                              setPremiumModalData({ provider: activeProvider, model: m });
                                            }}
                                            className={`group flex items-center justify-between w-full rounded-lg px-2.5 py-2 sm:py-1.5 text-left text-xs sm:text-[11px] transition-colors cursor-pointer ${
                                              selectedModel === m ? 'bg-elevated text-primary font-bold shadow-sm ring-1 ring-primary/30' : 'text-textSecondary hover:bg-elevated/50'
                                            }`}
                                          >
                                            <div className="flex items-center gap-1.5 min-w-0">
                                              <span className="truncate">{m}</span>
                                              <span className="rounded bg-primary/15 px-1 py-0.2 text-[8px] font-black uppercase tracking-wider text-primary border border-primary/20 shrink-0">
                                                PRO
                                              </span>
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0 ml-1.5">
                                              <svg className="h-3 w-3 text-textMuted group-hover:text-primary transition-colors" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                                                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                                              </svg>
                                              <span
                                                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                                  isReachable
                                                    ? 'bg-emerald-400/90 shadow-[0_0_5px_rgba(52,211,153,0.7)]'
                                                    : 'bg-rose-500/90 shadow-[0_0_5px_rgba(244,63,94,0.7)]'
                                                }`}
                                                title={isReachable ? 'Model active and operational' : 'Model currently unavailable'}
                                              />
                                              <button
                                                type="button"
                                                onClick={(e) => toggleFavoriteModel(m, e)}
                                                className={`p-1 rounded transition-all ${
                                                  isFav ? 'text-primary' : 'text-textMuted/40 hover:text-primary hover:scale-110'
                                                }`}
                                                title={isFav ? "Unpin from favorites" : "Pin to favorites"}
                                              >
                                                <svg className={`h-3.5 w-3.5 ${isFav ? 'fill-primary text-primary' : 'fill-none stroke-currentColor'}`} viewBox="0 0 24 24" strokeWidth="2">
                                                  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                                                </svg>
                                              </button>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                              </>
                            );
                          })()}

                          {/* 4. Image Models Section */}
                          {currentProviderData?.image_models && currentProviderData.image_models.length > 0 && (
                            <div>
                              <div className="mb-1.5 flex items-center justify-between px-2 py-1">
                                <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest text-primary">
                                  <svg className="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                                    <circle cx="8.5" cy="8.5" r="1.5" />
                                    <polyline points="21 15 16 10 5 21" />
                                  </svg>
                                  Neural Synthesis (Image)
                                </div>
                                <span className="rounded bg-primary/15 border border-primary/25 px-1.5 py-0.2 text-[8px] font-black uppercase tracking-wider text-primary">
                                  PRO
                                </span>
                              </div>
                              <div className="space-y-1">
                                {currentProviderData.image_models.map((m) => {
                                  const isReachable =
                                    !currentProviderData?.reachable_models ||
                                    currentProviderData.reachable_models.length === 0 ||
                                    currentProviderData.reachable_models.includes(m);
                                  const isFav = favoriteModels.includes(m);
                                  return (
                                    <div
                                      key={m}
                                      onClick={() => {
                                        setPremiumModalData({ provider: activeProvider, model: m });
                                      }}
                                      className={`group flex items-center justify-between w-full rounded-lg px-2.5 py-2 sm:py-1.5 text-left text-xs sm:text-[11px] transition-colors cursor-pointer ${
                                        selectedModel === m ? 'bg-primary/10 text-primary font-bold shadow-[inset_0_0_8px_rgba(217,255,0,0.1)]' : 'text-textSecondary hover:bg-elevated/50'
                                      }`}
                                    >
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <span className="truncate">{m}</span>
                                        <span className="rounded bg-primary/15 px-1 py-0.2 text-[8px] font-black uppercase tracking-wider text-primary border border-primary/20 shrink-0">
                                          PRO
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-2 shrink-0 ml-1.5">
                                        <svg className="h-3 w-3 text-textMuted group-hover:text-primary transition-colors" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                                          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                                        </svg>
                                        <span
                                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                            isReachable
                                              ? 'bg-emerald-400/90 shadow-[0_0_5px_rgba(52,211,153,0.7)]'
                                              : 'bg-rose-500/90 shadow-[0_0_5px_rgba(244,63,94,0.7)]'
                                          }`}
                                          title={isReachable ? 'Model active and operational' : 'Model currently unavailable'}
                                        />
                                        <button
                                          type="button"
                                          onClick={(e) => toggleFavoriteModel(m, e)}
                                          className={`p-1 rounded transition-all ${
                                            isFav ? 'text-primary' : 'text-textMuted/40 hover:text-primary hover:scale-110'
                                          }`}
                                          title={isFav ? "Unpin from favorites" : "Pin to favorites"}
                                        >
                                          <svg className={`h-3.5 w-3.5 ${isFav ? 'fill-primary text-primary' : 'fill-none stroke-currentColor'}`} viewBox="0 0 24 24" strokeWidth="2">
                                            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                                          </svg>
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Logged-out prompt to unlock more powerful cloud models */}
                {!isAuthenticated && (
                  <div className="border-t border-amber-500/20 bg-amber-500/[0.08] px-3 py-2 flex items-center justify-between gap-2 text-[10.5px] shrink-0">
                    <span className="text-amber-200 leading-snug">
                      To use more powerful models, please log in.
                    </span>
                    <a
                      href="/login"
                      className="shrink-0 rounded-input bg-primary px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-background hover:bg-primaryHover transition-colors"
                    >
                      Log In
                    </a>
                  </div>
                )}

                {/* Model Data Retention & Privacy Policy Footer - only shown when collects_data is true */}
                {(() => {
                  const policy = getModelPolicy(activeProvider, selectedModel, currentProviderData);
                  if (!policy.collectsData) return null;
                  return (
                    <div className="border-t border-border/20 bg-amber-500/[0.06] px-3 sm:px-3.5 py-2 sm:py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2 text-[10.5px] sm:text-[11px] leading-snug shrink-0 max-h-[130px] overflow-y-auto custom-scrollbar">
                      <div className="flex items-start sm:items-center gap-2 min-w-0">
                        <svg className="h-4 w-4 shrink-0 text-amber-400 mt-0.5 sm:mt-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
                        </svg>
                        <div className="flex flex-col min-w-0">
                          <span className="text-amber-300 font-bold text-[9.5px] sm:text-[10px] uppercase tracking-wider">
                            Data Collection Notice
                          </span>
                          <span className="text-textSecondary text-[10.5px] sm:text-[11px] leading-relaxed break-words">
                            {policy.notice || "This model provider may collect conversation data for AI model training and evaluation."}
                          </span>
                        </div>
                      </div>
                      <span className="self-start sm:self-center shrink-0 text-[8px] sm:text-[8.5px] uppercase tracking-wider font-bold px-1.5 sm:px-2 py-0.5 rounded border bg-amber-500/15 text-amber-400 border-amber-500/30">
                        Data Collected
                      </span>
                    </div>
                  );
                })()}
              </motion.div>
            </>
          )}
        </AnimatePresence>

        {/* Premium Model Unlock / Upgrade Modal */}
        <PremiumModelModal
          isOpen={!!premiumModalData}
          onClose={() => setPremiumModalData(null)}
          provider={premiumModalData?.provider || ""}
          modelName={premiumModalData?.model || ""}
        />

        {/* Inline status / highlight bar below chat box */}
        {isLocalProvider(selectedProvider) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-input border border-yellow-400/25 bg-yellow-400/[0.07] px-3 py-1.5 text-[10.5px] sm:text-[11px] text-yellow-200/90">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-yellow-400 shrink-0" />
              <span>
                <strong>On-device lightweight model</strong> — private &amp; offline, but answers won&apos;t be as accurate as larger cloud models.
              </span>
            </span>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {localMetrics && (localMetrics.tokensPerSec !== null || localMetrics.tokenCount > 0 || localMetrics.jsHeapMB !== null || localMetrics.estimatedVramMB !== null) && (
                <div className="inline-flex items-center gap-1.5 font-mono text-[10px] text-yellow-300">
                  {localMetrics.tokensPerSec !== null && (
                    <span className="rounded border border-yellow-400/30 bg-yellow-400/10 px-1.5 py-0.5 font-bold">
                      {localMetrics.tokensPerSec.toFixed(1)} tok/s
                    </span>
                  )}
                  {localMetrics.tokenCount > 0 && (
                    <span className="rounded border border-yellow-400/20 bg-elevated/60 px-1.5 py-0.5 text-textSecondary">
                      {localMetrics.tokenCount} tok
                    </span>
                  )}
                  {localMetrics.estimatedVramMB !== null && (
                    <span
                      className="rounded border border-yellow-400/20 bg-elevated/60 px-1.5 py-0.5 text-textSecondary"
                      title="Approximate model VRAM requirement from manifest"
                    >
                      ~{localMetrics.estimatedVramMB} MB VRAM
                    </span>
                  )}
                  {localMetrics.jsHeapMB !== null && (
                    <span
                      className="rounded border border-yellow-400/20 bg-elevated/60 px-1.5 py-0.5 text-textSecondary"
                      title="Browser JS heap memory usage (Chromium)"
                    >
                      {localMetrics.jsHeapMB} MB heap
                    </span>
                  )}
                </div>
              )}
              {!isAuthenticated && (
                <a
                  href="/login"
                  className="shrink-0 font-bold text-primary hover:underline"
                >
                  Log in for stronger models
                </a>
              )}
            </div>
          </div>
        )}
        {!isLocalProvider(selectedProvider) && !isAuthenticated && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-input border border-amber-500/25 bg-amber-500/[0.07] px-3 py-1.5 text-[10.5px] sm:text-[11px] text-amber-200">
            <span>To use more powerful models, please log in.</span>
            <a
              href="/login"
              className="shrink-0 rounded-input bg-primary px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-background hover:bg-primaryHover transition-colors"
            >
              Log In
            </a>
          </div>
        )}

        {/* Disclaimer / Data Policy Notice (shown on initial empty state before first message) */}
        {showDisclaimer && (() => {
          const policy = getModelPolicy(activeProvider, selectedModel, currentProviderData);
          return (
            <p className="mt-1.5 text-center text-[10px] sm:text-[11.5px] leading-normal select-none px-2">
              {policy.collectsData ? (
                <span className="text-amber-400 font-medium inline-flex items-center justify-center gap-1.5 flex-wrap">
                  <svg className="h-3.5 w-3.5 shrink-0 inline text-amber-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
                  </svg>
                  <span className="break-words">{policy.notice || "Chats with this model may be collected and used by the model provider for AI training purposes."}</span>
                </span>
              ) : (
                <span className="text-textMuted/60">
                  AI can make mistakes. Check important info.
                </span>
              )}
            </p>
          );
        })()}
      </div>
    </div>
  );
}


