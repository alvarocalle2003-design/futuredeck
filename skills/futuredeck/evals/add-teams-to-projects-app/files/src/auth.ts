import type { Request, Response, NextFunction } from "express";
import { prisma } from "./db.js";

// Session handling is done by the hosting proxy, which sets x-user-id after login.
export async function requireUser(req: Request, res: Response, next: NextFunction) {
  const id = req.header("x-user-id");
  const user = id ? await prisma.user.findUnique({ where: { id } }) : null;
  if (!user) return res.status(401).json({ error: "unauthorized" });
  res.locals.user = user;
  next();
}
