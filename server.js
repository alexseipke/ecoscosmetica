require("dotenv").config();

const path = require("path");
const express = require("express");
const helmet = require("helmet");
const compression = require("compression");
const Stripe = require("stripe");

const storeData = require("./server/storeData");
const adrianaAgent = require("./server/adrianaAgent");

const PORT = Number(process.env.PORT || 3095);
const PUBLIC_URL = (process.env.PUBLIC_URL || "https://ecoscosmetica.com").replace(/\/+$/, "");
const STRIPE_SECRET_KEY = (process.env.STRIPE_SECRET_KEY || "").trim();
const STRIPE_WEBHOOK_SECRET = (process.env.STRIPE_WEBHOOK_SECRET || "").trim();
const STRIPE_PAYMENT_MODE = (process.env.STRIPE_PAYMENT_MODE || "auto").trim().toLowerCase();
const STRIPE_EXPLICIT_METHODS = (process.env.STRIPE_EXPLICIT_METHODS || "card,mb_way")
  .split(",")
  .map((m) => m.trim())
  .filter(Boolean);

const stripe = STRIPE_SECRET_KEY
  ? new Stripe(STRIPE_SECRET_KEY, { apiVersion: "2025-10-29.clover" })
  : null;

const PUBLIC_DIR = path.join(__dirname, "public");

// Ensure data dir and live configs are initialized
storeData.seedIfMissing();

const app = express();
app.set("trust proxy", 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);
app.use(compression());

// Stripe webhook must receive raw body
app.post("/api/webhook/stripe", express.raw({ type: "application/json" }), async (req, res) => {
  if (!stripe) {
    return res.status(503).json({ error: "Stripe not configured" });
  }

  let event;
  try {
    if (STRIPE_WEBHOOK_SECRET) {
      const sig = req.headers["stripe-signature"];
      event = stripe.webhooks.constructEvent(req.body, sig, STRIPE_WEBHOOK_SECRET);
    } else {
      event = JSON.parse(req.body.toString("utf8"));
    }
  } catch (err) {
    console.error("[webhook] Signature verification failed:", err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded"
  ) {
    const session = event.data.object;
    const nifField = (session.custom_fields || []).find((f) => f.key === "nif");
    let itemsSummary = [];
    try {
      if (session.metadata?.itemsSummary) {
        itemsSummary = JSON.parse(session.metadata.itemsSummary);
      }
    } catch {}

    const record = {
      sessionId: session.id,
      createdAt: new Date().toISOString(),
      paymentStatus: session.payment_status,
      amountTotalCents: session.amount_total,
      currency: session.currency,
      offerId: session.metadata?.offerId || "",
      quantity: Number(session.metadata?.quantity || 1),
      items: itemsSummary,
      customerName: session.customer_details?.name || "",
      customerEmail: session.customer_details?.email || "",
      customerPhone: session.customer_details?.phone || "",
      nif: nifField?.text?.value || "",
      shipping: session.shipping_details || null,
    };
    storeData.appendOrder(record);
    console.log(`[order] Saved paid order ${record.sessionId} (${record.amountTotalCents / 100} EUR)`);
  }

  res.json({ received: true });
});

// Higher limit for Adriana photo uploads via JSON base64
app.use("/api/adriana", express.json({ limit: "12mb" }));
app.use(express.json({ limit: "128kb" }));

// Public health check
app.get("/api/health", (_req, res) => {
  const cfg = storeData.loadStoreConfig();
  res.json({
    ok: true,
    service: "ecos-cosmetica-store",
    multiProduct: true,
    productsCount: (cfg.products || []).length,
    stripeConfigured: Boolean(stripe),
    adrianaAiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.ADRIANA_ACCESS_CODE),
    timestamp: new Date().toISOString(),
  });
});

// Public store config (products, shipping, copy)
app.get("/api/store", (_req, res) => {
  const cfg = storeData.loadStoreConfig();
  const copy = storeData.loadCopyConfig();
  const activeProducts = (cfg.products || []).filter((p) => p.active !== false);
  const firstAvailable = activeProducts.find((p) => p.featured) || activeProducts[0];
  res.setHeader("Cache-Control", "no-store");
  res.json({
    brand: cfg.brand,
    shipping: cfg.shipping,
    products: activeProducts,
    // Legacy compatibility field
    offers: firstAvailable?.variants || [],
    copy,
    checkoutEnabled: Boolean(stripe),
  });
});

