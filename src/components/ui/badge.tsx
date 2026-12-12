import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva("inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-none whitespace-nowrap [&_svg]:size-3", {
  variants: {
    variant: {
      default: "border-border bg-muted text-muted-foreground",
      positive: "border-positive/25 bg-positive/10 text-positive",
      negative: "border-negative/25 bg-negative/10 text-negative",
      warning: "border-warning/25 bg-warning/10 text-warning",
      info: "border-info/25 bg-info/10 text-info",
      outline: "border-border text-muted-foreground",
      solid: "border-transparent bg-primary text-primary-foreground",
    },
  },
  defaultVariants: { variant: "default" },
});

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
