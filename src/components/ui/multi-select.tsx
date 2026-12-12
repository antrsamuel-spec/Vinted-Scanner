import * as React from "react";
import { Check, ChevronDown, Plus, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { cn } from "@/lib/utils";

export interface Option {
  value: string;
  label?: string;
  count?: number;
}

/**
 * Multi-select combobox. Options come from your stored data; with `creatable`
 * any typed value can be added (so filters are never limited to what was seen).
 */
export function MultiSelect({
  value,
  onChange,
  options,
  placeholder = "Any",
  creatable = true,
  className,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  options: Option[];
  placeholder?: string;
  creatable?: boolean;
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const q = query.trim().toLowerCase();
  const filtered = options.filter((o) => (o.label ?? o.value).toLowerCase().includes(q)).slice(0, 200);
  const exact = options.some((o) => o.value.toLowerCase() === q) || value.some((v) => v.toLowerCase() === q);
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  const labelOf = (v: string) => options.find((o) => o.value === v)?.label ?? v;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "flex min-h-9 w-full items-center gap-1 rounded-md border border-input bg-transparent px-2 py-1 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 cursor-pointer",
            className,
          )}
        >
          <div className="flex flex-1 flex-wrap gap-1">
            {value.length === 0 && <span className="px-0.5 text-muted-foreground">{placeholder}</span>}
            {value.slice(0, 4).map((v) => (
              <span key={v} className="inline-flex items-center gap-1 rounded bg-accent px-1.5 py-0.5 text-xs">
                {labelOf(v)}
                <span
                  role="button"
                  tabIndex={-1}
                  className="text-muted-foreground hover:text-foreground"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(v);
                  }}
                >
                  <X className="size-3" />
                </span>
              </span>
            ))}
            {value.length > 4 && <span className="text-xs text-muted-foreground self-center">+{value.length - 4}</span>}
          </div>
          <ChevronDown className="size-4 shrink-0 opacity-60" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-56 p-1">
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && q && creatable && !exact) {
              e.preventDefault();
              onChange([...value, query.trim()]);
              setQuery("");
            }
          }}
          placeholder={creatable ? "Search or type a new value…" : "Search…"}
          className="mb-1 h-8 w-full rounded-sm border-b border-border bg-transparent px-2 text-sm outline-none placeholder:text-muted-foreground"
        />
        <div className="max-h-64 overflow-y-auto">
          {creatable && q && !exact && (
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent cursor-pointer"
              onClick={() => {
                onChange([...value, query.trim()]);
                setQuery("");
              }}
            >
              <Plus className="size-3.5 text-primary" /> Add “{query.trim()}”
            </button>
          )}
          {filtered.length === 0 && !q && <p className="px-2 py-3 text-xs text-muted-foreground">No values in your data yet. Type to add one.</p>}
          {filtered.map((o) => {
            const selected = value.includes(o.value);
            return (
              <button
                key={o.value}
                type="button"
                onClick={() => toggle(o.value)}
                className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent cursor-pointer"
              >
                <span className={cn("flex size-4 items-center justify-center rounded-[4px] border", selected ? "border-primary bg-primary text-primary-foreground" : "border-input")}>
                  {selected && <Check className="size-3" strokeWidth={3} />}
                </span>
                <span className="flex-1 truncate">{o.label ?? o.value}</span>
                {o.count != null && <span className="text-xs text-muted-foreground tabular">{o.count}</span>}
              </button>
            );
          })}
        </div>
        {value.length > 0 && (
          <button type="button" onClick={() => onChange([])} className="mt-1 w-full rounded-sm border-t border-border px-2 py-1.5 text-left text-xs text-muted-foreground hover:text-foreground cursor-pointer">
            Clear selection
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** Free-text tag input (keywords). Enter or comma adds a tag. */
export function TagInput({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [text, setText] = React.useState("");
  const add = () => {
    const parts = text.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length) onChange([...new Set([...value, ...parts])]);
    setText("");
  };
  return (
    <div className="flex min-h-9 w-full flex-wrap items-center gap-1 rounded-md border border-input px-2 py-1 focus-within:ring-2 focus-within:ring-ring/50">
      {value.map((v) => (
        <span key={v} className="inline-flex items-center gap-1 rounded bg-accent px-1.5 py-0.5 text-xs">
          {v}
          <button type="button" className="text-muted-foreground hover:text-foreground cursor-pointer" onClick={() => onChange(value.filter((x) => x !== v))}>
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            add();
          } else if (e.key === "Backspace" && !text && value.length) onChange(value.slice(0, -1));
        }}
        onBlur={add}
        placeholder={value.length ? "" : placeholder}
        className="h-6 min-w-24 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/70"
      />
    </div>
  );
}
