/** Driftstjek: svarer "ok", når serveren kører og databasen kan nås. Viser intet om butikken. */
import db from "../db.server";

export const loader = async () => {
  await db.$queryRaw`SELECT 1`;
  return new Response("ok", { headers: { "Cache-Control": "no-store" } });
};
