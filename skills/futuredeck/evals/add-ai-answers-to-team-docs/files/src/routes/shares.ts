import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import type { Membership } from "@prisma/client";
import { canEdit } from "../authorize.js";

export const shares = Router({ mergeParams: true });

async function ownDocument(req: { params: Record<string, string> }, membership: Membership) {
  const doc = await prisma.document.findFirst({ where: { id: req.params.docId, orgId: req.params.orgId } });
  return doc && canEdit(doc, membership) ? doc : null;
}

shares.post("/", async (req, res) => {
  const { userId } = z.object({ userId: z.string().uuid() }).parse(req.body);
  const doc = await ownDocument(req, res.locals.membership);
  if (!doc) return res.status(404).json({ error: "not_found" });
  const member = await prisma.membership.findUnique({ where: { orgId_userId: { orgId: doc.orgId, userId } } });
  if (!member) return res.status(400).json({ error: "not_a_member" });
  await prisma.documentShare.upsert({
    where: { documentId_userId: { documentId: doc.id, userId } },
    create: { documentId: doc.id, userId },
    update: {},
  });
  res.status(204).end();
});

shares.delete("/:userId", async (req, res) => {
  const doc = await ownDocument(req, res.locals.membership);
  if (!doc) return res.status(404).json({ error: "not_found" });
  await prisma.documentShare.deleteMany({ where: { documentId: doc.id, userId: req.params.userId } });
  res.status(204).end();
});
