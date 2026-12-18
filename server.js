import express from "express";
import pg from "pg";
import { randomBytes } from "node:crypto";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
await pool.query(`CREATE TABLE IF NOT EXISTS links (
  id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, url TEXT NOT NULL,
  clicks INT NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);

const app = express();
app.use(express.json());
app.use(express.static("public"));

app.get("/api/links", async (_q, r) =>
  r.json((await pool.query("SELECT * FROM links ORDER BY created_at DESC LIMIT 200")).rows));

app.get("/api/stats", async (_q, r) =>
  r.json((await pool.query("SELECT count(*)::int AS links, COALESCE(sum(clicks),0)::int AS clicks FROM links")).rows[0]));

app.post("/api/links", async (q, r) => {
  let { url, code } = q.body || {};
  try { const u = new URL(url); if (!/^https?:$/.test(u.protocol)) throw 0; }
  catch { return r.status(400).json({ error: "Enter a valid http(s) URL" }); }
  if (code && !/^[\w-]{3,32}$/.test(code)) return r.status(400).json({ error: "Code: 3-32 letters, digits, - or _" });
  code = code || randomBytes(4).toString("base64url");
  try {
    r.status(201).json((await pool.query("INSERT INTO links(code,url) VALUES($1,$2) RETURNING *", [code, url])).rows[0]);
  } catch (e) {
    r.status(e.code === "23505" ? 409 : 500).json({ error: e.code === "23505" ? "Code already taken" : "Server error" });
  }
});

app.delete("/api/links/:id", async (q, r) => {
  await pool.query("DELETE FROM links WHERE id=$1", [q.params.id]); r.status(204).end();
});

app.get("/:code", async (q, r, next) => {
  const x = await pool.query("UPDATE links SET clicks=clicks+1 WHERE code=$1 RETURNING url", [q.params.code]);
  x.rows[0] ? r.redirect(x.rows[0].url) : next();
});

app.listen(8080, "0.0.0.0", () => console.log("listening 8080"));
