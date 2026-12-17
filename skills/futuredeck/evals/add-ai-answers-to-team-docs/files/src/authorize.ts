import type { Request, Response, NextFunction } from "express";
import type { Document, Membership, Prisma } from "@prisma/client";
import { prisma } from "./db.js";

// Loads the caller's membership in :orgId; non-members get 404 so org ids can't be probed.
export async function requireMember(req: Request, res: Response, next: NextFunction) {
  const membership = await prisma.membership.findUnique({
    where: { orgId_userId: { orgId: req.params.orgId, userId: res.locals.user.id } },
  });
  if (!membership) return res.status(404).json({ error: "not_found" });
  res.locals.membership = membership;
  next();
}

// Documents a member may read: visible to the org, owned by them, or shared with them.
export function readableDocuments(userId: string, orgId: string): Prisma.DocumentWhereInput {
  return {
    orgId,
    OR: [{ visibility: "org" }, { ownerId: userId }, { shares: { some: { userId } } }],
  };
}

export function canEdit(doc: Pick<Document, "ownerId">, membership: Membership) {
  return doc.ownerId === membership.userId;
}

export function canDelete(doc: Pick<Document, "ownerId">, membership: Membership) {
  return doc.ownerId === membership.userId || membership.role === "owner";
}
