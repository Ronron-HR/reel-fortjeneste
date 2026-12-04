/**
 * Kampagne: gav en periode, der allerede er kørt, mere fortjeneste end sidste år, og hvor blev
 * forskellen af? Tre trin: vælg perioden, se hullerne i data, se forskellen. Opsætningen huskes kun i
 * brugerens browser.
 */
import { confirmSaved } from '../app/saved.ts';
import { formatKr, isIsoDate, type PeriodReport, type Range } from '@reel/engine';
import {
  campaign, CAMPAIGN_KEYS, CAMPAIGN_NAMES, campaignResult, contribution, gapSentence, lengthOf, periodProfit,
  profitAnswer, rangeText, refundStatus, signedKr, STATE_TEXT, type BridgeKey, type Campaign, type CampaignKey, type CampaignResult,
} from '@reel/screens';
import { figureButton, showBreakdown, stepList } from '@reel/screens/dom';
import { DATA_RANGE } from '../../data/periods.ts';
import { h, type Child } from '../dom.ts';
import { saved } from '../state.ts';
import { keepInAddress, localNote, plural, tag, type Context } from '../ui.ts';
import { both, currentOrder, sideOf, status, STEP_AMOUNT, type Side } from './comparisonPage.ts';
import { resolveView } from '../app/range.ts';
import { effectiveView } from '../app/view.ts';

const STEPS = ['Vælg kampagne', 'Udfyld hullerne', 'Se forskellen'];
const NAMES = ['I år', 'Sidste år'] as const;
const NAMES_IN_TEXT = ['perioden i år', 'perioden sidste år'] as const;
/** Et beløb og dets "kr." deles ikke over to linjer. */
const together = (text: string) => text.replaceAll(' kr.', ' kr.');

interface Choice { key: CampaignKey; from: string; to: string }
const choice = saved<Choice | null>('kampagne', null, (v): v is Choice | null => v === null
  || (typeof v === 'object' && (CAMPAIGN_KEYS as readonly unknown[]).includes((v as Choice).key)
    && isIsoDate((v as Choice).from) && isIsoDate((v as Choice).to)));

export const campaignOf = (context: Context, key: CampaignKey, custom?: Range): Campaign =>
  campaign(key, DATA_RANGE, context.file.today, [context.file.covered.current, context.file.covered.lastYear], custom);

/** Resultatet for en periode, der kan undersøges; ellers null. */
export function examined(context: Context, found: Campaign): { a: Side; b: Side; result: CampaignResult } | null {
  const [a, b] = [sideOf(context, found.pair.a), sideOf(context, found.pair.b)];
  return a.found && b.found ? { a, b, result: campaignResult(a.found.report, b.found.report) } : null;
}

const isEventPeriod = (id: string): boolean => id === 'kampagne';
const validRange = (r: Range) => isIsoDate(r.from) && isIsoDate(r.to) && r.from <= r.to && lengthOf(r) <= 60;

export function campaignPage(context: Context, redraw: () => void): Child {
  const { query } = context;
  const stored = choice.read();
  const key = CAMPAIGN_KEYS.find((k) => k === query.get('k')) ?? stored?.key ?? 'optakt';
  const custom: Range = {
    from: query.get('kfra') ?? stored?.from ?? DATA_RANGE.from,
    to: query.get('ktil') ?? stored?.to ?? DATA_RANGE.to,
  };
  const found = campaignOf(context, key, validRange(custom) ? custom : DATA_RANGE);
  const usable = found.ready && (key !== 'egen' || validRange(custom));
  const asked = Number(query.get('trin') ?? (stored ? 3 : 1));
  const step = usable && (asked === 2 || asked === 3) ? asked : 1;

  const go = (values: Record<string, string>) => {
    keepInAddress('/kampagne', query, values);
    redraw();
    document.querySelector<HTMLElement>('.s-panel h2')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  };
  const to = (next: number) => go({ trin: String(next), vis: '' });

  const body = step === 1 ? choose(context, key, custom, go)
    : step === 2 ? gaps(context, found, to)
      : outcome(context, found, to, (open) => keepInAddress('/kampagne', query, { trin: '3', vis: open ? 'forskel' : '' }));

  return [
    h('header', { class: 's-pagehead' },
      h('h1', {}, 'Kampagne'),
      h('p', {}, 'Undersøg en periode, du allerede har kørt, og afgør, om den er værd at gentage.')),
    h('nav', { class: 's-steps', 'aria-label': 'Trin i undersøgelsen' }, stepList(STEPS, step - 1, (i) => {
      // Fra trin 1 går vejen gennem godkendelsen, så et valg aldrig skiftes ud uden at være set.
      if (step === 1 && i > 0) { document.querySelector<HTMLButtonElement>('.s-panel .button.primary')?.focus(); confirmSaved('Vælg og godkend perioden i trin 1 først.'); }
      else to(i + 1);
    })),
    h('section', { class: 's-panel', 'data-test': 'campaign-step' }, body),
  ];
}

