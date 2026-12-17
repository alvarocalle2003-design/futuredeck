import express from "express";
import session from "express-session";
import multer from "multer";
import crypto from "node:crypto";
import pg from "pg";
import OpenAI from "openai";

const app = express();
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const openai = new OpenAI({ apiKey: process.env.VITE_OPENAI_API_KEY });
const upload = multer({ dest: "uploads/" });

app.use(express.json());
app.use(session({ secret: process.env.SESSION_SECRET, resave: false, saveUninitialized: false }));
app.use(express.static("public"));

const md5 = (s) => crypto.createHash("md5").update(s).digest("hex");
const requireUser = (req, res, next) => (req.session.userId ? next() : res.status(401).end());

app.post("/api/login", async (req, res) => {
  const { rows } = await db.query("select * from users where email = $1", [req.body.email]);
  if (!rows[0] || rows[0].password_hash !== md5(req.body.password)) return res.status(401).json({ error: "bad login" });
  req.session.userId = rows[0].id;
  res.json({ ok: true });
});

app.get("/api/notes", requireUser, async (req, res) => {
  const { rows } = await db.query("select * from notes where user_id = $1 order by created_at desc", [req.session.userId]);
  res.json(rows);
});

app.get("/api/notes/:id", requireUser, async (req, res) => {
  const { rows } = await db.query("select * from notes where id = $1", [req.params.id]);
  res.json(rows[0]);
});

app.post("/api/notes", requireUser, upload.single("pdf"), async (req, res) => {
  const { rows } = await db.query(
    "insert into notes (user_id, title, body, pdf_path) values ($1, $2, $3, $4) returning *",
    [req.session.userId, req.body.title, req.body.body, req.file?.path]
  );
  res.json(rows[0]);
});

app.post("/api/notes/:id/summary", requireUser, async (req, res) => {
  const user = (await db.query("select credits from users where id = $1", [req.session.userId])).rows[0];
  if (user.credits < 1) return res.status(402).json({ error: "no credits" });
  const note = (await db.query("select * from notes where id = $1", [req.params.id])).rows[0];
  const out = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [{ role: "user", content: "Summarize:\n" + note.body }],
  });
  await db.query("update users set credits = $1 where id = $2", [user.credits - 1, req.session.userId]);
  res.json({ summary: out.choices[0].message.content });
});

app.post("/webhook/stripe", async (req, res) => {
  const event = req.body;
  if (event.type === "checkout.session.completed") {
    const s = event.data.object;
    await db.query("update users set credits = credits + $1 where id = $2", [Number(s.metadata.credits), Number(s.metadata.userId)]);
  }
  res.json({ received: true });
});

app.listen(3000, () => console.log("listening on 3000"));
