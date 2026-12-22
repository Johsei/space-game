// Reminders without a server: the voyage as a calendar file (iCalendar, RFC 5545). A web app
// cannot wake an iPhone on its own before AP-08, but the calendar can. The core says when the
// ship's computer will call, the file never says why.

export interface Reminder {
  start: Date;
  end: Date;
  title: string;
  text: string;
  /** Rings at `start`, moved out of the quiet hours. */
  alarm: boolean;
}

export interface Quiet {
  quietFrom: number;
  quietTo: number;
}

/** Whether a local time lies in the quiet hours (may span midnight). */
export function isQuiet(d: Date, q: Quiet): boolean {
  const h = d.getHours() + d.getMinutes() / 60;
  return q.quietFrom <= q.quietTo
    ? h >= q.quietFrom && h < q.quietTo
    : h >= q.quietFrom || h < q.quietTo;
}

/** The end of the quiet hours after `d`. */
function morning(d: Date, q: Quiet): Date {
  const m = new Date(d);
  m.setHours(q.quietTo, 0, 0, 0);
  if (m <= d) m.setDate(m.getDate() + 1);
  return m;
}

/** A reminder for a question open from `at` to `until`. In the quiet hours it waits for the
 *  morning; if the question is closed by then, there is none: the default takes care of it. */
export function callReminder(at: Date, until: Date, ship: string, q: Quiet): Reminder | undefined {
  const start = isQuiet(at, q) ? morning(at, q) : at;
  if (start >= until) return undefined;
  return {
    start,
    end: until,
    title: `${ship}: Der Bordcomputer hat eine Frage`,
    text: "Kein Muss: Ohne Antwort nimmt er die sichere Lösung.",
    alarm: true,
  };
}

/** The arrival: in the calendar in any case, but it only rings outside the quiet hours. */
export function arrivalReminder(at: Date, ship: string, place: string, q: Quiet): Reminder {
  return {
    start: at,
    end: new Date(at.getTime() + 15 * 60_000),
    title: `${ship}: Ankunft an ${place}`,
    text: "Das Schiff dockt von selbst an.",
    alarm: !isQuiet(at, q),
  };
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
const escape = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");

/** Lines longer than 75 octets are folded (RFC 5545, 3.1). */
function fold(line: string): string {
  const out: string[] = [];
  let part = "";
  let bytes = 0;
  for (const c of line) {
    const n = new TextEncoder().encode(c).length;
    if (bytes + n > 74) {
      out.push(part);
      part = " ";
      bytes = 1;
    }
    part += c;
    bytes += n;
  }
  out.push(part);
  return out.join("\r\n");
}

export function calendarFile(reminders: Reminder[], created: Date): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Lichtminuten//Bordcomputer//DE"];
  for (const r of reminders) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${stamp(r.start)}-${r.title.length}@lichtminuten`,
      `DTSTAMP:${stamp(created)}`,
      `DTSTART:${stamp(r.start)}`,
      `DTEND:${stamp(r.end)}`,
      `SUMMARY:${escape(r.title)}`,
      `DESCRIPTION:${escape(r.text)}`,
      "TRANSP:TRANSPARENT",
    );
    if (r.alarm) {
      lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escape(r.title)}`, "TRIGGER:PT0M", "END:VALARM");
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR", "");
  return lines.map(fold).join("\r\n");
}

/** Hand a file to the player: the share sheet where there is one (iPhone, also from the home
 *  screen, where downloads are unreliable), else a download. */
export async function handOver(name: string, type: string, text: string): Promise<void> {
  const file = new File([text], name, { type });
  if (navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if ((e as Error).name === "AbortError") return; // closed by the player
    }
  }
  download(name, type, text);
}

function download(name: string, type: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
