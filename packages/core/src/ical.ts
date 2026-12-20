import { shiftCalendarDay, type CalendarItem } from './calendar.js';

function escapeText(text: string) {
  return text
    .replaceAll('\\', '\\\\')
    .replace(/\r\n?|\n/g, '\\n')
    .replace(/[,;]/g, (character) => '\\' + character);
}

// Every continuation's leading space counts against its 75-octet allowance.
function fold(line: string) {
  let bytes = 0,
    result = '';
  for (const char of line) {
    const code = char.codePointAt(0)!;
    const size = code <= 127 ? 1 : code <= 2047 ? 2 : code <= 65535 ? 3 : 4;
    if (bytes + size > 75) {
      result += '\r\n ';
      bytes = 1;
    }
    result += char;
    bytes += size;
  }
  return result;
}

export function buildICalendar(items: readonly CalendarItem[], generatedAt = new Date()) {
  const stamp = generatedAt
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d+Z$/, 'Z');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SproutScout//Garden Plan//EN',
    'CALSCALE:GREGORIAN',
  ];
  for (const item of items) {
    if (item.kind === 'frost') continue;
    lines.push(
      'BEGIN:VEVENT',
      'UID:' + escapeText(item.id) + '@sproutscout.local',
      'DTSTAMP:' + stamp,
      'DTSTART;VALUE=DATE:' + item.start.replaceAll('-', ''),
      'DTEND;VALUE=DATE:' + shiftCalendarDay(item.end, 1).replaceAll('-', ''),
      'SUMMARY:' + escapeText(item.title),
      'END:VEVENT',
    );
  }
  return [...lines, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}
