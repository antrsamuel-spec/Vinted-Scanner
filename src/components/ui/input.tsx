import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      "flex h-9 w-full rounded-md border border-input bg-transparent px-2.5 text-sm placeholder:text-muted-foreground/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50 tabular",
      className,
    )}
    {...props}
  />
));
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      "flex min-h-20 w-full rounded-md border border-input bg-transparent px-2.5 py-2 text-sm placeholder:text-muted-foreground/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
      className,
    )}
    {...props}
  />
));
Textarea.displayName = "Textarea";

/** Numeric input that keeps an empty field as `undefined` instead of 0. */
export function NumberInput({
  value,
  onValueChange,
  suffix,
  prefix,
  className,
  ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & {
  value: number | undefined | null;
  onValueChange: (v: number | undefined) => void;
  suffix?: string;
  prefix?: string;
}) {
  const [text, setText] = React.useState(value == null ? "" : String(value));
  React.useEffect(() => {
    const parsed = text.trim() === "" ? undefined : Number(text.replace(",", "."));
    if (parsed !== (value ?? undefined)) setText(value == null ? "" : String(value));
  }, [value]);
  return (
    <div className={cn("relative flex items-center", className)}>
      {prefix && <span className="pointer-events-none absolute left-2.5 text-xs text-muted-foreground">{prefix}</span>}
      <Input
        inputMode="decimal"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const raw = e.target.value.trim().replace(",", ".");
          if (raw === "") onValueChange(undefined);
          else if (Number.isFinite(Number(raw))) onValueChange(Number(raw));
        }}
        className={cn(prefix && "pl-7", suffix && "pr-10")}
        {...props}
      />
      {suffix && <span className="pointer-events-none absolute right-2.5 text-xs text-muted-foreground">{suffix}</span>}
    </div>
  );
}
