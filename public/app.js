const DEFAULT_I18N = {
  pt: {
    topbar: "Envio expresso 24–48h em Portugal · Portes grátis acima de 45 € · Pagamento seguro via Stripe",
    nav_catalog: "Produtos",
    nav_benefits: "Destaque",
    nav_video: "Em ação",
    nav_ingredients: "Ingredientes",
    nav_ritual: "Ritual",
    nav_faq: "Dúvidas",
    nav_buy: "Comprar agora",
    badge_science: "Beleza Natural com Ciência Ecológica",
    choose_pack: "Escolha a sua opção",
    add_to_cart: "Adicionar ao carrinho",
    buy_cta: "Comprar agora",
    buy_loading: "A abrir pagamento seguro...",
    cart_title: "O seu carrinho",
    cart_empty: "O seu carrinho ainda está vazio. Escolha um produto para começar.",
    cart_checkout: "Finalizar Compra Segura",
    cart_subtotal: "Subtotal",
    cart_shipping: "Envio",
    cart_total: "Total estimado",
    cart_free: "Grátis",
    cart_added: "Adicionado ao carrinho",
    cart_free_unlocked: "Parabéns! Tem portes grátis nesta encomenda.",
    cart_free_remaining: "Faltam {amount} para portes grátis.",
    delivery_pt: "Entrega em 24–48h úteis em Portugal",
    nif_note: "Campo NIF disponível no checkout",
    free_shipping: "Portes Grátis incluídos",
    std_shipping: "Envio 3,90 € (Grátis +45 €)",
    catalog_pill: "Coleção Ecos",
    catalog_title: "Os nossos produtos de cuidado ecológico",
    catalog_sub: "Combine os seus essenciais Ecos no carrinho. Portes grátis acima de 45 € ou nos packs selecionados.",
    catalog_view_details: "Ver detalhes",
    catalog_soon_tag: "Brevemente",
    catalog_soon_cta: "Avise-me no lançamento",
    catalog_from: "Desde",
  },
  es: {
    topbar: "Envío exprés 24–48h en Portugal · Envío gratis desde 45 € · Pago seguro vía Stripe",
    nav_catalog: "Productos",
    nav_benefits: "Destacado",
    nav_video: "En acción",
    nav_ingredients: "Ingredientes",
    nav_ritual: "Ritual",
    nav_faq: "Dudas",
    nav_buy: "Comprar ahora",
    badge_science: "Belleza Natural con Ciencia Ecológica",
    choose_pack: "Elige tu opción",
    add_to_cart: "Añadir al carrito",
    buy_cta: "Comprar ahora",
    buy_loading: "Abriendo pago seguro...",
    cart_title: "Tu carrito",
    cart_empty: "Tu carrito aún está vacío. Elige un producto para empezar.",
    cart_checkout: "Finalizar Compra Segura",
    cart_subtotal: "Subtotal",
    cart_shipping: "Envío",
    cart_total: "Total estimado",
    cart_free: "Gratis",
    cart_added: "Añadido al carrito",
    cart_free_unlocked: "¡Genial! Tienes envío gratis en este pedido.",
    cart_free_remaining: "Te faltan {amount} para envío gratis.",
    delivery_pt: "Entrega en 24–48h laborables en Portugal",
    nif_note: "Campo NIF disponible en el checkout",
    free_shipping: "Envío Gratis incluido",
    std_shipping: "Envío 3,90 € (Gratis +45 €)",
    catalog_pill: "Colección Ecos",
    catalog_title: "Nuestros productos de cuidado ecológico",
    catalog_sub: "Combina tus esenciales Ecos en el carrito. Envío gratis desde 45 € o en packs seleccionados.",
    catalog_view_details: "Ver detalles",
    catalog_soon_tag: "Próximamente",
    catalog_soon_cta: "Avísame en el lanzamiento",
    catalog_from: "Desde",
  },
};

