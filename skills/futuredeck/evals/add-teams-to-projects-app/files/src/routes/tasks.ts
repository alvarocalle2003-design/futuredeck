import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";

export const tasks = Router({ mergeParams: true });

async function ownProject(projectId: string, userId: string) {
  return prisma.project.findFirst({ where: { id: projectId, ownerId: userId } });
}

tasks.post("/", async (req, res) => {
  if (!(await ownProject(req.params.projectId, res.locals.user.id))) return res.status(404).end();
  const { title } = z.object({ title: z.string().min(1).max(200) }).parse(req.body);
  res.status(201).json(await prisma.task.create({ data: { title, projectId: req.params.projectId } }));
});

tasks.patch("/:taskId", async (req, res) => {
  if (!(await ownProject(req.params.projectId, res.locals.user.id))) return res.status(404).end();
  const { done } = z.object({ done: z.boolean() }).parse(req.body);
  const { count } = await prisma.task.updateMany({ where: { id: req.params.taskId, projectId: req.params.projectId }, data: { done } });
  res.status(count ? 200 : 404).end();
});
