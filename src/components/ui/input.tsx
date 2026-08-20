import { forwardRef, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

const inputBase =
  "w-full h-11 px-3 text-[16px] text-[#E5E7EB] placeholder-[#8c8989] bg-[#22262E] rounded-[8px] border border-[#374151] focus:outline-none focus:border-[#FACC15] focus:ring-1 focus:ring-[#FACC15] disabled:bg-[#374151] disabled:cursor-not-allowed";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    return <input ref={ref} className={cn(inputBase, className)} {...props} />;
  }
);

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, ...props }, ref) {
    return (
      <select
        ref={ref}
        className={cn(inputBase, "appearance-none pr-8 bg-[length:14px_14px] bg-no-repeat bg-[position:right_12px_center] bg-[image:url('data:image/svg+xml;utf8,<svg xmlns=\\'http://www.w3.org/2000/svg\\' viewBox=\\'0 0 20 20\\'><path fill=\\'%238c8989\\' d=\\'M5 8l5 5 5-5z\\'/></svg>')]", className)}
        {...props}
      />
    );
  }
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...props }, ref) {
    return <textarea ref={ref} className={cn(inputBase, "h-auto min-h-[88px] py-2 leading-6", className)} {...props} />;
  }
);

export function FieldLabel({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <label className="block text-[14px] text-white font-bold text-[#E5E7EB] mb-1">
      {children}
      {required && <span className="text-[#dc1e32] ml-1">*</span>}
    </label>
  );
}

export function FieldHelp({ children, error }: { children: React.ReactNode; error?: boolean }) {
  return (
    <p className={cn("mt-1 text-[12px]", error ? "text-[#dc1e32]" : "text-[#6B7280]")}>{children}</p>
  );
}

export function FormRow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("mb-4", className)}>{children}</div>;
}
