export function clamp(value: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, value));
}

export function round(value: number, digits = 1): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/** Linear-interpolated quantile of an unsorted array (q in [0,1]). */
export function quantile(values: number[], q: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function median(values: number[]): number | null {
  return quantile(values, 0.5);
}

/** Share of values strictly below `x` plus half of ties (mid-rank percentile, 0–1). */
export function percentileRank(values: number[], x: number): number | null {
  if (values.length === 0) return null;
  let below = 0;
  let equal = 0;
  for (const v of values) {
    if (v < x) below++;
    else if (v === x) equal++;
  }
  return (below + equal / 2) / values.length;
}

/** Saturating log scale: 0 at 0, 100 at `full`, monotonic. */
export function logScore(value: number, full: number): number {
  if (value <= 0) return 0;
  return clamp((Math.log1p(value) / Math.log1p(full)) * 100);
}

/** 1 − e^(−x/scale), scaled to 0–100. */
export function saturate(value: number, scale: number): number {
  if (value <= 0 || scale <= 0) return 0;
  return clamp((1 - Math.exp(-value / scale)) * 100);
}
