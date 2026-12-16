# System-Backend

An online marketplace backend system for 24Dokan.

NestJS + TypeScript, PostgreSQL (Prisma), REST with OpenAPI docs at `/docs`.
Design: see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Getting started

```bash
cp .env.example .env
docker compose up -d        # Postgres, Redis (media storage comes later)
npm install
npx prisma migrate dev
npm run start:dev           # http://localhost:3000/api/health
```

## Web UI
Seller portal and admin panel live in [web/](web/README.md). Run it with `cd web && npm install && npm run dev`, then open http://localhost:3001.

## Demo data
`npm run seed:demo` fills an empty database with made-up data for testing every screen: 9 sellers in every account state,
about 35 products in every review state with pictures, 60 days of orders, stock movements, returns, promotions, staff
and payments. It runs once. To start again: `npx prisma migrate reset` (answer y), then `npm run seed:demo`.
Every demo login uses the password `Demo#2026`; the script prints the list when it finishes. Demo shoppers (for the shop at http://localhost:3001) use their email, for example `aisyah.rahman@mail.example.com`, with the same password.

## Scripts
`npm run build` · `npm test` · `npm run lint` · `npm run prisma:validate`

## Test logins
`npm run demo:accounts` makes a few fixed accounts (super admin, a product-editor staff member, a
seller with no package, a shopper with an address). It can be run at any time and changes nothing else.

## Deployment
One server running everything in Docker: **[docs/DEPLOY-HETZNER.md](docs/DEPLOY-HETZNER.md)** (Hetzner, or any plain Linux VPS) or **[docs/DEPLOY-DIGITALOCEAN.md](docs/DEPLOY-DIGITALOCEAN.md)** (same steps, with an optional managed database).
To serve the site under a path of another domain (`https://24dokan.com/exporters`) instead of its own address, see **[docs/DEPLOY-PATH.md](docs/DEPLOY-PATH.md)**.
The earlier AWS plan (RDS + S3) is kept in [docs/DEPLOY-AWS.md](docs/DEPLOY-AWS.md); it needs the `db` service removed from `docker-compose.prod.yml` and a `DATABASE_URL` set instead.
Put new code live with `./scripts/deploy.sh` on the server.

## Roadmap (Phase 1)
1A products, approval, packages · 1D inventory · 1B order entry · 1C fulfilment and returns
