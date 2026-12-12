export function timedName(photo: {
  name: string;
  takenAt: string | null;
}): string {
  const time = photo.takenAt?.match(
    /^(\d{4})[-:](\d{2})[-:](\d{2})[T ](\d{2}):(\d{2}):(\d{2})/,
  );
  if (!time) return photo.name;
  const [, year, month, day, hours, minutes, seconds] = time;
  return `${year}-${month}-${day}_${hours}-${minutes}-${seconds}_${photo.name}`;
}