const title = (text: string, ...extra: Child[]) => [h('h2', { tabindex: '-1' }, text), extra];

/** Trin 1: perioden, med de præcise datoer for begge år, før den godkendes. */
function choose(context: Context, selected: CampaignKey, custom: Range, go: (values: Record<string, string>) => void): Child {
  const options = CAMPAIGN_KEYS.map((key) => campaignOf(context, key, validRange(custom) ? custom : DATA_RANGE));
  const first = options.find((o) => o.key === selected && (o.ready || o.key === 'egen')) ?? options.find((o) => o.ready)!;
  const dates = h('dl', { class: 's-dates', 'aria-live': 'polite', 'data-test': 'campaign-dates' });
  const problem = h('p', { class: 'state error', role: 'alert', hidden: true });
  const from = h('input', { type: 'date', name: 'kfra', value: custom.from, min: context.file.covered.current.from, max: context.file.today });
  const until = h('input', { type: 'date', name: 'ktil', value: custom.to, min: context.file.covered.current.from, max: context.file.today });
  const own = h('fieldset', { class: 's-own' }, h('legend', {}, 'Egen periode i år (højst 60 dage)'),
    h('label', {}, 'Fra', from), h('label', {}, 'Til', until));
  let key = first.key;
  const current = () => ({ from: (from as HTMLInputElement).value, to: (until as HTMLInputElement).value });
  const draw = () => {
    const range = current();
    const found = campaignOf(context, key, validRange(range) ? range : DATA_RANGE);
    own.hidden = key !== 'egen';
    const wrong = key !== 'egen' ? '' : !validRange(range) ? 'Vælg en fra-dato før eller samme dag som til-datoen, højst 60 dage.'
      : !found.ready ? 'Data dækker ikke hele perioden i begge år.' : '';
    problem.textContent = wrong;
    problem.hidden = !wrong;
    approve.disabled = !!wrong;
    dates.replaceChildren(...[found.pair.a, found.pair.b].map((r, i) =>
      h('div', {}, h('dt', {}, NAMES[i]!), h('dd', {}, key === 'egen' && !validRange(range) ? '–' : rangeText(r)))));
  };
  const approve = h('button', {
    type: 'button', class: 'button primary',
    onclick: () => {
      const range = key === 'egen' ? current() : DATA_RANGE;
      choice.write({ key, ...range });
      go({ trin: '2', k: key, kfra: key === 'egen' ? range.from : '', ktil: key === 'egen' ? range.to : '' });
    },
  }, 'Godkend perioderne') as HTMLButtonElement;
  from.addEventListener('input', draw);
  until.addEventListener('input', draw);

  const option = (o: Campaign) => {
    const closed = o.key !== 'egen' && !o.ready;
    return h('li', { class: closed ? 'closed' : '' }, h('label', {},
      h('input', {
        type: 'radio', name: 'kampagne', value: o.key, checked: o.key === first.key, disabled: closed,
        onchange: () => { key = o.key; draw(); },
      }),
      h('span', { class: 's-option-name' }, CAMPAIGN_NAMES[o.key],
        o.key === 'optakt' && o.ready && tag('Foreslået', 'tag-demo'),
        closed && tag(STATE_TEXT[o.states[0] === 'data' ? o.states[1] as 'missing' : o.states[0] as 'missing'], 'tag-missing')),
      o.key !== 'egen' && h('small', {}, `${rangeText(o.pair.a)} mod ${rangeText(o.pair.b)}`)));
  };
  // Periodevælgerens periode kan bruges som egen periode (kampagnen sammenlignes altid med samme datoer sidste år).
  const picked = resolveView(effectiveView(context.query), context.file.today, context.file.covered.lastYear.from);
  const pickedOk = picked.a && validRange(picked.a) ? picked.a : null;
  const usePicked = picked.a && !isEventPeriod(effectiveView(context.query).period)
    ? (pickedOk
      ? h('p', { class: 's-global' }, h('button', {
        type: 'button', class: 'link', 'data-test': 'campaign-use-period',
        onclick: () => {
          key = 'egen';
          (from as HTMLInputElement).value = pickedOk.from;
          (until as HTMLInputElement).value = pickedOk.to;
          document.querySelector<HTMLInputElement>('input[name="kampagne"][value="egen"]')?.click();
          draw();
        },
      }, `Brug ${picked.aName} fra periodevælgeren (${rangeText(pickedOk)})`), ' Sammenlignes med samme datoer sidste år.')
      : h('p', { class: 'muted s-global' }, `Periodevælgerens periode (${rangeText(picked.a)}) er for lang eller uden data her. Kampagnen undersøger højst 60 dage.`))
    : null;
  const form = [
    ...title('Hvilken periode vil du undersøge?'),
    h('ul', { class: 's-options' }, options.map(option)),
    usePicked,
    own, problem,
    h('p', { class: 'muted' }, 'Black Friday sammenlignes efter afstanden til dagen, så fredag møder fredag. Andre perioder sammenlignes med samme datoer året før.'),
    dates,
    h('p', { class: 's-actions' }, approve),
    localNote(),
  ];
  draw();
  return form;
}

