/**
 * Overblik: tilpasselige nøgletalskort (navn, værdi, ændring, kurve, sammenligningsperiode, forklaring ved klik),
 * ét almindeligt linjediagram, de vigtigste ændringer som vandfald og højst tre ting at undersøge. Periode og
 * sammenligning vælges globalt øverst, og de præcise datoer står altid synlige. Kortene kan tilføjes, fjernes,
 * flyttes (træk og slip eller knapper), fastgøres, gøres brede og nulstilles; valget gemmes kun lokalt.
 */
import { leads, profitBridge, refundStatus, signedKr, trust, verdict } from '@reel/screens';
import { showBreakdown } from '@reel/screens/dom';
import { h, type Child } from '../dom.ts';
import { type Context } from '../ui.ts';
import { segmented } from '@reel/screens/dom';
import { both, currentOrder } from '../views/comparisonPage.ts';
import { planFor } from '../pilot/cash.ts';
import { impactLine } from '../pilot/costsPage.ts';
import { leadList, resolve, short, trustLine, why } from '../pilot/shared.ts';
import { pilot } from '../pilot/state.ts';
import { lineChart, sparkline } from './charts.ts';
import { autoGrain, changeOf, format, roundAmounts, GRAIN_NAMES, grainsFor, measure, METRICS, metric, type Ctx, type FixedGrain, type Metric } from './metrics.ts';
import { compareBar } from './viewBar.ts';
import { confirmSaved } from './saved.ts';
import { layout, resetLayout, setLayout } from './view.ts';

/** Skærmens egen tilstand: redigering og hvilke kort der er åbne. Overlever, når siden tegnes igen. */
let editing = false;
const opened = new Set<string>();

