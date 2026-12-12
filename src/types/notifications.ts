import type { NotificationType } from "./settings";

export interface AppNotification {
  id?: number;
  /** Deduplication key: the same event never creates two notifications. */
  dedupeKey: string;
  type: NotificationType;
  productId?: string;
  title: string;
  body: string;
  createdAt: number;
  read: 0 | 1;
}

export interface ImportRecord {
  id?: number;
  at: number;
  source: string;
  fileName?: string;
  received: number;
  accepted: number;
  rejected: number;
  created: number;
  updated: number;
  duplicates: number;
  errors: string[];
}

export interface ScanLogEntry {
  id?: number;
  at: number;
  durationMs: number;
  trigger: "interval" | "manual" | "import" | "settings";
  productsAnalysed: number;
  fetched: number;
  newMatches: number;
  notifications: number;
  error?: string;
}