/**
 * Trin 2: det, der mangler eller er skøn i de to perioder. Oplægget til dette trin er kun modtaget til
 * og med overskriften, så indholdet er et udkast.
 */
function gaps(context: Context, found: Campaign, to: (step: number) => void): Child {
  const seen = examined(context, found)!;
  const sides = [seen.a, seen.b].map((side, i) => {
    const report = side.found!.report;
    const missing = report.orders.filter((o) => o.hasSale && o.incomplete);
    const refunds = refundStatus(side.found!.computed, side.range, context.file.today);
    const href = currentOrder(context);
    return h('section', { class: 's-gaps', 'data-test': `gaps-${i === 0 ? 'now' : 'before'}` },
      h('h3', {}, `${NAMES[i]}: ${rangeText(side.range)}`),
      h('p', {}, plural(report.orders.filter((o) => o.hasSale).length, 'ordre', 'ordrer'), ' i perioden.'),
      missing.length ? [
        h('p', {}, tag('Mangler', 'tag-missing'), ` ${formatKr(report.totals.heldOut)} salg er ikke regnet med, fordi en omkostning mangler.`),
        h('ul', {}, missing.map((o) => {
          const number = o.result.order.number;
          const link = href(number);
          const text = `#${number} · ${o.result.order.lines.map((l) => l.title).join(', ')}`;
          if (!link) return h('li', {}, text);
          // Mangler kostprisen, åbner ordresiden med feltet klar.
          return h('li', {}, o.result.linesWithoutCost.length
            ? h('a', { href: `${link}${link.includes('?') ? '&' : '?'}tilfoej=kostpris` }, `Udfyld kostprisen på ${text}`)
            : h('a', { href: link }, `Se, hvad der mangler på ${text}`));
        })),
      ] : h('p', {}, 'Ingen omkostninger mangler.'),
      report.estimatedCosts > 0 && h('p', {}, tag('Skøn'), ` ${formatKr(report.estimatedCosts)} af udgifterne er skøn efter satser. `,
        i === 0 && h('a', { href: '#/indstillinger?sektion=regler' }, 'Ret satserne')),
      h('p', {}, refunds.open
        ? `${refunds.open} af ${plural(refunds.orders, 'ordre', 'ordrer')} kan stadig blive refunderet.`
        : 'Returfristen er udløbet for alle ordrer.'));
  });
  return [
    ...title('Udfyld hullerne', h('p', {}, tag('Udkast', 'tag-planned'),
      ' Se, hvad der mangler, før du stoler på forskellen. Du kan fortsætte uden at udfylde noget.')),
    h('div', { class: 's-two' }, sides),
    h('p', { class: 's-actions' },
      h('button', { type: 'button', class: 'button', onclick: () => to(1) }, 'Tilbage'),
      h('button', { type: 'button', class: 'button primary', onclick: () => to(3) }, 'Vis forskellen')),
  ];
}

