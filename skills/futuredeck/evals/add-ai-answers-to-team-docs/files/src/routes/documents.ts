import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { canDelete, canEdit, readableDocuments } from "../authorize.js";

export const documents = Router({ mergeParams: true });

const PAGE = 50;

documents.get("/", async (req, res) => {
  const { cursor, q } = z
    .object({ cursor: z.string().uuid().optional(), q: z.string().max(200).optional() })
    .parse(req.query);
  const access = readableDocuments(res.locals.user.id, req.params.orgId);
  const items = await prisma.document.findMany({
    where: q ? { AND: [access, { title: { contains: q, mode: "insensitive" } }] } : access,
    select: { id: true, title: true, visibility: true, ownerId: true, updatedAt: true },
    orderBy: { createdAt: "desc" },
    take: PAGE,
    ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
  });
  res.json({ items, nextCursor: items.length === PAGE ? items[PAGE - 1].id : null });
});

documents.get("/:id", async (req, res) => {
  const doc = await prisma.document.findFirst({
    where: { AND: [readableDocuments(res.locals.user.id, req.params.orgId), { id: req.params.id }] },
    select: { id: true, title: true, content: true, visibility: true, ownerId: true, updatedAt: true },
  });
  if (!doc) return res.status(404).json({ error: "not_found" });
  res.json(doc);
});

const docInput = z.object({
  title: z.string().min(1).max(200),
  content: z.string().max(200_000),
  visibility: z.enum(["private", "org"]).default("private"),
});

documents.post("/", async (req, res) => {
  const data = docInput.parse(req.body);
  const doc = await prisma.document.create({
    data: { ...data, orgId: req.params.orgId, ownerId: res.locals.user.id },
    select: { id: true, title: true, visibility: true },
  });
  res.status(201).json(doc);
});

documents.patch("/:id", async (req, res) => {
  const data = docInput.partial().parse(req.body);
  const doc = await prisma.document.findFirst({ where: { id: req.params.id, orgId: req.params.orgId } });
  if (!doc) return res.status(404).json({ error: "not_found" });
  if (!canEdit(doc, res.locals.membership)) return res.status(403).json({ error: "forbidden" });
  const updated = await prisma.document.update({
    where: { id: doc.id },
    data,
    select: { id: true, title: true, visibility: true },
  });
  res.json(updated);
});

documents.delete("/:id", async (req, res) => {
  const doc = await prisma.document.findFirst({ where: { id: req.params.id, orgId: req.params.orgId } });
  if (!doc) return res.status(404).json({ error: "not_found" });
  if (!canDelete(doc, res.locals.membership)) return res.status(403).json({ error: "forbidden" });
  await prisma.document.delete({ where: { id: doc.id } });
  res.status(204).end();
});
