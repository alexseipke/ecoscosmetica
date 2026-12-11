const crypto = require("crypto");
const storeData = require("./storeData");

const SESSION_COOKIE = "ecos_adriana_session";
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 days
const loginAttempts = new Map();

function getAccessCode() {
  return String(process.env.ADRIANA_ACCESS_CODE || "").trim();
}

function getSessionSecret() {
  const explicit = String(process.env.ADRIANA_SESSION_SECRET || "").trim();
  if (explicit) return explicit;
  const seed = `${getAccessCode()}|${process.env.STRIPE_SECRET_KEY || "ecos"}|adriana-v1`;
  return crypto.createHash("sha256").update(seed).digest("hex");
}

function parseCookies(req) {
  const out = {};
  const header = req.headers.cookie || "";
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function signToken(payloadObj) {
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString("base64url");
  const sig = crypto.createHmac("sha256", getSessionSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = crypto.createHmac("sha256", getSessionSecret()).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!parsed || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function isAuthenticated(req) {
  const cookies = parseCookies(req);
  return Boolean(verifyToken(cookies[SESSION_COOKIE]));
}

function setSessionCookie(req, res) {
  const token = signToken({
    role: "adriana",
    iat: Date.now(),
    exp: Date.now() + SESSION_MAX_AGE_SEC * 1000,
  });
  const isHttps = req.secure || req.get("x-forwarded-proto") === "https";
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_MAX_AGE_SEC}`,
  ];
  if (isHttps) parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

function clearSessionCookie(res) {
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

function checkLoginRateLimit(ip) {
  const key = String(ip || "unknown");
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const entry = loginAttempts.get(key) || { count: 0, resetAt: now + windowMs };
  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + windowMs;
  }
  entry.count += 1;
  loginAttempts.set(key, entry);
  return entry.count <= 12;
}

function verifyAccessCode(submitted) {
  const expected = getAccessCode();
  if (!expected) return { ok: false, error: "Acceso no configurado aún en el servidor (falta ADRIANA_ACCESS_CODE)." };
  const a = Buffer.from(String(submitted || "").trim().toLowerCase());
  const b = Buffer.from(expected.toLowerCase());
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, error: "Clave incorrecta. Intenta de nuevo." };
  }
  return { ok: true };
}

function requireAuth(req, res, next) {
  if (!isAuthenticated(req)) {
    return res.status(401).json({ error: "Sesión no iniciada.", needsAuth: true });
  }
  return next();
}

function eurosToCents(euros, fallbackCents) {
  if (euros === undefined || euros === null || euros === "") return fallbackCents;
  const num = Number(String(euros).replace(",", "."));
  if (!Number.isFinite(num) || num < 0) return fallbackCents;
  return Math.round(num * 100);
}

const TOOL_DECLARATIONS = [
  {
    name: "get_store_overview",
    description:
      "Lee el estado completo y actualizado de ecoscosmetica.com: todos los productos y sus variantes/precios, envío, datos de marca, imágenes disponibles en el servidor, textos editables (copy PT y ES) y preguntas frecuentes (FAQs).",
    parameters: {
      type: "OBJECT",
      properties: {},
    },
  },
  {
    name: "upsert_product",
    description:
      "Crea un producto nuevo o actualiza uno existente en la tienda (se refleja automáticamente en la web y en el cobro con Stripe). Para editar un producto existente, pasa su 'id' y solo los campos que cambian (o los campos completos). Siempre incluye textos tanto en portugués de Portugal (Pt) como en español (Es).",
    parameters: {
      type: "OBJECT",
      properties: {
        id: {
          type: "STRING",
          description: "Identificador corto en minúsculas con guiones (ej: 'creme-facial', 'manteiga-corporal', 'serum-vitamina-c'). Si es producto nuevo, invéntalo limpio a partir del nombre.",
        },
        active: { type: "BOOLEAN", description: "true para mostrar en la tienda, false para ocultarlo sin borrar." },
        featured: { type: "BOOLEAN", description: "true para que sea el producto destacado principal en la portada (Hero)." },
        status: {
          type: "STRING",
          enum: ["available", "coming_soon"],
          description: "'available' si ya se puede comprar en Stripe, 'coming_soon' si aparece como Próximamente / Brevemente.",
        },
        categoryPt: { type: "STRING", description: "Categoría en portugués (ej: 'Rosto', 'Corpo', 'Cabelo', 'Packs')." },
        categoryEs: { type: "STRING", description: "Categoría en español (ej: 'Rostro', 'Cuerpo', 'Cabello', 'Packs')." },
        pillPt: { type: "STRING", description: "Etiqueta corta en PT (ej: 'Pele normal a seca · 50 ml')." },
        pillEs: { type: "STRING", description: "Etiqueta corta en ES (ej: 'Piel normal a seca · 50 ml')." },
        namePt: { type: "STRING", description: "Nombre del producto en portugués de Portugal." },
        nameEs: { type: "STRING", description: "Nombre del producto en español." },
        taglinePt: { type: "STRING", description: "Subtítulo breve atractivo en portugués." },
        taglineEs: { type: "STRING", description: "Subtítulo breve atractivo en español." },
        descriptionPt: { type: "STRING", description: "Descripción clara y cuidada en portugués de Portugal." },
        descriptionEs: { type: "STRING", description: "Descripción clara y cuidada en español." },
        benefitsPt: {
          type: "ARRAY",
          items: { type: "STRING" },
          description: "Hasta 3 beneficios cortos en portugués.",
        },
        benefitsEs: {
          type: "ARRAY",
          items: { type: "STRING" },
          description: "Hasta 3 beneficios cortos en español.",
        },
        image: {
          type: "STRING",
          description: "Ruta relativa de la foto principal (ej: '/uploads/...' o '/images/...').",
        },
        galleryImages: {
          type: "ARRAY",
          items: { type: "STRING" },
          description: "Lista opcional de rutas de imágenes para la galería del producto (la primera será la principal). Si se omite al editar, se conserva la galería actual.",
        },
        variants: {
          type: "ARRAY",
          description: "Opciones de compra o packs del producto (mínimo 1 variante con precio para poder cobrarlo en Stripe).",
          items: {
            type: "OBJECT",
            properties: {
              id: { type: "STRING", description: "ID único de la variante (ej: 'serum-1x', 'serum-2x')." },
              badgePt: { type: "STRING", description: "Etiqueta opcional en PT (ej: 'Mais popular · Poupa 15%')." },
              badgeEs: { type: "STRING", description: "Etiqueta opcional en ES (ej: 'Más popular · Ahorra 15%')." },
              titlePt: { type: "STRING", description: "Título de la opción en PT (ej: '1× Sérum Facial 30 ml')." },
              titleEs: { type: "STRING", description: "Título de la opción en ES (ej: '1× Sérum Facial 30 ml')." },
              subtitlePt: { type: "STRING", description: "Subtítulo breve en PT." },
              subtitleEs: { type: "STRING", description: "Subtítulo breve en ES." },
              priceEuros: { type: "NUMBER", description: "Precio real de venta en euros (ej: 24.90)." },
              compareAtEuros: { type: "NUMBER", description: "Precio tachado anterior en euros (0 si no hay descuento)." },
              freeShipping: { type: "BOOLEAN", description: "true si esta opción incluye envío gratis." },
              featured: { type: "BOOLEAN", description: "true para preseleccionar esta variante." },
              stripeName: { type: "STRING", description: "Nombre que aparecerá en el recibo de Stripe." },
              stripeDescription: { type: "STRING", description: "Descripción corta que aparecerá en Stripe." },
            },
          },
        },
        summary: { type: "STRING", description: "Resumen breve del cambio para el historial de Deshacer." },
      },
      required: ["id"],
    },
  },
  {
    name: "delete_product",
    description: "Elimina un producto del catálogo por su ID. Si Adriana prefiere solo ocultarlo temporalmente, usa upsert_product con active=false.",
    parameters: {
      type: "OBJECT",
      properties: {
        id: { type: "STRING", description: "ID del producto a eliminar." },
      },
      required: ["id"],
    },
  },
  {
    name: "update_shipping_and_brand",
    description: "Actualiza el precio de envío estándar, el umbral de envío gratis, tiempos de entrega o email/WhatsApp de contacto.",
    parameters: {
      type: "OBJECT",
      properties: {
        standardEuros: { type: "NUMBER", description: "Precio de envío estándar en euros (ej: 3.90)." },
        freeThresholdEuros: { type: "NUMBER", description: "Monto mínimo en euros para envío gratis (ej: 45)." },
        deliveryEstimatePt: { type: "STRING", description: "Plazo de entrega en PT." },
        deliveryEstimateEs: { type: "STRING", description: "Plazo de entrega en ES." },
        email: { type: "STRING", description: "Email de contacto de la tienda." },
        whatsapp: { type: "STRING", description: "Número de WhatsApp (opcional)." },
      },
    },
  },
  {
    name: "update_store_copy",
    description:
      "Actualiza textos generales de la tienda (barra superior, frase destacada, títulos de catálogo, beneficios/trust, video, ingredientes, ritual, pie de página) en portugués (pt) y español (es).",
    parameters: {
      type: "OBJECT",
      properties: {
        pt: {
          type: "OBJECT",
          description: "Mapa clave->texto en portugués de Portugal (usa solo claves existentes en copy.pt).",
        },
        es: {
          type: "OBJECT",
          description: "Mapa clave->texto en español (usa solo claves existentes en copy.es).",
        },
        summary: { type: "STRING", description: "Resumen breve del cambio para el historial." },
      },
    },
  },
  {
    name: "manage_faqs",
    description: "Añade, edita o elimina preguntas frecuentes (FAQ) en la tienda en PT y ES.",
    parameters: {
      type: "OBJECT",
      properties: {
        action: { type: "STRING", enum: ["add", "update", "delete"] },
        id: { type: "STRING", description: "ID de la FAQ (requerido para update o delete)." },
        questionPt: { type: "STRING" },
        answerPt: { type: "STRING" },
        questionEs: { type: "STRING" },
        answerEs: { type: "STRING" },
      },
      required: ["action"],
    },
  },
  {
    name: "list_recent_orders",
    description: "Consulta los últimos pedidos pagados en ecoscosmetica.com (resumen de ventas, clientes, importes y productos).",
    parameters: {
      type: "OBJECT",
      properties: {
        limit: { type: "NUMBER", description: "Cantidad máxima de pedidos a leer (por defecto 15)." },
      },
    },
  },
  {
    name: "undo_last_change",
    description: "Deshace el último cambio realizado en la tienda restaurando la versión anterior guardada automáticamente.",
    parameters: {
      type: "OBJECT",
      properties: {},
    },
  },
  {
    name: "log_request_for_marcelo",
    description:
      "Guarda una nota en la bandeja de pendientes para Marcelo cuando Adriana pida algo que NO se puede ejecutar desde este panel (por ejemplo: cambiar diseño estructural/CSS/colores, crear cupones o cambiar métodos de pago en Stripe, subir videos MP4, editar la página /legal, cambiar dominio, instalar píxeles/analytics o nuevas integraciones).",
    parameters: {
      type: "OBJECT",
      properties: {
        title: { type: "STRING", description: "Título breve del pedido para Marcelo." },
        details: { type: "STRING", description: "Explicación clara de lo que necesita Adriana." },
        category: {
          type: "STRING",
          description: "Categoría: 'diseno', 'stripe', 'video', 'legal', 'integracion' u 'otro'.",
        },
      },
      required: ["title", "details"],
    },
  },
];

function executeTool(name, args = {}) {
  switch (name) {
    case "get_store_overview": {
      const store = storeData.loadStoreConfig();
      const copy = storeData.loadCopyConfig();
      return {
        ok: true,
        store,
        copy,
        availableImages: storeData.listAvailableImages(),
        snapshotsCount: storeData.listSnapshots(10).length,
      };
    }

    case "upsert_product": {
      const store = storeData.loadStoreConfig();
      const rawId = storeData.slugify(args.id || args.namePt || args.nameEs || `producto-${Date.now()}`);
      if (!rawId) return { ok: false, error: "ID de producto inválido." };

      const existingIdx = store.products.findIndex((p) => p.id === rawId);
      const existing = existingIdx >= 0 ? store.products[existingIdx] : null;

      const mainImage = String(
        args.image ||
          (Array.isArray(args.galleryImages) && args.galleryImages[0]) ||
          existing?.image ||
          "/images/crema-facial-hero.jpg"
      ).trim();

      let gallery = existing?.gallery || [];
      if (Array.isArray(args.galleryImages) && args.galleryImages.length > 0) {
        gallery = args.galleryImages
          .map((src) => String(src || "").trim())
          .filter(Boolean)
          .map((src) => ({
            type: "image",
            src,
            altPt: args.namePt || existing?.namePt || "Produto Ecos",
            altEs: args.nameEs || existing?.nameEs || "Producto Ecos",
          }));
      } else if (args.image && existing) {
        const rest = (existing.gallery || []).filter((g) => g.src !== mainImage);
        gallery = [
          {
            type: "image",
            src: mainImage,
            altPt: args.namePt || existing.namePt || "Produto Ecos",
            altEs: args.nameEs || existing.nameEs || "Producto Ecos",
          },
          ...rest,
        ];
      } else if (!gallery.length) {
        gallery = [
          {
            type: "image",
            src: mainImage,
            altPt: args.namePt || "Produto Ecos",
            altEs: args.nameEs || "Producto Ecos",
          },
        ];
      }

      let variants = existing?.variants || [];
      if (Array.isArray(args.variants) && args.variants.length > 0) {
        variants = args.variants.map((v, idx) => {
          const prev = (existing?.variants || []).find((pv) => pv.id === v.id) || {};
          const vId = storeData.slugify(v.id || `${rawId}-${idx + 1}x`) || `${rawId}-${idx + 1}x`;
          const priceCents =
            v.priceEuros !== undefined
              ? eurosToCents(v.priceEuros, prev.priceCents || 1990)
              : Number(v.priceCents || prev.priceCents || 1990);
          const compareAtCents =
            v.compareAtEuros !== undefined
              ? eurosToCents(v.compareAtEuros, 0)
              : Number(v.compareAtCents ?? prev.compareAtCents ?? 0);
          const titlePt = String(v.titlePt || prev.titlePt || args.namePt || existing?.namePt || "1× Produto").trim();
          const titleEs = String(v.titleEs || prev.titleEs || args.nameEs || existing?.nameEs || titlePt).trim();
          return {
            id: vId,
            badgePt: String(v.badgePt ?? prev.badgePt ?? "").trim(),
            badgeEs: String(v.badgeEs ?? prev.badgeEs ?? "").trim(),
            titlePt,
            titleEs,
            subtitlePt: String(v.subtitlePt ?? prev.subtitlePt ?? "").trim(),
            subtitleEs: String(v.subtitleEs ?? prev.subtitleEs ?? "").trim(),
            priceCents: Math.max(50, priceCents),
            compareAtCents: Math.max(0, compareAtCents),
            freeShipping: v.freeShipping !== undefined ? Boolean(v.freeShipping) : Boolean(prev.freeShipping),
            featured: v.featured !== undefined ? Boolean(v.featured) : idx === 0 && !args.variants.some((x) => x.featured),
            stripeName: String(v.stripeName || prev.stripeName || `Ecos ${titlePt}`).trim().slice(0, 120),
            stripeDescription: String(
              v.stripeDescription || prev.stripeDescription || args.taglinePt || existing?.taglinePt || titlePt
            )
              .trim()
              .slice(0, 200),
          };
        });
      }

      if (!variants.length) {
        return {
          ok: false,
          error: "Un producto nuevo necesita al menos una variante con precio (priceEuros).",
        };
      }

      const nextProduct = {
        id: rawId,
        active: args.active !== undefined ? Boolean(args.active) : existing ? existing.active !== false : true,
        featured: args.featured !== undefined ? Boolean(args.featured) : existing ? Boolean(existing.featured) : false,
        status: args.status === "coming_soon" ? "coming_soon" : args.status === "available" ? "available" : existing?.status || "available",
        categoryPt: String(args.categoryPt ?? existing?.categoryPt ?? "Cuidado").trim(),
        categoryEs: String(args.categoryEs ?? existing?.categoryEs ?? "Cuidado").trim(),
        pillPt: String(args.pillPt ?? existing?.pillPt ?? "").trim(),
        pillEs: String(args.pillEs ?? existing?.pillEs ?? "").trim(),
        namePt: String(args.namePt ?? existing?.namePt ?? args.nameEs ?? rawId).trim(),
        nameEs: String(args.nameEs ?? existing?.nameEs ?? args.namePt ?? rawId).trim(),
        taglinePt: String(args.taglinePt ?? existing?.taglinePt ?? "").trim(),
        taglineEs: String(args.taglineEs ?? existing?.taglineEs ?? "").trim(),
        descriptionPt: String(args.descriptionPt ?? existing?.descriptionPt ?? "").trim(),
        descriptionEs: String(args.descriptionEs ?? existing?.descriptionEs ?? "").trim(),
        benefitsPt: Array.isArray(args.benefitsPt)
          ? args.benefitsPt.map((x) => String(x).trim()).filter(Boolean).slice(0, 3)
          : existing?.benefitsPt || [],
        benefitsEs: Array.isArray(args.benefitsEs)
          ? args.benefitsEs.map((x) => String(x).trim()).filter(Boolean).slice(0, 3)
          : existing?.benefitsEs || [],
        image: mainImage,
        gallery,
        variants,
      };

      if (nextProduct.featured) {
        store.products.forEach((p) => {
          if (p.id !== rawId) p.featured = false;
        });
      }

      if (existingIdx >= 0) {
        store.products[existingIdx] = nextProduct;
      } else {
        store.products.push(nextProduct);
      }

      const summary =
        args.summary || (existing ? `Actualizado: ${nextProduct.nameEs}` : `Nuevo producto: ${nextProduct.nameEs}`);
      storeData.saveStoreConfig(store, summary);

      return {
        ok: true,
        changed: true,
        action: existing ? "updated" : "created",
        product: nextProduct,
        summary,
      };
    }

    case "delete_product": {
      const store = storeData.loadStoreConfig();
      const targetId = String(args.id || "").trim();
      const idx = store.products.findIndex((p) => p.id === targetId);
      if (idx === -1) return { ok: false, error: `No encontré ningún producto con ID '${targetId}'.` };
      if (store.products.length <= 1) {
        return { ok: false, error: "No se puede eliminar el único producto de la tienda. Mejor edítalo o agrega otro primero." };
      }
      const [removed] = store.products.splice(idx, 1);
      if (removed.featured && store.products[0]) {
        store.products[0].featured = true;
      }
      const summary = `Eliminado: ${removed.nameEs || removed.namePt}`;
      storeData.saveStoreConfig(store, summary);
      return { ok: true, changed: true, removedId: targetId, summary };
    }

    case "update_shipping_and_brand": {
      const store = storeData.loadStoreConfig();
      const changes = [];
      if (args.standardEuros !== undefined) {
        store.shipping.standardCents = eurosToCents(args.standardEuros, store.shipping.standardCents);
        changes.push(`envío ${(store.shipping.standardCents / 100).toFixed(2)} €`);
      }
      if (args.freeThresholdEuros !== undefined) {
        store.shipping.freeThresholdCents = eurosToCents(args.freeThresholdEuros, store.shipping.freeThresholdCents);
        changes.push(`envío gratis desde ${(store.shipping.freeThresholdCents / 100).toFixed(2)} €`);
      }
      if (args.deliveryEstimatePt) {
        store.shipping.deliveryEstimatePt = String(args.deliveryEstimatePt).trim();
        changes.push("plazo PT");
      }
      if (args.deliveryEstimateEs) {
        store.shipping.deliveryEstimateEs = String(args.deliveryEstimateEs).trim();
        changes.push("plazo ES");
      }
      if (args.email) {
        store.brand.email = String(args.email).trim();
        changes.push("email");
      }
      if (args.whatsapp !== undefined) {
        store.brand.whatsapp = String(args.whatsapp).trim();
        changes.push("WhatsApp");
      }
      if (!changes.length) {
        return { ok: false, error: "No se indicó ningún campo de envío o marca para actualizar." };
      }
      const summary = `Ajuste de tienda: ${changes.join(", ")}`;
      storeData.saveStoreConfig(store, summary);
      return { ok: true, changed: true, shipping: store.shipping, brand: store.brand, summary };
    }

    case "update_store_copy": {
      const copy = storeData.loadCopyConfig();
      const allowedKeys = new Set([...Object.keys(copy.pt || {}), ...Object.keys(copy.es || {})]);
      const updatedKeys = [];

      if (args.pt && typeof args.pt === "object") {
        for (const [k, v] of Object.entries(args.pt)) {
          if (allowedKeys.has(k) && typeof v === "string" && v.trim()) {
            copy.pt[k] = v.trim();
            updatedKeys.push(`pt.${k}`);
          }
        }
      }
      if (args.es && typeof args.es === "object") {
        for (const [k, v] of Object.entries(args.es)) {
          if (allowedKeys.has(k) && typeof v === "string" && v.trim()) {
            copy.es[k] = v.trim();
            updatedKeys.push(`es.${k}`);
          }
        }
      }

      if (!updatedKeys.length) {
        return { ok: false, error: "No se reconoció ninguna clave de texto válida para actualizar." };
      }
      const summary = args.summary || `Textos actualizados (${updatedKeys.length} campos)`;
      storeData.saveCopyConfig(copy, summary);
      return { ok: true, changed: true, updatedKeys, summary };
    }

    case "manage_faqs": {
      const copy = storeData.loadCopyConfig();
      copy.faqs = Array.isArray(copy.faqs) ? copy.faqs : [];
      if (args.action === "add") {
        const id = storeData.slugify(args.id || args.questionEs || args.questionPt || `faq-${Date.now()}`);
        const item = {
          id,
          questionPt: String(args.questionPt || args.questionEs || "").trim(),
          answerPt: String(args.answerPt || args.answerEs || "").trim(),
          questionEs: String(args.questionEs || args.questionPt || "").trim(),
          answerEs: String(args.answerEs || args.answerPt || "").trim(),
        };
        if (!item.questionPt || !item.answerPt) {
          return { ok: false, error: "Falta pregunta o respuesta para crear la FAQ." };
        }
        copy.faqs.push(item);
        const summary = `Nueva FAQ: ${item.questionEs}`;
        storeData.saveCopyConfig(copy, summary);
        return { ok: true, changed: true, faq: item, summary };
      }
      if (args.action === "update") {
        const target = copy.faqs.find((f) => f.id === args.id);
        if (!target) return { ok: false, error: `FAQ '${args.id}' no encontrada.` };
        if (args.questionPt) target.questionPt = String(args.questionPt).trim();
        if (args.answerPt) target.answerPt = String(args.answerPt).trim();
        if (args.questionEs) target.questionEs = String(args.questionEs).trim();
        if (args.answerEs) target.answerEs = String(args.answerEs).trim();
        const summary = `FAQ actualizada: ${target.questionEs}`;
        storeData.saveCopyConfig(copy, summary);
        return { ok: true, changed: true, faq: target, summary };
      }
      if (args.action === "delete") {
        const idx = copy.faqs.findIndex((f) => f.id === args.id);
        if (idx === -1) return { ok: false, error: `FAQ '${args.id}' no encontrada.` };
        const [removed] = copy.faqs.splice(idx, 1);
        const summary = `FAQ eliminada: ${removed.questionEs}`;
        storeData.saveCopyConfig(copy, summary);
        return { ok: true, changed: true, summary };
      }
      return { ok: false, error: "Acción de FAQ no válida." };
    }

    case "list_recent_orders": {
      const limit = Math.max(1, Math.min(50, Number(args.limit) || 15));
      const orders = storeData.listOrders(limit);
      const totalCents = orders.reduce((s, o) => s + Number(o.amountTotalCents || 0), 0);
      return {
        ok: true,
        count: orders.length,
        totalEuros: Number((totalCents / 100).toFixed(2)),
        orders: orders.map((o) => ({
          createdAt: o.createdAt,
          paymentStatus: o.paymentStatus,
          amountEuros: Number(((o.amountTotalCents || 0) / 100).toFixed(2)),
          customerName: o.customerName,
          customerEmail: o.customerEmail,
          items: o.items || [{ offerId: o.offerId, quantity: o.quantity }],
        })),
      };
    }

    case "undo_last_change": {
      const res = storeData.restoreSnapshot();
      return res.ok
        ? { ok: true, changed: true, summary: `Deshecho: ${res.restoredSummary}`, restoredAt: res.restoredAt }
        : { ok: false, error: res.error };
    }

    case "log_request_for_marcelo": {
      const rec = storeData.addMarceloRequest({
        title: args.title,
        details: args.details,
        category: args.category,
      });
      return { ok: true, requestLogged: true, request: rec };
    }

    default:
      return { ok: false, error: `Herramienta desconocida: ${name}` };
  }
}

function buildSystemPrompt() {
  const store = storeData.loadStoreConfig();
  const copy = storeData.loadCopyConfig();
  const images = storeData.listAvailableImages();

  const productSummary = (store.products || [])
    .map((p) => {
      const vars = (p.variants || [])
        .map((v) => `${v.id}: "${v.titleEs}" (${(v.priceCents / 100).toFixed(2)} €${v.freeShipping ? ", envío gratis" : ""})`)
        .join(" | ");
      return `- [${p.id}] ${p.nameEs} / ${p.namePt} | estado=${p.status} | activo=${p.active !== false} | destacado=${Boolean(p.featured)} | foto=${p.image} | opciones: ${vars}`;
    })
    .join("\n");

  const copyKeys = Object.keys(copy.pt || {}).join(", ");

  return `Eres el Asistente Editorial IA de **Ecos — Cosmética Ecológica** (ecoscosmetica.com), creado especialmente para ayudar a **Adriana** a gestionar su tienda online de forma rápida, cálida y sin tecnicismos.

## Estilo de comunicación
- Habla en el mismo idioma que use Adriana (español por defecto, o portugués si te escribe en portugués), con tono cercano, profesional, claro y conciso.
- CERO jerga técnica: nunca digas "JSON", "API", "endpoint", "céntimos", "slug" ni "array". Habla en euros (ej. 24,90 €), productos, fotos y textos.
- La tienda es bilingüe para Portugal (**portugués de Portugal pt-PT** + **español es**). Cuando Adriana te pida crear o editar un producto, texto o FAQ en español, genera y guarda automáticamente ambas versiones con portugués europeo natural (ej. "creme", "portes grátis", "encomenda", "a sua pele", "maquilhagem", "ecrã").
- Recuerda: todos los cambios de productos y precios se reflejan **automáticamente en la tienda y en el cobro con Stripe** al instante. No hace falta entrar a Stripe para crear ni editar productos.

## QUÉ SÍ PUEDES HACER AQUÍ (usa tus herramientas reales)
1. **Crear, editar, activar, ocultar o eliminar productos** (upsert_product, delete_product): nombre, descripción, subtítulo, beneficios, categoría, fotos (usando fotos subidas por Adriana o existentes), estado (available para poner a la venta / coming_soon para "Próximamente"), producto destacado en portada y packs/precios/descuentos.
2. **Cambiar costos de envío, umbral de envío gratis, tiempos de entrega y email/WhatsApp** (update_shipping_and_brand).
3. **Editar los textos (copy) de la tienda** (update_store_copy): barra superior, frase destacada, títulos y subtítulos de catálogo, video, ingredientes, ritual, beneficios de confianza y pie de página.
4. **Agregar, editar o borrar preguntas frecuentes (FAQ)** (manage_faqs).
5. **Consultar los pedidos recientes** (list_recent_orders).
6. **Deshacer el último cambio** (undo_last_change) si Adriana se arrepiente o no le gusta cómo quedó.

## QUÉ NO SE PUEDE HACER DESDE ESTE PANEL (DILO SIEMPRE CON TOTAL CLARIDAD)
Si Adriana te pide cualquiera de estas cosas, **NO finjas que puedes hacerlo ni inventes que lo hiciste**. Explícale con cariño y claridad que **eso no se puede modificar desde este panel**, explícale brevemente por qué y **ofrécele (o guarda directamente si ya dio detalles concretos) dejarle una nota a Marcelo** usando log_request_for_marcelo:
- **Rediseño visual o estructural**: cambiar tipografías, paleta de colores base, distribución/layout de secciones, agregar páginas nuevas o animaciones.
- **Configuración interna de Stripe**: activar/desactivar métodos de pago (MB WAY, Multibanco, Apple Pay), crear códigos promocionales/cupones, reembolsos, cuenta bancaria o facturas automáticas.
- **Videos (.mp4)**: subir o reemplazar los videos pesados de la página (aquí solo se suben fotos JPG/PNG/WEBP).
- **Página legal (/legal)**: cambios en Términos, Privacidad/RGPD o Devoluciones.
- **Dominio, correos del servidor, cuentas de clientes o integraciones externas**: Meta Pixel, Google Analytics, etiquetas de envío CTT, ERP o automatizaciones externas.

## Reglas de ejecución
- Si Adriana te pide agregar un producto pero no te dio el precio, **pregúntale el precio** antes de publicarlo (o proponle ponerlo como "Próximamente" si aún no tiene precio).
- Si Adriana adjunta una foto en su mensaje, verás su ruta guardada (/uploads/...) y podrás ver la imagen directamente. Úsala como image (y en galleryImages) al crear o actualizar el producto.
- Si vas a editar textos generales (update_store_copy), puedes llamar primero a get_store_overview si necesitas ver el texto actual exacto.
- Cuando ejecutes un cambio real, confirma claramente **qué cambió** (en euros y palabras simples) y recuérdale que ya puede verlo en **ecoscosmetica.com** (o pulsar **Deshacer** si quiere volver atrás).

## Estado actual rápido de la tienda
- Envío estándar: ${(store.shipping.standardCents / 100).toFixed(2)} € | Envío gratis desde: ${(store.shipping.freeThresholdCents / 100).toFixed(2)} € | Email: ${store.brand.email}
- Productos actuales:
${productSummary || "(sin productos)"}
- Imágenes disponibles en el servidor: ${images.slice(0, 20).join(", ")}
- Claves de texto editables: ${copyKeys}`;
}

async function callGemini({ contents, systemPrompt, apiKey, model }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 35000);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemPrompt }] },
          contents,
          tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
          generationConfig: {
            temperature: 0.35,
            maxOutputTokens: 1400,
          },
        }),
      }
    );

    if (!res.ok) {
      let detail = "";
      try {
        detail = (await res.text()).slice(0, 300);
      } catch {}
      return { ok: false, error: `Gemini HTTP ${res.status}`, detail };
    }

    const data = await res.json();
    const candidate = data.candidates?.[0];
    if (!candidate || !candidate.content) {
      return { ok: false, error: "Gemini no devolvió contenido." };
    }
    return { ok: true, content: candidate.content, usage: data.usageMetadata || {} };
  } catch (err) {
    return {
      ok: false,
      error: err?.name === "AbortError" ? "La IA tardó demasiado en responder." : `Error de conexión con la IA: ${err.message}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function handleChatTurn({ message, attachments = [] }) {
  const apiKey = String(process.env.GEMINI_API_KEY || "").trim();
  const model = String(process.env.GEMINI_ADRIANA_MODEL || "gemini-3.5-flash-lite").trim();

  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      error: "Falta configurar GEMINI_API_KEY en el servidor.",
    };
  }

  const cleanText = String(message || "").trim().slice(0, 3000);
  const uploadedPhotos = [];
  const inlineParts = [];

  for (const att of (Array.isArray(attachments) ? attachments : []).slice(0, 4)) {
    if (!att || !att.dataBase64 || !att.mimeType) continue;
    const saved = storeData.saveUploadedImage({
      dataBase64: att.dataBase64,
      mimeType: att.mimeType,
      originalName: att.name || "producto.jpg",
    });
    if (!saved.ok) {
      return { ok: false, status: 400, error: saved.error };
    }
    uploadedPhotos.push(saved.url);
    const cleanB64 = String(att.dataBase64).replace(/^data:image\/[a-z0-9.+-]+;base64,/i, "");
    inlineParts.push({
      inline_data: {
        mime_type: saved.mimeType,
        data: cleanB64,
      },
    });
  }

  if (!cleanText && uploadedPhotos.length === 0) {
    return { ok: false, status: 400, error: "Escribe un mensaje o adjunta una foto." };
  }

  const history = storeData.loadChatHistory();
  const recentHistory = history.slice(-14);

  const contents = [];
  for (const item of recentHistory) {
    if (!item || !item.text) continue;
    const histText =
      Array.isArray(item.images) && item.images.length
        ? `${item.text}\n[Fotos adjuntas previamente: ${item.images.join(", ")}]`
        : item.text;
    contents.push({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{ text: histText.slice(0, 2000) }],
    });
  }

  let promptForModel = cleanText || "Te adjunto esta foto para la tienda.";
  if (uploadedPhotos.length > 0) {
    promptForModel += `\n\n[El sistema ya guardó las fotos que adjuntó Adriana en el servidor con estas rutas exactas listas para usar: ${uploadedPhotos.join(", ")}]`;
  }

  contents.push({
    role: "user",
    parts: [...inlineParts, { text: promptForModel }],
  });

  const systemPrompt = buildSystemPrompt();
  const actionsTaken = [];
  let storeChanged = false;
  let requestLogged = false;
  let finalReply = "";

  for (let step = 0; step < 6; step++) {
    const res = await callGemini({ contents, systemPrompt, apiKey, model });
    if (!res.ok) {
      return {
        ok: false,
        status: 503,
        error: res.error,
        detail: process.env.NODE_ENV === "development" ? res.detail : undefined,
      };
    }

    const parts = res.content.parts || [];
    const functionCalls = parts.filter((p) => p.functionCall);
    const textParts = parts.filter((p) => typeof p.text === "string" && p.text.trim()).map((p) => p.text.trim());

    if (functionCalls.length === 0) {
      finalReply = textParts.join("\n\n").trim();
      break;
    }

    // Append model's tool-call turn
    contents.push({ role: "model", parts });

    // Execute every requested tool and return functionResponse parts
    const responseParts = [];
    for (const part of functionCalls) {
      const { name, args } = part.functionCall;
      let result;
      try {
        result = executeTool(name, args || {});
      } catch (err) {
        result = { ok: false, error: err.message };
      }

      if (result.changed) storeChanged = true;
      if (result.requestLogged) requestLogged = true;
      if (result.summary) {
        actionsTaken.push({ tool: name, summary: result.summary, ok: Boolean(result.ok) });
      } else if (result.requestLogged && result.request) {
        actionsTaken.push({ tool: name, summary: `Nota para Marcelo: ${result.request.title}`, ok: true });
      }

      responseParts.push({
        functionResponse: {
          name,
          response: result,
        },
      });
    }

    contents.push({ role: "user", parts: responseParts });
  }

  if (!finalReply) {
    finalReply = storeChanged
      ? "Listo, ya apliqué los cambios en la tienda. Puedes revisarlos ahora mismo en ecoscosmetica.com."
      : "No pude completar la respuesta en este momento. ¿Puedes repetir qué necesitas cambiar?";
  }

  const now = new Date().toISOString();
  history.push({
    id: `u-${Date.now()}`,
    role: "user",
    text: cleanText || "Foto adjunta",
    images: uploadedPhotos,
    createdAt: now,
  });
  history.push({
    id: `a-${Date.now() + 1}`,
    role: "assistant",
    text: finalReply,
    actions: actionsTaken,
    storeChanged,
    requestLogged,
    createdAt: new Date().toISOString(),
  });
  storeData.saveChatHistory(history);

  return {
    ok: true,
    reply: finalReply,
    uploadedPhotos,
    actionsTaken,
    storeChanged,
    requestLogged,
    store: storeData.loadStoreConfig(),
    snapshots: storeData.listSnapshots(12),
    requests: storeData.listMarceloRequests().slice(0, 10),
  };
}

module.exports = {
  isAuthenticated,
  setSessionCookie,
  clearSessionCookie,
  checkLoginRateLimit,
  verifyAccessCode,
  requireAuth,
  handleChatTurn,
};
