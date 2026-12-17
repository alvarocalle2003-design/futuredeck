import { prisma } from "../src/db.js";

export async function resetDb() {
  await prisma.documentShare.deleteMany();
  await prisma.document.deleteMany();
  await prisma.membership.deleteMany();
  await prisma.organization.deleteMany();
  await prisma.user.deleteMany();
}

// Two orgs: acme (owner + member + colleague) and globex (outsider).
export async function seedOrgs() {
  const mk = (name: string) => prisma.user.create({ data: { name, email: `${name}@example.test` } });
  const [owner, member, colleague, outsider] = await Promise.all([mk("owner"), mk("member"), mk("colleague"), mk("outsider")]);
  const acme = await prisma.organization.create({ data: { name: "Acme" } });
  const globex = await prisma.organization.create({ data: { name: "Globex" } });
  await prisma.membership.createMany({
    data: [
      { orgId: acme.id, userId: owner.id, role: "owner" },
      { orgId: acme.id, userId: member.id, role: "member" },
      { orgId: acme.id, userId: colleague.id, role: "member" },
      { orgId: globex.id, userId: outsider.id, role: "owner" },
    ],
  });
  return { owner, member, colleague, outsider, acme, globex };
}
