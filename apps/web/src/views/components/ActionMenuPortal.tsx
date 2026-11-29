import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export interface ActionMenuPortalProps {
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  estimatedHeight?: number;
  className?: string;
  children: React.ReactNode;
}

type Coords = {
  top?: number;
  bottom?: number;
  right: number;
  maxHeight: number;
};

export function ActionMenuPortal({
  open,
  anchorRef,
  onClose,
  estimatedHeight = 250,
  className = "w-48 bg-white rounded-xl shadow-xl border border-[#E3E8E4] py-1.5 text-xs font-medium text-left",
  children,
}: ActionMenuPortalProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<Coords | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }

    function updatePosition() {
      const anchor = anchorRef.current;
      const menuEl = menuRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const menuHeight = menuEl
        ? Math.max(menuEl.scrollHeight, menuEl.offsetHeight)
        : estimatedHeight;
      const menuWidth = menuEl?.offsetWidth || 192;

      const bottomMargin = window.innerWidth < 768 ? 76 : 16;
      const topMargin = 12;
      const availableBelow = window.innerHeight - rect.bottom - bottomMargin;
      const availableAbove = rect.top - topMargin;

      const boundaryEl = anchor.closest(
        "[data-menu-boundary]",
      ) as HTMLElement | null;
      const boundaryRect = boundaryEl?.getBoundingClientRect();
      const row = anchor.closest("tr");
      const tbody = row?.parentElement;
      const rowIndex =
        row && tbody ? Array.from(tbody.children).indexOf(row) : -1;

      const availableAboveInBoundary = boundaryRect
        ? rect.top - boundaryRect.top - 8
        : availableAbove;
      const effectiveAvailableAbove = Math.min(
        availableAbove,
        availableAboveInBoundary,
      );

      const overflowsViewportBelow = availableBelow < menuHeight + 6;
      const exceedsTableBoundary =
        Boolean(boundaryRect) &&
        rowIndex > 0 &&
        rect.bottom + menuHeight + 8 > boundaryRect!.bottom;

      const openUpward =
        (exceedsTableBoundary && effectiveAvailableAbove >= menuHeight + 4) ||
        (overflowsViewportBelow && availableAbove > availableBelow);

      const maxHeight = Math.max(
        120,
        Math.floor(openUpward ? availableAbove - 4 : availableBelow - 4),
      );
      const right = Math.max(
        12,
        Math.min(
          window.innerWidth - rect.right,
          Math.max(12, window.innerWidth - menuWidth - 12),
        ),
      );

      setCoords({
        ...(openUpward
          ? { bottom: Math.max(bottomMargin, window.innerHeight - rect.top + 6) }
          : {
              top: Math.max(
                topMargin,
                Math.min(window.innerHeight - bottomMargin - 40, rect.bottom + 6),
              ),
            }),
        right,
        maxHeight,
      });
    }

    updatePosition();
    const observer =
      typeof ResizeObserver !== "undefined" && menuRef.current
        ? new ResizeObserver(() => updatePosition())
        : null;
    if (observer && menuRef.current) {
      observer.observe(menuRef.current);
    }
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [open, anchorRef, estimatedHeight]);

  useEffect(() => {
    if (!open) return;

    function handleMouseDown(event: MouseEvent) {
      const target = event.target as Node;
      if (
        menuRef.current?.contains(target) ||
        anchorRef.current?.contains(target)
      ) {
        return;
      }
      onClose();
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, anchorRef, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      onClick={(e) => e.stopPropagation()}
      style={{
        position: "fixed",
        top: coords?.top,
        bottom: coords?.bottom,
        right: coords?.right ?? 16,
        zIndex: 60,
        maxHeight: coords?.maxHeight ?? "calc(100vh - 24px)",
        overflowY: "auto",
        visibility: coords ? "visible" : "hidden",
      }}
      className={className}
    >
      {children}
    </div>,
    document.body,
  );
}
