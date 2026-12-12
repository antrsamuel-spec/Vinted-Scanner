import type { NormalizedListing, ProfileFilters } from "@/types";

/**
 * Contract every listing source must implement. The analysis engine never
 * talks to a provider directly: providers only produce NormalizedListing
 * records, which the ingestion layer stores and the engine analyses.
 *
 * To add an authorized integration (an official API, a partner feed, your
 * own collector service), implement this interface and register it in
 * `registry.ts`. Providers must respect the source's terms, authentication,
 * and rate limits: never bypass access controls, CAPTCHAs or bot protection.
 */
export interface ListingProvider {
  id: string;
  label: string;
  description: string;
  capabilities: ProviderCapabilities;
  /** Polling providers: fetch the current listings for the active profiles. */
  fetchListings?(request: ProviderRequest): Promise<ProviderResult>;
}

export interface ProviderCapabilities {
  /** Can be called repeatedly by the scanner on an interval. */
  polling: boolean;
  /** Accepts user-supplied files. */
  fileImport: boolean;
  /** Whether listing status (sold/unavailable) is reported by the source. */
  reportsStatus: "yes" | "if-present" | "no";
}

export interface ProviderQuery {
  profileId: string;
  filters: ProfileFilters;
}

export interface ProviderRequest {
  queries: ProviderQuery[];
  signal?: AbortSignal;
  defaultCurrency: string;
}

export interface RejectedRecord {
  index: number;
  reason: string;
}

export interface ProviderResult {
  providerId: string;
  received: number;
  listings: NormalizedListing[];
  rejected: RejectedRecord[];
}
