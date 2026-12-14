const ready = /^Lightbox is open at (http:\/\/localhost:\d+)$/;

export function addressIn(line: string): string | null {
  return ready.exec(line)?.[1] ?? null;
}

export function isOwnPage(url: string, address: string): boolean {
  return URL.parse(url)?.origin === new URL(address).origin;
}
