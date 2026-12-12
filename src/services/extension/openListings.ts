import { extensionBridge } from "./bridge";
import { isVintedItemUrl } from "./vinted";

export interface OpenResult {
  requested: number;
  /** Selected products that have no Vinted link (e.g. demo data or imports without a URL). */
  withoutLink: number;
  /** True when the extension opened the tabs (no pop-up blocker involved). */
  viaExtension: boolean;
}

/**
 * Opens listings on Vinted in new tabs. With the extension installed the tabs are
 * opened by the extension; otherwise via window.open, where browsers usually allow
 * only the first tab per click unless pop-ups are allowed for this site.
 */
export async function openListings(urls: (string | undefined)[]): Promise<OpenResult> {
  const withLink = urls.filter(isVintedItemUrl);
  const valid = [...new Set(withLink)];
  const withoutLink = urls.length - withLink.length;
  if (valid.length === 0) return { requested: 0, withoutLink, viaExtension: false };

  if (extensionBridge.getState().installed) {
    const res = await extensionBridge.openUrls(valid);
    if (!res.error) return { requested: valid.length, withoutLink, viaExtension: true };
  }
  for (const url of valid) window.open(url, "_blank", "noopener,noreferrer");
  return { requested: valid.length, withoutLink, viaExtension: false };
}
