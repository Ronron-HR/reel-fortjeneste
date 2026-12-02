/**
 * Fælles visning af forholdstal. Motoren regner ROAS og MER i hundrededele (635 = 6,35), og et forholdstal har ingen enhed.
 * Brug denne i al UI, så samme tal aldrig står som "635,00" det ene sted og "6,35 kr." det andet.
 */
export const formatRatio = (hundredths: number | null): string =>
  hundredths === null ? '–' : (hundredths / 100).toLocaleString('da-DK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
