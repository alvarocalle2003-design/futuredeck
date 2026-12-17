import express from "express";
import { requireUser } from "./auth.js";
import { projects } from "./routes/projects.js";
import { tasks } from "./routes/tasks.js";

const app = express();
app.use(express.json());
app.get("/health", (_req, res) => res.json({ ok: true }));
app.use("/api/projects", requireUser, projects);
app.use("/api/projects/:projectId/tasks", requireUser, tasks);
app.listen(process.env.PORT ?? 3000);
