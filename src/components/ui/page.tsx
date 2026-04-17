import { cn } from "@/lib/cn";

export function PageContainer({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn("max-w-[1200px] mx-auto px-4 md:px-6 py-6", className)}>{children}</div>;
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col md:flex-row md:items-center md:justify-between gap-2">
      <div>
        <h1 className="text-[24px] md:text-[28px] font-bold text-[#323232]">{title}</h1>
        {description && <p className="text-[14px] text-[#595959] mt-1">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SectionHeader({ title, description }: { title: string; description?: string }) {
  return (
    <div className="mb-3">
      <h2 className="text-[18px] font-bold text-[#323232]">{title}</h2>
      {description && <p className="text-[13px] text-[#595959] mt-1">{description}</p>}
    </div>
  );
}