const BENEFIT_ICONS = [
  '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 2.7C12 2.7 6 9.5 6 14.1a6 6 0 1 0 12 0C18 9.5 12 2.7 12 2.7Z"/></svg>',
  '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 9c2.5-2 5.5-2 8 0s5.5 2 8 0"/><path d="M4 13.5c2.5-2 5.5-2 8 0s5.5 2 8 0"/><path d="M4 18c2.5-2 5.5-2 8 0s5.5 2 8 0"/></svg>',
  '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5.5c0 4.6-3 8.1-7 9.5-4-1.4-7-4.9-7-9.5V6l7-3z"/><path d="M9.5 12.2l1.8 1.8 3.6-3.8"/></svg>',
];

const CART_STORAGE_KEY = "ecos_cart_v1";

const state = {
  lang: "pt",
  brand: { email: "ola@ecoscosmetica.com" },
  shipping: { standardCents: 390, freeThresholdCents: 4500 },
  copy: { pt: { ...DEFAULT_I18N.pt }, es: { ...DEFAULT_I18N.es }, faqs: [] },
  products: [],
  selectedProductId: null,
  selectedVariantId: null,
  quantity: 1,
  cart: [],
  loading: false,
};

function esc(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatEur(cents) {
  return (Number(cents || 0) / 100).toFixed(2).replace(".", ",") + " €";
}

function t(key) {
  const dict = state.copy[state.lang] || state.copy.pt || DEFAULT_I18N.pt;
  return dict[key] || DEFAULT_I18N[state.lang]?.[key] || DEFAULT_I18N.pt[key] || "";
}

function field(obj, base) {
  if (!obj) return "";
  return state.lang === "es" ? obj[`${base}Es`] || obj[`${base}Pt`] || "" : obj[`${base}Pt`] || obj[`${base}Es`] || "";
}

function getActiveProducts() {
  return state.products.filter((p) => p && p.active !== false);
}

function getSelectedProduct() {
  const active = getActiveProducts();
  return active.find((p) => p.id === state.selectedProductId) || active.find((p) => p.featured) || active[0] || null;
}

function getSelectedVariant(product) {
  const p = product || getSelectedProduct();
  if (!p || !Array.isArray(p.variants) || p.variants.length === 0) return null;
  return p.variants.find((v) => v.id === state.selectedVariantId) || p.variants.find((v) => v.featured) || p.variants[0];
}

function loadCart() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      state.cart = parsed.filter((i) => i && i.productId && i.variantId && Number(i.quantity) > 0);
    }
  } catch {}
}

function saveCart() {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(state.cart));
  } catch {}
}

function hydrateCartItems() {
  const valid = [];
  for (const item of state.cart) {
    const prod = state.products.find((p) => p.id === item.productId && p.active !== false && p.status !== "coming_soon");
    if (!prod) continue;
    const variant = (prod.variants || []).find((v) => v.id === item.variantId);
    if (!variant) continue;
    valid.push({
      productId: prod.id,
      variantId: variant.id,
      quantity: Math.max(1, Math.min(10, Number(item.quantity) || 1)),
      product: prod,
      variant,
    });
  }
  return valid;
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById("storeToast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("visible"), 2600);
}

function applyTranslations() {
  document.documentElement.lang = state.lang === "es" ? "es" : "pt-PT";

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    const val = t(key);
    if (val) el.textContent = val;
  });

  document.querySelectorAll(".lang-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.lang === state.lang);
  });

  const emailEl = document.getElementById("footerEmail");
  if (emailEl && state.brand.email) {
    emailEl.textContent = state.brand.email;
    emailEl.href = `mailto:${state.brand.email}`;
  }

  renderHeroProduct();
  renderCatalog();
  renderFaqs();
  renderCart();
}

