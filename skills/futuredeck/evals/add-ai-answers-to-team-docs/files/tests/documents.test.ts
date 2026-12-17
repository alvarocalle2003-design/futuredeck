import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { prisma } from "../src/db.js";
import { resetDb, seedOrgs } from "./helpers.js";

describe("documents", () => {
  let s: Awaited<ReturnType<typeof seedOrgs>>;
  beforeEach(async () => {
    await resetDb();
    s = await seedOrgs();
  });

  it("a private document is invisible to other members", async () => {
    const doc = await prisma.document.create({
      data: { orgId: s.acme.id, ownerId: s.member.id, title: "Salaries", content: "secret", visibility: "private" },
    });
    const res = await request(app).get(`/api/orgs/${s.acme.id}/documents/${doc.id}`).set("x-user-id", s.colleague.id);
    expect(res.status).toBe(404);
    const list = await request(app).get(`/api/orgs/${s.acme.id}/documents`).set("x-user-id", s.colleague.id);
    expect(list.body.items).toHaveLength(0);
  });

  it("an org document is visible to members but not to other orgs", async () => {
    const doc = await prisma.document.create({
      data: { orgId: s.acme.id, ownerId: s.member.id, title: "Handbook", content: "welcome", visibility: "org" },
    });
    const ok = await request(app).get(`/api/orgs/${s.acme.id}/documents/${doc.id}`).set("x-user-id", s.colleague.id);
    expect(ok.status).toBe(200);
    const outsider = await request(app).get(`/api/orgs/${s.acme.id}/documents/${doc.id}`).set("x-user-id", s.outsider.id);
    expect(outsider.status).toBe(404);
  });

  it("only the owner can edit; an org owner can delete", async () => {
    const doc = await prisma.document.create({
      data: { orgId: s.acme.id, ownerId: s.member.id, title: "Plan", content: "q3", visibility: "org" },
    });
    const edit = await request(app)
      .patch(`/api/orgs/${s.acme.id}/documents/${doc.id}`)
      .set("x-user-id", s.colleague.id)
      .send({ title: "hijacked" });
    expect(edit.status).toBe(403);
    const del = await request(app).delete(`/api/orgs/${s.acme.id}/documents/${doc.id}`).set("x-user-id", s.owner.id);
    expect(del.status).toBe(204);
  });
});
