/**
 * Overblik: tilpasselige nøgletalskort (navn, værdi, ændring, kurve, sammenligningsperiode, forklaring ved klik),
 * ét almindeligt linjediagram, de vigtigste ændringer som vandfald og højst tre ting at undersøge. Periode og
 * sammenligning vælges globalt øverst, og de præcise datoer står altid synlige. Kortene kan tilføjes, fjernes,
 * flyttes (træk og slip eller knapper), fastgøres, gøres brede og nulstilles; valget gemmes kun lokalt.
 */
import { contributionVerdict, leads, refundStatus, trust } from '@reel/screens';
import { showBreakdown } from '@reel/screens/dom';
import { type Child, h, inputOf } from '../dom.ts';
import { icon, type Context } from '../ui.ts';
import type { IconName } from '../icons.ts';
import { both, currentOrder } from '../views/comparisonPage.ts';
import { planFor } from '../pilot/cash.ts';
import { leadList, resolve, short, trustLine, why } from '../pilot/shared.ts';
import { pilot } from '../pilot/state.ts';
import { sparkline } from './charts.ts';
import { changeOf, format, roundAmounts, measure, METRICS, metric, repFor, type Ctx, type Metric } from './metrics.ts';
import { showBottomLine } from './bottomLine.ts';
import { changeSummary, infoRows, statusOf } from './cardInfo.ts';
import { compareBar } from './viewBar.ts';
import { attributionCard } from './attributionCard.ts';
import { trendCard } from './trendCard.ts';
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
  const hiddenIds = lay.hidden ?? [];
  const own = pilot();

  const arrow = (d: 'up' | 'down' | 'flat') => (d === 'up' ? '▲' : d === 'down' ? '▼' : '■');
  const statement = () => {
    const side = r.a;
    if (!side?.found) return;
    showBottomLine(side.found.report, side.found.data, `${r.names[0]} (${short(side.range)})`);
  };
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

  /** Kurven til et kort: 7 dages glidende gennemsnit af dagstal, så den ikke er en savtakket dagskurve. */
  const calm = (series: (number | null)[]): (number | null)[] => (series.length < 21 ? series : series.map((_, i) => {
    const win = series.slice(Math.max(0, i - 6), i + 1).filter((v): v is number => v !== null);
    return win.length ? win.reduce((a, v) => a + v, 0) / win.length : null;
  }));

  const card = (m: Metric, index: number, total: number, compact = false): HTMLElement => {
    const off = m.unavailable?.(ctx) ?? null;
    const pinned = lay.pinned.includes(m.id);
    const wide = lay.wide.includes(m.id);
    const shown = lay.ids.filter((id) => !hiddenIds.includes(id));
    const answerId = shown.includes('profit') ? 'profit' : shown.find((id) => metric(id));
    const isHidden = hiddenIds.includes(m.id);
    const li = h('li', { class: `kc${compact ? ' compact' : ''}${wide ? ' wide' : ''}${off ? ' off' : ''}${pinned ? ' pinned' : ''}${isHidden ? ' is-hidden' : ''}`, 'data-metric': m.id, ...(m.id === answerId ? { 'data-answer': true } : {}) });
    const tool = (name: IconName, label: string, run: () => void, disabled = false) =>
      h('button', { type: 'button', class: 'kc-tool', 'aria-label': label, title: label, disabled, onclick: run }, icon(name));
    const controls = editing && !compact ? h('div', { class: 'kc-edit' },
      h('button', { type: 'button', class: 'kc-grip', 'aria-label': `Træk ${m.name} for at flytte`, title: 'Træk for at flytte', 'data-test': 'kpi-grip', onpointerdown: (e: Event) => startDrag(m.id, e as PointerEvent), onkeydown: (e: Event) => keyMove(m.id, e as KeyboardEvent) }, icon('grip'), h('span', {}, 'Træk')),
      h('span', { class: 'kc-tools-row' },
        tool('up', `Flyt ${m.name} op`, () => { setLayout((d) => { const i = d.ids.indexOf(m.id); if (i > 0) [d.ids[i - 1], d.ids[i]] = [d.ids[i]!, d.ids[i - 1]!]; }); redraw(); }, index === 0),
        tool('down', `Flyt ${m.name} ned`, () => { setLayout((d) => { const i = d.ids.indexOf(m.id); if (i < d.ids.length - 1) [d.ids[i + 1], d.ids[i]] = [d.ids[i]!, d.ids[i + 1]!]; }); redraw(); }, index === total - 1),
        tool(pinned ? 'unpin' : 'pin', `${pinned ? 'Frigør' : 'Fastgør'} ${m.name}`, () => { setLayout((d) => { d.pinned = pinned ? d.pinned.filter((x) => x !== m.id) : [...d.pinned, m.id]; }); redraw(); }),
        tool(wide ? 'narrower' : 'wider', `${wide ? 'Gør smallere' : 'Gør bredere'}: ${m.name}`, () => { setLayout((d) => { d.wide = wide ? d.wide.filter((x) => x !== m.id) : [...d.wide, m.id]; }); redraw(); }),
        tool(isHidden ? 'show' : 'hide', `${isHidden ? 'Vis igen' : 'Skjul'}: ${m.name}`, () => {
          setLayout((d) => { d.hidden = isHidden ? (d.hidden ?? []).filter((x) => x !== m.id) : [...(d.hidden ?? []), m.id]; });
          redraw();
          if (!isHidden) confirmSaved(`${m.name} er skjult`, { label: 'Fortryd', run: () => { setLayout((d) => { d.hidden = (d.hidden ?? []).filter((x) => x !== m.id); }); redraw(); } });
        }),
        tool('trash', `Fjern ${m.name}`, () => {
          const before = structuredClone(lay);
          setLayout((d) => { d.ids = d.ids.filter((x) => x !== m.id); d.pinned = d.pinned.filter((x) => x !== m.id); d.wide = d.wide.filter((x) => x !== m.id); d.hidden = (d.hidden ?? []).filter((x) => x !== m.id); });
          redraw();
          confirmSaved(`${m.name} er fjernet`, { label: 'Fortryd', run: () => { setLayout((d) => { Object.assign(d, before); }); redraw(); } });
        }))) : null;
    if (off) return h('li', { class: li.className, 'data-metric': m.id, 'data-state': 'unavailable' }, h('div', { class: 'kc-main' }, h('span', { class: 'kc-name' }, m.name), h('span', { class: 'kc-value kc-off' }, 'Ikke tilgængelig'), h('span', { class: 'kc-note' }, off)), ...(controls ? [controls] : []));
    const now = a ? measure(m, ctx, a) : null;
    const before = b ? measure(m, ctx, b) : null;
    const change = now && before ? changeOf(m, now.value, before.value) : null;
    const rep = a ? repFor(ctx, a) : null;
    const status = statusOf(m, rep, now?.value ?? null);
    const open = opened.has(m.id);
    const compareText = !b ? 'Ingen sammenligning valgt'
      : change ? `mod ${r.names[1]}` : 'Ingen data for sammenligningsperioden';
    const infoId = `kc-info-${m.id}`;
    const more = h('div', { class: 'kc-more', id: infoId, hidden: !open, 'data-test': 'kpi-info' },
      change ? h('p', { class: 'kc-fullchange' }, `${changeSummary(m, change)} ${compareText}`) : null,
      h('dl', { class: 'kc-defs' }, infoRows(m, { rep, a, b, today: w.today, aText: a ? `${r.names[0]} (${short(a)})` : '', bText: b ? `${r.names[1]} (${short(b)})` : '' })
        .flatMap((row) => [h('dt', {}, row.label), h('dd', {}, row.value)])),
      before && before.value !== null && m.unit === 'kr' ? h('p', { class: 'muted' }, `Før: ${format(m, before.value, true)}`) : null,
      now && m.unit === 'kr' ? h('p', { class: 'muted' }, `Præcist: ${format(m, now.value, true)}`) : null,
      m.breakdown === 'result' && r.a && r.b ? h('p', {}, h('button', { type: 'button', class: 'link', onclick: sheet(m) }, 'Se regnestykket')) : null,
      m.id === 'profit' && r.a?.found ? h('p', {}, h('button', { type: 'button', class: 'link', onclick: statement }, 'Se opstilling')) : null);
    const pillText = change ? `${arrow(change.direction)} ${change.pill}` : !b ? 'Ingen sammenligning' : 'Ingen data at sammenligne med';
    const info = h('button', {
      type: 'button', class: 'kc-info', 'aria-expanded': String(open), 'aria-controls': infoId, 'aria-label': `Forklaring: ${m.name}`, title: `Forklaring: ${m.name}`,
      onclick: (event: Event) => {
        const next = !opened.has(m.id);
        if (next) opened.add(m.id); else opened.delete(m.id);
        (event.currentTarget as HTMLElement).setAttribute('aria-expanded', String(next));
        more.hidden = !next;
        li.classList.toggle('open', next);
      },
    }, icon('info'));
    const top = h('div', { class: 'kc-top' }, h('span', { class: 'kc-name' }, m.name), info);
    const deltaChip = h('span', { class: `kc-delta ${change?.tone ?? 'none'}`, 'data-direction': change?.direction ?? 'none', title: change ? `${changeSummary(m, change)} ${compareText}` : compareText },
      pillText, h('span', { class: 'hidden-text' }, change ? ` ${changeSummary(m, change)} ${compareText}` : ` ${compareText}`));
    const longValue = now ? format(m, now.value).length : 0;
    const body = [
      h('strong', { class: `kc-value${longValue > 14 ? ' kc-xlong' : longValue > 11 ? ' kc-long' : ''}`, 'data-precise': now ? format(m, now.value, true) : '', title: now && m.unit === 'kr' ? `Præcist: ${format(m, now.value, true)}` : undefined }, now ? format(m, now.value) : 'Ingen data'),
      deltaChip,
      compact ? null : h('span', { class: 'kc-short' }, m.short),
      status ? h('span', { class: `kc-status ${status.level}`, 'data-status': status.level, title: status.detail }, status.text, status.detail !== status.text ? h('span', { class: 'hidden-text' }, ` (${status.detail})`) : null) : null,
      now && now.series.length > 1 && !compact ? sparkline(now.smoothed ? now.series : calm(now.series), `${m.name}, forløb i perioden${now.smoothed || now.series.length >= 21 ? ' (7 dages glidende)' : ''}`, change?.tone ?? '') : null,
    ];
    // Resultat før skat åbner opstillingen, når man trykker på tallet.
    const main = m.id === 'profit' && r.a?.found
      ? h('div', { class: 'kc-main' }, top, h('button', { type: 'button', class: 'kc-body kc-open', 'aria-haspopup': 'dialog', 'data-test': 'open-statement', onclick: statement }, ...body, h('span', { class: 'kc-more-link' }, 'Se opstilling ›'), h('span', { class: 'hidden-text' }, ' Åbn opstilling')))
      : h('div', { class: 'kc-main' }, top, h('div', { class: 'kc-body' }, ...body));
    li.append(main, more, ...(controls ? [controls] : []));
    li.classList.toggle('open', open);
    return li;
  };

  // Skjulte kort ligger stadig i opsætningen; de ses kun, mens man redigerer, så de kan vises igen.
  const ids = lay.ids.filter((id) => metric(id));
  const drawn = editing ? ids : ids.filter((id) => !hiddenIds.includes(id));
  const cards = h('ul', { class: `kc-grid${editing ? ' editing' : ''}`, 'data-test': 'kpi-grid' }, drawn.map((id, i) => card(metric(id)!, i, drawn.length)));
  const addable = METRICS.filter((m) => !ids.includes(m.id));
  const compactIds = ['cogs', 'shipping', 'fees', 'refunds', 'aov'].filter((id) => !ids.includes(id) && !metric(id)?.unavailable?.(ctx));
  const compactRow = editing || !compactIds.length ? null : h('ul', { class: 'kc-grid compact', 'data-test': 'kpi-compact', 'aria-label': 'Flere nøgletal' }, compactIds.map((id) => card(metric(id)!, 0, 0, true)));
  const library = editing ? h('aside', { class: 'ov-library', 'data-test': 'kpi-tools', 'aria-label': 'Nøgletal du kan vise' },
    h('div', { class: 'ov-lib-head' }, h('h2', {}, 'Nøgletal'), h('p', { class: 'muted' }, `${ids.length} på overblikket, ${addable.length} kan tilføjes`)),
    h('input', { type: 'search', name: 'bibliotek', placeholder: 'Søg nøgletal', 'aria-label': 'Søg i nøgletal', oninput: (event: Event) => {
      const q = inputOf(event).value.trim().toLowerCase();
      document.querySelectorAll<HTMLElement>('.ov-library .lib-item').forEach((n) => { n.hidden = !!q && !(n.dataset['name'] ?? '').includes(q); });
    } }),
    h('ul', { class: 'lib-list' }, METRICS.map((m) => {
      const on = ids.includes(m.id);
      const why = m.unavailable?.(ctx) ?? null;
      return h('li', { class: `lib-item${on ? ' on' : ''}`, 'data-name': `${m.name} ${m.meaning}`.toLowerCase() },
        h('div', {}, h('strong', {}, m.name), h('small', {}, why ?? m.short)),
        on && hiddenIds.includes(m.id) ? h('button', { type: 'button', class: 'button', 'aria-label': `Vis ${m.name} igen`, onclick: () => { setLayout((d) => { d.hidden = (d.hidden ?? []).filter((x) => x !== m.id); }); redraw(); } }, 'Vis igen')
          : on ? h('span', { class: 'tag tag-active' }, 'På overblikket')
          : h('button', { type: 'button', class: 'button', 'aria-label': `Tilføj ${m.name}`, disabled: !!why, onclick: () => { setLayout((d) => { d.ids.push(m.id); }); redraw(); } }, 'Tilføj'));
    })),
    h('p', { class: 'ov-lib-foot muted' }, 'Træk i håndtaget, eller brug pilene. Skjul fjerner et kort fra overblikket uden at glemme dets plads. Dit valg gemmes pr. butik og kun i denne browser.'),
    h('p', {}, h('button', { type: 'button', class: 'button', onclick: () => { resetLayout(); redraw(); } }, 'Nulstil til standard'))) : null;

  // Det, der kræver opmærksomhed: manglende kostpriser først, så det, tallene peger på.
  const ready = r.a?.found && r.b?.found ? r : null;
  const found = ready ? leads(ready.a!.found!.report, ready.b!.found!.report, { a: r.names[0], b: r.names[1] }, refundStatus(ready.a!.found!.computed, ready.a!.range, context.file.today).open, 3) : [];
  const t = r.a?.found ? trust(r.a.found.report) : null;
  const trustChip = t && t.level !== 'complete'
    ? h('a', { class: `ov-chip ${t.level}`, href: '#/omkostninger', 'data-test': 'trust-chip', title: roundAmounts(`${t.headline} ${t.detail}`) }, icon('loss'), h('span', {}, t.level === 'preliminary' ? 'Foreløbige tal' : 'Skønnede tal'), h('small', {}, t.missing ? `${t.missing} mangler` : `${t.estimated} skøn`))
    : null;
  const preliminary = ready ? trust(ready.a!.found!.report).level === 'preliminary' : false;

  return h('div', { class: `pd pd-app ov${editing ? ' ov-editing' : ''}` },
    h('header', { class: 'ov-head' },
      h('h1', {}, 'Overblik'),
      compareBar(context, r, redraw),
      trustChip,
      h('button', { type: 'button', class: `button ov-edit${editing ? ' primary' : ''}`, 'aria-pressed': String(editing), 'data-test': 'kpi-edit', onclick: () => { editing = !editing; redraw(); } }, editing ? 'Færdig' : 'Tilpas')),
    editing ? h('p', { class: 'ov-banner', role: 'status' }, h('strong', {}, 'Du redigerer overblikket.'), ' Flyt, fastgør, gør bredere eller fjern kort. Tilføj fra listen til højre.') : null,
    h('div', { class: 'ov-body' },
      h('div', { class: 'ov-main' },
        h('section', { class: 'ov-cards', 'aria-labelledby': 'k1', 'data-test': 'q-earn' }, h('h2', { id: 'k1', class: 'hidden-text' }, 'Nøgletal'), cards, compactRow),
        trendCard({ r, ctx, ids, redraw }),
        attributionCard({ r, metaConnected: ctx.metaConnected, redraw }),
        h('div', { class: 'ov-two' },
          h('section', { class: 'card', 'aria-labelledby': 'k3', 'data-test': 'q-why' },
            h('h2', { id: 'k3' }, 'Hvad ændrede sig?'),
            ready ? h('p', { class: 'pd-verdict', 'data-answer': true }, preliminary ? 'Foreløbigt: ' : '', roundAmounts(contributionVerdict(ready.a!.found!.report, ready.b!.found!.report, r.names[1])))
              : a && measure(metric('profit')!, ctx, a).value !== null ? h('p', { class: 'pd-verdict', 'data-answer': true }, `Resultat før skat ${short(a)}: ${format(metric('profit')!, measure(metric('profit')!, ctx, a).value)}. Vælg en sammenligning for at se, hvad der ændrede sig.`) : null,
            why(context, r, { fold: true, compact: true })),
          h('section', { class: 'card', 'aria-labelledby': 'k4', 'data-test': 'q-check' },
            h('h2', { id: 'k4' }, 'Hvad bør jeg undersøge?'),
            ready ? leadList(found) : h('p', { class: 'state' }, r.cmp.note ?? 'Vælg en sammenligning for at se, hvad tallene peger på.'))),
        ready ? h('details', { class: 'card ov-basis', 'aria-label': 'Datagrundlag' }, h('summary', {}, 'Datagrundlag: kendt, skønnet og manglende'), trustLine(ready.a!.found!.report)) : null,
        h('p', { class: 'pd-links' }, h('a', { class: 'more-link', href: '#/likviditet?fane=planlaeg' }, 'Hvad har jeg råd til? →'), ' ', h('a', { class: 'more-link', href: '#/likviditet' }, 'Likviditet →'),
          tour ? h('button', { type: 'button', class: 'link', onclick: tour }, 'Vis rundtur') : null),
        own.onboarding === 'faerdig' || own.onboarding === 'sprunget-over' ? null : h('p', { class: 'pd-setup' }, 'Opsætningen er ikke færdig. ', h('a', { href: '#/start' }, 'Fortsæt opsætningen'))),
      library));
}

