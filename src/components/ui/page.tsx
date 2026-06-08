import { cn } from "@/lib/cn";

export function PageContainer({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn("px-4 py-5 overflow-hidden", className)}>{children}</div>;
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
    <div className="mb-5">
      <h1 className="text-[22px] font-bold text-[#E5E7EB]">{title}</h1>
      {description && <p className="text-[13px] text-[#9CA3AF] mt-1">{description}</p>}
      {actions && (
        <div className="flex items-center gap-2 mt-3 flex-wrap">{actions}</div>
      )}
    </div>
  );
}

export function SectionHeader({ title, description }: { title: string; description?: string }) {
  return (
    <div className="mb-3">
      <h2 className="text-[16px] font-bold text-[#E5E7EB]">{title}</h2>
      {description && <p className="text-[12px] text-[#9CA3AF] mt-0.5">{description}</p>}
    </div>
  );
}
