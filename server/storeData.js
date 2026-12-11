const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT_DIR = path.resolve(__dirname, "..");
const CONFIG_DIR = path.join(ROOT_DIR, "config");
const DATA_DIR = path.join(ROOT_DIR, "data");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
const HISTORY_DIR = path.join(DATA_DIR, "history");

const DEFAULT_STORE_PATH = path.join(CONFIG_DIR, "store.json");
const DEFAULT_COPY_PATH = path.join(CONFIG_DIR, "copy.json");

const LIVE_STORE_PATH = path.join(DATA_DIR, "store.json");
const LIVE_COPY_PATH = path.join(DATA_DIR, "copy.json");
const ORDERS_FILE = path.join(DATA_DIR, "orders.json");
const CHAT_FILE = path.join(DATA_DIR, "adriana-chat.json");
const REQUESTS_FILE = path.join(DATA_DIR, "adriana-requests.json");

const MAX_SNAPSHOTS = 40;
const MAX_CHAT_MESSAGES = 80;

function ensureDirectories() {
  for (const dir of [DATA_DIR, UPLOADS_DIR, HISTORY_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

function readJsonSafe(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, "utf8"));
    }
  } catch (err) {
    console.error(`[storeData] Failed to read ${filePath}:`, err.message);
  }
  return fallback;
}

function writeJsonAtomic(filePath, data) {
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmpPath, filePath);
}