function selectProduct(productId, scrollToHero = false) {
  const prod = getActiveProducts().find((p) => p.id === productId);
  if (!prod) return;
  state.selectedProductId = prod.id;
  const defVar = (prod.variants || []).find((v) => v.featured) || (prod.variants || [])[0];
  state.selectedVariantId = defVar ? defVar.id : null;
  state.quantity = 1;
  renderHeroProduct();
  renderCatalog();
  if (scrollToHero) {
    document.getElementById("comprar")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function renderHeroProduct() {
  const product = getSelectedProduct();
  if (!product) return;

  const pillEl = document.getElementById("heroPill");
  const catEl = document.getElementById("heroCat");
  const titleEl = document.getElementById("heroTitle");
  const tagEl = document.getElementById("heroTagline");
  const descEl = document.getElementById("heroDesc");
  const benEl = document.getElementById("heroBenefits");

  const pillText = field(product, "pill");
  const catText = field(product, "category");
  if (pillEl) pillEl.textContent = pillText || catText || "Ecos";
  if (catEl) {
    if (catText && catText !== pillText) {
      catEl.textContent = catText;
      catEl.hidden = false;
    } else {
      catEl.hidden = true;
    }
  }
  if (titleEl) titleEl.textContent = field(product, "name");
  if (tagEl) tagEl.textContent = field(product, "tagline");
  if (descEl) descEl.textContent = field(product, "description");

  // Benefits
  if (benEl) {
    const benefits = state.lang === "es" ? product.benefitsEs || product.benefitsPt || [] : product.benefitsPt || product.benefitsEs || [];
    if (benefits.length > 0) {
      benEl.hidden = false;
      benEl.innerHTML = benefits
        .slice(0, 3)
        .map(
          (b, idx) => `
          <div class="benefit-mini">
            <div class="benefit-circle" aria-hidden="true">${BENEFIT_ICONS[idx % BENEFIT_ICONS.length]}</div>
            <span>${esc(b)}</span>
          </div>`
        )
        .join("");
    } else {
      benEl.hidden = true;
      benEl.innerHTML = "";
    }
  }

  // Gallery
  const gallery = Array.isArray(product.gallery) && product.gallery.length
    ? product.gallery
    : [{ type: "image", src: product.image || "/images/crema-facial-hero.jpg", altPt: product.namePt, altEs: product.nameEs }];

  const galleryMain = document.getElementById("galleryMain");
  const mainImg = document.getElementById("mainProductImg");
  const mainVideo = document.getElementById("mainProductVideo");
  const thumbsWrap = document.getElementById("galleryThumbs");

  const first = gallery[0];
  galleryMain?.classList.remove("showing-video");
  if (mainVideo) {
    try { mainVideo.pause(); } catch {}
  }
  if (mainImg) {
    mainImg.src = first.type === "video" ? first.poster || product.image : first.src || product.image;
    mainImg.alt = field(first, "alt") || field(product, "name");
  }

  if (thumbsWrap) {
    if (gallery.length <= 1) {
      thumbsWrap.innerHTML = "";
      thumbsWrap.style.display = "none";
    } else {
      thumbsWrap.style.display = "grid";
      thumbsWrap.innerHTML = gallery
        .map((item, idx) => {
          const isVideo = item.type === "video";
          const thumbSrc = isVideo ? item.poster || product.image : item.src;
          const alt = field(item, "alt") || field(product, "name");
          return `
            <button type="button" class="thumb-btn${idx === 0 ? " active" : ""}" data-idx="${idx}" aria-label="${esc(alt)}">
              <img src="${esc(thumbSrc)}" alt="${esc(alt)}" />
              ${isVideo ? '<span class="thumb-play" aria-hidden="true"><span>▶</span></span>' : ""}
            </button>`;
        })
        .join("");

      thumbsWrap.querySelectorAll(".thumb-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const item = gallery[Number(btn.dataset.idx)];
          if (!item) return;
          if (item.type === "video") {
            galleryMain?.classList.add("showing-video");
            if (mainVideo) {
              const source = mainVideo.querySelector("source");
              if (source && source.getAttribute("src") !== item.src) {
                source.setAttribute("src", item.src);
                if (item.poster) mainVideo.poster = item.poster;
                mainVideo.load();
              }
              mainVideo.play().catch(() => {});
            }
          } else {
            galleryMain?.classList.remove("showing-video");
            if (mainVideo) {
              try { mainVideo.pause(); } catch {}
            }
            if (mainImg) {
              mainImg.src = item.src;
              mainImg.alt = field(item, "alt") || field(product, "name");
            }
          }
          thumbsWrap.querySelectorAll(".thumb-btn").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
        });
      });
    }
  }

  // Purchase vs Coming Soon box
  const purchaseBox = document.getElementById("heroPurchaseBox");
  const soonBox = document.getElementById("heroSoonBox");
  const isComingSoon = product.status === "coming_soon";

  if (purchaseBox) purchaseBox.hidden = isComingSoon;
  if (soonBox) soonBox.hidden = !isComingSoon;

  if (isComingSoon) {
    const soonNote = document.getElementById("heroSoonNote");
    const soonCta = document.getElementById("heroSoonCta");
    const prodName = field(product, "name");
    if (soonNote) {
      soonNote.textContent =
        state.lang === "es"
          ? `${prodName} estará disponible muy pronto. Déjanos un correo y te avisamos antes que a nadie.`
          : `${prodName} estará disponível muito em breve. Deixe-nos um email e avisamos assim que abrir.`;
    }
    if (soonCta) {
      soonCta.href = `mailto:${state.brand.email || "ola@ecoscosmetica.com"}?subject=${encodeURIComponent("Lista de espera " + prodName)}`;
    }
  }

  renderOffers();
  updateTotals();
}

