import { cn } from "@/lib/cn";
import type { HTMLAttributes } from "react";

export type CardVariant = "panel" | "metric" | "form" | "default";

const variants: Record<CardVariant, string> = {
  default: "",
  panel: "ui-card--panel",
  metric: "ui-card--metric",
  form: "ui-card--form",
};

export function Card({
  className,
  variant = "default",
  ...props
}: HTMLAttributes<HTMLDivElement> & { variant?: CardVariant }) {
  return (
    <div
      data-ui-card-variant={variant}
      className={cn(
        "ui-card bg-transparent border border-transparent rounded-[3px] p-4 shadow-[0_2px_8px_rgba(0,0,0,0.06)]",
        variants[variant],
        className
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("mb-3", className)} {...props} />;
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn("text-[18px] font-bold text-[color:var(--ink-1)]", className)} {...props} />;
}

export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-[14px] text-[color:var(--ink-3)] mt-1", className)} {...props} />;
}

export function CardBody({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("", className)} {...props} />;
}

export function CardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("mt-4 flex items-center justify-end gap-2", className)} {...props} />;
}
