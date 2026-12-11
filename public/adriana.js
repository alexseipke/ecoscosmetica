const appState = {
  authenticated: false,
  store: null,
  snapshots: [],
  history: [],
  requests: [],
  pendingAttachments: [],
  sending: false,
  recognition: null,
  recording: false,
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

function formatSimpleMarkdown(text) {
  const safe = esc(text);
  const lines = safe.split(/\r?\n/);
  const out = [];
  let inList = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (/^[-*•]\s+/.test(line)) {
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      out.push(`<li>${inlineFmt(line.replace(/^[-*•]\s+/, ""))}</li>`);
    } else {
      if (inList) {
        out.push("</ul>");
        inList = false;
      }
      if (line) {
        out.push(`<p>${inlineFmt(line)}</p>`);
      }
    }
  }
  if (inList) out.push("</ul>");
  return out.join("") || `<p>${inlineFmt(safe)}</p>`;
}

function inlineFmt(str) {
  return str
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\becoscosmetica\.com\b/g, '<a href="/" target="_blank" rel="noopener noreferrer">ecoscosmetica.com</a>');
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("visible"), 2800);
}

function setView(authed) {
  appState.authenticated = authed;
  document.getElementById("loginGate").hidden = authed;
  document.getElementById("studioApp").hidden = !authed;
}

function renderSidebar() {
  const products = appState.store?.products || [];
  document.getElementById("prodCount").textContent = String(products.length);

  const listEl = document.getElementById("sidebarProducts");
  listEl.innerHTML = products
    .map((p) => {
      const minCents = (p.variants || []).reduce((m, v) => (m === null || v.priceCents < m ? v.priceCents : m), null);
      const tag =
        p.active === false
          ? '<span class="mini-tag hidden">Oculto</span>'
          : p.status === "coming_soon"
            ? '<span class="mini-tag soon">Próximamente</span>'
            : '<span class="mini-tag">A la venta</span>';

      return `
        <button type="button" class="side-prod" data-prod-name="${esc(p.nameEs || p.namePt)}">
          <img src="${esc(p.image || "/images/crema-facial-hero.jpg")}" alt="" />
          <div>
            <strong>${esc(p.nameEs || p.namePt)}</strong>
            <div class="side-prod-meta">
              ${tag}
              ${minCents !== null ? `<span>${formatEur(minCents)}</span>` : ""}
            </div>
          </div>
        </button>`;
    })
    .join("");

  listEl.querySelectorAll(".side-prod").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = document.getElementById("chatInput");
      input.value = `Quiero editar "${btn.dataset.prodName}": `;
      input.focus();
      autoResizeInput();
      closeSidebar();
    });
  });

  // Undo & history
  const undoBtn = document.getElementById("undoBtn");
  const histEl = document.getElementById("historyList");
  const snaps = appState.snapshots || [];
  undoBtn.disabled = snaps.length === 0;

  histEl.innerHTML = snaps.slice(0, 4).map((s) => {
    const dt = new Date(s.createdAt);
    const hhmm = Number.isNaN(dt.getTime())
      ? ""
      : dt.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
    return `<div class="history-item"><strong>${esc(s.summary)}</strong><span>${hhmm}</span></div>`;
  }).join("");

  // Requests for Marcelo
  const reqSec = document.getElementById("requestsSection");
  const reqList = document.getElementById("requestsList");
  const reqs = appState.requests || [];
  reqSec.hidden = reqs.length === 0;
  document.getElementById("reqCount").textContent = String(reqs.length);
  reqList.innerHTML = reqs.slice(0, 4).map((r) => {
    return `<div class="req-item"><strong>${esc(r.title)}</strong><span>${esc(r.details).slice(0, 90)}</span></div>`;
  }).join("");
}

