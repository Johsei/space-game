// Edge conversion between a Date and the "YYYY-MM-DDTHH:mm" text of a datetime-local
// field, in the device's time zone.

const pad = (n: number) => String(n).padStart(2, "0");

export function toLocalInput(d: Date): string {
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}`
  );
}

/** `undefined` for incomplete or invalid text. */
export function fromLocalInput(text: string): Date | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(text);
  if (m === null) return undefined;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const date = new Date(y, mo - 1, d, h, mi);
  return date.getMonth() === mo - 1 && date.getDate() === d ? date : undefined;
}

/** Tomorrow at hh:mm local time, the default arrival ("Ankunft morgen 19:30"). */
export function tomorrowAt(now: Date, hours: number, minutes: number): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, hours, minutes);
}
