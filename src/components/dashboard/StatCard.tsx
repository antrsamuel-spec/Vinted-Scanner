import type { ElementType, ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export function StatCard({ label, value, sub, icon: Icon, tone, hint }: { label: string; value: ReactNode; sub?: ReactNode; icon: ElementType; tone?: "positive" | "negative" | "warning"; hint?: string }) {
  return (
    <Tooltip content={hint}>
      <Card className="flex flex-col gap-2 p-3.5">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
          <Icon className="size-3.5 text-muted-foreground/70" />
        </div>
        <p className={cn("text-xl font-semibold tracking-tight tabular", tone === "positive" && "text-positive", tone === "negative" && "text-negative", tone === "warning" && "text-warning")}>{value}</p>
        {sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}
      </Card>
    </Tooltip>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        {description && <p className="mt-0.5 max-w-3xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