/** Trin 3: svaret, de tre tal og forskellen, der kan åbnes. */
function outcome(context: Context, found: Campaign, to: (step: number) => void, remember: (open: boolean) => void): Child {
  const { a, b, result } = examined(context, found)!;
  const simulated = a.found!.report.simulated;
  const href = currentOrder(context);
  const sheet = (name: string, key: Parameters<typeof both>[1], value: (r: PeriodReport) => number) => () =>
    showBreakdown(both(name, key, a, b, value, NAMES), href);
  const figure = (name: string, test: string, change: CampaignResult['sales'], open: () => void) => h('div', { 'data-test': `campaign-${test}` },
    h('dt', {}, name),
    h('dd', { class: 's-now' }, figureButton(formatKr(change.now), `${name.toLowerCase()} i år`, open)),
    h('dd', {}, `Sidste år ${formatKr(change.before)}`),
    h('dd', { class: change.change > 0 ? 'gain' : change.change < 0 ? 'loss' : '' }, `Ændring ${signedKr(change.change)}`));
  const discount = (r: PeriodReport) => r.orders.filter((o) => o.hasSale)
    .reduce((sum, o) => sum + o.result.order.lines.reduce((x, l) => x + l.discountGross, 0), 0);

  return [
    ...title('Gav perioden mere fortjeneste end sidste år?'),
    h('p', { class: 's-answer', 'data-answer': true, 'data-test': 'campaign-answer' }, together(profitAnswer(result)),
      simulated && [' ', tag('Simuleret', 'tag-sim')]),
    h('p', { class: 's-periods' }, `${CAMPAIGN_NAMES[found.key]}: ${rangeText(a.range)} mod ${rangeText(b.range)}. `,
      h('button', { type: 'button', class: 'link', onclick: () => to(1) }, 'Skift periode'), ' · ',
      h('button', { type: 'button', class: 'link', onclick: () => to(2) }, 'Se hullerne')),
    h('dl', { class: 's-figures' },
      figure('Omsætning (ekskl. moms)', 'sales', result.sales, sheet('Omsætning (ekskl. moms)', 'sales', STEP_AMOUNT.sales)),
      figure('Dækningsbidrag', 'contribution', result.contribution, sheet('Dækningsbidrag', 'result', contribution)),
      figure('Resultat før skat', 'profit', result.profit, sheet('Resultat før skat', 'profit', periodProfit))),
    difference(context, a, b, result, context.query.get('vis') === 'forskel', remember),
    h('p', { class: 'muted' }, `Dækningsbidrag er omsætning ekskl. moms minus vare, fragt, gebyrer, pakning, annoncer og salg uden kendt omkostning. Faste udgifter (${formatKr(result.fixed.now)} i år, ${formatKr(result.fixed.before)} sidste år) trækkes fra bagefter.`),
    h('p', { class: 'muted' }, `Rabat givet, inkl. moms: ${formatKr(discount(a.found!.report))} i år mod ${formatKr(discount(b.found!.report))} sidste år. Rabatten er allerede trukket fra salget.`),
    status(context, a, b, NAMES_IN_TEXT),
    h('p', {}, h('a', { class: 'more-link', href: comparisonHref(found) }, 'Sammenlign dag for dag og vare for vare')),
    h('p', { class: 'muted' }, 'Opdigtede data fra demobutikken Fjordlin.'),
  ];
}

