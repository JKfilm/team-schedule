import { env } from "cloudflare:workers";
import augustProjects from "../../data/august-projects.json";

const seed = augustProjects.map((project) => [project.date, project.time, project.title, project.type, project.status, JSON.stringify(project.crew), JSON.stringify(project.assignments)]);

async function prepareDb() {
  const db = env.DB;
  await db.prepare(`CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    time TEXT NOT NULL,
    title TEXT NOT NULL,
    type TEXT NOT NULL,
    status TEXT NOT NULL,
    crew TEXT NOT NULL DEFAULT '[]',
    assignments TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`).run();
  try { await db.prepare("ALTER TABLE projects ADD COLUMN assignments TEXT NOT NULL DEFAULT '{}'").run(); } catch { /* already migrated */ }
  await db.prepare("CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_projects_date ON projects(date)").run();
  const importMarker = await db.prepare("SELECT value FROM app_meta WHERE key = ?").bind("august_pdf_import_v1").first();
  if (!importMarker) {
    const now = new Date().toISOString();
    await db.prepare("DELETE FROM projects").run();
    await db.batch(seed.map((item) => db.prepare("INSERT INTO projects (date,time,title,type,status,crew,assignments,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)").bind(...item, now, now)));
    await db.prepare("INSERT INTO app_meta (key, value) VALUES (?, ?)").bind("august_pdf_import_v1", now).run();
  }
  return db;
}

function rowToProject(row: Record<string, unknown>) {
  return { id: row.id, date: row.date, time: row.time, title: row.title, type: row.type, status: row.status, crew: JSON.parse(String(row.crew || "[]")), assignments: JSON.parse(String(row.assignments || "{}")) };
}

export async function GET() {
  const db = await prepareDb();
  const result = await db.prepare("SELECT * FROM projects ORDER BY date ASC, id DESC").all();
  return Response.json({ projects: result.results.map((row) => rowToProject(row as Record<string, unknown>)) });
}

export async function POST(request: Request) {
  const body = await request.json() as { date?: string; time?: string; title?: string; type?: string; status?: string; crew?: string[]; assignments?: Record<string, string[]> };
  if (!body.title?.trim() || !body.date || !body.time) return Response.json({ error: "项目资料不完整" }, { status: 400 });
  const db = await prepareDb();
  const now = new Date().toISOString();
  const result = await db.prepare("INSERT INTO projects (date,time,title,type,status,crew,assignments,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)")
    .bind(body.date, body.time, body.title.trim(), body.type || "婚礼当天", body.status || "待定", JSON.stringify(body.crew || []), JSON.stringify(body.assignments || {}), now, now).run();
  const row = await db.prepare("SELECT * FROM projects WHERE id = ?").bind(result.meta.last_row_id).first();
  return Response.json({ project: rowToProject(row as Record<string, unknown>) }, { status: 201 });
}

export async function PUT(request: Request) {
  const body = await request.json() as { id?: number; date?: string; time?: string; title?: string; type?: string; status?: string; crew?: string[]; assignments?: Record<string, string[]> };
  if (!body.id) return Response.json({ error: "缺少项目编号" }, { status: 400 });
  const db = await prepareDb();
  if (body.title !== undefined || body.date !== undefined || body.time !== undefined) {
    if (!body.title?.trim() || !body.date || !body.time) return Response.json({ error: "项目资料不完整" }, { status: 400 });
    await db.prepare("UPDATE projects SET date = ?, time = ?, title = ?, type = ?, status = ?, crew = ?, assignments = ?, updated_at = ? WHERE id = ?")
      .bind(body.date, body.time, body.title.trim(), body.type || "婚礼当天", body.status || "待定", JSON.stringify(body.crew || []), JSON.stringify(body.assignments || {}), new Date().toISOString(), body.id).run();
    const row = await db.prepare("SELECT * FROM projects WHERE id = ?").bind(body.id).first();
    return Response.json({ project: rowToProject(row as Record<string, unknown>) });
  }
  if (!Array.isArray(body.crew)) return Response.json({ error: "人员安排无效" }, { status: 400 });
  await db.prepare("UPDATE projects SET crew = ?, assignments = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify(body.crew), JSON.stringify(body.assignments || {}), new Date().toISOString(), body.id).run();
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  const db = await prepareDb();
  const url = new URL(request.url);
  if (url.searchParams.get("reset") !== "1") {
    const body = await request.json().catch(() => ({})) as { id?: number };
    if (!body.id) return Response.json({ error: "缺少项目编号" }, { status: 400 });
    await db.prepare("DELETE FROM projects WHERE id = ?").bind(body.id).run();
    return Response.json({ ok: true });
  }
  const now = new Date().toISOString();
  await db.prepare("DELETE FROM projects").run();
  await db.batch(seed.map((item) => db.prepare("INSERT INTO projects (date,time,title,type,status,crew,assignments,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)").bind(...item, now, now)));
  const result = await db.prepare("SELECT * FROM projects ORDER BY date ASC, id DESC").all();
  return Response.json({ projects: result.results.map((row) => rowToProject(row as Record<string, unknown>)) });
}
