/**
 * Hvad har jeg råd til? Den mindste demonstration af forskellen på resultat og penge på kontoen: prøv et
 * varekøb og et annoncebudget, og se, hvad der er tilbage om fire uger. Opdigtede tal, en forventning og ikke en garanti.
 * Annoncer tælles kun én gang: budgettet afløser de forventede annoncer. Varekøb er penge ud, ikke en udgift i resultatet.
 */
import { formatKr, parseKr, type Ore } from '@reel/engine';
import { addDays, adsEffect, adsMargin, afford, contribution, fundsFlow, signedKr, type BridgeKey, type CashFlow } from '@reel/screens';
import { segmented } from '@reel/screens/dom';
import { DATA_RANGE } from '../../data/periods.ts';
import { h, type Child } from '../dom.ts';
import { bridgeFigure, motionButton } from '../studio/threads.ts';
import { waterfall } from '../app/charts.ts';
import { dayYear, tag, type Context } from '../ui.ts';
import { planFor } from './cash.ts';
import { wholeKr } from '../app/metrics.ts';
import { planChoice, update } from './state.ts';

const kr = (ore: Ore | null) => (ore === null ? '' : formatKr(ore).replace(/ kr\.$/, '').replace(/,00$/, ''));
const ratio = (n: number) => n.toLocaleString('da-DK', { maximumFractionDigits: 1 });

/** Et beløbsfelt med synlig tekst. Tomt felt betyder "som forventet" (eller 0), ikke ukendt. */
function field(label: string, hint: string, value: string, onSave: (ore: Ore | null) => void, name: string): HTMLElement {
  const problem = h('small', { class: 'pc-problem', role: 'alert', hidden: true });
  const input = h('input', {
    type: 'text', inputmode: 'decimal', autocomplete: 'off', name, value, placeholder: '0',
    onchange: () => {
      const text = (input as HTMLInputElement).value.trim();
      const ore = text === '' ? null : parseKr(text);
      problem.textContent = text !== '' && ore === null ? 'Skriv et beløb som 30.000.' : '';
      problem.hidden = !problem.textContent;
      input.toggleAttribute('aria-invalid', !problem.hidden);
      if (problem.hidden) onSave(ore);
    },
  });
  return h('label', { class: 'pa-field' }, h('span', { class: 'pa-label' }, label), h('span', { class: 'pc-field' }, input, h('span', { class: 'pc-unit' }, 'kr.')), h('small', { class: 'muted' }, hint), problem);
}

