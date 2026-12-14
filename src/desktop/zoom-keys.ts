export interface KeyInput {
  type: string;
  code: string;
  shift: boolean;
  control: boolean;
  meta: boolean;
  alt: boolean;
}

export function isResetZoom(input: KeyInput): boolean {
  return (
    input.type === "keyDown" &&
    input.code === "Digit0" &&
    input.shift &&
    (input.control || input.meta) &&
    !input.alt
  );
}