function renderOffers() {
  const container = document.getElementById("offersList");
  const product = getSelectedProduct();
  if (!container || !product) return;

  const variants = product.variants || [];
  if (!variants.some((v) => v.id === state.selectedVariantId)) {
    const defVar = variants.find((v) => v.featured) || variants[0];
    state.selectedVariantId = defVar ? defVar.id : null;
  }

  container.innerHTML = "";
  variants.forEach((offer) => {
    const isSelected = offer.id === state.selectedVariantId;
    const title = field(offer, "title");
    const subtitle = field(offer, "subtitle");
    const badge = field(offer, "badge");

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `offer-card${isSelected ? " selected" : ""}${offer.featured ? " featured" : ""}`;
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-checked", String(isSelected));
    btn.innerHTML = `
      <span class="offer-radio" aria-hidden="true"></span>
      <span>
        ${badge ? `<span class="offer-badge">${esc(badge)}</span>` : ""}
        <span class="offer-title">${esc(title)}</span>
        ${subtitle ? `<span class="offer-sub">${esc(subtitle)}</span>` : ""}
      </span>
      <span class="offer-pricing">
        <span class="offer-price">${formatEur(offer.priceCents)}</span>
        ${offer.compareAtCents > offer.priceCents ? `<span class="offer-compare">${formatEur(offer.compareAtCents)}</span>` : ""}
      </span>
    `;
    btn.addEventListener("click", () => {
      state.selectedVariantId = offer.id;
      renderOffers();
      updateTotals();
    });
    container.appendChild(btn);
  });
}

