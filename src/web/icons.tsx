import type { ReactNode } from "react";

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
