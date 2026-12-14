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

export function Folder() {
  return (
    <Icon>
      <path d="M2 4.5c0-.6.4-1 1-1h3.2l1.5 1.6H13c.6 0 1 .4 1 1v6.4c0 .6-.4 1-1 1H3c-.6 0-1-.4-1-1z" />
    </Icon>
  );
}

export function FolderPlus() {
  return (
    <Icon>
      <path d="M14 8V6.1c0-.6-.4-1-1-1H7.7L6.2 3.5H3c-.6 0-1 .4-1 1v7.4c0 .6.4 1 1 1h6" />
      <path d="M12.5 10v4M10.5 12h4" />
    </Icon>
  );
}

export function Sliders() {
  return (
    <Icon>
      <path d="M2.5 4.5h6m3 0h2M2.5 11.5h2m3 0h6" />
      <circle cx="10" cy="4.5" r="1.5" />
      <circle cx="6" cy="11.5" r="1.5" />
    </Icon>
  );
}

export function Copies() {
  return (
    <Icon>
      <rect x="5.5" y="5.5" width="8" height="8" rx="1" />
      <path d="M10.5 3.5v-.5c0-.6-.4-1-1-1H3c-.6 0-1 .4-1 1v6.5c0 .6.4 1 1 1h.5" />
    </Icon>
  );
}

export function Sparkle() {
  return (
    <Icon>
      <path d="M8 2.5c.4 2.7 1.8 4.1 4.5 4.5-2.7.4-4.1 1.8-4.5 4.5-.4-2.7-1.8-4.1-4.5-4.5 2.7-.4 4.1-1.8 4.5-4.5zM12.5 11v3M11 12.5h3" />
    </Icon>
  );
}

export function Keyboard() {
  return (
    <Icon>
      <rect x="1.5" y="4" width="13" height="8" rx="1.5" />
      <path d="M4.5 6.8h.01M7 6.8h.01M9.5 6.8h.01M12 6.8h.01M5.5 9.5h5" />
    </Icon>
  );
}
