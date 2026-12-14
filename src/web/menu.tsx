import { type KeyboardEvent, type ReactNode, useEffect, useRef } from "react";

const steps: Record<string, (index: number, count: number) => number> = {
  ArrowDown: (index, count) => (index + 1) % count,
  ArrowUp: (index, count) => (index - 1 + count) % count,
  Home: () => 0,
  End: (_, count) => count - 1,
};

export function Menu({
  label,
  className,
  isOpen,
  onOpenChange,
  children,
}: {
  label: ReactNode;
  className?: string;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) onOpenChange(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [isOpen, onOpenChange]);

  const items = () => [
    ...(root.current?.querySelectorAll<HTMLButtonElement>(
      '[role="menu"] button:not(:disabled)',
    ) ?? []),
  ];
  const move = (event: KeyboardEvent) => {
    if (event.key === "Escape") return;
    event.stopPropagation();
    const step = steps[event.key];
    if (!step) return;
    event.preventDefault();
    const all = items();
    const index = all.indexOf(document.activeElement as HTMLButtonElement);
    all[step(index, all.length)]?.focus();
  };

  return (
    <div className="menu" ref={root}>
      <button
        type="button"
        className={className}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => onOpenChange(!isOpen)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown") return;
          event.preventDefault();
          event.stopPropagation();
          onOpenChange(true);
          requestAnimationFrame(() => items()[0]?.focus());
        }}
      >
        {label}
      </button>
      {isOpen && (
        <div className="popover" role="menu" tabIndex={-1} onKeyDown={move}>
          {children}
        </div>
      )}
    </div>
  );
}

export function MenuItem({
  onSelect,
  icon,
  children,
}: {
  onSelect: () => void;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      className="menu-item"
      onClick={onSelect}
    >
      {icon}
      {children}
    </button>
  );
}
