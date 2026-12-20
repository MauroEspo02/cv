import { isAuthenticated } from "../../_lib/auth.js";
import { withCap } from "../../_lib/capodanno.js";
import { currentGuest } from "../capodanno.js";

/* Le foto le vedono solo gli invitati entrati dal loro link e Mauro dal pannello */
export async function onRequestGet({ request, env }) {
  return withCap(env, async () => {
    if (!(await currentGuest(request, env)) && !(await isAuthenticated(request, env))) return new Response(null, { status: 401 });
    const id = Number(new URL(request.url).searchParams.get("id")) || 0;
    const row = await env.DB.prepare("SELECT photo FROM cap_guests WHERE id = ?").bind(id).first();
    if (!row || !row.photo) return new Response(null, { status: 404 });
    const bytes = Uint8Array.from(atob(row.photo), (c) => c.charCodeAt(0));
    return new Response(bytes, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
  });
}
