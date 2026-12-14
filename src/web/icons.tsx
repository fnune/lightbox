import type { ReactNode } from "react";
import type { SortKey } from "./sorting";

function Icon({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <svg
      className={className ? `icon ${className}` : "icon"}
      viewBox="0 0 16 16"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function Chevron() {
  return (
    <Icon className="chevron">
      <path d="M4.5 6.5 8 10l3.5-3.5" />
    </Icon>
  );
}

export function Check() {
  return (
    <Icon className="check">
      <path d="m3.5 8.5 3 3 6-7" />
    </Icon>
  );
}

const sortPaths: Record<SortKey, string> = {
  time: "M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM8 4.5V8l2.5 1.5",
  rating:
    "M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z",
  name: "M1.5 13 5 3l3.5 10M2.7 9.5h4.6M12.5 3v10M10.5 11l2 2 2-2",
};

export function SortIcon({ by }: { by: SortKey }) {
  return (
    <Icon>
      <path d={sortPaths[by]} />
    </Icon>
  );
}
