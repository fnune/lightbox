export interface Coordinates {
  latitude: number;
  longitude: number;
}

export type PastedPlace =
  | ({ kind: "place" } & Coordinates)
  | { kind: "short link" }
  | { kind: "nothing" };

const number = "[-+]?\\d+(?:\\.\\d+)?";
const comma = `(${number}),\\s*(${number})`;
const separated = `(${number})(?:,\\s*|\\s+)(${number})`;

const shortLinks =
  /^https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs)\b/i;

const patterns: { pattern: RegExp; longitudeFirst?: true }[] = [
  { pattern: new RegExp(`!3d(${number})!4d(${number})`) },
  { pattern: new RegExp(`@${comma}`) },
  { pattern: new RegExp(`[?&](?:q|query|ll)=${separated}(?:[&#]|$)`) },
  { pattern: new RegExp(`[?&]mlat=(${number})&(?:amp;)?mlon=(${number})`) },
  {
    pattern: new RegExp(`[?&]mlon=(${number})&(?:amp;)?mlat=(${number})`),
    longitudeFirst: true,
  },
  { pattern: new RegExp(`#map=\\d+(?:\\.\\d+)?/(${number})/(${number})`) },
  { pattern: new RegExp(`^geo:${comma}`, "i") },
  { pattern: new RegExp(`^${separated}$`) },
];

function decoded(text: string): string {
  try {
    return decodeURIComponent(text.replaceAll("+", " "));
  } catch {
    return text;
  }
}

export function inRange({ latitude, longitude }: Coordinates): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
  );
}

export function readCoordinates(pasted: string): PastedPlace {
  const text = pasted.trim();
  if (shortLinks.test(text)) return { kind: "short link" };
  const readable = decoded(text);
  for (const { pattern, longitudeFirst } of patterns) {
    const found = readable.match(pattern);
    if (!found) continue;
    const first = Number(found[1]);
    const second = Number(found[2]);
    const place = longitudeFirst
      ? { latitude: second, longitude: first }
      : { latitude: first, longitude: second };
    return inRange(place) ? { kind: "place", ...place } : { kind: "nothing" };
  }
  return { kind: "nothing" };
}
