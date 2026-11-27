/** Simuleringer oven på demodata. Motoren, facit og data ændres ikke; kilden bliver "Simuleret". */
import type { Dataset, Order, Ore, PeriodReport } from '@reel/engine';

/** "Tilføj kostpris": udfylder kun kostpriser, der mangler i data. Beløbet er pr. stk. uden moms. */
export function withCostScenario(data: Dataset, costs: Readonly<Record<string, Ore>>): Dataset {
  return {
    ...data,
    orders: data.orders.map((order) => {
      if (!order.lines.some((l) => l.unitCost.ore === null && Object.hasOwn(costs, l.id))) return order;
      return {
        ...order,
        lines: order.lines.map((line) => line.unitCost.ore === null && Object.hasOwn(costs, line.id)
          ? { ...line, unitCost: { ore: costs[line.id]!, source: 'Simuleret' as const } }
          : line),
      };
    }),
  };
}

export const isSimulated = (order: Order): boolean =>
  order.costs.shipping.source === 'Simuleret' || order.lines.some((l) => l.unitCost.source === 'Simuleret');

/** Motoren mærker kun fragtscenariet; her mærkes også tal, der påvirkes af en simuleret kostpris. */
export function markSimulated(report: PeriodReport): PeriodReport {
  for (const order of report.orders) order.simulated = isSimulated(order.result.order);
  for (const product of report.products) product.simulated = product.orders.some((entry) => entry.order.simulated);
  report.simulated = report.orders.some((o) => o.simulated);
  return report;
}