export function planPage(context: Context, redraw: () => void): Child {
  const choice = planChoice();
  const plan = planFor(context);
  const weeks = plan.weeks.slice(0, 4);
  const [from, to] = [addDays(plan.today, 1), weeks.at(-1)!.to];
  const within = (f: CashFlow) => f.date >= from && f.date <= to;
  const known = plan.upcoming.filter(within);
  const outflow = (keep: (f: CashFlow) => boolean) => -known.filter(keep).reduce((a, f) => a + f.ore, 0);
  const incoming = choice.incoming === 'paa-vej' ? plan.pending.filter(within).reduce((a, f) => a + f.ore, 0) : weeks.reduce((a, w) => a + w.inflow, 0);
  const [baseAds, vat] = [outflow((f) => f.kind === 'ads'), outflow((f) => f.kind === 'vat')];
  const payments = outflow((f) => f.kind !== 'ads' && f.kind !== 'vat');
  const ads = choice.ads ?? baseAds;
  const input = { cash: plan.balance, incoming, payments, vat, inventory: choice.inventory, ads, reserve: choice.reserve };
  const now = afford(input);
  // Tidspunkt: varekøbet betales på den valgte dag, ekstra annoncer fordeles jævnt, og saldoen følges dag for dag.
  const days = plan.ahead.filter((p) => p.date >= from && p.date <= to);
  const payDate = choice.inventoryDate && choice.inventoryDate >= from && choice.inventoryDate <= to ? choice.inventoryDate : addDays(plan.today, 7);
  const knownIn = (start: string, stop: string) => plan.pending.filter((f) => f.date >= start && f.date <= stop).reduce((a, f) => a + f.ore, 0);
  let expectedCum = 0;
  let low = { date: from, ore: plan.balance };
  days.forEach((p, i) => {
    const week = weeks[Math.min(3, Math.floor(i / 7))]!;
    // Med kun de udbetalinger, der er på vej, fjernes det forventede salg dag for dag.
    if (choice.incoming === 'paa-vej') expectedCum += Math.max(0, week.inflow - knownIn(week.from, week.to)) / 7;
    const ore = Math.round(p.ore - (p.date >= payDate ? choice.inventory : 0) - ((ads - baseAds) * (i + 1)) / days.length - expectedCum);
    if (i === 0 || ore < low.ore) low = { date: p.date, ore };
  });
  const lowLevel = low.ore < 0 ? 'mangler' : low.ore < choice.reserve ? 'stramt' : 'trygt';
  const untouched = afford({ ...input, inventory: 0, ads: baseAds });
  const save = (change: (p: Partial<ReturnType<typeof planChoice>>) => void) => { update((p) => { p.plan = { ...p.plan }; change(p.plan); }); redraw(); };

  const worst = (['trygt', 'stramt', 'mangler'] as const)[Math.max(['trygt', 'stramt', 'mangler'].indexOf(now.level), ['trygt', 'stramt', 'mangler'].indexOf(lowLevel))]!;
  const sentence = now.level === 'mangler' ? `Pengene slår ikke til: der mangler ${wholeKr(-now.remaining)} inden ${dayYear(to)}.`
    : now.level === 'stramt' ? `Du har ${wholeKr(now.remaining)} tilbage, men det er ${wholeKr(-now.room)} under den reserve, du ønsker.`
      : `Du har ${wholeKr(now.remaining)} tilbage, ${wholeKr(now.room)} over den reserve, du ønsker.`;

  const flow = fundsFlow(plan.balance + incoming, [
    { key: 'fixed', ore: payments }, { key: 'fees', ore: vat }, { key: 'cogs', ore: choice.inventory }, { key: 'ads', ore: ads },
  ]);
  const LABEL: Partial<Record<BridgeKey, string>> = { fixed: 'Kendte betalinger', fees: 'Moms', cogs: 'Nyt varekøb', ads: 'Annoncer' };
  const AMOUNT: Partial<Record<BridgeKey, Ore>> = { fixed: payments, fees: vat, cogs: choice.inventory, ads };
  const row = (key: BridgeKey | 'cash' | 'incoming', label: string, ore: Ore, sign: '+' | '−' | '') => h('tr', { 'data-afford': key },
    h('th', { scope: 'row' }, label), h('td', {}, sign === '' ? formatKr(ore) : `${sign}${formatKr(ore)}`));

  // Resultatet er noget andet end pengene: kun annoncer rammer begge dele.
  const report = context.world().report(DATA_RANGE);
  const margin = adsMargin(report.totals.net, contribution(report), report.adsTotal);
  const mer = report.adsTotal > 0 ? report.totals.net / report.adsTotal : null;
  const expected = choice.salesPerKr ?? mer ?? margin?.breakEven ?? 0;
  const extraAds = ads - baseAds;

  return h('div', { class: 'pd pa' },
    h('header', { class: 'pd-head' }, h('h1', {}, 'Hvad har jeg råd til?'),
      h('p', { class: 'muted' }, tag('Koncept', 'tag-concept'), ' Prøv en beslutning, og se, hvad den gør ved pengene på kontoen. Opdigtede tal for Fjordlin; en forventning, ikke en garanti.')),
    h('section', { class: 'pd-q', 'data-test': 'afford-now' },
      h('h2', {}, 'Penge på kontoen om fire uger'),
      h('p', { class: 'muted' }, `Perioden er ${dayYear(from)} til ${dayYear(to)}.`),
      h('p', { class: `pd-verdict pa-${worst}`, 'data-answer': true, 'data-level': now.level, 'aria-live': 'polite' }, sentence),
      h('p', { class: `pa-low pa-${lowLevel}`, 'data-test': 'afford-low', 'data-level': lowLevel }, lowLevel === 'mangler' ? `Pas på: saldoen kommer ned på ${wholeKr(low.ore)} den ${dayYear(low.date)}, så du løber tør, selv om slutsaldoen kan se fin ud.`
        : lowLevel === 'stramt' ? `Laveste forventede saldo er ${wholeKr(low.ore)} den ${dayYear(low.date)}, under din reserve.` : `Laveste forventede saldo undervejs er ${wholeKr(low.ore)} den ${dayYear(low.date)}.`),
      h('p', { class: 'muted' }, `Uden dine ændringer: ${wholeKr(untouched.remaining)} tilbage.`),
      h('div', { class: 'pa-fields', 'data-test': 'afford-fields' },
        h('p', { class: 'pa-field pa-cash' }, h('span', { class: 'pa-label' }, 'Penge på kontoen i dag'), h('strong', {}, wholeKr(plan.balance)), h('small', { class: 'muted' }, 'Fra demoens bevægelser. ', h('a', { href: '#/likviditet' }, 'Skriv din egen saldo'))),
        field('Hvad vil du købe af varer?', 'Et varekøb du overvejer, i alt. Tomt = intet.', kr(choice.inventory || null), (o) => save((p) => { p.inventory = o ?? 0; }), 'inventory'),
        h('label', { class: 'pa-field' }, h('span', { class: 'pa-label' }, 'Hvornår betaler du varekøbet?'), h('input', { type: 'date', name: 'inventory-date', value: payDate, min: from, max: to, onchange: (event: Event) => save((p) => { p.inventoryDate = (event.target as HTMLInputElement).value || null; }) }), h('small', { class: 'muted' }, 'Bruges til laveste saldo.')),
        field('Annoncer de næste fire uger', `Tomt = som forventet (${wholeKr(baseAds)}).`, kr(choice.ads), (o) => save((p) => { p.ads = o; }), 'ads'),
        field('Hvad skal mindst stå på kontoen?', 'Din reserve. Tomt = ingen.', kr(choice.reserve || null), (o) => save((p) => { p.reserve = o ?? 0; }), 'reserve')),
      h('div', { class: 'pa-mode' },
        h('p', { class: 'muted' }, 'Hvilke penge regnes med at komme ind?'),
        segmented('Udbetalinger', [['paa-vej', 'Kun dem på vej'], ['forventet', 'Også forventet salg']] as const, choice.incoming, (v) => save((p) => { p.incoming = v; }))),
      waterfall({
        label: 'Fra pengene, du kan bruge, til det, der er tilbage om fire uger',
        start: { label: 'Penge, du kan bruge', value: plan.balance + incoming, note: incoming ? 'Kontoen og udbetalinger på vej' : 'Kontoen i dag' },
        steps: (['fixed', 'fees', 'cogs', 'ads'] as const).filter((k) => AMOUNT[k]).map((k) => ({ label: LABEL[k]!, value: -AMOUNT[k]!, note: k === 'ads' && extraAds !== 0 ? `${signedKr(extraAds)} mod forventet` : undefined })),
        end: { label: 'Tilbage', value: now.remaining, note: `Din reserve: ${wholeKr(choice.reserve)}` },
        format: wholeKr,
      }),
      flow ? h('details', { class: 'pd-more', 'data-test': 'threads' }, h('summary', {}, 'Vis som tråde (valgfri forklaring)'), h('div', { class: 's-dark' },
        bridgeFigure({
          flow, label: `Tråde fra pengene, du kan bruge, til det, der er tilbage om fire uger. Tallene står i tabellen under.`,
          start: { label: 'Penge, du kan bruge', value: wholeKr(plan.balance + incoming), detail: incoming ? 'Kontoen og udbetalinger på vej' : 'Kontoen i dag' },
          end: { label: 'Tilbage', value: wholeKr(now.remaining), detail: `Din reserve: ${wholeKr(choice.reserve)}` },
          text: (key, ore) => ({ label: LABEL[key] ?? '', value: `−${wholeKr(ore)}`, detail: key === 'ads' && extraAds !== 0 ? `${signedKr(extraAds)} mod forventet` : '' }),
          open: (key) => document.querySelector<HTMLElement>(`[data-afford="${key}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }),
        }),
        h('p', { class: 's-unit' }, `Hver hel tråd er ${wholeKr(flow.unit)}`), motionButton()))
        : null,
      h('table', { class: 'pa-sum', 'data-test': 'afford-sum' },
        h('caption', {}, 'Regnestykket'),
        h('tbody', {},
          row('cash', 'Penge på kontoen i dag', plan.balance, ''),
          row('incoming', choice.incoming === 'paa-vej' ? 'Udbetalinger på vej' : 'Udbetalinger, på vej og forventet', incoming, '+'),
          ...(['fixed', 'fees', 'cogs', 'ads'] as const).filter((k) => AMOUNT[k]).map((k) => row(k, LABEL[k]!, AMOUNT[k]!, '−')),
          h('tr', { class: 'sum', 'data-afford': 'end' }, h('th', { scope: 'row' }, 'Tilbage'), h('td', { 'data-ore': String(now.remaining) }, formatKr(now.remaining)))))),
    h('section', { class: 'pd-q', 'data-test': 'afford-profit' },
      h('h2', {}, 'Og i resultatet?'),
      h('p', {}, 'Resultatet og pengene på kontoen er to forskellige ting. ',
        choice.inventory > 0 ? `Varekøbet på ${wholeKr(choice.inventory)} sænker kontoen i dag, men er først en udgift i resultatet, når varerne er solgt. ` : 'Et varekøb sænker kontoen i dag, men er først en udgift i resultatet, når varerne er solgt. ',
        'Annoncer rammer begge dele med det samme.'),
      margin ? [
        h('p', {}, `Af hver 100 kr. salg uden moms blev der de seneste 30 dage ${ratio(margin.margin * 100)} kr. tilbage efter varekøb, fragt og gebyrer, før annoncer. Hver annoncekrone skal derfor give mindst ${ratio(margin.breakEven)} kr. salg uden moms for at dække sig selv.`),
        h('div', { class: 'pa-fields' }, field('Salg pr. annoncekrone, du forventer', mer ? `Tomt = de seneste 30 dage: ${ratio(mer)} kr. (samlet salg uden moms pr. annoncekrone).` : 'Skriv et tal som 4.', choice.salesPerKr ? ratio(choice.salesPerKr) : '', (o) => save((p) => { p.salesPerKr = o === null ? null : o / 100; }), 'roas')),
        extraAds === 0 ? h('p', { class: 'muted' }, 'Ændr annoncebudgettet ovenfor for at se, hvad ekstra annoncer kan gøre ved dækningsbidraget.')
          : h('p', { class: 'pd-verdict', 'data-answer': true, 'data-test': 'afford-effect' }, `${wholeKr(Math.abs(extraAds))} ${extraAds > 0 ? 'ekstra' : 'mindre'} i annoncer kan give ca. ${signedKr(adsEffect(extraAds, expected, margin.margin))} i dækningsbidrag, hvis hver krone giver ${ratio(expected)} kr. salg. Nye annoncer virker sjældent som de gamle.`),
      ] : h('p', { class: 'state' }, 'De seneste 30 dage efterlader ikke noget før annoncer, så der kan ikke regnes en grænse.'),
      choice.salesPerKr || choice.inventoryDate || choice.ads !== null || choice.inventory || choice.incoming !== 'paa-vej' || choice.reserve !== 1_000_000
        ? h('p', {}, h('button', { type: 'button', class: 'link', onclick: () => { update((p) => { delete p.plan; }); redraw(); } }, 'Start forfra med udgangspunktet')) : null),
    h('details', { class: 'pd-more', 'data-test': 'afford-assumptions' },
      h('summary', {}, 'Antagelser og hvad der mangler'),
      h('ul', { class: 'pc-plain' },
        h('li', {}, 'Alle tal er opdigtede (butikken Fjordlin). Saldoen er demoens, medmindre du selv skriver den under Likviditet.'),
        h('li', {}, `Fragt, pakning og faste udgifter fortsætter som de seneste fire uger. Aftalte betalinger og varekøb fra Likviditet er med. Moms er kun med, hvis den forfalder inden ${dayYear(to)}.`),
        h('li', {}, 'Annoncer er regnet én gang: dit budget afløser de forventede annoncer, så de ikke trækkes to gange.'),
        h('li', {}, '"Også forventet salg" bygger på de seneste fire ugers udbetalinger og er et skøn.'),
        h('li', {}, 'Varekøbet regnes betalt den valgte dag, og ekstra annoncer fordeles jævnt over perioden. Laveste saldo følger dag for dag det forventede forløb fra Likviditet; hvornår kunderne betaler, og hvornår udbetalingerne rammer kontoen, er skønnet.'),
        h('li', {}, 'Bekræftet: penge på kontoen i dag og udbetalinger, der er på vej. Forventet: salg og udbetalinger, der endnu ikke er sket. Planlagt: aftalte betalinger. Estimeret: fragt og faste udgifter, som de seneste fire uger.'),
        h('li', {}, 'Virkningen på dækningsbidraget antager samme avance som de seneste 30 dage og at nye annoncer virker som de gamle. Det er en forventning, ikke et løfte.'),
        h('li', {}, 'I virkeligheden kræver det bankkonto, Shopify-udbetalinger, leverandørfakturaer og momsperiode. Intet af det er forbundet i demoen.'))),
    h('p', { class: 'pd-links' }, h('a', { class: 'more-link', href: '#/likviditet' }, 'Hele likviditetsoversigten →'), ' ', h('a', { class: 'more-link', href: '#/meta' }, 'Annoncer →')));
}
