import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export const defaultDatabasePath = path.join(projectRoot, "data", "ticketing.db");

const schema = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");

function migrateUsersTable(database) {
  const columns = database.prepare("PRAGMA table_info(users)").all();
  const columnNames = new Set(columns.map((column) => column.name));

  if (!columnNames.has("password_hash")) {
    database.exec("ALTER TABLE users ADD COLUMN password_hash TEXT");
  }

  if (!columnNames.has("role")) {
    database.exec(`
      ALTER TABLE users
      ADD COLUMN role TEXT NOT NULL DEFAULT 'attendee'
      CHECK (role IN ('attendee', 'organizer', 'staff'))
    `);
  }
}

export function openDatabase(filename = defaultDatabasePath) {
  if (filename !== ":memory:") {
    mkdirSync(path.dirname(path.resolve(filename)), { recursive: true });
  }

  const database = new DatabaseSync(filename);

  database.exec("PRAGMA foreign_keys = ON");
  database.exec(schema);
  migrateUsersTable(database);

  return database;
}

export default openDatabase;