import { cn } from "@/lib/cn";

export function PageContainer({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn("ui-page-container min-w-0 px-4 py-5 sm:px-6 lg:px-8", className)}>{children}</div>;
}

export function PageHeader({
  title,
  description,
  actions,
  breadcrumb,
}: {
  title: React.ReactNode;
  description?: string;
  actions?: React.ReactNode;
  breadcrumb?: React.ReactNode;
}) {
  return (
    <div data-ui="page-header" className="ui-page-header mb-5">
      <div className="ui-page-header-copy min-w-0">
        {breadcrumb && (
          <nav className="ui-page-breadcrumb mb-2 text-[11px] text-[color:var(--ink-3)]" aria-label="パンくず">
            {breadcrumb}
          </nav>
        )}
        <h1 className="text-[22px] font-bold text-[color:var(--ink-1)]">{title}</h1>
        {description && <p className="text-[13px] text-[color:var(--ink-3)] mt-1">{description}</p>}
      </div>
      {actions && (
        <div className="ui-page-header-actions flex items-center gap-2 mt-3 flex-wrap">{actions}</div>
      )}
    </div>
  );
}

export function SectionHeader({ title, description }: { title: string; description?: string }) {
  return (
    <div className="mb-3">
      <h2 className="text-[16px] font-bold text-[color:var(--ink-1)]">{title}</h2>
      {description && <p className="text-[12px] text-[color:var(--ink-3)] mt-0.5">{description}</p>}
    </div>
  );
}