function renderMessages() {
  const wrap = document.getElementById("chatMessages");
  if (!appState.history.length) {
    wrap.innerHTML = `
      <div class="welcome-box">
        <h3 class="serif">¿Qué te gustaría cambiar hoy en Ecos?</h3>
        <p>
          Puedes pedirme que <strong>agregue productos nuevos</strong>, suba sus fotos, cambie precios, descripciones, textos de la portada o preguntas frecuentes.
          Los precios se actualizan solos en <strong>Stripe</strong>. Y si me pides algo que no se puede cambiar desde aquí, te lo diré con claridad y se lo dejaré anotado a Marcelo.
        </p>
        <div class="starter-chips">
          <button type="button" class="starter-chip" data-starter="Quiero agregar un producto nuevo a la tienda">Agregar un producto nuevo</button>
          <button type="button" class="starter-chip" data-starter="Activa la Manteiga Corporal 180 ml para venderla ya a 22,90 €">Activar Manteiga Corporal</button>
          <button type="button" class="starter-chip" data-starter="Muéstrame los precios actuales y el costo de envío">Ver precios y envío</button>
          <button type="button" class="starter-chip" data-starter="¿Qué pedidos hemos recibido últimamente?">Ver pedidos recientes</button>
        </div>
      </div>`;

    wrap.querySelectorAll(".starter-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        sendMessage(chip.dataset.starter);
      });
    });
    return;
  }

  wrap.innerHTML = appState.history
    .map((m) => {
      const imgs =
        Array.isArray(m.images) && m.images.length
          ? `<div class="msg-images">${m.images.map((src) => `<img src="${esc(src)}" alt="Foto adjunta" />`).join("")}</div>`
          : "";
      const actions =
        Array.isArray(m.actions) && m.actions.length
          ? `<div class="action-pills">${m.actions
              .map(
                (a) =>
                  `<span class="action-pill${a.tool === "log_request_for_marcelo" ? " note" : ""}">${
                    a.tool === "log_request_for_marcelo" ? "📝" : "✓"
                  } ${esc(a.summary)}</span>`
              )
              .join("")}</div>`
          : "";
      return `
        <div class="msg-row ${m.role === "user" ? "user" : "assistant"}">
          ${imgs}
          <div class="msg-bubble">${m.role === "user" ? `<p>${esc(m.text).replace(/\n/g, "<br/>")}</p>` : formatSimpleMarkdown(m.text)}</div>
          ${actions}
        </div>`;
    })
    .join("");

  wrap.scrollTop = wrap.scrollHeight;
}

function appendTypingIndicator() {
  const wrap = document.getElementById("chatMessages");
  const el = document.createElement("div");
  el.className = "msg-row assistant";
  el.id = "typingIndicator";
  el.innerHTML = `<div class="msg-bubble"><div class="typing-dots"><span></span><span></span><span></span></div></div>`;
  wrap.appendChild(el);
  wrap.scrollTop = wrap.scrollHeight;
}

function renderAttachmentsPreview() {
  const bar = document.getElementById("attachPreview");
  if (!appState.pendingAttachments.length) {
    bar.hidden = true;
    bar.innerHTML = "";
    return;
  }
  bar.hidden = false;
  bar.innerHTML = appState.pendingAttachments
    .map(
      (att, idx) => `
      <div class="preview-chip">
        <img src="${att.previewUrl}" alt="${esc(att.name)}" />
        <button type="button" data-rm-att="${idx}" aria-label="Quitar foto">✕</button>
      </div>`
    )
    .join("");
  bar.querySelectorAll("[data-rm-att]").forEach((b) => {
    b.addEventListener("click", () => {
      appState.pendingAttachments.splice(Number(b.dataset.rmAtt), 1);
      renderAttachmentsPreview();
    });
  });
}

