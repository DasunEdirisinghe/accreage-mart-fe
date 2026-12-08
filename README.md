# Accreage Mart — Frontend

Next.js frontend for **Accreage Mart**, an agricultural B2B marketplace for Sri Lanka with
price forecasting (Final Year Project, ITE 3999 — University of Moratuwa).

It talks to a Frappe backend (the `accreage_mart` app). Accounts, listings, auctions, orders
and payments, notifications and price forecasting data are served by that backend. Chat,
reviews, inquiries and web content still run on an in-memory demo store, as do some dashboard
and report figures.

## Stack

- Next.js 15 (App Router, TypeScript)
- Tailwind CSS 3 + shadcn/ui (Radix primitives)
- Recharts (forecast and report charts)
- Sonner (toasts)
- Vitest + React Testing Library

## Run

Start the Frappe backend first, then copy the example environment file and fill it in:

```bash
cp .env.example .env.local
```

```bash
npm install
npm run dev      # http://localhost:3000
npm run test     # unit and component tests
npm run build    # production build
```

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_FRAPPE_URL` | Base URL of the Frappe site |
| `SECRET_COOKIE_PASSWORD` | Key that encrypts the session cookie |
| `NEXT_PUBLIC_ENABLE_DEMO_LOGIN` | Shows quick sign-in cards for the demo accounts |

## Where things live

```
src/
  app/
    (site)/        public pages: landing, marketplace, auctions, sellers, auth
    buyer/         buyer dashboard
    seller/        seller dashboard
    admin/         staff and admin area
    actions/       server actions that call the Frappe API
  components/
    ui/            shadcn/ui primitives
    shared/        components used across roles
    pages/         page-specific components
    layout/        site header/footer, dashboard shell
  lib/             helpers, Frappe client, session and route guard
    services/      demo-store services for features not yet on the backend
    types.ts       domain types
  types/           backend response shapes
tests/             mirrors src/
```

## Notes

- Demo store state resets on a full page reload.
- Payments are manual: the buyer uploads a bank slip, which is then reviewed.
