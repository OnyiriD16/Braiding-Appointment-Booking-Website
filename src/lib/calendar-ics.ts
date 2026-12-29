export type CalendarEvent = {
  id: string;
  date: string;
  time: string;
  summary: string;
  description: string;
  updatedAt: string;
  status?: "CONFIRMED" | "TENTATIVE" | "CANCELLED";
};

const londonTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function asUtcMilliseconds(date: string, time: string) {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.slice(0, 5).split(":").map(Number);
  const target = Date.UTC(year, month - 1, day, hour, minute, 0);
  let candidate = target;

  // Convert London wall time to UTC so daylight saving changes are respected.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = Object.fromEntries(londonTime.formatToParts(new Date(candidate)).map((part) => [part.type, part.value]));
    const represented = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
    candidate += target - represented;
  }
  return candidate;
}

function utcStamp(value: number) {
  return new Date(value).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function escapeText(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

function foldLine(line: string) {
  const parts: string[] = [];
  let current = "";
  let octets = 0;
  for (const character of line) {
    const size = Buffer.byteLength(character, "utf8");
    if (octets + size > 75) {
      parts.push(current);
      current = ` ${character}`;
      octets = 1 + size;
    } else {
      current += character;
      octets += size;
    }
  }
  parts.push(current);
  return parts.join("\r\n");
}

export function createCalendarFile(events: CalendarEvent[], calendarName: string) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Braids by Zeina//Appointment Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(calendarName)}`,
  ];

  for (const event of events) {
    const start = asUtcMilliseconds(event.date, event.time);
    const updated = Date.parse(event.updatedAt);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${event.id}@braidsbyzeina.com`,
      `DTSTAMP:${utcStamp(Date.now())}`,
      `LAST-MODIFIED:${utcStamp(Number.isFinite(updated) ? updated : Date.now())}`,
      `DTSTART:${utcStamp(start)}`,
      // Service durations have not been confirmed, so calendar blocks use a one-hour estimate.
      `DTEND:${utcStamp(start + 60 * 60 * 1000)}`,
      `SUMMARY:${escapeText(event.summary)}`,
      `DESCRIPTION:${escapeText(event.description)}`,
      `STATUS:${event.status ?? "CONFIRMED"}`,
      "END:VEVENT",
    );
  }

  lines.push("END:VCALENDAR");
  return `${lines.map(foldLine).join("\r\n")}\r\n`;
}