function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Imagen no válida."));
      img.onload = () => {
        const maxSide = 1500;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          const scale = Math.min(maxSide / width, maxSide / height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        const mimeType = file.type === "image/png" ? "image/png" : "image/jpeg";
        const dataUrl = canvas.toDataURL(mimeType, 0.86);
        resolve({
          name: file.name,
          mimeType,
          dataBase64: dataUrl,
          previewUrl: dataUrl,
        });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function sendMessage(overrideText) {
  if (appState.sending) return;
  const input = document.getElementById("chatInput");
  const text = (overrideText !== undefined ? overrideText : input.value).trim();
  const attachments = [...appState.pendingAttachments];

  if (!text && attachments.length === 0) return;

  appState.sending = true;
  document.getElementById("sendBtn").disabled = true;

  // Optimistic user bubble
  appState.history.push({
    role: "user",
    text: text || "Foto adjunta",
    images: attachments.map((a) => a.previewUrl),
  });
  input.value = "";
  autoResizeInput();
  appState.pendingAttachments = [];
  renderAttachmentsPreview();
  renderMessages();
  appendTypingIndicator();

  try {
    const res = await fetch("/api/adriana/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: text,
        attachments: attachments.map((a) => ({
          name: a.name,
          mimeType: a.mimeType,
          dataBase64: a.dataBase64,
        })),
      }),
    });
    const data = await res.json();
    if (res.status === 401) {
      setView(false);
      return;
    }
    if (!res.ok || !data.ok) {
      throw new Error(data.error || "No se pudo procesar tu mensaje.");
    }

    // Replace optimistic user photo URLs with saved server URLs if returned
    if (Array.isArray(data.uploadedPhotos) && data.uploadedPhotos.length) {
      const lastUser = appState.history[appState.history.length - 1];
      if (lastUser && lastUser.role === "user") {
        lastUser.images = data.uploadedPhotos;
      }
    }

    appState.history.push({
      role: "assistant",
      text: data.reply,
      actions: data.actionsTaken || [],
      storeChanged: Boolean(data.storeChanged),
    });

    if (data.store) appState.store = data.store;
    if (data.snapshots) appState.snapshots = data.snapshots;
    if (data.requests) appState.requests = data.requests;

    renderSidebar();
    renderMessages();
    if (data.storeChanged) {
      showToast("Cambios publicados en ecoscosmetica.com");
    }
  } catch (err) {
    appState.history.push({
      role: "assistant",
      text: `Lo siento, ocurrió un problema: ${err.message}`,
    });
    renderMessages();
  } finally {
    appState.sending = false;
    document.getElementById("sendBtn").disabled = false;
    document.getElementById("typingIndicator")?.remove();
  }
}

function autoResizeInput() {
  const input = document.getElementById("chatInput");
  if (!input) return;
  input.style.height = "auto";
  input.style.height = Math.min(140, input.scrollHeight) + "px";
}

function openSidebar() {
  document.getElementById("sidebar").classList.add("open");
  document.getElementById("sidebarBackdrop").hidden = false;
}

function closeSidebar() {
  document.getElementById("sidebar").classList.remove("open");
  document.getElementById("sidebarBackdrop").hidden = true;
}

function setupVoiceInput() {
  const micBtn = document.getElementById("micBtn");
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec || !micBtn) {
    if (micBtn) micBtn.style.display = "none";
    return;
  }

  const rec = new SpeechRec();
  rec.lang = "es-ES";
  rec.interimResults = false;
  rec.continuous = false;

  rec.onresult = (event) => {
    const transcript = Array.from(event.results)
      .map((r) => r[0]?.transcript || "")
      .join(" ")
      .trim();
    if (transcript) {
      const input = document.getElementById("chatInput");
      input.value = input.value ? `${input.value.trim()} ${transcript}` : transcript;
      autoResizeInput();
      input.focus();
    }
  };

  rec.onerror = () => {
    appState.recording = false;
    micBtn.classList.remove("recording");
  };

  rec.onend = () => {
    appState.recording = false;
    micBtn.classList.remove("recording");
  };

  micBtn.addEventListener("click", () => {
    if (appState.recording) {
      rec.stop();
      return;
    }
    try {
      appState.recording = true;
      micBtn.classList.add("recording");
      rec.start();
    } catch {
      appState.recording = false;
      micBtn.classList.remove("recording");
    }
  });
}

