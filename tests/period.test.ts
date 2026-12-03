/** Det centrale datomodul: presets, sammenligninger, igangværende perioder, skudår, Black Friday og manglende data. */
import { describe, expect, it } from 'vitest';
import {
  blackFriday, blackWeek, compareUnavailable, cyberMonday, formatRange, monthLength, parseDate, quarterRange, resolvePeriod, todayInCopenhagen, yearBefore,
  type CompareSpec, type PeriodContext, type PeriodSpec,
} from '../demo/src/app/period.ts';

const ctx = (today: string, dataFrom = '2025-01-01'): PeriodContext => ({ today, dataFrom });
const previous: CompareSpec = { kind: 'previous' };
const lastYear: CompareSpec = { kind: 'same-last-year' };
const NOV = ctx('2026-11-22');
const run = (period: PeriodSpec, compare: CompareSpec = previous, context: PeriodContext = NOV) => resolvePeriod(period, compare, context);

describe('dagens dato i Europe/Copenhagen', () => {
  it('følger dansk tid omkring midnat, sommer- og vintertid', () => {
    expect(todayInCopenhagen(new Date('2026-03-28T23:30:00Z'))).toBe('2026-03-29');
    expect(todayInCopenhagen(new Date('2026-07-01T22:30:00Z'))).toBe('2026-07-02');
    expect(todayInCopenhagen(new Date('2026-07-01T21:30:00Z'))).toBe('2026-07-01');
    expect(todayInCopenhagen(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
  });
});

describe('kalender: skudår, månedslængder og datoer', () => {
  it('29. februar findes kun i skudår, og bliver 28. året før', () => {
    expect([2024, 2025, 2028, 2100, 2000].map((y) => monthLength(y, 2))).toEqual([29, 28, 29, 28, 29]);
    expect(yearBefore('2024-02-29')).toBe('2023-02-28');
    expect(yearBefore('2025-03-31')).toBe('2024-03-31');
    expect(parseDate('2025-02-29')).toBeNull();
    expect(parseDate('2024-02-29')).toEqual({ year: 2024, month: 2, day: 29 });
  });
  it('kvartalerne har de rigtige datoer og længder', () => {
    expect(quarterRange(2026, 1)).toEqual({ from: '2026-01-01', to: '2026-03-31' });
    expect(quarterRange(2026, 2)).toEqual({ from: '2026-04-01', to: '2026-06-30' });
    expect(quarterRange(2026, 3)).toEqual({ from: '2026-07-01', to: '2026-09-30' });
    expect(quarterRange(2028, 4)).toEqual({ from: '2028-10-01', to: '2028-12-31' });
  });
  it('formaterer datoer som resten af appen', () => {
    expect(formatRange({ from: '2026-11-01', to: '2026-11-22' })).toBe('1.–22. nov. 2026');
    expect(formatRange({ from: '2026-10-01', to: '2026-11-22' })).toBe('1. okt. til 22. nov. 2026');
    expect(formatRange({ from: '2025-12-30', to: '2026-01-02' })).toBe('30. dec. 2025 til 2. jan. 2026');
    expect(formatRange({ from: '2026-11-22', to: '2026-11-22' })).toBe('22. nov. 2026');
  });
});

describe('Black Friday, Black Week og Cyber Monday pr. år', () => {
  it('Black Friday er dagen efter fjerde torsdag i november', () => {
    expect(blackFriday(2025)).toBe('2025-11-28');
    expect(blackFriday(2026)).toBe('2026-11-27');
    expect(blackFriday(2023)).toBe('2023-11-24');
  });
  it('1. november på en fredag (2024) giver femte fredag, ikke fjerde', () => {
    // Fredage i november 2024: 1., 8., 15., 22., 29. USA's Thanksgiving var torsdag den 28.
    expect(blackFriday(2024)).toBe('2024-11-29');
  });
  it('Black Week er mandagen før til og med Cyber Monday', () => {
    expect(blackWeek(2025)).toEqual({ from: '2025-11-24', to: '2025-12-01' });
    expect(blackWeek(2026)).toEqual({ from: '2026-11-23', to: '2026-11-30' });
    expect(cyberMonday(2025)).toBe('2025-12-01');
    expect(cyberMonday(2026)).toBe('2026-11-30');
  });
  it('Black Friday 2026 er ikke begyndt den 22. november; 2025 kan vises og sammenlignes med 2024 (ingen data)', () => {
    const notYet = run({ kind: 'black-friday', year: 2026 });
    expect(notYet.problem).toContain('begynder 27. nov. 2026');
    expect(notYet.period).toBeNull();
    const past = run({ kind: 'black-friday', year: 2025 });
    expect(past.period).toEqual({ from: '2025-11-28', to: '2025-11-28' });
    expect(past.compare).toEqual({ from: '2024-11-29', to: '2024-11-29' });
    expect(past.compareCoverage).toBe('none');
    expect(past.periodCoverage).toBe('full');
  });
  it('en Black Week, der stadig kører, tæller lige mange dage begge år', () => {
    const r = run({ kind: 'black-week', year: 2026 }, previous, ctx('2026-11-28'));
    expect(r.period).toEqual({ from: '2026-11-23', to: '2026-11-28' });
    expect(r.compare).toEqual({ from: '2025-11-24', to: '2025-11-29' });
    expect(r.adjusted).toBe(true);
    expect(r.explanation).toContain('de første 6 dage');
  });
});

describe('igangværende perioder: forløbne dage som standard, hele perioden kun når den er slut', () => {
  it('igangværende kvartal (Q4 2026) mod forrige kvartal over lige så mange dage', () => {
    const r = run({ kind: 'this-quarter' });
    expect(r.period).toEqual({ from: '2026-10-01', to: '2026-11-22' });
    expect(r.elapsedDays).toBe(53);
    expect(r.compare).toEqual({ from: '2026-07-01', to: '2026-08-22' });
    expect(r.adjusted).toBe(true);
    expect(r.periodLabel).toBe('Q4 2026');
    expect(r.compareLabel).toBe('Q3 2026');
    expect(r.explanation).toBe('Q4 2026 er ikke slut: 1. okt. til 22. nov. 2026 (53 dage) sammenlignes med de første 53 dage af Q3 2026 (1. jul. til 22. aug. 2026).');
  });
  it('fuldt kvartal (Q3 2026) mod hele forrige kvartal, og forskellig længde siges', () => {
    const r = run({ kind: 'quarter', year: 2026, quarter: 3 });
    expect(r.elapsedDays).toBeNull();
    expect(r.period).toEqual({ from: '2026-07-01', to: '2026-09-30' });
    expect(r.compare).toEqual({ from: '2026-04-01', to: '2026-06-30' });
    expect(r.adjusted).toBe(false);
    expect(r.notes.join(' ')).toContain('ikke lige lange (92 og 91 dage)');
  });
  it('samme kvartal sidste år, også for et igangværende kvartal', () => {
    const open = run({ kind: 'quarter', year: 2026, quarter: 4 }, { kind: 'same-quarter-last-year' });
    expect(open.compare).toEqual({ from: '2025-10-01', to: '2025-11-22' });
    expect(open.compareLabel).toBe('Q4 2025');
    const full = run({ kind: 'quarter', year: 2026, quarter: 2 }, { kind: 'same-quarter-last-year' });
    expect(full.compare).toEqual({ from: '2025-04-01', to: '2025-06-30' });
  });
  it('igangværende måned mod de første dage af forrige; hel måned mod hele forrige', () => {
    const open = run({ kind: 'this-month' });
    expect(open.period).toEqual({ from: '2026-11-01', to: '2026-11-22' });
    expect(open.compare).toEqual({ from: '2026-10-01', to: '2026-10-22' });
    expect(open.notes.join(' ')).toContain('lige lange');
    const full = run({ kind: 'last-month' });
    expect(full.period).toEqual({ from: '2026-10-01', to: '2026-10-31' });
    expect(full.compare).toEqual({ from: '2026-09-01', to: '2026-09-30' });
    expect(full.adjusted).toBe(false);
    expect(full.periodLabel).toBe('oktober 2026');
    expect(full.compareLabel).toBe('september 2026');
  });
  it('igangværende år (til dato) mod samme antal dage; helt år mod hele forrige år', () => {
    const open = run({ kind: 'ytd' });
    expect(open.period).toEqual({ from: '2026-01-01', to: '2026-11-22' });
    expect(open.elapsedDays).toBe(326);
    expect(open.compare).toEqual({ from: '2025-01-01', to: '2025-11-22' });
    const sameYear = run({ kind: 'calendar-year', year: 2026 });
    expect(sameYear.period).toEqual(open.period);
    const whole = run({ kind: 'last-year' });
    expect(whole.period).toEqual({ from: '2025-01-01', to: '2025-12-31' });
    expect(whole.compare).toEqual({ from: '2024-01-01', to: '2024-12-31' });
    expect(whole.elapsedDays).toBeNull();
  });
  it('et delår stilles aldrig op mod et helt år uden at det siges', () => {
    const r = run({ kind: 'ytd' }, lastYear);
    expect(r.period).not.toBeNull();
    expect(lengthDays(r.period)).toBe(lengthDays(r.compare));
    const unequal = run({ kind: 'ytd' }, { kind: 'custom', from: '2025-01-01', to: '2025-12-31' });
    expect(unequal.notes.join(' ')).toContain('ikke lige lange (326 og 365 dage)');
  });
});

const lengthDays = (r: { from: string; to: string } | null): number => (r ? Math.round((Date.parse(r.to) - Date.parse(r.from)) / 86_400_000) + 1 : -1);

describe('skudår', () => {
  const leap = ctx('2028-03-10');
  it('år til dato over 29. februar: forløbne dage er 70, samme datoer sidste år er 69', () => {
    const byDays = run({ kind: 'ytd' }, previous, leap);
    expect(byDays.elapsedDays).toBe(70);
    expect(byDays.compare).toEqual({ from: '2027-01-01', to: '2027-03-11' });
    const byDate = run({ kind: 'ytd' }, lastYear, leap);
    expect(byDate.compare).toEqual({ from: '2027-01-01', to: '2027-03-10' });
    expect(byDate.notes.join(' ')).toContain('ikke lige lange (70 og 69 dage)');
  });
  it('februar i et skudår (29 dage) mod februar året før (28 dage) og mod januar', () => {
    const feb = run({ kind: 'last-month' }, lastYear, leap);
    expect(feb.period).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(feb.compare).toEqual({ from: '2027-02-01', to: '2027-02-28' });
    expect(feb.notes.join(' ')).toContain('ikke lige lange (29 og 28 dage)');
    expect(run({ kind: 'last-month' }, previous, leap).compare).toEqual({ from: '2028-01-01', to: '2028-01-31' });
  });
  it('en egen periode med 29. februar flyttes til 28. februar året før, og ugedagene forklares ikke væk', () => {
    const r = run({ kind: 'custom', from: '2024-02-29', to: '2024-03-02' }, lastYear, ctx('2026-11-22'));
    expect(r.compare).toEqual({ from: '2023-02-28', to: '2023-03-02' });
    expect(r.notes.join(' ')).toContain('ugedage');
  });
});

describe('manglende data er ukendt, aldrig 0', () => {
  it('perioden før første datadag har dækning "none" og siger det', () => {
    const r = run({ kind: 'last-year' }, previous, NOV);
    expect(r.compareCoverage).toBe('none');
    expect(r.notes.join(' ')).toContain('ingen data');
    expect(r.notes.join(' ')).toContain('ikke 0 kr.');
    const none = run({ kind: 'calendar-year', year: 2024 }, { kind: 'none' });
    expect(none.periodCoverage).toBe('none');
  });
  it('en periode, der begynder før data, er ufuldstændig', () => {
    const r = run({ kind: 'quarter', year: 2025, quarter: 1 }, previous, ctx('2026-11-22', '2025-02-10'));
    expect(r.periodCoverage).toBe('partial');
    expect(r.notes.join(' ')).toContain('ufuldstændige');
    expect(r.compareCoverage).toBe('none');
  });
  it('en periode, der ikke er begyndt, er ikke 0 men "ikke begyndt"', () => {
    const r = run({ kind: 'quarter', year: 2027, quarter: 1 });
    expect(r.period).toBeNull();
    expect(r.problem).toContain('begynder 1. jan. 2027');
  });
});

describe('forskellig længde, ugyldige valg og sammenligninger, der ikke passer', () => {
  it('egne perioder af forskellig længde siges højt', () => {
    const r = run({ kind: 'custom', from: '2026-11-01', to: '2026-11-10' }, { kind: 'custom', from: '2026-10-01', to: '2026-10-07' });
    expect(r.notes.join(' ')).toContain('ikke lige lange (10 og 7 dage)');
    expect(r.explanation).toBe('Perioden (1.–10. nov. 2026) sammenlignes med sammenligningsperioden (1.–7. okt. 2026).');
  });
  it('ugyldige og omvendte datoer, og en dato efter sidste datadag', () => {
    expect(run({ kind: 'custom', from: '2026-11-10', to: '2026-11-01' }).problem).toContain('før eller samme dag');
    expect(run({ kind: 'custom', from: '2026-11-01', to: '2026-12-01' }).problem).toContain('efter den sidste dag');
    expect(run({ kind: 'custom', from: '2026-02-30', to: '2026-03-01' }).problem).toContain('ugyldig');
    expect(run({ kind: 'custom', from: '', to: '' }).problem).toContain('Vælg');
    expect(run({ kind: 'custom', from: '2026-11-01', to: '2026-11-10' }, { kind: 'custom', from: '2026-10-10', to: '2026-10-01' }).problem).toContain('Sammenligningens');
  });
  it('sidste måned og sidste kvartal gælder kun for måneder og kvartaler; ellers forrige tilsvarende periode', () => {
    const week: PeriodSpec = { kind: 'last-days', days: 7 };
    expect(compareUnavailable(week, 'last-month')).not.toBeNull();
    expect(compareUnavailable({ kind: 'this-month' }, 'last-month')).toBeNull();
    expect(compareUnavailable({ kind: 'quarter', year: 2026, quarter: 2 }, 'last-quarter')).toBeNull();
    expect(compareUnavailable({ kind: 'this-month' }, 'same-quarter-last-year')).not.toBeNull();
    const r = run(week, { kind: 'last-month' });
    expect(r.applied).toBe('previous');
    expect(r.compare).toEqual({ from: '2026-11-09', to: '2026-11-15' });
  });
  it('ingen sammenligning, i dag og i går', () => {
    expect(run({ kind: 'last-days', days: 30 }, { kind: 'none' }).compare).toBeNull();
    const today = run({ kind: 'today' });
    expect(today.period).toEqual({ from: '2026-11-22', to: '2026-11-22' });
    expect(today.compare).toEqual({ from: '2026-11-21', to: '2026-11-21' });
    expect(run({ kind: 'yesterday' }).period).toEqual({ from: '2026-11-21', to: '2026-11-21' });
  });
  it('seneste 7 og 30 dage mod forrige lige lange periode', () => {
    expect(run({ kind: 'last-days', days: 30 }).compare).toEqual({ from: '2026-09-24', to: '2026-10-23' });
    expect(run({ kind: 'last-days', days: 7 }).period).toEqual({ from: '2026-11-16', to: '2026-11-22' });
  });
  it('sidste kvartal over årsskiftet: Q4 mod Q3 og Q1 mod Q4 året før', () => {
    expect(run({ kind: 'last-quarter' }).period).toEqual({ from: '2026-07-01', to: '2026-09-30' });
    const q1 = run({ kind: 'quarter', year: 2026, quarter: 1 });
    expect(q1.compare).toEqual({ from: '2025-10-01', to: '2025-12-31' });
    expect(q1.compareLabel).toBe('Q4 2025');
  });
});
