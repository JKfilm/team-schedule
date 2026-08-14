import { env } from "cloudflare:workers";

async function prepareDb() {
  const db = env.DB;
  await db.prepare(`CREATE TABLE IF NOT EXISTS risk_acknowledgements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    risk_key TEXT NOT NULL UNIQUE,
    acknowledged_by TEXT NOT NULL,
    acknowledged_at TEXT NOT NULL
  )`).run();
  return db;
}

export async function GET() {
  const db = await prepareDb();
  const result = await db.prepare("SELECT risk_key FROM risk_acknowledgements ORDER BY acknowledged_at DESC").all();
  return Response.json({ acknowledgedKeys: result.results.map((row) => String((row as Record<string, unknown>).risk_key)) });
}

export async function POST(request: Request) {
  const body = await request.json() as { riskKey?: string; acknowledgedBy?: string };
  if (!body.riskKey?.trim()) return Response.json({ error: "缺少风险标识" }, { status: 400 });
  const db = await prepareDb();
  await db.prepare(`INSERT INTO risk_acknowledgements (risk_key,acknowledged_by,acknowledged_at) VALUES (?,?,?)
    ON CONFLICT(risk_key) DO UPDATE SET acknowledged_by = excluded.acknowledged_by, acknowledged_at = excluded.acknowledged_at`)
    .bind(body.riskKey.trim(), body.acknowledgedBy?.trim() || "管理员", new Date().toISOString()).run();
  return Response.json({ ok: true });
}
