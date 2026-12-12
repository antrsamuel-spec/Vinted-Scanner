import { BarChart3, Bookmark, Database, LayoutDashboard, Radar, Scale, Settings, SlidersHorizontal, Workflow } from "lucide-react";

export const NAV_ITEMS = [
  { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/scanner", label: "Live Scanner", icon: Radar },
  { to: "/profiles", label: "Search Profiles", icon: SlidersHorizontal },
  { to: "/rules", label: "Custom Rules", icon: Workflow },
  { to: "/saved", label: "Saved Products", icon: Bookmark },
  { to: "/analytics", label: "Market Analytics", icon: BarChart3 },
  { to: "/prices", label: "Price Intelligence", icon: Scale },
  { to: "/data", label: "Data Sources", icon: Database },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;
