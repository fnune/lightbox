import type { CSSProperties } from "react";
import type { Rotation } from "../shared/edit";
import { turnedSides } from "../shared/turning";

export function turnedStyle(
  rotation: Rotation,
  flipped: boolean,
  shownRatio: number,
): CSSProperties {
  const sideways = turnedSides(rotation);
  return {
    position: "absolute",
    top: "50%",
    left: "50%",
    width: sideways ? `${100 / shownRatio}%` : "100%",
    height: sideways ? `${100 * shownRatio}%` : "100%",
    transform: `translate(-50%, -50%)${flipped ? " scaleX(-1)" : ""}${rotation === 0 ? "" : ` rotate(${rotation}deg)`}`,
  };
}
