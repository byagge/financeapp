"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";

export type ActionSheetItem = {
  id: string;
  label: string;
  danger?: boolean;
  disabled?: boolean;
};

export function ActionSheet({
  open,
  title,
  items,
  cancelLabel,
  onSelect,
  onClose,
}: {
  open: boolean;
  title?: string;
  items: ActionSheetItem[];
  cancelLabel: string;
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[300] flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label={cancelLabel}
        className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <div
        role="menu"
        className="relative w-full max-w-[420px] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 animate-sheet"
      >
        <div className="rounded-[22px] overflow-hidden bg-card/95 backdrop-blur-xl shadow-card border border-line">
          {title ? (
            <div className="px-4 py-3 text-center text-[13px] font-medium text-muted border-b border-line">
              {title}
            </div>
          ) : null}
          {items.map((item, index) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                if (item.disabled) return;
                onSelect(item.id);
                onClose();
              }}
              className={`w-full px-4 py-[15px] text-[17px] font-semibold text-center disabled:opacity-40 active:bg-surface ${
                item.danger ? "text-[#EF4444]" : "text-primary"
              } ${index > 0 || title ? "border-t border-line" : ""}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="mt-2 w-full rounded-[22px] bg-card px-4 py-[15px] text-[17px] font-bold text-foreground shadow-card border border-line active:bg-surface"
        >
          {cancelLabel}
        </button>
      </div>
    </div>,
    document.body
  );
}
