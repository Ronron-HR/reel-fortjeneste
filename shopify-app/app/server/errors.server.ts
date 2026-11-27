/** Viser Shopifys fejltekst (fx manglende adgang til beskyttede kundedata) og logger detaljen på serveren. */
export function errorMessage(error: unknown): string {
  // Shopifys egne omdirigeringer (fx ny godkendelse) skal videre til rammeværket.
  if (error instanceof Response) throw error;
  console.error(error);
  const message = error instanceof Error ? error.message : "Ukendt fejl.";
  return /not approved|access denied/i.test(message)
    ? `${message} Tjek scopes og adgang til beskyttede kundedata i Dev Dashboard (se README).`
    : message;
}
