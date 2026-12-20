# Agente de IA da Awave

Agente de IA para atendimento ao cliente via WhatsApp, conectado à Evolution API, com dashboard para gerir agentes, conversas e instâncias. Projeto do curso Elite da IA (trilha Elite dos Sistemas, módulo 2: Agente de IA).

**Situação:** planejamento pronto, código ainda não iniciado.

## Stack planejada

- **Monorepo:** Turborepo + pnpm
- **API:** Fastify + TypeScript
- **Worker:** BullMQ + Redis
- **Dashboard:** Next.js, shadcn/ui e Tailwind
- **IA:** Vercel AI SDK (multi-provider), com busca em documentos (RAG) e FAQs
- **Banco:** Supabase (PostgreSQL, pgvector, RLS, Realtime e Auth)
- **Deploy:** Docker Compose em VPS

## Documentação

- [Design do sistema](docs/superpowers/specs/2026-04-23-whatsapp-ai-agent-design.md)

| Fase | Plano |
|------|-------|
| 1 | [Fundação](docs/superpowers/plans/fase-1-fundacao.md) |
| 2 | [Backend Core](docs/superpowers/plans/fase-2-backend-core.md) |
| 3 | [Worker e Agente](docs/superpowers/plans/fase-3-worker-agente.md) |
| 4 | [Dashboard: Auth e Layout](docs/superpowers/plans/fase-4-dashboard-auth-layout.md) |
| 5 | [Dashboard: Gestão de Agentes](docs/superpowers/plans/fase-5-dashboard-agentes.md) |
| 6 | [Dashboard: Evolution API](docs/superpowers/plans/fase-6-dashboard-evolution.md) |
| 7 | [Dashboard: Inbox](docs/superpowers/plans/fase-7-dashboard-inbox.md) |
| 8 | [Dashboard: Team e Settings](docs/superpowers/plans/fase-8-dashboard-team-settings.md) |