function updateTotals() {
  const product = getSelectedProduct();
  const variant = getSelectedVariant(product);
  const totalEl = document.getElementById("checkoutTotal");
  const shipEl = document.getElementById("shippingBadge");
  const stickyTitle = document.getElementById("stickyTitle");
  const stickyPrice = document.getElementById("stickyPrice");
  const stickyBtn = document.getElementById("stickyBuyBtn");
  const qtyEl = document.getElementById("qtyValue");

  if (!product || !variant) return;

  const subtotal = variant.priceCents * state.quantity;
  const isFree = Boolean(variant.freeShipping) || subtotal >= state.shipping.freeThresholdCents;
  const stdShipLabel =
    state.lang === "es"
      ? `Envío ${formatEur(state.shipping.standardCents)} (Gratis +${formatEur(state.shipping.freeThresholdCents)})`
      : `Envio ${formatEur(state.shipping.standardCents)} (Grátis +${formatEur(state.shipping.freeThresholdCents)})`;

  if (qtyEl) qtyEl.textContent = String(state.quantity);
  if (totalEl) totalEl.textContent = `· ${formatEur(subtotal)}`;
  if (shipEl) {
    shipEl.textContent = isFree ? t("free_shipping") : stdShipLabel;
    shipEl.style.color = isFree ? "#2e7d4a" : "#6f545e";
  }

  const cartItems = hydrateCartItems();
  const cartCount = cartItems.reduce((sum, i) => sum + i.quantity, 0);
  if (cartCount > 0) {
    const cartSub = cartItems.reduce((sum, i) => sum + i.variant.priceCents * i.quantity, 0);
    if (stickyTitle) stickyTitle.textContent = `${t("cart_title")} (${cartCount})`;
    if (stickyPrice) stickyPrice.textContent = formatEur(cartSub);
    if (stickyBtn) stickyBtn.textContent = t("cart_checkout");
  } else {
    if (stickyTitle) stickyTitle.textContent = field(product, "name");
    if (stickyPrice) stickyPrice.textContent = product.status === "coming_soon" ? t("catalog_soon_tag") : formatEur(subtotal);
    if (stickyBtn) stickyBtn.textContent = product.status === "coming_soon" ? t("nav_catalog") : t("add_to_cart");
  }
}

function renderCatalog() {
  const grid = document.getElementById("catalogGrid");
  if (!grid) return;
  const products = getActiveProducts();
  grid.classList.toggle("catalog-grid-2", products.length === 2);

  grid.innerHTML = products
    .map((p) => {
      const variants = p.variants || [];
      const minVar = variants.reduce((min, v) => (!min || v.priceCents < min.priceCents ? v : min), null);
      const defVar = variants.find((v) => v.featured) || variants[0];
      const isComingSoon = p.status === "coming_soon";
      const isCurrent = p.id === state.selectedProductId;
      const name = field(p, "name");
      const desc = field(p, "description");
      const pill = field(p, "pill") || field(p, "category");
      const priceText = minVar
        ? variants.length > 1
          ? `${t("catalog_from")} ${formatEur(minVar.priceCents)}`
          : formatEur(minVar.priceCents)
        : "";

      return `
        <article class="product-card${isCurrent ? " is-selected" : ""}">
          <div class="product-card-media" data-inspect="${esc(p.id)}">
            <img src="${esc(p.image || "/images/crema-facial-hero.jpg")}" alt="${esc(name)}" loading="lazy" />
            ${isComingSoon ? `<span class="product-card-status soon">${esc(t("catalog_soon_tag"))}</span>` : p.featured ? `<span class="product-card-status featured">★</span>` : ""}
          </div>
          <div class="product-card-body">
            ${pill ? `<span class="product-card-pill">${esc(pill)}</span>` : ""}
            <h3 class="serif">${esc(name)}</h3>
            <p class="product-card-desc">${esc(desc)}</p>
            <div class="product-card-footer">
              <div class="product-card-price">
                ${priceText ? `<strong>${esc(priceText)}</strong>` : ""}
                ${!isComingSoon && minVar?.compareAtCents > minVar?.priceCents ? `<span>${formatEur(minVar.compareAtCents)}</span>` : ""}
              </div>
              <div class="product-card-actions">
                <button type="button" class="btn btn-outline btn-xs" data-inspect="${esc(p.id)}">${esc(t("catalog_view_details"))}</button>
                ${
                  isComingSoon
                    ? `<a href="mailto:${esc(state.brand.email || "ola@ecoscosmetica.com")}?subject=${encodeURIComponent("Lista de espera " + name)}" class="btn btn-primary btn-xs">${esc(t("catalog_soon_cta"))}</a>`
                    : defVar
                      ? `<button type="button" class="btn btn-primary btn-xs" data-quick-add="${esc(p.id)}" data-variant="${esc(defVar.id)}">+ ${esc(t("add_to_cart"))}</button>`
                      : ""
                }
              </div>
            </div>
          </div>
        </article>`;
    })
    .join("");

  grid.querySelectorAll("[data-inspect]").forEach((el) => {
    el.addEventListener("click", () => selectProduct(el.dataset.inspect, true));
  });

  grid.querySelectorAll("[data-quick-add]").forEach((btn) => {
    btn.addEventListener("click", () => {
      addToCart(btn.dataset.quickAdd, btn.dataset.variant, 1, true);
    });
  });
}

