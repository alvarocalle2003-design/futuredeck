import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";

export const projects = Router();

projects.get("/", async (req, res) => {
  const cursor = req.query.cursor as string | undefined;
  const items = await prisma.project.findMany({
    where: { ownerId: res.locals.user.id },
    take: 50,
    ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    orderBy: { createdAt: "desc" },
  });
  res.json({ items, nextCursor: items.length === 50 ? items[49].id : null });
});

projects.post("/", async (req, res) => {
  const { name } = z.object({ name: z.string().min(1).max(120) }).parse(req.body);
  res.status(201).json(await prisma.project.create({ data: { name, ownerId: res.locals.user.id } }));
});

projects.get("/:id", async (req, res) => {
  const p = await prisma.project.findFirst({ where: { id: req.params.id, ownerId: res.locals.user.id }, include: { tasks: { take: 200 } } });
  if (!p) return res.status(404).end();
  res.json(p);
});

projects.delete("/:id", async (req, res) => {
  const { count } = await prisma.project.deleteMany({ where: { id: req.params.id, ownerId: res.locals.user.id } });
  res.status(count ? 204 : 404).end();
});
