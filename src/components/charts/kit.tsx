import * as React from "react";
import type { TooltipContentProps } from "recharts";
import { cn } from "@/lib/utils";

/** Chart colours come from CSS variables so light/dark modes each use their validated steps. */
export const C = {
  s1: "var(--series-1)",
  s2: "var(--series-2)",
  s3: "var(--series-3)",
  grid: "var(--chart-grid)",
  ink: "var(--chart-ink)",
  good: "var(--chart-good)",
  bad: "var(--chart-bad)",
};

export const axisProps = {
  stroke: C.ink,
  tick: { fill: C.ink, fontSize: 11 },
  tickLine: false,
  axisLine: { stroke: C.grid },
} as const;

export const gridProps = { stroke: C.grid, strokeDasharray: "0", vertical: false } as const;

export const BAR_RADIUS: [number, number, number, number] = [4, 4, 0, 0];
export const HBAR_RADIUS: [number, number, number, number] = [0, 4, 4, 0];

type Fmt = (v: number) => string;

/** Tooltip in text inks; the coloured swatch carries identity. */
export function ChartTooltip({
  active,
  payload,
  label,
  format,
  labelFormat,
}: Partial<TooltipContentProps<number, string>> & { format?: Fmt | Record<string, Fmt>; labelFormat?: (l: unknown) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-border bg-popover px-2.5 py-2 text-xs shadow-xl">
      {label != null && <p className="mb-1 font-medium text-foreground">{labelFormat ? labelFormat(label) : String(label)}</p>}
      {payload.map((p) => {
        const key = String(p.dataKey ?? p.name);
        const f = typeof format === "function" ? format : format?.[key];
        const v = typeof p.value === "number" ? p.value : null;
        return (
          <div key={key} className="flex items-center gap-2">
            <span className="size-2 rounded-sm" style={{ background: (p.color as string) ?? (p.payload as { fill?: string })?.fill }} />
            <span className="text-muted-foreground">{p.name}</span>
            <span className="ml-auto pl-3 font-medium tabular text-foreground">{v == null ? "—" : f ? f(v) : v.toLocaleString()}</span>
          </div>
        );
      })}
    </div>
  );
}

export function Legend({ items }: { items: Array<{ label: string; color: string; dashed?: boolean }> }) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span className={cn("h-0.5 w-3 rounded", i.dashed && "border-t-2 border-dashed bg-transparent")} style={i.dashed ? { borderColor: i.color } : { background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

export function ChartEmpty({ children, height = 220 }: { children: React.ReactNode; height?: number }) {
  return (
    <div className="flex items-center justify-center rounded-md border border-dashed border-border px-4 text-center text-xs text-muted-foreground" style={{ height }}>
      {children}
    </div>
  );
}
