import type { ScannerSettings } from "@/types";
import { createFeedProvider, isValidFeedUrl } from "./feedProvider";
import { importProvider } from "./importProvider";
import type { ListingProvider } from "./types";

/** Providers the scanner polls on each cycle. */
export function getPollingProviders(scanner: ScannerSettings): ListingProvider[] {
  const providers: ListingProvider[] = [];
  if (scanner.feedEnabled && isValidFeedUrl(scanner.feedUrl)) providers.push(createFeedProvider(scanner.feedUrl));
  return providers;
}

export const STATIC_PROVIDERS: ListingProvider[] = [importProvider];
