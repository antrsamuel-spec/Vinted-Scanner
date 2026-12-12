import { useLiveQuery } from "dexie-react-hooks";
import { Bell, CheckCheck, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { db } from "@/database/db";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatAgo } from "@/utils/format";
import type { NotificationType } from "@/types";

export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  rule_match: "High-priority rule matches",
  score_threshold: "Opportunity score above threshold",
  price_drop: "Price decreases",
  engagement_spike: "Unusual engagement growth",
  saved_change: "Saved products changing significantly",
  unavailable: "Listings becoming unavailable (verified)",
};

const TYPE_DOT: Record<NotificationType, string> = {
  rule_match: "bg-warning",
  score_threshold: "bg-positive",
  price_drop: "bg-info",
  engagement_spike: "bg-positive",
  saved_change: "bg-info",
  unavailable: "bg-negative",
};

export function NotificationsBell() {
  const navigate = useNavigate();
  const items = useLiveQuery(() => db.notifications.orderBy("createdAt").reverse().limit(60).toArray(), [], []);
  const unread = useLiveQuery(() => db.notifications.where("read").equals(0).count(), [], 0);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-sm" className="relative" aria-label="Notifications">
          <Bell />
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground tabular">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(380px,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between border-b border-border px-3 py-2">
          <p className="text-sm font-semibold">Notifications</p>
          <div className="flex gap-1">
            <Button size="xs" variant="ghost" disabled={unread === 0} onClick={() => void db.notifications.where("read").equals(0).modify({ read: 1 })}>
              <CheckCheck /> Mark read
            </Button>
            <Button size="xs" variant="ghost" disabled={items.length === 0} onClick={() => void db.notifications.clear()}>
              <Trash2 /> Clear
            </Button>
          </div>
        </div>
        <div className="max-h-[420px] overflow-y-auto">
          {items.length === 0 && <p className="px-3 py-8 text-center text-xs text-muted-foreground">No notifications yet. They appear when rules match, scores cross your threshold, prices drop, and more.</p>}
          {items.map((n) => (
            <button
              key={n.id}
              className={cn("flex w-full gap-2.5 border-b border-border/60 px-3 py-2.5 text-left last:border-0 hover:bg-accent/60 cursor-pointer", n.read === 0 && "bg-primary/[0.04]")}
              onClick={() => {
                if (n.id != null) void db.notifications.update(n.id, { read: 1 });
                if (n.productId) navigate(`/products/${encodeURIComponent(n.productId)}`);
              }}
            >
              <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", TYPE_DOT[n.type], n.read === 1 && "opacity-30")} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className={cn("truncate text-xs font-medium", n.read === 1 && "text-muted-foreground")}>{n.title}</span>
                  <span className="shrink-0 text-[10px] text-muted-foreground">{formatAgo(n.createdAt)}</span>
                </span>
                <span className="mt-0.5 line-clamp-2 block text-[11px] text-muted-foreground">{n.body}</span>
              </span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
