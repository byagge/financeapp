"use client";

import { cn } from "@/lib/utils";

/**
 * Custom-looking date control that works on iOS Safari.
 * A full-size transparent `<input type="date">` sits on top and receives the
 * user tap directly — `showPicker()` / programmatic click on hidden inputs
 * often fails on iOS.
 */
export function DatePickerField({
  value,
  onChange,
  className,
  children,
  "aria-label": ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  children: React.ReactNode;
  "aria-label"?: string;
}) {
  return (
    <div className={cn("relative", className)}>
      <div className="pointer-events-none select-none" aria-hidden>
        {children}
      </div>
      <input
        type="date"
        value={value}
        aria-label={ariaLabel}
        onChange={(e) => {
          if (e.target.value) onChange(e.target.value);
        }}
        className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
        style={{ fontSize: 16 }}
      />
    </div>
  );
}
