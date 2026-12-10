import { isAuthenticated, jsonResponse } from "../../_lib/auth.js";
import { withTable, romeDay } from "../../_lib/stats.js";

export async function onRequestGet({ request, env }) {
  if (!(await isAuthenticated(request, env))) return jsonResponse({ error: "Non autorizzato" }, { status: 401 });

  const days = Math.min(Math.max(parseInt(new URL(request.url).searchParams.get("days"), 10) || 7, 1), 365);
  const from = romeDay(new Date(Date.now() - (days - 1) * 86400000));

  const [rows, daily] = await withTable(env, () => Promise.all([
    env.DB.prepare("SELECT page, kind, name, SUM(n) AS n, SUM(ms) AS ms FROM stats WHERE day >= ? GROUP BY page, kind, name")
      .bind(from).all(),
    env.DB.prepare("SELECT day, SUM(n) AS n FROM stats WHERE kind = 'view' AND day >= ? GROUP BY day ORDER BY day")
      .bind(from).all(),
  ]));

  return jsonResponse({ days, from, rows: rows.results || [], daily: daily.results || [] });
}