// Create Stripe Checkout Session (multi-product cart OR single offerId fallback)
app.post("/api/checkout", async (req, res) => {
  try {
    if (!stripe) {
      return res.status(503).json({
        error: "Pagamento temporariamente indisponível. Contacte ola@ecoscosmetica.com.",
      });
    }

    const cfg = storeData.loadStoreConfig();
    const locale = req.body?.lang === "es" ? "es" : "pt";

    // Build normalized requested items list
    const rawItems = Array.isArray(req.body?.items) && req.body.items.length > 0
      ? req.body.items
      : [{
          productId: req.body?.productId,
          variantId: req.body?.variantId || req.body?.offerId,
          quantity: req.body?.quantity || 1,
        }];

    const resolvedItems = [];
    for (const item of rawItems.slice(0, 15)) {
      const qty = Math.max(1, Math.min(10, Number.parseInt(item?.quantity, 10) || 1));
      const match = storeData.findVariantById(cfg, item?.variantId || item?.offerId, item?.productId);
      if (!match) continue;
      if (match.product.active === false || match.product.status === "coming_soon") continue;
      resolvedItems.push({ ...match, quantity: qty });
    }

    if (resolvedItems.length === 0) {
      return res.status(400).json({
        error: locale === "es" ? "Ningún producto válido seleccionado." : "Nenhum produto válido selecionado.",
      });
    }

    const subtotalCents = resolvedItems.reduce((sum, i) => sum + i.variant.priceCents * i.quantity, 0);
    const qualifiesFreeShipping =
      resolvedItems.some((i) => Boolean(i.variant.freeShipping)) ||
      subtotalCents >= cfg.shipping.freeThresholdCents;

    const shippingOptions = qualifiesFreeShipping
      ? [
          {
            shipping_rate_data: {
              type: "fixed_amount",
              fixed_amount: { amount: 0, currency: cfg.brand.currency },
              display_name:
                locale === "es"
                  ? "Envío Gratuito — Portugal (24–48h)"
                  : "Portes Grátis — Portugal (24–48h)",
              delivery_estimate: {
                minimum: { unit: "business_day", value: 1 },
                maximum: { unit: "business_day", value: 2 },
              },
            },
          },
        ]
      : [
          {
            shipping_rate_data: {
              type: "fixed_amount",
              fixed_amount: {
                amount: cfg.shipping.standardCents,
                currency: cfg.brand.currency,
              },
              display_name:
                locale === "es"
                  ? "Envío Express Portugal Continental (24–48h)"
                  : "Envio Expresso Portugal Continental (24–48h)",
              delivery_estimate: {
                minimum: { unit: "business_day", value: 1 },
                maximum: { unit: "business_day", value: 2 },
              },
            },
          },
        ];

    const originHeader = req.get("origin");
    const baseUrl =
      originHeader && /^https?:\/\/(localhost|127\.0\.0\.1|([a-z0-9-]+\.)?ecoscosmetica\.com)(:\d+)?$/i.test(originHeader)
        ? originHeader.replace(/\/+$/, "")
        : PUBLIC_URL;

    const lineItems = resolvedItems.map(({ product, variant, quantity }) => {
      const imgPath = product.image || "/images/crema-facial-hero.jpg";
      const imageUrl = imgPath.startsWith("http") ? imgPath : `${PUBLIC_URL}${imgPath}`;
      return {
        quantity,
        price_data: {
          currency: cfg.brand.currency,
          unit_amount: variant.priceCents,
          product_data: {
            name: variant.stripeName || `${product.namePt} — ${variant.titlePt}`,
            description: variant.stripeDescription || product.taglinePt || undefined,
            images: [imageUrl],
          },
        },
      };
    });

    const compactItemsMeta = resolvedItems.map(({ product, variant, quantity }) => ({
      productId: product.id,
      variantId: variant.id,
      name: variant.titlePt || product.namePt,
      quantity,
      unitCents: variant.priceCents,
    }));

    const sessionParams = {
      mode: "payment",
      locale,
      line_items: lineItems,
      shipping_address_collection: {
        allowed_countries: cfg.shipping.allowedCountries,
      },
      shipping_options: shippingOptions,
      phone_number_collection: {
        enabled: true,
      },
      custom_fields: [
        {
          key: "nif",
          label: {
            type: "custom",
            custom: locale === "es" ? "NIF (opcional para factura)" : "NIF (opcional para fatura)",
          },
          type: "text",
          optional: true,
          text: {
            maximum_length: 12,
          },
        },
      ],
      allow_promotion_codes: true,
      billing_address_collection: "auto",
      branding_settings: {
        display_name: "Ecos Cosmética",
        background_color: "#fff7fa",
        button_color: "#5c112b",
        border_style: "rounded",
      },
      payment_intent_data: {
        statement_descriptor: "ECOSCOSMETICA",
      },
      metadata: {
        brand: "ecoscosmetica",
        offerId: resolvedItems[0].variant.id,
        quantity: String(resolvedItems.reduce((s, i) => s + i.quantity, 0)),
        itemsSummary: JSON.stringify(compactItemsMeta).slice(0, 480),
      },
      success_url: `${baseUrl}/obrigado?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/cancelado`,
    };

    if (STRIPE_PAYMENT_MODE === "explicit" && STRIPE_EXPLICIT_METHODS.length > 0) {
      sessionParams.payment_method_types = STRIPE_EXPLICIT_METHODS;
    }

    const session = await stripe.checkout.sessions.create(sessionParams);
    return res.json({ url: session.url, sessionId: session.id });
  } catch (err) {
    console.error("[checkout] Error creating session:", err);
    return res.status(500).json({
      error: "Não foi possível iniciar o pagamento. Tente novamente.",
      detail: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
});

// Retrieve checkout session summary for /obrigado
app.get("/api/order-status", async (req, res) => {
  try {
    const sessionId = String(req.query.session_id || "").trim();
    if (!stripe || !sessionId || !sessionId.startsWith("cs_")) {
      return res.status(400).json({ error: "Sessão inválida." });
    }
    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ["line_items"],
    });
    const nifField = (session.custom_fields || []).find((f) => f.key === "nif");

    const items = (session.line_items?.data || []).map((item) => ({
      description: item.description,
      quantity: item.quantity,
      amountTotalCents: item.amount_total,
    }));

    if (session.payment_status === "paid") {
      storeData.appendOrder({
        sessionId: session.id,
        createdAt: new Date().toISOString(),
        paymentStatus: session.payment_status,
        amountTotalCents: session.amount_total,
        currency: session.currency,
        offerId: session.metadata?.offerId || "",
        quantity: Number(session.metadata?.quantity || 1),
        items,
        customerName: session.customer_details?.name || "",
        customerEmail: session.customer_details?.email || "",
        customerPhone: session.customer_details?.phone || "",
        nif: nifField?.text?.value || "",
        shipping: session.shipping_details || null,
      });
    }

    return res.json({
      status: session.payment_status,
      amountTotalCents: session.amount_total,
      currency: session.currency,
      customerName: session.customer_details?.name || "",
      customerEmail: session.customer_details?.email || "",
      nif: nifField?.text?.value || "",
      items,
    });
  } catch (err) {
    console.error("[order-status] Error:", err.message);
    return res.status(404).json({ error: "Encomenda não encontrada." });
  }
});

/* =========================================================
   Adriana AI Portal API (/api/adriana/*)
   ========================================================= */
app.get("/api/adriana/me", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const authed = adrianaAgent.isAuthenticated(req);
  if (!authed) {
    return res.json({ authenticated: false });
  }
  return res.json({
    authenticated: true,
    store: storeData.loadStoreConfig(),
    snapshots: storeData.listSnapshots(12),
    history: storeData.loadChatHistory(),
    requests: storeData.listMarceloRequests().slice(0, 12),
  });
});

