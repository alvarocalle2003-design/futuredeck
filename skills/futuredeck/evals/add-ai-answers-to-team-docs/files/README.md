# Docshelf

Internal documents for small companies: each company (organization) has members, members write
documents, and a document is either private to its owner (optionally shared with specific
colleagues) or visible to the whole organization.

~120 companies today. Express + Prisma + Postgres 16 (managed, on Render), one web instance.

- `npm run dev` — start the API
- `npm run migrate` — apply migrations
- `npm test` — integration tests (they reset the database in `DATABASE_URL`; use a throwaway one)

Authentication is handled by the auth proxy in front of the API, which sets `x-user-id`.
