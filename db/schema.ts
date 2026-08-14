import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const projects = sqliteTable("projects", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  date: text("date").notNull(),
  time: text("time").notNull(),
  title: text("title").notNull(),
  type: text("type").notNull(),
  status: text("status").notNull(),
  crew: text("crew").notNull().default("[]"),
  assignments: text("assignments").notNull().default("{}"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const personalReports = sqliteTable("personal_reports", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: text("user_id").notNull(),
  date: text("date").notNull(),
  period: text("period").notNull(),
  content: text("content").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [uniqueIndex("personal_reports_user_date_period_unique").on(table.userId, table.date, table.period)]);

export const riskAcknowledgements = sqliteTable("risk_acknowledgements", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  riskKey: text("risk_key").notNull().unique(),
  acknowledgedBy: text("acknowledged_by").notNull(),
  acknowledgedAt: text("acknowledged_at").notNull(),
});

export const personnel = sqliteTable("personnel", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  group: text("team_group").notNull(),
  level: text("level").notNull().default(""),
  restDay: text("rest_day").notNull().default(""),
  status: text("status").notNull().default("在职"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});
