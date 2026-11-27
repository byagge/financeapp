"use client";

import { useCallback, useRef } from "react";

type LongPressHandlers = {
  onClick?: () => void;
  onLongPress: () => void;
  delay?: number;
  moveThreshold?: number;
};

/**
 * Native-like long-press: fires after hold, suppresses the following click,
 * and cancels if the pointer moves too far.
 */
export function useLongPress({
  onClick,
  onLongPress,
  delay = 480,
  moveThreshold = 12,
}: LongPressHandlers) {
  const timer = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const didLong = useRef(false);
  const touchMode = useRef(false);

  const clear = useCallback(() => {
    if (timer.current != null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const begin = useCallback(
    (x: number, y: number) => {
      didLong.current = false;
      start.current = { x, y };
      clear();
      timer.current = window.setTimeout(() => {
        didLong.current = true;
        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          try {
            navigator.vibrate(12);
          } catch {
            /* ignore */
          }
        }
        onLongPress();
      }, delay);
    },
    [clear, delay, onLongPress]
  );

  const move = useCallback(
    (x: number, y: number) => {
      if (!start.current || timer.current == null) return;
      const dx = Math.abs(x - start.current.x);
      const dy = Math.abs(y - start.current.y);
      if (dx > moveThreshold || dy > moveThreshold) clear();
    },
    [clear, moveThreshold]
  );

  const endTouch = useCallback(() => {
    const wasLong = didLong.current;
    clear();
    start.current = null;
    if (!wasLong) onClick?.();
  }, [clear, onClick]);

  return {
    onTouchStart: (event: React.TouchEvent) => {
      touchMode.current = true;
      const t = event.touches[0];
      if (!t) return;
      begin(t.clientX, t.clientY);
    },
    onTouchMove: (event: React.TouchEvent) => {
      const t = event.touches[0];
      if (!t) return;
      move(t.clientX, t.clientY);
    },
    onTouchEnd: () => {
      endTouch();
      // Keep touchMode briefly to swallow the synthetic click.
      window.setTimeout(() => {
        touchMode.current = false;
        didLong.current = false;
      }, 40);
    },
    onTouchCancel: () => {
      clear();
      start.current = null;
      touchMode.current = false;
    },
    onMouseDown: (event: React.MouseEvent) => {
      if (touchMode.current || event.button !== 0) return;
      begin(event.clientX, event.clientY);
    },
    onMouseMove: (event: React.MouseEvent) => {
      if (touchMode.current) return;
      move(event.clientX, event.clientY);
    },
    onMouseUp: () => {
      if (touchMode.current) return;
      clear();
      start.current = null;
    },
    onMouseLeave: () => {
      if (touchMode.current) return;
      clear();
      start.current = null;
    },
    onClick: (event: React.MouseEvent) => {
      if (didLong.current || touchMode.current) {
        event.preventDefault();
        event.stopPropagation();
        didLong.current = false;
        return;
      }
      onClick?.();
    },
    onContextMenu: (event: React.MouseEvent) => {
      event.preventDefault();
      clear();
      if (!didLong.current) {
        didLong.current = true;
        onLongPress();
      }
    },
  };
}
