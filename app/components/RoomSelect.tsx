"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Users, X } from "lucide-react";
import type { RoomInfo } from "@/lib/types";

export interface RoomSelectProps {
  id?: string;
  labelledBy?: string;
  sheetTitle: string;
  rooms: readonly RoomInfo[];
  value: string;
  onChange: (value: string) => void;
  showCapacity?: boolean;
  allOptionLabel?: string;
  required?: boolean;
  size?: "md" | "sm";
  className?: string;
}

interface OptionItem {
  id: string;
  name: string;
  capacity: number | null;
}

interface PopoverStyle {
  left: number;
  width: number;
  maxHeight: number;
  top?: number;
  bottom?: number;
}

export function RoomSelect({
  id,
  labelledBy,
  sheetTitle,
  rooms,
  value,
  onChange,
  showCapacity = false,
  allOptionLabel,
  required = false,
  size = "md",
  className = "",
}: RoomSelectProps) {
  const [open, setOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [popoverStyle, setPopoverStyle] = useState<PopoverStyle | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const listboxId = useId();
  const titleId = useId();
  const valueId = useId();

  useEffect(() => {
    setMounted(true);
  }, []);

  const options = useMemo<OptionItem[]>(() => {
    const list: OptionItem[] = [];
    if (allOptionLabel) {
      list.push({ id: "all", name: allOptionLabel, capacity: null });
    }
    for (const r of rooms) {
      list.push({ id: r.id, name: r.name, capacity: r.capacity });
    }
    return list;
  }, [allOptionLabel, rooms]);

  const selectedIndex = useMemo(
    () => options.findIndex((o) => o.id === value),
    [options, value],
  );
  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === value),
    [rooms, value],
  );
  const displayName =
    allOptionLabel && value === "all"
      ? allOptionLabel
      : (selectedRoom?.name ?? value);

  const closePanel = useCallback((restoreFocus = false) => {
    setOpen(false);
    setActiveIndex(-1);
    if (restoreFocus) {
      requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }, []);

  const updatePopoverPosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > window.innerHeight) {
      setOpen(false);
      return;
    }
    const width = Math.min(Math.max(rect.width, 320), window.innerWidth - 16);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const neededHeight = Math.min(options.length * 64 + 16, 360);

    if (spaceBelow < neededHeight && spaceAbove > spaceBelow) {
      setPopoverStyle({
        left,
        width,
        bottom: window.innerHeight - rect.top + 6,
        maxHeight: Math.max(180, rect.top - 16),
      });
    } else {
      setPopoverStyle({
        left,
        width,
        top: rect.bottom + 6,
        maxHeight: Math.max(180, window.innerHeight - rect.bottom - 16),
      });
    }
  }, [options.length]);

  const openPanel = useCallback(() => {
    const mobile = window.matchMedia("(max-width: 639px)").matches;
    setIsMobile(mobile);
    if (!mobile) {
      updatePopoverPosition();
    }
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
    setOpen(true);
  }, [selectedIndex, updatePopoverPosition]);

  // Keep mobile/desktop mode synced when viewport resizes while open.
  useEffect(() => {
    if (!open) return;
    const mq = window.matchMedia("(max-width: 639px)");
    const handleResize = () => {
      setIsMobile(mq.matches);
      if (!mq.matches) {
        updatePopoverPosition();
      }
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [open, updatePopoverPosition]);

  // Reposition desktop popover on scroll (capture phase catches nested scroll containers).
  useEffect(() => {
    if (!open || isMobile) return;
    updatePopoverPosition();
    const handleScroll = (e: Event) => {
      if (panelRef.current && e.target instanceof Node && panelRef.current.contains(e.target)) {
        return;
      }
      updatePopoverPosition();
    };
    window.addEventListener("scroll", handleScroll, true);
    return () => window.removeEventListener("scroll", handleScroll, true);
  }, [open, isMobile, updatePopoverPosition]);

  // Lock body scroll while mobile bottom sheet is open and always restore prior value.
  useEffect(() => {
    if (!open || !isMobile) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open, isMobile]);

  // Outside click closes desktop popover.
  useEffect(() => {
    if (!open || isMobile) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      closePanel(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
    };
  }, [open, isMobile, closePanel]);

  // Keyboard navigation while open.
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closePanel(true);
        return;
      }
      if (e.key === "Tab") {
        // back to the trigger: the list is portaled, so tabbing on from it would leave the dialog
        e.preventDefault();
        closePanel(true);
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => {
          const next = options.length === 0 ? -1 : (prev + 1) % options.length;
          requestAnimationFrame(() => optionRefs.current[next]?.focus());
          return next;
        });
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) => {
          const next = options.length === 0 ? -1 : (prev - 1 + options.length) % options.length;
          requestAnimationFrame(() => optionRefs.current[next]?.focus());
          return next;
        });
        return;
      }
      if (e.key === "Home") {
        e.preventDefault();
        setActiveIndex(0);
        requestAnimationFrame(() => optionRefs.current[0]?.focus());
        return;
      }
      if (e.key === "End") {
        e.preventDefault();
        const last = options.length - 1;
        setActiveIndex(last);
        requestAnimationFrame(() => optionRefs.current[last]?.focus());
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, options.length, closePanel]);

  // Focus active/selected option when panel opens.
  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const el = optionRefs.current[activeIndex];
    if (el && document.activeElement !== el) {
      el.focus({ preventScroll: true });
    }
    // Only on open transition to avoid stealing focus during mouse hover.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleSelect = (nextValue: string) => {
    onChange(nextValue);
    closePanel(true);
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (open) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openPanel();
    }
  };

  const renderOptions = () =>
    options.map((opt, idx) => {
      const isSelected = opt.id === value;
      return (
        <button
          key={opt.id}
          ref={(el) => {
            optionRefs.current[idx] = el;
          }}
          type="button"
          role="option"
          aria-selected={isSelected}
          onClick={() => handleSelect(opt.id)}
          className={`w-full flex items-start justify-between gap-3 px-3.5 py-3 rounded-xl text-left transition-colors min-h-[44px] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#582c83] ${
            isSelected
              ? "bg-[#f5f0fa] border border-[#582c83]/30 text-[#18181b]"
              : "bg-white border border-transparent hover:bg-[#faf9fd] text-[#18181b]"
          }`}
        >
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-bold leading-snug whitespace-normal break-words">
              {opt.name}
            </span>
            {opt.capacity != null && (
              <span
                className={`mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-xs font-semibold ${
                  isSelected
                    ? "bg-white border-[#582c83]/25 text-[#582c83]"
                    : "bg-[#f8f8fc] border-[#e4e2ea] text-[#52525b]"
                }`}
              >
                <Users className="w-3 h-3 shrink-0" aria-hidden="true" />
                สูงสุด {opt.capacity} คน
              </span>
            )}
          </span>
          <span className="w-4 shrink-0 mt-0.5 flex items-center justify-center">
            {isSelected && <Check className="w-4 h-4 text-[#582c83]" aria-hidden="true" />}
          </span>
        </button>
      );
    });

  const panelContent =
    open && mounted
      ? isMobile
        ? createPortal(
            <div className="fixed inset-0 z-[65] flex items-end justify-center">
              <div
                className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
                aria-hidden="true"
                onClick={() => closePanel(true)}
              />
              <div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                className="relative z-10 w-full max-h-[80dvh] flex flex-col rounded-t-3xl bg-white border-t border-[#e4e2ea] shadow-[0_-12px_40px_rgba(24,24,27,0.18)] t-modal-in pb-[max(0.75rem,env(safe-area-inset-bottom))]"
              >
                <div className="pt-2.5 pb-1 flex justify-center shrink-0" aria-hidden="true">
                  <span className="w-10 h-1 rounded-full bg-[#d4d4d8]" />
                </div>
                <div className="flex items-center justify-between gap-2 px-4 pb-2 border-b border-[#e4e2ea] shrink-0">
                  <h2 id={titleId} className="text-sm font-bold text-[#18181b] truncate">
                    {sheetTitle}
                  </h2>
                  <button
                    type="button"
                    onClick={() => closePanel(true)}
                    aria-label="ปิด"
                    className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] -mr-2 rounded-xl text-[#52525b] hover:bg-[#f5f0fa] hover:text-[#582c83] transition-colors cursor-pointer"
                  >
                    <X className="w-5 h-5" aria-hidden="true" />
                  </button>
                </div>
                <div
                  id={listboxId}
                  role="listbox"
                  aria-labelledby={titleId}
                  className="overflow-y-auto px-3 py-2 space-y-1.5"
                >
                  {renderOptions()}
                </div>
              </div>
            </div>,
            document.body,
          )
        : popoverStyle
          ? createPortal(
              <div
                ref={panelRef}
                id={listboxId}
                role="listbox"
                aria-labelledby={labelledBy}
                style={{
                  position: "fixed",
                  left: popoverStyle.left,
                  width: popoverStyle.width,
                  maxHeight: popoverStyle.maxHeight,
                  ...(popoverStyle.top !== undefined ? { top: popoverStyle.top } : {}),
                  ...(popoverStyle.bottom !== undefined ? { bottom: popoverStyle.bottom } : {}),
                }}
                className="z-[65] rounded-2xl bg-white border border-[#e4e2ea] shadow-[0_12px_32px_rgba(24,24,27,0.14)] p-2 overflow-y-auto space-y-1 t-modal-in"
              >
                {renderOptions()}
              </div>,
              document.body,
            )
          : null
      : null;

  return (
    <div className={className || "w-full"}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-labelledby={labelledBy ? `${labelledBy} ${valueId}` : undefined}
        aria-required={required || undefined}
        onClick={() => (open ? closePanel(false) : openPanel())}
        onKeyDown={handleTriggerKeyDown}
        className={`w-full flex items-center justify-between gap-2.5 text-left rounded-xl border bg-white touch-target transition-colors cursor-pointer shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#582c83] ${
          size === "sm" ? "px-3 py-2" : "px-3.5 py-2.5"
        } ${open ? "border-[#582c83]" : "border-[#e4e2ea] hover:border-[#c7c0d6]"}`}
      >
        <span id={valueId} className="flex-1 min-w-0">
          <span
            className={`block whitespace-normal break-words leading-snug text-[#18181b] ${
              size === "sm" ? "text-xs font-medium" : "text-sm font-bold"
            }`}
          >
            {displayName}
          </span>
          {showCapacity && selectedRoom && (
            <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-[#582c83]">
              <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ความจุสูงสุด {selectedRoom.capacity} คน
            </span>
          )}
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-[#52525b] transition-transform duration-200 ${
            open ? "rotate-180 text-[#582c83]" : ""
          }`}
          aria-hidden="true"
        />
      </button>
      {panelContent}
    </div>
  );
}
