import { LocalRuntimeImpl } from "./LocalRuntime";

let singleton: LocalRuntimeImpl | null = null;

export function getLocalRuntime(): LocalRuntimeImpl {
  if (!singleton) {
    singleton = new LocalRuntimeImpl();
  }
  return singleton;
}

export { LocalRuntimeImpl } from "./LocalRuntime";
export { WorkerManager } from "./WorkerManager";
export {
  CloudChatExecutor,
  LocalChatExecutor,
  createChatExecutor,
  isLocalProvider,
} from "./ChatExecutor";
