import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { getSettings } from "@/database/db";
import { useLiveQuery } from "dexie-react-hooks";
import { FlaskConical, Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { db } from "@/database/db";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { NAV_ITEMS } from "./nav";
import { ScannerStatus } from "./ScannerStatus";
import { NotificationsBell } from "./Notifications";

function Logo({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 px-1">
      <svg viewBox="0 0 32 32" className="size-7 shrink-0">
        <rect width="32" height="32" rx="7" className="fill-primary/12" />
        <path d="M8 20.5l5-5 3.5 3.5L24 11.5" fill="none" className="stroke-primary" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="24" cy="11.5" r="2" className="fill-primary" />
      </svg>
      {!compact && (
        <div className="leading-tight">
          <p className="text-sm font-semibold tracking-tight">Vinted Scout</p>
          <p className="text-[10px] text-muted-foreground">Resale intelligence</p>
        </div>
      )}
    </div>
  );
}

function NavItems({ collapsed, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-0.5">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const link = (
          <NavLink
            key={item.to}
            to={item.to}
            end={"end" in item ? item.end : false}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                "flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] font-medium transition-colors",
                isActive ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                collapsed && "justify-center px-0",
              )
            }
          >
            <Icon className="size-4 shrink-0" />
            {!collapsed && item.label}
          </NavLink>
        );
        return collapsed ? (
          <Tooltip key={item.to} content={item.label} side="right">
            {link}
          </Tooltip>
        ) : (
          link
        );
      })}
    </nav>
  );
}

export function AppLayout() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("vs.sidebar") === "collapsed");
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  // Honour the "default start page" setting once per browser session.
  useEffect(() => {
    if (sessionStorage.getItem("vs.landed") || location.pathname !== "/") return;
    sessionStorage.setItem("vs.landed", "1");
    void getSettings().then((s) => s.general.landingPage !== "/" && navigate(s.general.landingPage, { replace: true }));
  }, []);
  const demoCount = useLiveQuery(() => db.products.where("source").equals("demo").count(), [], 0);
  useEffect(() => localStorage.setItem("vs.sidebar", collapsed ? "collapsed" : "open"), [collapsed]);
  const current = NAV_ITEMS.find((n) => (n.to === "/" ? location.pathname === "/" : location.pathname.startsWith(n.to)));
  const title = location.pathname.startsWith("/products/") ? "Product analysis" : (current?.label ?? "");

  return (
    <div className="flex min-h-screen">
      <aside className={cn("sticky top-0 hidden h-screen shrink-0 flex-col border-r border-border bg-sidebar md:flex transition-[width] duration-200", collapsed ? "w-[60px]" : "w-[232px]")}>
        <div className={cn("flex h-14 items-center border-b border-border px-3", collapsed && "justify-center px-0")}>
          <Logo compact={collapsed} />
        </div>
        <div className="flex-1 overflow-y-auto px-2.5 py-3">
          <NavItems collapsed={collapsed} />
        </div>
        <div className="flex flex-col gap-2 border-t border-border p-2.5">
          <ScannerStatus collapsed={collapsed} />
          <Button variant="ghost" size="xs" className={cn("justify-start text-muted-foreground", collapsed && "justify-center")} onClick={() => setCollapsed((c) => !c)}>
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            {!collapsed && "Collapse"}
          </Button>
        </div>
      </aside>

      <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogContent className="left-0 top-0 h-full max-h-full w-[260px] translate-x-0 translate-y-0 rounded-none border-y-0 border-l-0 p-0">
          <DialogTitle className="sr-only">Navigation</DialogTitle>
          <div className="flex h-14 items-center border-b border-border px-3">
            <Logo />
          </div>
          <div className="flex-1 overflow-y-auto p-2.5">
            <NavItems onNavigate={() => setMobileOpen(false)} />
          </div>
          <div className="border-t border-border p-2.5">
            <ScannerStatus />
          </div>
        </DialogContent>
      </Dialog>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-background/85 px-4 backdrop-blur md:px-6">
          <Button variant="ghost" size="icon-sm" className="md:hidden" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
            <Menu />
          </Button>
          <h1 className="truncate text-sm font-semibold">{title}</h1>
          <div className="ml-auto flex items-center gap-2">
            {demoCount > 0 && (
              <Tooltip content="Synthetic demo data is loaded. Remove it in Data Sources.">
                <NavLink to="/data" className="inline-flex items-center gap-1 rounded-md border border-warning/30 bg-warning/10 px-2 py-1 text-[11px] font-medium text-warning">
                  <FlaskConical className="size-3" /> Demo data loaded
                </NavLink>
              </Tooltip>
            )}
            <NotificationsBell />
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1500px] flex-1 px-4 py-5 md:px-6 md:py-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
