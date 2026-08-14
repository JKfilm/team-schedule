import { env } from "cloudflare:workers";
import personnelSeed from "../../data/personnel.json";

async function preparePersonnel() {
  const db = env.DB;
  await db.prepare(`CREATE TABLE IF NOT EXISTS personnel (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    team_group TEXT NOT NULL,
    level TEXT NOT NULL DEFAULT '',
    rest_day TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT '在职',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`).run();
  const count = await db.prepare("SELECT COUNT(*) AS total FROM personnel").first<{ total: number }>();
  if (!count?.total) {
    const now = new Date().toISOString();
    await db.batch(personnelSeed.map((person) => db.prepare("INSERT INTO personnel (name,team_group,level,rest_day,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?)").bind(person.name, person.group, person.level, person.restDay, person.status, now, now)));
  }
  return db;
}

export async function GET() {
  const db = await preparePersonnel();
  const result = await db.prepare("SELECT id,name,team_group,level,rest_day,status FROM personnel ORDER BY id ASC").all();
  return Response.json({ personnel: result.results.map((row) => ({ id: row.id, name: row.name, group: row.team_group, level: row.level, restDay: row.rest_day, status: row.status })) });
}
