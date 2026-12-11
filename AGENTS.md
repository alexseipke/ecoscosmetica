# Ecos — Cosmética Ecológica (`ecoscosmetica.com`)

Tienda online **multiproducto** con carrito lateral y pagos dinámicos mediante **Stripe Checkout** (Tarjetas, Apple Pay, Google Pay y MB WAY / Multibanco desde Stripe Dashboard), orientada a Portugal (bilingüe `pt-PT` / `es`), más un **panel editorial con IA en `/adriana`**.

## Arquitectura
- **Frontend tienda:** HTML5 + CSS + JS estático en `public/` (`index.html`, `app.js`, `styles.css`, `obrigado.html`, `cancelado.html`, `legal.html`).
- **Frontend panel IA:** `public/adriana.html`, `public/adriana.css`, `public/adriana.js` (acceso en `https://ecoscosmetica.com/adriana`).
- **Backend:** Express + Stripe SDK (`server.js`, `server/storeData.js`, `server/adrianaAgent.js`) escuchando en `127.0.0.1:3095`.
- **Datos en vivo (fuera de Git, nunca sobrescritos por deploy):**
  - `data/store.json` — Catálogo multiproducto, variantes/precios y envíos (se auto-inicializa desde `config/store.json` la primera vez que arranca).
  - `data/copy.json` — Copy editable PT/ES y FAQs (se auto-inicializa desde `config/copy.json`).
  - `data/uploads/` — Fotos subidas desde `/adriana` (servidas en `/uploads/*`).
  - `data/history/` — Instantáneas automáticas para **Deshacer** en 1 clic.
  - `data/orders.json` — Pedidos pagados registrados vía webhook Stripe o `/api/order-status`.
  - `data/adriana-requests.json` — Bandeja de solicitudes fuera de alcance del panel web.

## Cómo funciona Stripe con multiproducto
- `/api/checkout` lee en vivo `data/store.json` y construye `line_items` con `price_data` + `product_data` dinámicos.
- Cualquier producto, foto o precio creado o editado desde `/adriana` se cobra automáticamente en Stripe sin tocar el Stripe Dashboard.
- Webhook recomendado en Stripe Dashboard: `https://ecoscosmetica.com/api/webhook/stripe` (eventos `checkout.session.completed` y `checkout.session.async_payment_succeeded`).

## Variables de entorno requeridas (`.env` en el VPS)
Copiar `.env.example` a `.env` en `/var/www/ecoscosmetica/.env` y completar:
- `PORT=3095`
- `NODE_ENV=production`
- `PUBLIC_URL=https://ecoscosmetica.com`
- `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PAYMENT_MODE=auto`
- `GEMINI_API_KEY`, `GEMINI_ADRIANA_MODEL=gemini-3.5-flash-lite`
- `ADRIANA_ACCESS_CODE` (clave de acceso para `/adriana`), `ADRIANA_SESSION_SECRET` (cadena aleatoria de 48+ caracteres)

## Instalación en un VPS nuevo (Ubuntu / Debian)
1. Instalar **Node.js 22+**, **PM2**, **Nginx** y **Certbot** (`python3-certbot-nginx`).
2. Clonar este repositorio en `/var/www/ecoscosmetica` (o desplegar con `deploy/deploy.ps1 -SshHost <alias-ssh>`).
3. Crear `/var/www/ecoscosmetica/.env` con las claves de producción (nunca subir `.env` a GitHub).
4. Instalar dependencias y arrancar con PM2:
   ```bash
   cd /var/www/ecoscosmetica
   npm install --omit=dev
   pm2 start server.js --name ecoscosmetica
   pm2 save
   ```
5. Configurar Nginx tomando como base `deploy/nginx-ecoscosmetica.conf` (primero bloque HTTP para emitir el certificado con `certbot --nginx -d ecoscosmetica.com -d www.ecoscosmetica.com`, luego habilitar HTTPS completo).
6. Apuntar los registros DNS `A` de `ecoscosmetica.com` y `www.ecoscosmetica.com` a la IP del nuevo VPS.
7. Verificar `https://ecoscosmetica.com/api/health`, la tienda `/` y el panel `/adriana`.

## Despliegue continuo
- Ejecutar `deploy/deploy.ps1 -SshHost <alias-ssh>` (o definir `$env:ECOS_SSH_HOST`) para empaquetar y subir cambios al VPS preservando siempre `.env` y `data/`.
- Regla obligatoria: **nunca sobrescribir `.env` ni `data/`** en producción.
