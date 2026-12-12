import { useSyncExternalStore } from "react";
import { extensionBridge } from "@/services/extension/bridge";

export function useExtension() {
  return useSyncExternalStore(extensionBridge.subscribe, extensionBridge.getState);
}