function renderFaqs() {
  const list = document.getElementById("faqList");
  if (!list) return;
  const faqs = Array.isArray(state.copy.faqs) ? state.copy.faqs : [];
  if (!faqs.length) return;

  list.innerHTML = faqs
    .map((f, idx) => {
      const q = field(f, "question");
      const a = field(f, "answer");
      return `
        <details class="faq-item"${idx === 0 ? " open" : ""}>
          <summary>${esc(q)}</summary>
          <p>${esc(a)}</p>
        </details>`;
    })
    .join("");
}

function addToCart(productId, variantId, quantity = 1, openDrawer = true) {
  const prod = state.products.find((p) => p.id === productId && p.active !== false && p.status !== "coming_soon");
  if (!prod) return;
  const variant = (prod.variants || []).find((v) => v.id === variantId);
  if (!variant) return;

  const existing = state.cart.find((i) => i.productId === productId && i.variantId === variantId);
  if (existing) {
    existing.quantity = Math.min(10, existing.quantity + quantity);
  } else {
    state.cart.push({ productId, variantId, quantity: Math.max(1, Math.min(10, quantity)) });
  }
  saveCart();
  renderCart();
  updateTotals();
  showToast(`${t("cart_added")}: ${field(variant, "title")}`);
  if (openDrawer) openCart();
}

function updateCartItemQty(productId, variantId, delta) {
  const idx = state.cart.findIndex((i) => i.productId === productId && i.variantId === variantId);
  if (idx === -1) return;
  state.cart[idx].quantity += delta;
  if (state.cart[idx].quantity <= 0) {
    state.cart.splice(idx, 1);
  } else if (state.cart[idx].quantity > 10) {
    state.cart[idx].quantity = 10;
  }
  saveCart();
  renderCart();
  updateTotals();
}

