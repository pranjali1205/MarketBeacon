export type MarketCalendar = 'US_EQUITIES';
export type MarketDayType = 'TRADING_SESSION' | 'EARLY_CLOSE' | 'WEEKEND' | 'MARKET_HOLIDAY';
export interface MarketDay { date: string; type: MarketDayType; name: string | null }

const iso = (date: Date) => date.toISOString().slice(0, 10);
const utc = (year: number, month: number, date: number) => new Date(Date.UTC(year, month, date));
const addDays = (date: Date, days: number) => { const next = new Date(date); next.setUTCDate(next.getUTCDate() + days); return next; };
const observed = (date: Date) => date.getUTCDay() === 6 ? addDays(date, -1) : date.getUTCDay() === 0 ? addDays(date, 1) : date;
const nthWeekday = (year: number, month: number, weekday: number, nth: number) => { const first = utc(year, month, 1); return utc(year, month, 1 + ((7 + weekday - first.getUTCDay()) % 7) + (nth - 1) * 7); };
const lastWeekday = (year: number, month: number, weekday: number) => { const last = utc(year, month + 1, 0); return utc(year, month, last.getUTCDate() - ((7 + last.getUTCDay() - weekday) % 7)); };

// Meeus/Jones/Butcher Gregorian Easter algorithm; NYSE closes on Good Friday.
const easter = (year: number) => {
  const a = year % 19; const b = Math.floor(year / 100); const c = year % 100; const d = Math.floor(b / 4); const e = b % 4;
  const f = Math.floor((b + 8) / 25); const g = Math.floor((b - f + 1) / 3); const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4); const k = c % 4; const l = (32 + 2 * e + 2 * i - h - k) % 7; const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); const day = ((h + l - 7 * m + 114) % 31) + 1;
  return utc(year, month - 1, day);
};

const exceptionalClosures = new Map<string, string>([
  ['1994-04-27', 'National day of mourning — Richard Nixon'],
  ['2001-09-11', 'September 11 closure'], ['2001-09-12', 'September 11 closure'], ['2001-09-13', 'September 11 closure'], ['2001-09-14', 'September 11 closure'],
  ['2004-06-11', 'National day of mourning — Ronald Reagan'], ['2007-01-02', 'National day of mourning — Gerald Ford'],
  ['2012-10-29', 'Hurricane Sandy'], ['2012-10-30', 'Hurricane Sandy'], ['2018-12-05', 'National day of mourning — George H. W. Bush']
]);

function holidays(year: number) {
  const values = new Map<string, string>(); const add = (date: Date, name: string) => values.set(iso(date), name);
  add(observed(utc(year, 0, 1)), "New Year's Day");
  // A Saturday New Year can be observed in the preceding calendar year.
  add(observed(utc(year + 1, 0, 1)), "New Year's Day");
  if (year >= 1998) add(nthWeekday(year, 0, 1, 3), 'Martin Luther King Jr. Day');
  add(nthWeekday(year, 1, 1, 3), "Washington's Birthday");
  add(addDays(easter(year), -2), 'Good Friday');
  add(lastWeekday(year, 4, 1), 'Memorial Day');
  if (year >= 2022) add(observed(utc(year, 5, 19)), 'Juneteenth National Independence Day');
  add(observed(utc(year, 6, 4)), 'Independence Day');
  add(nthWeekday(year, 8, 1, 1), 'Labor Day');
  add(nthWeekday(year, 10, 4, 4), 'Thanksgiving Day');
  add(observed(utc(year, 11, 25)), 'Christmas Day');
  for (const [date, name] of exceptionalClosures) if (date.startsWith(`${year}-`)) values.set(date, name);
  return values;
}

function earlyCloses(year: number, closed: Map<string, string>) {
  const values = new Map<string, string>();
  const thanksgiving = nthWeekday(year, 10, 4, 4); const blackFriday = addDays(thanksgiving, 1);
  if (!closed.has(iso(blackFriday))) values.set(iso(blackFriday), 'Day after Thanksgiving early close');
  const christmasEve = utc(year, 11, 24);
  if (christmasEve.getUTCDay() >= 1 && christmasEve.getUTCDay() <= 4 && !closed.has(iso(christmasEve))) values.set(iso(christmasEve), 'Christmas Eve early close');
  const independenceClosure = observed(utc(year, 6, 4));
  let prior = addDays(independenceClosure, -1); while (prior.getUTCDay() === 0 || prior.getUTCDay() === 6 || closed.has(iso(prior))) prior = addDays(prior, -1);
  values.set(iso(prior), 'Pre-Independence Day early close');
  return values;
}

export function classifyMarketDate(value: string, market: MarketCalendar = 'US_EQUITIES'): MarketDay {
  if (market !== 'US_EQUITIES' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Unsupported market or invalid calendar date.');
  const date = new Date(`${value}T00:00:00.000Z`); if (iso(date) !== value) throw new Error('Invalid calendar date.');
  if (date.getUTCDay() === 0 || date.getUTCDay() === 6) return { date: value, type: 'WEEKEND', name: null };
  const closed = holidays(date.getUTCFullYear()); const holiday = closed.get(value); if (holiday) return { date: value, type: 'MARKET_HOLIDAY', name: holiday };
  const early = earlyCloses(date.getUTCFullYear(), closed).get(value); if (early) return { date: value, type: 'EARLY_CLOSE', name: early };
  return { date: value, type: 'TRADING_SESSION', name: null };
}

export function getExpectedTradingSessions(startDate: string, endDate: string, market: MarketCalendar = 'US_EQUITIES'): string[] {
  if (startDate > endDate) throw new Error('Trading-calendar start must not be after end.');
  const result: string[] = [];
  for (let date = new Date(`${startDate}T00:00:00.000Z`), end = new Date(`${endDate}T00:00:00.000Z`); date <= end; date = addDays(date, 1)) {
    const value = iso(date); const classification = classifyMarketDate(value, market);
    if (classification.type === 'TRADING_SESSION' || classification.type === 'EARLY_CLOSE') result.push(value);
  }
  return result;
}

export function getTradingSessionWindow(evaluationDate: string, before: number, after: number, market: MarketCalendar = 'US_EQUITIES') {
  const previous: string[] = []; let cursor = addDays(new Date(`${evaluationDate}T00:00:00.000Z`), -1);
  while (previous.length < before) { const value = iso(cursor); const item = classifyMarketDate(value, market); if (item.type === 'TRADING_SESSION' || item.type === 'EARLY_CLOSE') previous.unshift(value); cursor = addDays(cursor, -1); }
  const current = classifyMarketDate(evaluationDate, market); if (current.type !== 'TRADING_SESSION' && current.type !== 'EARLY_CLOSE') return [];
  const next: string[] = []; cursor = addDays(new Date(`${evaluationDate}T00:00:00.000Z`), 1);
  while (next.length < after) { const value = iso(cursor); const item = classifyMarketDate(value, market); if (item.type === 'TRADING_SESSION' || item.type === 'EARLY_CLOSE') next.push(value); cursor = addDays(cursor, 1); }
  return [...previous, evaluationDate, ...next];
}
