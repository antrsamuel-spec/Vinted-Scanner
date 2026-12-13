import { isRouteErrorResponse, Link, useRouteError } from "react-router-dom";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export function RouteError() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error) ? `${error.status} ${error.statusText}` : error instanceof Error ? error.message : "Unknown error";
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-md rounded-lg border border-border bg-card p-6 text-center">
        <TriangleAlert className="mx-auto mb-3 size-6 text-warning" />
        <p className="font-semibold">Something went wrong</p>
        <p className="mt-1 break-words text-sm text-muted-foreground">{message}</p>
        <p className="mt-2 text-xs text-muted-foreground">Your data is stored locally and has not been affected.</p>
        <div className="mt-4 flex justify-center gap-2">
          <Button variant="secondary" onClick={() => window.location.reload()}>
            Reload
          </Button>
          <Button asChild>
            <Link to="/">Go to Find deals</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