function renderCart() {
  const items = hydrateCartItems();
  const count = items.reduce((s, i) => s + i.quantity, 0);
  const badge = document.getElementById("cartBadge");
  if (badge) {
    badge.textContent = String(count);
    badge.classList.toggle("has-items", count > 0);
  }

  const container = document.getElementById("cartItems");
  const shipBar = document.getElementById("cartShipBar");
  const footer = document.getElementById("cartFooter");
  if (!container) return;

  if (items.length === 0) {
    container.innerHTML = `<div class="cart-empty">${esc(t("cart_empty"))}</div>`;
    if (shipBar) shipBar.hidden = true;
    if (footer) footer.hidden = true;
    return;
  }

  if (shipBar) shipBar.hidden = false;
  if (footer) footer.hidden = false;

  const subtotal = items.reduce((s, i) => s + i.variant.priceCents * i.quantity, 0);
  const qualifiesFree =
    items.some((i) => Boolean(i.variant.freeShipping)) || subtotal >= state.shipping.freeThresholdCents;
  const shipCents = qualifiesFree ? 0 : state.shipping.standardCents;
  const total = subtotal + shipCents;

  if (shipBar) {
    if (qualifiesFree) {
      shipBar.className = "cart-ship-bar unlocked";
      shipBar.textContent = t("cart_free_unlocked");
    } else {
      const rem = Math.max(0, state.shipping.freeThresholdCents - subtotal);
      shipBar.className = "cart-ship-bar";
      shipBar.textContent = t("cart_free_remaining").replace("{amount}", formatEur(rem));
    }
  }

  container.innerHTML = items
    .map(
      (i) => `
      <div class="cart-item">
        <img src="${esc(i.product.image || "/images/crema-facial-hero.jpg")}" alt="${esc(field(i.product, "name"))}" />
        <div class="cart-item-info">
          <strong>${esc(field(i.product, "name"))}</strong>
          <span class="cart-item-var">${esc(field(i.variant, "title"))}</span>
          <div class="cart-item-controls">
            <div class="cart-qty">
              <button type="button" data-cart-dec="${esc(i.productId)}::${esc(i.variantId)}" aria-label="Diminuir">−</button>
              <span>${i.quantity}</span>
              <button type="button" data-cart-inc="${esc(i.productId)}::${esc(i.variantId)}" aria-label="Aumentar">+</button>
            </div>
            <strong>${formatEur(i.variant.priceCents * i.quantity)}</strong>
          </div>
        </div>
        <button type="button" class="cart-remove" data-cart-del="${esc(i.productId)}::${esc(i.variantId)}" aria-label="Remover">✕</button>
      </div>`
    )
    .join("");

  container.querySelectorAll("[data-cart-dec]").forEach((b) => {
    b.addEventListener("click", () => {
      const [pId, vId] = b.dataset.cartDec.split("::");
      updateCartItemQty(pId, vId, -1);
    });
  });
  container.querySelectorAll("[data-cart-inc]").forEach((b) => {
    b.addEventListener("click", () => {
      const [pId, vId] = b.dataset.cartInc.split("::");
      updateCartItemQty(pId, vId, 1);
    });
  });
  container.querySelectorAll("[data-cart-del]").forEach((b) => {
    b.addEventListener("click", () => {
      const [pId, vId] = b.dataset.cartDel.split("::");
      updateCartItemQty(pId, vId, -99);
    });
  });

  const subEl = document.getElementById("cartSubtotal");
  const shEl = document.getElementById("cartShipping");
  const totEl = document.getElementById("cartTotal");
  if (subEl) subEl.textContent = formatEur(subtotal);
  if (shEl) shEl.textContent = qualifiesFree ? t("cart_free") : formatEur(shipCents);
  if (totEl) totEl.textContent = formatEur(total);
}

function openCart() {
  const drawer = document.getElementById("cartDrawer");
  const backdrop = document.getElementById("cartBackdrop");
  if (drawer) {
    drawer.hidden = false;
    requestAnimationFrame(() => drawer.classList.add("open"));
  }
  if (backdrop) backdrop.hidden = false;
  document.body.style.overflow = "hidden";
}

function closeCart() {
  const drawer = document.getElementById("cartDrawer");
  const backdrop = document.getElementById("cartBackdrop");
  if (drawer) {
    drawer.classList.remove("open");
    setTimeout(() => { drawer.hidden = true; }, 220);
  }
  if (backdrop) backdrop.hidden = true;
  document.body.style.overflow = "";
}

async function runCheckout(itemsPayload, { btnId, errId, labelId }) {
  if (state.loading || !itemsPayload.length) return;
  const btn = document.getElementById(btnId);
  const label = labelId ? document.getElementById(labelId) : btn;
  const errEl = document.getElementById(errId);
  const prevText = label ? label.textContent : "";

  state.loading = true;
  if (btn) btn.disabled = true;
  if (label) label.textContent = t("buy_loading");
  if (errEl) {
    errEl.textContent = "";
    errEl.classList.remove("visible");
  }

  try {
    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: itemsPayload,
        lang: state.lang,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.url) {
      throw new Error(data.error || "Erro ao iniciar o checkout.");
    }
    window.location.href = data.url;
  } catch (err) {
    state.loading = false;
    if (btn) btn.disabled = false;
    if (label) label.textContent = prevText;
    if (errEl) {
      errEl.textContent = err.message;
      errEl.classList.add("visible");
    }
  }
}

