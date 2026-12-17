import express from "express";
import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { requireUser } from "./auth.js";
import { requireMember } from "./authorize.js";
import { documents } from "./routes/documents.js";
import { shares } from "./routes/shares.js";

export const app = express();
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => res.json({ ok: true }));
app.use("/api/orgs/:orgId/documents/:docId/shares", requireUser, requireMember, shares);
app.use("/api/orgs/:orgId/documents", requireUser, requireMember, documents);

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ZodError) return res.status(400).json({ error: "invalid_input", issues: err.issues });
  console.error(err);
  res.status(500).json({ error: "internal" });
});
