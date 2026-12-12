import { lazy, Suspense, useEffect } from "react";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ToastProvider } from "@/components/ui/feedback";
import { Spinner } from "@/components/ui/misc";
import { useSettings } from "@/hooks/useSettings";
import { scanner } from "@/services/scanner/scanner";
import { configureFormatting } from "@/utils/format";
import { extensionBridge } from "@/services/extension/bridge";
import { Dashboard } from "@/pages/Dashboard";
import { RouteError } from "@/pages/RouteError";

const Scanner = lazy(() => import("@/pages/Scanner"));
const Profiles = lazy(() => import("@/pages/Profiles"));
const Rules = lazy(() => import("@/pages/Rules"));
const SavedProducts = lazy(() => import("@/pages/SavedProducts"));
const Analytics = lazy(() => import("@/pages/Analytics"));
const PriceIntelligence = lazy(() => import("@/pages/PriceIntelligence"));
const DataSources = lazy(() => import("@/pages/DataSources"));
const Settings = lazy(() => import("@/pages/Settings"));
const ProductDetail = lazy(() => import("@/pages/ProductDetail"));

const page = (el: React.ReactNode) => (
  <Suspense
    fallback={
      <div className="flex h-64 items-center justify-center">
        <Spinner />
      </div>
    }
  >
    {el}
  </Suspense>
);

const router = createBrowserRouter([
  {
    path: "/",
    element: <AppLayout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <Dashboard /> },
      { path: "scanner", element: page(<Scanner />) },
      { path: "profiles", element: page(<Profiles />) },
      { path: "rules", element: page(<Rules />) },
      { path: "saved", element: page(<SavedProducts />) },
      { path: "analytics", element: page(<Analytics />) },
      { path: "prices", element: page(<PriceIntelligence />) },
      { path: "data", element: page(<DataSources />) },
      { path: "settings", element: page(<Settings />) },
      { path: "products/:id", element: page(<ProductDetail />) },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
]);

function ThemeAndFormatting() {
  const { settings } = useSettings();
  const { theme, locale, currency } = settings.general;
  configureFormatting(locale, currency);
  useEffect(() => {
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
      document.documentElement.classList.toggle("dark", dark);
      localStorage.setItem("vs.theme", dark ? "dark" : "light");
    };
    apply();
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);
  return null;
}

export function App() {
  useEffect(() => {
    void scanner.init();
    extensionBridge.init();
  }, []);
  return (
    <ToastProvider>
      <TooltipProvider delayDuration={200}>
        <ThemeAndFormatting />
        <RouterProvider router={router} />
      </TooltipProvider>
    </ToastProvider>
  );
}
