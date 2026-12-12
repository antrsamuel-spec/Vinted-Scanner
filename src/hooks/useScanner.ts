import { useSyncExternalStore } from "react";
import { scanner, type ScannerState } from "@/services/scanner/scanner";

export function useScanner(): ScannerState {
  return useSyncExternalStore(scanner.subscribe, scanner.getState, scanner.getState);
}