function slugify(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

function seedIfMissing() {
  ensureDirectories();
  if (!fs.existsSync(LIVE_STORE_PATH) && fs.existsSync(DEFAULT_STORE_PATH)) {
    fs.copyFileSync(DEFAULT_STORE_PATH, LIVE_STORE_PATH);
  }
  if (!fs.existsSync(LIVE_COPY_PATH) && fs.existsSync(DEFAULT_COPY_PATH)) {
    fs.copyFileSync(DEFAULT_COPY_PATH, LIVE_COPY_PATH);
  }
}

function normalizeStore(raw) {
  const fallback = readJsonSafe(DEFAULT_STORE_PATH, {
    brand: {
      name: "Ecos — Cosmética Ecológica",
      domain: "ecoscosmetica.com",
      email: "ola@ecoscosmetica.com",
      whatsapp: "",
      country: "PT",
      currency: "eur",
      currencySymbol: "€",
    },
    shipping: {
      allowedCountries: ["PT"],
      standardCents: 390,
      freeThresholdCents: 4500,
      deliveryEstimatePt: "24–48h úteis (Portugal Continental)",
      deliveryEstimateEs: "24–48h laborables (Portugal Continental)",
    },
    products: [],
  });

  if (!raw || typeof raw !== "object") return fallback;

  // Auto-migrate legacy offers-only config if encountered
  if (!Array.isArray(raw.products) && Array.isArray(raw.offers)) {
    const seeded = readJsonSafe(DEFAULT_STORE_PATH, fallback);
    if (seeded.products?.[0]) {
      seeded.products[0].variants = raw.offers.map((o) => ({
        id: o.id,
        badgePt: o.badgePt || "",
        badgeEs: o.badgeEs || "",
        titlePt: o.titlePt || o.stripeName || "Produto",
        titleEs: o.titleEs || o.titlePt || "Producto",
        subtitlePt: o.subtitlePt || "",
        subtitleEs: o.subtitleEs || "",
        priceCents: Number(o.priceCents) || 2490,
        compareAtCents: Number(o.compareAtCents) || 0,
        freeShipping: Boolean(o.freeShipping),
        featured: Boolean(o.featured),
        stripeName: o.stripeName || o.titlePt || "Ecos",
        stripeDescription: o.stripeDescription || "",
      }));
    }
    return {
      brand: { ...fallback.brand, ...(raw.brand || {}) },
      shipping: { ...fallback.shipping, ...(raw.shipping || {}) },
      products: seeded.products || [],
    };
  }

  return {
    brand: { ...fallback.brand, ...(raw.brand || {}) },
    shipping: { ...fallback.shipping, ...(raw.shipping || {}) },
    products: Array.isArray(raw.products) ? raw.products : fallback.products,
  };
}

function loadStoreConfig() {
  seedIfMissing();
  const raw = readJsonSafe(LIVE_STORE_PATH, null);
  return normalizeStore(raw);
}

function loadCopyConfig() {
  seedIfMissing();
  const fallback = readJsonSafe(DEFAULT_COPY_PATH, { pt: {}, es: {}, faqs: [] });
  const live = readJsonSafe(LIVE_COPY_PATH, null);
  if (!live || typeof live !== "object") return fallback;
  return {
    pt: { ...fallback.pt, ...(live.pt || {}) },
    es: { ...fallback.es, ...(live.es || {}) },
    faqs: Array.isArray(live.faqs) ? live.faqs : fallback.faqs,
  };
}

function createSnapshot(summary) {
  ensureDirectories();
  const id = `${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
  const snapshot = {
    id,
    createdAt: new Date().toISOString(),
    summary: String(summary || "Alteração na loja").slice(0, 180),
    store: loadStoreConfig(),
    copy: loadCopyConfig(),
  };
  writeJsonAtomic(path.join(HISTORY_DIR, `${id}.json`), snapshot);

  // Prune old snapshots
  const files = fs
    .readdirSync(HISTORY_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort();
  while (files.length > MAX_SNAPSHOTS) {
    const oldest = files.shift();
    try {
      fs.unlinkSync(path.join(HISTORY_DIR, oldest));
    } catch {}
  }
  return snapshot;
}

function listSnapshots(limit = 15) {
  ensureDirectories();
  const files = fs
    .readdirSync(HISTORY_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .reverse()
    .slice(0, limit);

  return files
    .map((f) => {
      const snap = readJsonSafe(path.join(HISTORY_DIR, f), null);
      if (!snap) return null;
      return {
        id: snap.id,
        createdAt: snap.createdAt,
        summary: snap.summary,
      };
    })
    .filter(Boolean);
}

function saveStoreConfig(nextStore, summary) {
  createSnapshot(summary || "Edição de catálogo");
  const normalized = normalizeStore(nextStore);
  writeJsonAtomic(LIVE_STORE_PATH, normalized);
  return normalized;
}

function saveCopyConfig(nextCopy, summary) {
  createSnapshot(summary || "Edição de textos da loja");
  writeJsonAtomic(LIVE_COPY_PATH, nextCopy);
  return nextCopy;
}

function restoreSnapshot(snapshotId) {
  ensureDirectories();
  const files = fs
    .readdirSync(HISTORY_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .reverse();

  if (files.length === 0) {
    return { ok: false, error: "No hay cambios previos para deshacer." };
  }

  let targetFile = files[0];
  if (snapshotId) {
    const clean = String(snapshotId).replace(/[^a-zA-Z0-9-]/g, "");
    const match = files.find((f) => f === `${clean}.json`);
    if (!match) {
      return { ok: false, error: "Versión solicitada no encontrada." };
    }
    targetFile = match;
  }

  const snapPath = path.join(HISTORY_DIR, targetFile);
  const snap = readJsonSafe(snapPath, null);
  if (!snap || !snap.store || !snap.copy) {
    return { ok: false, error: "Instantánea dañada o incompleta." };
  }

  writeJsonAtomic(LIVE_STORE_PATH, normalizeStore(snap.store));
  writeJsonAtomic(LIVE_COPY_PATH, snap.copy);

  // Remove the restored snapshot so repeated undo steps go further back cleanly
  try {
    fs.unlinkSync(snapPath);
  } catch {}

  return {
    ok: true,
    restoredId: snap.id,
    restoredSummary: snap.summary,
    restoredAt: snap.createdAt,
  };
}

function findVariantById(store, variantId, productId) {
  const cleanVar = String(variantId || "").trim();
  const cleanProd = String(productId || "").trim();

  for (const product of store.products || []) {
    if (cleanProd && product.id !== cleanProd) continue;
    for (const variant of product.variants || []) {
      if (variant.id === cleanVar) {
        return { product, variant };
      }
    }
  }
  // Fallback: match by productId taking featured/first variant
  if (cleanProd) {
    const prod = (store.products || []).find((p) => p.id === cleanProd);
    if (prod && prod.variants?.length) {
      const v = prod.variants.find((x) => x.featured) || prod.variants[0];
      return { product: prod, variant: v };
    }
  }
  return null;
}

function appendOrder(orderRecord) {
  ensureDirectories();
  const orders = readJsonSafe(ORDERS_FILE, []);
  const exists = orders.some((o) => o.sessionId === orderRecord.sessionId);
  if (!exists) {
    orders.unshift(orderRecord);
    writeJsonAtomic(ORDERS_FILE, orders);
  }
}

function listOrders(limit = 25) {
  ensureDirectories();
  const orders = readJsonSafe(ORDERS_FILE, []);
  return Array.isArray(orders) ? orders.slice(0, limit) : [];
}

function saveUploadedImage({ dataBase64, mimeType, originalName }) {
  ensureDirectories();
  const cleanMime = String(mimeType || "").toLowerCase().split(";")[0].trim();
  const mimeToExt = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
  };
  const ext = mimeToExt[cleanMime];
  if (!ext) {
    return { ok: false, error: "Formato no permitido. Usa JPG, PNG, WEBP o GIF." };
  }

  const cleanB64 = String(dataBase64 || "").replace(/^data:image\/[a-z0-9.+-]+;base64,/i, "");
  const buf = Buffer.from(cleanB64, "base64");
  if (!buf.length) {
    return { ok: false, error: "Imagen vacía." };
  }
  if (buf.length > 7 * 1024 * 1024) {
    return { ok: false, error: "La imagen supera el límite de 7 MB." };
  }

  // Basic magic bytes check
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isGif = buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46;
  const isWebp = buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP";
  if (!isJpeg && !isPng && !isGif && !isWebp) {
    return { ok: false, error: "El archivo no parece ser una imagen válida." };
  }

  const baseName = slugify(path.basename(originalName || "producto", path.extname(originalName || ""))) || "foto";
  const fileName = `${Date.now()}-${baseName.slice(0, 32)}-${crypto.randomBytes(2).toString("hex")}${ext}`;
  const fullPath = path.join(UPLOADS_DIR, fileName);
  fs.writeFileSync(fullPath, buf);

  return {
    ok: true,
    url: `/uploads/${fileName}`,
    fileName,
    mimeType: cleanMime,
    sizeBytes: buf.length,
  };
}

function listAvailableImages() {
  ensureDirectories();
  const bundledDir = path.join(ROOT_DIR, "public", "images");
  const list = [];
  const imgRx = /\.(jpg|jpeg|png|webp|gif)$/i;

  if (fs.existsSync(bundledDir)) {
    for (const f of fs.readdirSync(bundledDir)) {
      if (imgRx.test(f)) list.push(`/images/${f}`);
    }
  }
  if (fs.existsSync(UPLOADS_DIR)) {
    for (const f of fs.readdirSync(UPLOADS_DIR).sort().reverse()) {
      if (imgRx.test(f)) list.push(`/uploads/${f}`);
    }
  }
  return list;
}

function loadChatHistory() {
  ensureDirectories();
  const hist = readJsonSafe(CHAT_FILE, []);
  return Array.isArray(hist) ? hist : [];
}

function saveChatHistory(messages) {
  ensureDirectories();
  const trimmed = Array.isArray(messages) ? messages.slice(-MAX_CHAT_MESSAGES) : [];
  writeJsonAtomic(CHAT_FILE, trimmed);
  return trimmed;
}

function listMarceloRequests() {
  ensureDirectories();
  const items = readJsonSafe(REQUESTS_FILE, []);
  return Array.isArray(items) ? items : [];
}

function addMarceloRequest({ title, details, category }) {
  ensureDirectories();
  const items = listMarceloRequests();
  const record = {
    id: `req-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`,
    createdAt: new Date().toISOString(),
    status: "pending",
    category: String(category || "general").slice(0, 48),
    title: String(title || "Solicitud de Adriana").slice(0, 140),
    details: String(details || "").slice(0, 1200),
  };
  items.unshift(record);
  writeJsonAtomic(REQUESTS_FILE, items.slice(0, 100));
  return record;
}

module.exports = {
  ROOT_DIR,
  DATA_DIR,
  UPLOADS_DIR,
  HISTORY_DIR,
  slugify,
  seedIfMissing,
  loadStoreConfig,
  loadCopyConfig,
  saveStoreConfig,
  saveCopyConfig,
  createSnapshot,
  listSnapshots,
  restoreSnapshot,
  findVariantById,
  appendOrder,
  listOrders,
  saveUploadedImage,
  listAvailableImages,
  loadChatHistory,
  saveChatHistory,
  listMarceloRequests,
  addMarceloRequest,
};
