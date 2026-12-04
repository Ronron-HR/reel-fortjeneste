/** Bygger DOM-noder direkte, så tekst aldrig tolkes som HTML. */
export type Child = Node | string | number | false | null | undefined | Child[];

type Props = Record<string, string | boolean | ((event: Event) => void) | undefined>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (typeof value === 'function') element.addEventListener(name.slice(2), value);
    else element.setAttribute(name, value === true ? '' : value);
  }
  append(element, children);
  return element;
}

/** SVG-udgaven af `h`. */
export function s(tag: string, attributes: Record<string, string | number> = {}, ...children: Child[]): SVGElement {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  append(element, children);
  return element;
}

function append(parent: Element, children: Child[]): void {
  for (const child of children) {
    if (child === false || child === null || child === undefined) continue;
    if (Array.isArray(child)) append(parent, child);
    else parent.append(child instanceof Node ? child : String(child));
  }
}

/** Det inputfelt, en hændelse kom fra. Typevagt i stedet for en typepåstand: fejler højlydt, hvis hændelsen ikke kom fra et inputfelt. */
export function inputOf(event: Event): HTMLInputElement {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) throw new Error('Hændelsen kom ikke fra et inputfelt');
  return target;
}

/** Det valgfelt, en hændelse kom fra (se inputOf). */
export function selectOf(event: Event): HTMLSelectElement {
  const target = event.target;
  if (!(target instanceof HTMLSelectElement)) throw new Error('Hændelsen kom ikke fra et valgfelt');
  return target;
}