async function initStore() {
  const yearEl = document.getElementById("yearNow");
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  loadCart();

  // Language switcher
  document.querySelectorAll(".lang-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.lang = btn.dataset.lang === "es" ? "es" : "pt";
      applyTranslations();
    });
  });

  // Quantity controls
  document.getElementById("qtyMinus")?.addEventListener("click", () => {
    state.quantity = Math.max(1, state.quantity - 1);
    updateTotals();
  });
  document.getElementById("qtyPlus")?.addEventListener("click", () => {
    state.quantity = Math.min(10, state.quantity + 1);
    updateTotals();
  });

  // Add to cart (Hero)
  document.getElementById("addToCartBtn")?.addEventListener("click", () => {
    const prod = getSelectedProduct();
    const variant = getSelectedVariant(prod);
    if (prod && variant && prod.status !== "coming_soon") {
      addToCart(prod.id, variant.id, state.quantity, true);
    }
  });

  // Instant Buy (Hero)
  document.getElementById("checkoutBtn")?.addEventListener("click", () => {
    const prod = getSelectedProduct();
    const variant = getSelectedVariant(prod);
    if (prod && variant && prod.status !== "coming_soon") {
      runCheckout([{ productId: prod.id, variantId: variant.id, quantity: state.quantity }], {
        btnId: "checkoutBtn",
        labelId: "checkoutBtnLabel",
        errId: "checkoutError",
      });
    }
  });

  // Cart drawer toggle
  document.getElementById("cartToggleBtn")?.addEventListener("click", openCart);
  document.getElementById("cartCloseBtn")?.addEventListener("click", closeCart);
  document.getElementById("cartBackdrop")?.addEventListener("click", closeCart);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeCart();
  });

  // Cart checkout
  document.getElementById("cartCheckoutBtn")?.addEventListener("click", () => {
    const items = hydrateCartItems().map((i) => ({
      productId: i.productId,
      variantId: i.variantId,
      quantity: i.quantity,
    }));
    runCheckout(items, { btnId: "cartCheckoutBtn", errId: "cartError" });
  });

  // Mobile sticky CTA
  document.getElementById("stickyBuyBtn")?.addEventListener("click", () => {
    const cartItems = hydrateCartItems();
    if (cartItems.length > 0) {
      openCart();
      return;
    }
    const prod = getSelectedProduct();
    const variant = getSelectedVariant(prod);
    if (prod && variant && prod.status !== "coming_soon") {
      addToCart(prod.id, variant.id, state.quantity, true);
    } else {
      document.getElementById("catalogo")?.scrollIntoView({ behavior: "smooth" });
    }
  });

  // Load live store & copy
  try {
    const res = await fetch("/api/store");
    const data = await res.json();
    if (data.brand) state.brand = data.brand;
    if (data.shipping) state.shipping = data.shipping;
    if (data.copy) {
      state.copy = {
        pt: { ...DEFAULT_I18N.pt, ...(data.copy.pt || {}) },
        es: { ...DEFAULT_I18N.es, ...(data.copy.es || {}) },
        faqs: Array.isArray(data.copy.faqs) ? data.copy.faqs : [],
      };
    }
    state.products = Array.isArray(data.products) ? data.products : [];
    const active = getActiveProducts();
    const featured = active.find((p) => p.featured) || active[0];
    if (featured) {
      state.selectedProductId = featured.id;
      const defVar = (featured.variants || []).find((v) => v.featured) || (featured.variants || [])[0];
      state.selectedVariantId = defVar ? defVar.id : null;
    }
  } catch (err) {
    console.error("Failed to load store config:", err);
  }

  applyTranslations();
}

document.addEventListener("DOMContentLoaded", initStore);