/** Den samme periode på sammenligningsskærmen. */
function comparisonHref({ key, pair }: Campaign): string {
  if (key === 'optakt' || key === 'black-week') return `#/sammenligning?valg=${key}`;
  return `#/sammenligning?valg=egen&a-fra=${pair.a.from}&a-til=${pair.a.to}&b-fra=${pair.b.from}&b-til=${pair.b.to}`;
}

/** Forskellen mellem mersalg og dækningsbidrag: en knap, der åbner posterne bag. */
function difference(
  context: Context, a: Side, b: Side, result: CampaignResult, startOpen: boolean, remember: (open: boolean) => void,
): HTMLElement {
  const sentence = gapSentence(result);
  const open = (key: BridgeKey) =>
    showBreakdown(both(stepLabel(result, key), key, a, b, STEP_AMOUNT[key], NAMES), currentOrder(context));
  const body = h('div', { class: 's-gap-body', id: 'campaign-gap', hidden: !startOpen });
  let built = false;
  const build = () => {
    if (built) return;
    built = true;
    body.append(...breakdownBody(result, a, b, open));
  };
  const button = h('button', {
    type: 'button', class: 's-gap-open', 'aria-expanded': String(startOpen), 'aria-controls': 'campaign-gap',
    onclick: () => {
      const show = body.hidden;
      if (show) build();
      body.hidden = !show;
      button.setAttribute('aria-expanded', String(show));
      remember(show);
    },
  }, h('span', {}, together(sentence.happened)), h('strong', {}, together(sentence.open)));
  if (startOpen) build();
  return h('section', { class: 's-gap', 'aria-label': 'Hvor blev forskellen af?', 'data-test': 'campaign-gap' }, button, body);
}

function stepLabel(result: CampaignResult, key: BridgeKey): string {
  if (key === 'sales') return result.sales.change > 0 ? 'Mersalg' : 'Mindre salg';
  return result.costs.find((s) => s.key === key)!.label;
}

/** Listen med posterne. Listen er facit: virkningerne summerer til forskellen. */
function breakdownBody(result: CampaignResult, a: Side, b: Side, open: (key: BridgeKey) => void): HTMLElement[] {
  const detail = (key: BridgeKey) =>
    `i år ${formatKr(STEP_AMOUNT[key](a.found!.report))}, sidste år ${formatKr(STEP_AMOUNT[key](b.found!.report))}`;
  const rows = [
    ...(result.sales.change === 0 ? [] : [{ key: 'sales' as const, effect: result.sales.change }]),
    ...result.costs,
  ];
  const list = h('table', { class: 's-gap-table' },
    h('caption', {}, 'Fra dækningsbidraget sidste år til i år'),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Post'), h('th', { scope: 'col' }, 'Virkning'))),
    h('tbody', {},
      h('tr', { class: 'sum' }, h('th', { scope: 'row' }, 'Dækningsbidrag sidste år'), h('td', { 'data-ore': String(result.contribution.before) }, formatKr(result.contribution.before))),
      rows.map((row) => h('tr', { 'data-key': row.key },
        h('th', { scope: 'row' }, stepLabel(result, row.key), h('small', {}, detail(row.key))),
        h('td', { class: row.effect > 0 ? 'gain' : 'loss', 'data-ore': String(row.effect) },
          figureButton(signedKr(row.effect), stepLabel(result, row.key).toLowerCase(), () => open(row.key))))),
      h('tr', { class: 'sum' }, h('th', { scope: 'row' }, 'Dækningsbidrag i år'), h('td', { 'data-ore': String(result.contribution.now) }, formatKr(result.contribution.now)))),
  );
  const unknown = result.costs.some((s) => s.key === 'heldOut');
  return [
    list,
    h('p', { class: 's-gap-total' }, `Salgets ændring ${signedKr(result.sales.change)} minus dækningsbidragets ændring ${signedKr(result.contribution.change)} giver en forskel på `,
      h('strong', { 'data-test': 'campaign-gap-total' }, formatKr(result.gap))),
    unknown ? h('p', { class: 'muted' }, 'Salg uden kendt omkostning tæller først med, når kostprisen er udfyldt. Så ændrer forskellen sig.') : h('span', {}),
  ];
}
