# Ecos — Cosmética Ecológica (`ecoscosmetica.com`)

Tienda online multiproducto bilingüe (`pt-PT` / `es`) con pagos dinámicos en **Stripe Checkout** y panel editorial con IA en `/adriana`.

## Inicio rápido en local
```bash
cp .env.example .env
npm install
npm start
```
Servidor local en `http://127.0.0.1:3095` (panel IA en `/adriana`).

## Despliegue en VPS propio
Consulta [`AGENTS.md`](AGENTS.md) para la arquitectura completa, variables `.env` requeridas, plantilla de Nginx (`deploy/nginx-ecoscosmetica.conf`) y pasos de migración a un VPS nuevo.
