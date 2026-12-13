import { Bookmark, Database, Search, Settings } from "lucide-react";

export const NAV_ITEMS = [
  { to: "/", label: "Find deals", icon: Search, end: true },
  { to: "/saved", label: "Saved", icon: Bookmark },
  { to: "/data", label: "Setup & data", icon: Database },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;
