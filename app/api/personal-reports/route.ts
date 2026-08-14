import { env } from "cloudflare:workers";

type ReportBody = { userId?: string; date?: string; period?: string; content?: string };

async function prepareDb() {
  const db = env.DB;
  await db.prepare(`CREATE TABLE IF NOT EXISTS personal_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    date TEXT NOT NULL,
    period TEXT NOT NULL,
    content TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`).run();
  await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS personal_reports_user_date_period_unique ON personal_reports(user_id,date,period)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_personal_reports_date ON personal_reports(date)").run();
  return db;
}

function rowToReport(row: Record<string, unknown>) {
  return { id: row.id, userId: row.user_id, date: row.date, period: row.period, content: row.content, updatedAt: row.updated_at };
}

export async function GET(request: Request) {
  const db = await prepareDb();
  const url = new URL(request.url);
  const userId = url.searchParams.get("userId");
  const start = url.searchParams.get("start");
  const end = url.searchParams.get("end");
  let sql = "SELECT * FROM personal_reports WHERE 1=1";
  const values: string[] = [];
  if (userId) { sql += " AND user_id = ?"; values.push(userId); }
  if (start) { sql += " AND date >= ?"; values.push(start); }
  if (end) { sql += " AND date <= ?"; values.push(end); }
  sql += " ORDER BY date ASC, period ASC";
  const result = await db.prepare(sql).bind(...values).all();
  return Response.json({ reports: result.results.map((row) => rowToReport(row as Record<string, unknown>)) });
}

export async function POST(request: Request) {
  const body = await request.json() as ReportBody;
  if (!body.userId?.trim() || !body.date || !["上午", "下午"].includes(body.period || "")) return Response.json({ error: "早报资料不完整" }, { status: 400 });
  const content = body.content?.trim() || "";
  const db = await prepareDb();
  if (!content) {
    await db.prepare("DELETE FROM personal_reports WHERE user_id = ? AND date = ? AND period = ?").bind(body.userId.trim(), body.date, body.period).run();
    return Response.json({ deleted: true });
  }
  const now = new Date().toISOString();
  await db.prepare(`INSERT INTO personal_reports (user_id,date,period,content,updated_at) VALUES (?,?,?,?,?)
    ON CONFLICT(user_id,date,period) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at`)
    .bind(body.userId.trim(), body.date, body.period, content, now).run();
  const row = await db.prepare("SELECT * FROM personal_reports WHERE user_id = ? AND date = ? AND period = ?").bind(body.userId.trim(), body.date, body.period).first();
  return Response.json({ report: rowToReport(row as Record<string, unknown>) });
}
