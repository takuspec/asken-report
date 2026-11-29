const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

/** "YYYY-MM-DD" をローカル日付として扱う（タイムゾーンずれを避ける） */
export function parseDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function formatJaDate(s: string): string {
  const d = parseDate(s);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

export function weekdayJa(s: string): string {
  return WEEKDAYS[parseDate(s).getDay()];
}
