import { parseListingPayload } from "./importProvider";
import type { ListingProvider, ProviderRequest, ProviderResult } from "./types";

/**
 * Polls a JSON endpoint that YOU are authorized to use: your own collector
 * service, a partner API, or an export published by a tool whose terms allow
 * it. The endpoint must return the same JSON shapes accepted by file import
 * and must allow cross-origin requests (CORS) from this app's domain.
 *
 * Active profile filters are sent as a `queries` URL parameter (JSON) so a
 * server you control can use them; endpoints may ignore it.
 */
export function createFeedProvider(url: string): ListingProvider {
  return {
    id: "feed",
    label: "Authorized JSON feed",
    description: "Polls a JSON endpoint you are authorized to use, on the scanner interval.",
    capabilities: { polling: true, fileImport: false, reportsStatus: "if-present" },
    async fetchListings(request: ProviderRequest): Promise<ProviderResult> {
      const target = new URL(url);
      if (request.queries.length > 0 && target.searchParams.size === 0) {
        target.searchParams.set("queries", JSON.stringify(request.queries.map((q) => ({ profileId: q.profileId, ...q.filters }))));
      }
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30_000);
      request.signal?.addEventListener("abort", () => controller.abort());
      let res: Response;
      try {
        res = await fetch(target.toString(), { signal: controller.signal, headers: { Accept: "application/json" } });
      } catch (e) {
        throw new Error(
          `Feed request failed (${(e as Error).message}). Check the URL, your connection, and that the endpoint allows CORS.`,
        );
      } finally {
        clearTimeout(timeout);
      }
      if (res.status === 429) throw new Error("Feed responded 429 (rate limited). Increase the scan interval.");
      if (!res.ok) throw new Error(`Feed responded ${res.status} ${res.statusText}`);
      const text = await res.text();
      return parseListingPayload(text, {
        fileName: "feed.json",
        defaultCurrency: request.defaultCurrency,
        source: "feed",
        sourceLabel: target.host,
        providerId: "feed",
      });
    },
  };
}

export function isValidFeedUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "https:" || (u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1"));
  } catch {
    return false;
  }
}
