/** Træk og slip til nøgletallene: mus, finger (langt tryk) og tastatur, med beskeder på dansk til skærmlæsere. */
import {
  Accessibility, DragDropManager, Feedback, KeyboardSensor, PointerActivationConstraints, PointerSensor,
  type DragEndEvent, type DragOverEvent, type DragStartEvent,
} from '@dnd-kit/dom';
import type { KpiCard } from '../state.ts';
import { fullName } from './kpiCatalog.ts';

export { isSortable, Sortable } from '@dnd-kit/dom/sortable';

/** Så længe skal fingeren hvile, før et kort tages. Kortere bevægelser ruller siden. */
export const LONG_PRESS_MS = 300;

/** Kun ét trækværktøj ad gangen; det gamle ryddes, når nøgletallene tegnes om. */
let dragging: DragDropManager | null = null;

export function stopDragging(): void {
  dragging?.destroy();
  dragging = null;
}

/** Et nyt trækværktøj til kortene. `selected` er de valgte nøgletal i den viste rækkefølge. */
export function dragManager(selected: () => KpiCard[]): DragDropManager {
  stopDragging();
  const name = (id: unknown) => fullName(String(id) as KpiCard);
  const place = (id: unknown) => `plads ${selected().indexOf(String(id) as KpiCard) + 1} af ${selected().length}`;
  dragging = new DragDropManager({
    sensors: [
      PointerSensor.configure({
        activationConstraints: (event) => (event.pointerType === 'touch'
          ? [new PointerActivationConstraints.Delay({ value: LONG_PRESS_MS, tolerance: 8 })]
          : [new PointerActivationConstraints.Distance({ value: 6 })]),
        // Hele kortet kan trækkes med mus og finger; knapperne på det kan ikke.
        activatorElements: (source) => [source.element, source.handle],
        preventActivation: (event) => !!(event.target as Element).closest('.kpi-remove, .kpi-moves'),
      }),
      KeyboardSensor,
    ],
    plugins: (defaults) => [
      ...defaults.filter((p) => p !== Accessibility && p !== Feedback),
      Feedback.configure({ dropAnimation: null }),
      Accessibility.configure({
        screenReaderInstructions: { draggable: 'Tryk mellemrum for at tage kortet. Flyt det med piletasterne, slip med mellemrum, eller fortryd med Escape.' },
        announcements: {
          dragstart: ({ operation }: DragStartEvent) => `${name(operation.source?.id)} er taget fra ${place(operation.source?.id)}.`,
          // Den nye plads læses op fra siden selv, når kortene har flyttet sig.
          dragover: (_: DragOverEvent) => undefined,
          dragend: ({ operation, canceled }: DragEndEvent) => (canceled
            ? `Flytningen er annulleret. ${name(operation.source?.id)} står, hvor det stod.`
            : `${name(operation.source?.id)} er sluppet.`),
        },
      }),
    ],
  });
  return dragging;
}