app.post("/api/adriana/login", (req, res) => {
  if (!adrianaAgent.checkLoginRateLimit(req.ip)) {
    return res.status(429).json({ error: "Demasiados intentos. Espera unos minutos." });
  }
  const check = adrianaAgent.verifyAccessCode(req.body?.code);
  if (!check.ok) {
    return res.status(401).json({ error: check.error });
  }
  adrianaAgent.setSessionCookie(req, res);
  return res.json({
    ok: true,
    authenticated: true,
    store: storeData.loadStoreConfig(),
    snapshots: storeData.listSnapshots(12),
    history: storeData.loadChatHistory(),
    requests: storeData.listMarceloRequests().slice(0, 12),
  });
});

app.post("/api/adriana/logout", (_req, res) => {
  adrianaAgent.clearSessionCookie(res);
  return res.json({ ok: true });
});

app.post("/api/adriana/chat", adrianaAgent.requireAuth, async (req, res) => {
  try {
    const result = await adrianaAgent.handleChatTurn({
      message: req.body?.message,
      attachments: req.body?.attachments,
    });
    if (!result.ok) {
      return res.status(result.status || 500).json({ error: result.error, detail: result.detail });
    }
    return res.json(result);
  } catch (err) {
    console.error("[adriana/chat] Unexpected error:", err);
    return res.status(500).json({ error: "Error inesperado procesando tu mensaje." });
  }
});

app.post("/api/adriana/undo", adrianaAgent.requireAuth, (req, res) => {
  const result = storeData.restoreSnapshot(req.body?.snapshotId);
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  return res.json({
    ok: true,
    ...result,
    store: storeData.loadStoreConfig(),
    snapshots: storeData.listSnapshots(12),
  });
});

app.post("/api/adriana/clear-chat", adrianaAgent.requireAuth, (_req, res) => {
  storeData.saveChatHistory([]);
  return res.json({ ok: true });
});

// Serve uploaded images from data/uploads/ (never overwritten by deploy)
app.use(
  "/uploads",
  express.static(storeData.UPLOADS_DIR, {
    maxAge: "7d",
    fallthrough: false,
  })
);

// Clean routes for HTML pages
app.get("/adriana", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.sendFile(path.join(PUBLIC_DIR, "adriana.html"));
});
app.get("/obrigado", (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "obrigado.html"));
});
app.get("/cancelado", (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "cancelado.html"));
});
app.get("/legal", (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "legal.html"));
});

// Static assets
app.use(
  express.static(PUBLIC_DIR, {
    extensions: ["html"],
    maxAge: "1h",
  })
);

app.listen(PORT, "127.0.0.1", () => {
  console.log(`[ecoscosmetica] Server listening on http://127.0.0.1:${PORT}`);
});