async function hydrateSession() {
  try {
    const res = await fetch("/api/adriana/me");
    const data = await res.json();
    if (data.authenticated) {
      appState.store = data.store;
      appState.snapshots = data.snapshots || [];
      appState.history = data.history || [];
      appState.requests = data.requests || [];
      setView(true);
      renderSidebar();
      renderMessages();
      return;
    }
  } catch {}
  setView(false);
}

document.addEventListener("DOMContentLoaded", () => {
  hydrateSession();
  setupVoiceInput();

  // Password visibility toggle
  const togglePassBtn = document.getElementById("togglePassBtn");
  const accessCodeInput = document.getElementById("accessCode");
  if (togglePassBtn && accessCodeInput) {
    togglePassBtn.addEventListener("click", () => {
      const show = accessCodeInput.type === "password";
      accessCodeInput.type = show ? "text" : "password";
      togglePassBtn.textContent = show ? "🙈" : "👁";
    });
  }

  // Login submit
  document.getElementById("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = document.getElementById("accessCode").value.trim();
    const errEl = document.getElementById("loginError");
    const btn = document.getElementById("loginBtn");
    errEl.textContent = "";
    btn.disabled = true;

    try {
      const res = await fetch("/api/adriana/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Clave incorrecta.");
      }
      document.getElementById("accessCode").value = "";
      appState.store = data.store;
      appState.snapshots = data.snapshots || [];
      appState.history = data.history || [];
      appState.requests = data.requests || [];
      setView(true);
      renderSidebar();
      renderMessages();
    } catch (err) {
      errEl.textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });

  // Chat submit
  const chatInput = document.getElementById("chatInput");
  chatInput.addEventListener("input", autoResizeInput);
  chatInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  document.getElementById("chatForm").addEventListener("submit", (e) => {
    e.preventDefault();
    sendMessage();
  });

  // Photo attachment
  const photoInput = document.getElementById("photoInput");
  document.getElementById("attachBtn").addEventListener("click", () => photoInput.click());
  photoInput.addEventListener("change", async () => {
    const files = Array.from(photoInput.files || []).slice(0, 4 - appState.pendingAttachments.length);
    for (const file of files) {
      try {
        const compressed = await compressImageFile(file);
        appState.pendingAttachments.push(compressed);
      } catch (err) {
        showToast(err.message);
      }
    }
    photoInput.value = "";
    renderAttachmentsPreview();
  });

  // Undo
  document.getElementById("undoBtn").addEventListener("click", async () => {
    const btn = document.getElementById("undoBtn");
    btn.disabled = true;
    try {
      const res = await fetch("/api/adriana/undo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "No se pudo deshacer.");
      appState.store = data.store;
      appState.snapshots = data.snapshots || [];
      renderSidebar();
      showToast(`Deshecho: ${data.restoredSummary}`);
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = (appState.snapshots || []).length === 0;
    }
  });

  // Clear chat
  document.getElementById("clearChatBtn").addEventListener("click", async () => {
    await fetch("/api/adriana/clear-chat", { method: "POST" });
    appState.history = [];
    renderMessages();
    closeSidebar();
    showToast("Conversación reiniciada");
  });

  // Logout
  document.getElementById("logoutBtn").addEventListener("click", async () => {
    await fetch("/api/adriana/logout", { method: "POST" });
    appState.history = [];
    setView(false);
    closeSidebar();
  });

  // Mobile sidebar
  document.getElementById("openSidebarBtn").addEventListener("click", openSidebar);
  document.getElementById("closeSidebarBtn").addEventListener("click", closeSidebar);
  document.getElementById("sidebarBackdrop").addEventListener("click", closeSidebar);
});
