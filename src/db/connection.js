import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const defaultDatabasePath = path.join(projectRoot, "data", "ticketing.db");
const schema = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");

export function openDatabase(filename = defaultDatabasePath) {
  if (filename !== ":memory:") {
    mkdirSync(path.dirname(path.resolve(filename)), { recursive: true });
  }

  const database = new DatabaseSync(filename);
  database.exec("PRAGMA foreign_keys = ON");
  database.exec(schema);
  return database;
}

export default openDatabase;