export function overview(context: Context, redraw: () => void, tour?: () => void): Child {
  const w = context.world();
  const plan = planFor(context);
  const ctx: Ctx = { world: w, metaConnected: pilot().meta.status === 'connected', plan };
  const r = resolve(context);
  const [a, b] = [r.cmp.a, r.cmp.b];
  const lay = layout();
  const own = pilot();

  const arrow = (d: 'up' | 'down' | 'flat') => (d === 'up' ? '▲' : d === 'down' ? '▼' : '■');
  const sheet = (m: Metric) => () => {
    if (!r.a || !r.b || !m.breakdown || !m.value) return;
    showBreakdown(both(m.name, m.breakdown, r.a, r.b, (rep) => m.value!({ report: rep, meta: null }) ?? 0, r.names), currentOrder(context));
  };

  /** Træk i håndtaget (mus eller finger). Kun håndtaget fanger berøringen, så sidens almindelige scroll ikke forstyrres. */
  const startDrag = (id: string, event: PointerEvent) => {
    event.preventDefault();
    const grip = event.currentTarget as HTMLElement;
    const source = grip.closest('li')!;
    grip.setPointerCapture(event.pointerId);
    source.classList.add('dragging');
    const under = (e: PointerEvent) => document.elementsFromPoint(e.clientX, e.clientY).find((n): n is HTMLElement => n instanceof HTMLElement && n.matches('li.kc[data-metric]') && n !== source);
    // Nær skærmens kant ruller siden af sig selv, så kortet kan trækkes længere end det, der er synligt.
    let pointerY = -1;
    let scrolling = 0;
    const roll = () => {
      const edge = Math.min(80, window.innerHeight / 4);
      const speed = pointerY < 0 ? 0 : pointerY < edge ? -(edge - pointerY) / 4 : pointerY > window.innerHeight - edge ? (pointerY - (window.innerHeight - edge)) / 4 : 0;
      if (speed) window.scrollBy(0, speed);
      scrolling = requestAnimationFrame(roll);
    };
    scrolling = requestAnimationFrame(roll);
    const mark = (e: PointerEvent) => { pointerY = e.clientY; document.querySelectorAll('.kc.drop').forEach((n) => n.classList.remove('drop')); under(e)?.classList.add('drop'); };
    const stop = () => { cancelAnimationFrame(scrolling); grip.removeEventListener('pointermove', mark); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', stop); source.classList.remove('dragging'); document.querySelectorAll('.kc.drop').forEach((n) => n.classList.remove('drop')); };
    const up = (e: PointerEvent) => {
      const to = under(e)?.dataset['metric'];
      stop();
      if (!to) return;
      setLayout((d) => { const i = d.ids.indexOf(id); const j = d.ids.indexOf(to); d.ids.splice(i, 1); d.ids.splice(j, 0, id); });
      redraw();
    };
    grip.addEventListener('pointermove', mark);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', stop);
  };

  /** Tastatur: pil op/ned på håndtaget flytter kortet, og fokus bliver på håndtaget. */
  const keyMove = (id: string, event: KeyboardEvent) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    setLayout((d) => { const i = d.ids.indexOf(id); const j = i + (event.key === 'ArrowDown' ? 1 : -1); if (j >= 0 && j < d.ids.length) [d.ids[i], d.ids[j]] = [d.ids[j]!, d.ids[i]!]; });
    redraw();
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`li[data-metric="${id}"] .kc-grip`)?.focus());
  };

  const card = (m: Metric, index: number, total: number): HTMLElement => {
    const off = m.unavailable?.(ctx) ?? null;
    const pinned = lay.pinned.includes(m.id);
    const wide = lay.wide.includes(m.id);
    const li = h('li', { class: `kc${wide ? ' wide' : ''}${off ? ' off' : ''}${pinned ? ' pinned' : ''}`, 'data-metric': m.id });
    const controls = editing ? h('div', { class: 'kc-edit' },
      h('button', { type: 'button', class: 'kc-grip', 'aria-label': `Træk ${m.name} for at flytte`, title: 'Træk for at flytte', 'data-test': 'kpi-grip', onpointerdown: (event: Event) => startDrag(m.id, event as PointerEvent), onkeydown: (event: Event) => keyMove(m.id, event as KeyboardEvent) }, '⠿ Træk'),
      h('button', { type: 'button', class: 'link', disabled: index === 0, 'aria-label': `Flyt ${m.name} op`, onclick: () => { setLayout((d) => { const i = d.ids.indexOf(m.id); [d.ids[i - 1], d.ids[i]] = [d.ids[i]!, d.ids[i - 1]!]; }); redraw(); } }, 'Op'),
      h('button', { type: 'button', class: 'link', disabled: index === total - 1, 'aria-label': `Flyt ${m.name} ned`, onclick: () => { setLayout((d) => { const i = d.ids.indexOf(m.id); [d.ids[i + 1], d.ids[i]] = [d.ids[i]!, d.ids[i + 1]!]; }); redraw(); } }, 'Ned'),
      h('button', { type: 'button', class: 'link', 'aria-pressed': String(pinned), 'aria-label': `${pinned ? 'Frigør' : 'Fastgør'} ${m.name}`, onclick: () => { setLayout((d) => { d.pinned = pinned ? d.pinned.filter((x) => x !== m.id) : [...d.pinned, m.id]; }); redraw(); } }, pinned ? 'Frigør' : 'Fastgør'),
      h('button', { type: 'button', class: 'link', 'aria-pressed': String(wide), 'aria-label': `${wide ? 'Gør smallere' : 'Gør bredere'}: ${m.name}`, onclick: () => { setLayout((d) => { d.wide = wide ? d.wide.filter((x) => x !== m.id) : [...d.wide, m.id]; }); redraw(); } }, wide ? 'Smal' : 'Bred'),
      h('button', { type: 'button', class: 'link', 'aria-label': `Fjern ${m.name}`, onclick: () => { const before = structuredClone(lay); setLayout((d) => { d.ids = d.ids.filter((x) => x !== m.id); d.pinned = d.pinned.filter((x) => x !== m.id); d.wide = d.wide.filter((x) => x !== m.id); }); redraw(); confirmSaved(`${m.name} er fjernet`, { label: 'Fortryd', run: () => { setLayout((d) => { Object.assign(d, before); }); redraw(); } }); } }, 'Fjern')) : null;
    if (off) return h('li', { class: li.className, 'data-metric': m.id, 'data-state': 'unavailable' }, h('div', { class: 'kc-main' }, h('span', { class: 'kc-name' }, m.name), h('strong', { class: 'kc-value' }, 'Ikke tilgængelig'), h('span', { class: 'kc-note' }, off)), controls);
    const now = a ? measure(m, ctx, a) : null;
    const before = b ? measure(m, ctx, b) : null;
    const change = now && before ? changeOf(m, now.value, before.value) : null;
    const open = opened.has(m.id);
    const compareText = !b ? 'Ingen sammenligning valgt'
      : change ? `mod ${r.names[1]}` : 'Ingen data for sammenligningsperioden';
    const more = h('div', { class: 'kc-more', hidden: !open },
      h('p', {}, m.explain),
      now && m.unit === 'kr' ? h('p', { class: 'muted' }, `Præcist: ${format(m, now.value, true)}`) : null,
      a ? h('p', { class: 'muted' }, `Perioden: ${short(a)}${b ? ` mod ${short(b)}` : ''}.`) : null,
      m.breakdown && r.a && r.b ? h('p', {}, h('button', { type: 'button', class: 'link', onclick: sheet(m) }, 'Se regnestykket')) : null);
    const main = h('button', {
      type: 'button', class: 'kc-main', 'aria-expanded': String(open), 'aria-label': `${m.name}: ${now ? format(m, now.value) : 'ingen data'}. Vis forklaring`,
      onclick: (event: Event) => {
        const next = !opened.has(m.id);
        if (next) opened.add(m.id); else opened.delete(m.id);
        (event.currentTarget as HTMLElement).setAttribute('aria-expanded', String(next));
        more.hidden = !next;
      },
    }, h('span', { class: 'kc-name' }, m.name),
    h('strong', { class: 'kc-value', 'data-precise': now ? format(m, now.value, true) : '', title: now && m.unit === 'kr' ? `Præcist: ${format(m, now.value, true)}` : undefined }, now ? format(m, now.value) : '–'),
    h('span', { class: `kc-delta ${change?.tone ?? ''}`, 'data-direction': change?.direction ?? 'none' }, change ? [arrow(change.direction), ' ', change.text, ' '] : null, h('span', { class: 'kc-vs' }, compareText)),
    now && now.series.length > 1 ? sparkline(now.series, `${m.name}, forløb i perioden${now.smoothed ? ' (7 dages glidende)' : ''}`) : null);
    li.append(main, more, ...(controls ? [controls] : []));
    return li;
  };

  const ids = lay.ids.filter((id) => metric(id));
  const cards = h('ul', { class: `kc-grid${editing ? ' editing' : ''}`, 'data-test': 'kpi-grid' }, ids.map((id, i) => card(metric(id)!, i, ids.length)));
  const addable = METRICS.filter((m) => !ids.includes(m.id));
  const tools = editing ? h('div', { class: 'kc-tools', 'data-test': 'kpi-tools' },
    h('h3', {}, 'Tilføj nøgletal'),
    addable.length ? h('ul', { class: 'kc-add' }, addable.map((m) => {
      const why = m.unavailable?.(ctx) ?? null;
      return h('li', {}, h('button', { type: 'button', class: 'button', disabled: !!why, onclick: () => { setLayout((d) => { d.ids.push(m.id); }); redraw(); } }, `Tilføj ${m.name}`), why ? h('small', { class: 'muted' }, ` Utilgængelig: ${why}`) : null);
    })) : h('p', { class: 'muted' }, 'Alle nøgletal er på overblikket.'),
    h('p', { class: 'kc-hint muted' }, 'Træk i håndtaget "Træk" for at flytte et kort, eller brug pil op/ned på håndtaget eller knapperne Op og Ned. Fastgør lader et kort blive øverst. Dit valg gemmes kun i denne browser.'),
    h('p', {}, h('button', { type: 'button', class: 'button', onclick: () => { resetLayout(); redraw(); } }, 'Nulstil til standard'))) : null;

  // Hovedgrafen: ét nøgletal over perioden, med sammenligningen som stiplet linje.
  const chosen = metric(lay.chart ?? 'profit') ?? metric('profit')!;
  const pickable = METRICS.filter((m) => ids.includes(m.id) && !m.unavailable?.(ctx));
  const allowed = a ? grainsFor(a) : [];
  const grain: FixedGrain = a ? (lay.grain && allowed.includes(lay.grain) ? lay.grain : autoGrain(a)) : 'dag';
  const nowM = a ? measure(chosen, ctx, a, grain) : null;
  const beforeM = b ? measure(chosen, ctx, b, grain) : null;
  const chart = nowM && a && nowM.series.length > 1
    ? lineChart({
      question: `Hvordan udvikler ${chosen.name.toLowerCase()} sig i perioden?`,
      label: `${chosen.name} pr. ${grain === 'dag' ? 'dag' : grain === 'uge' ? 'uge' : 'måned'}`,
      series: [{ name: r.names[0] || 'Perioden', values: nowM.series, labels: nowM.labels },
        ...(b && beforeM && beforeM.series.length > 1 ? [{ name: r.names[1] || 'Sammenligning', values: beforeM.series, labels: beforeM.labels, dashed: true }] : [])],
      format: (n) => format(chosen, n), axis: chosen.unit === 'kr' ? undefined : (n) => format(chosen, n),
    })
    : h('p', { class: 'state' }, a && days(a) <= 1 ? 'En enkelt dag har ingen kurve. Vælg en længere periode for at se udviklingen.' : 'Der er ingen data i perioden.');
  const picker = h('label', { class: 'kc-pick' }, 'Vis ', h('select', {
    name: 'graf', 'aria-label': 'Nøgletal i grafen',
    onchange: (event: Event) => { setLayout((d) => { d.chart = (event.target as HTMLSelectElement).value; }); redraw(); },
  }, pickable.map((m) => h('option', { value: m.id, selected: m.id === chosen.id }, m.name))));

  // Det, der kræver opmærksomhed: manglende kostpriser først, så det, tallene peger på.
  const ready = r.a?.found && r.b?.found ? r : null;
  const found = ready ? leads(ready.a!.found!.report, ready.b!.found!.report, { a: r.names[0], b: r.names[1] }, refundStatus(ready.a!.found!.computed, ready.a!.range, context.file.today).open, 3) : [];
  const impact = impactLine(context);
  const changes = ready ? profitBridge(ready.a!.found!.report, ready.b!.found!.report).sort((x, y) => Math.abs(y.effect) - Math.abs(x.effect)).slice(0, 3) : [];

  return h('div', { class: 'pd pd-app' },
    h('header', { class: 'pd-head' }, h('h1', {}, 'Overblik'),
      h('p', { class: 'muted' }, `Fjordlin · Demobutik · fiktive tal til og med ${short({ from: context.file.today, to: context.file.today })}. `, tour ? h('button', { type: 'button', class: 'link', onclick: tour }, 'Vis rundtur') : null)),
    compareBar(context, r, redraw),
    !ready && a && measure(metric('profit')!, ctx, a).value !== null ? h('p', { class: 'pd-verdict', 'data-answer': true }, `Resultat før skat ${short(a)}: ${format(metric('profit')!, measure(metric('profit')!, ctx, a).value)}. ${b ? 'Sammenligningen kan ikke vises.' : 'Ingen sammenligning valgt.'}`) : null,
    ready ? h('p', { class: 'pd-verdict', 'data-answer': true }, trust(ready.a!.found!.report).level === 'preliminary' ? 'Foreløbigt: ' : '', roundAmounts(verdict(ready.a!.found!.report, ready.b!.found!.report, r.names[1]))) : null,
    h('section', { class: 'pd-q', 'aria-labelledby': 'k1', 'data-test': 'q-earn' },
      h('div', { class: 'kc-head' }, h('h2', { id: 'k1' }, 'Nøgletal'),
        h('button', { type: 'button', class: 'button', 'aria-pressed': String(editing), 'data-test': 'kpi-edit', onclick: () => { editing = !editing; redraw(); } }, editing ? 'Færdig' : 'Tilpas')),
      editing ? null : h('p', { class: 'muted kc-tip' }, 'Tryk på Tilpas for at tilføje, fjerne, flytte og fastgøre kort.'),
      cards, tools,
      ready ? trustLine(ready.a!.found!.report) : null,
      h('p', { class: 'pd-links' }, h('a', { class: 'more-link', href: '#/likviditet?fane=planlaeg' }, 'Hvad har jeg råd til? →'), ' ', h('a', { class: 'more-link', href: '#/likviditet' }, 'Likviditet →'))),
    h('section', { class: 'pd-q', 'aria-labelledby': 'k2', 'data-test': 'q-trend' },
      h('div', { class: 'kc-head' }, h('h2', { id: 'k2' }, 'Udvikling'), h('div', { class: 'kc-pickers' }, picker, allowed.length > 1 ? segmented('Interval', allowed.map((g) => [g, GRAIN_NAMES[g]] as const), grain, (next) => { setLayout((d) => { d.grain = next; }); redraw(); }) : null)), chart,
      nowM?.partial.some(Boolean) ? h('p', { class: 'muted ac-hint', 'data-test': 'partial-note' }, 'Første eller sidste punkt dækker kun en del af intervallet.') : null,
      nowM?.smoothed ? h('p', { class: 'muted ac-hint', 'data-test': 'smoothed-note' }, 'Kurven er et 7 dages glidende tal, fordi enkelte dage har for lidt salg til et rimeligt forhold. Tallet på kortet er for hele perioden.') : null),
    h('section', { class: 'pd-q', 'aria-labelledby': 'k3', 'data-test': 'q-why' },
      h('h2', { id: 'k3' }, 'Hvad ændrede sig?'),
      changes.length ? h('ul', { class: 'kc-changes' }, changes.map((c) => h('li', {}, h('span', {}, c.label), h('strong', { class: c.effect >= 0 ? 'gain' : 'loss' }, signedKr(c.effect))))) : null,
      why(context, r, { fold: true })),
    h('section', { class: 'pd-q', 'aria-labelledby': 'k4', 'data-test': 'q-check' },
      h('h2', { id: 'k4' }, 'Hvad bør jeg undersøge?'),
      impact ? h('p', { class: 'pd-act', 'data-test': 'cost-prompt' }, h('strong', {}, impact.text), ' Udfyld dem for at gøre tallene sikrere. ', h('a', { class: 'more-link', href: '#/omkostninger' }, 'Udfyld kostpriser →')) : null,
      ready ? leadList(found) : h('p', { class: 'state' }, r.cmp.note ?? 'Vælg en sammenligning for at se, hvad tallene peger på.')),
    own.onboarding === 'faerdig' || own.onboarding === 'sprunget-over' ? null : h('p', { class: 'pd-setup' }, 'Opsætningen er ikke færdig. ', h('a', { href: '#/start' }, 'Fortsæt opsætningen')));
}

const days = (r: { from: string; to: string }) => Math.round((Date.parse(r.to) - Date.parse(r.from)) / 86_400_000) + 1;
