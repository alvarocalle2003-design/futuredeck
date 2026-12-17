import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { prisma } from "../src/db.js";
import { resetDb, seedOrgs } from "./helpers.js";

describe("sharing", () => {
  let s: Awaited<ReturnType<typeof seedOrgs>>;
  beforeEach(async () => {
    await resetDb();
    s = await seedOrgs();
  });

  it("sharing grants access and unsharing removes it", async () => {
    const doc = await prisma.document.create({
      data: { orgId: s.acme.id, ownerId: s.member.id, title: "Offer letter", content: "draft", visibility: "private" },
    });
    const base = `/api/orgs/${s.acme.id}/documents/${doc.id}`;

    await request(app).post(`${base}/shares`).set("x-user-id", s.member.id).send({ userId: s.colleague.id }).expect(204);
    await request(app).get(base).set("x-user-id", s.colleague.id).expect(200);

    await request(app).delete(`${base}/shares/${s.colleague.id}`).set("x-user-id", s.member.id).expect(204);
    await request(app).get(base).set("x-user-id", s.colleague.id).expect(404);
  });

  it("cannot share with someone outside the organization", async () => {
    const doc = await prisma.document.create({
      data: { orgId: s.acme.id, ownerId: s.member.id, title: "Roadmap", content: "x", visibility: "private" },
    });
    const res = await request(app)
      .post(`/api/orgs/${s.acme.id}/documents/${doc.id}/shares`)
      .set("x-user-id", s.member.id)
      .send({ userId: s.outsider.id });
    expect(res.status).toBe(400);
  });
});
