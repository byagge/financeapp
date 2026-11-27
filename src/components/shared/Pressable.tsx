"use client";

import type { ReactNode } from "react";
import { useLongPress } from "@/hooks/useLongPress";

export function Pressable({
  children,
  className,
  onPress,
  onLongPress,
}: {
  children: ReactNode;
  className?: string;
  onPress?: () => void;
  onLongPress?: () => void;
}) {
  const handlers = useLongPress({
    onClick: onPress ? () => onPress() : undefined,
    onLongPress: onLongPress ? () => onLongPress() : () => undefined,
  });

  return (
    <button type="button" className={className} {...handlers}>
      {children}
    </button>
  );
}
