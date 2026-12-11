/* Asistente de Apto: mascota flotante (la «o» radar), burbuja de saludo y chat lateral.
   Las preguntas frecuentes se responden aquí mismo, siempre. El texto libre va a la IA local de Apto (motor /chat). */
(function () {
  "use strict";
  var WA = "https://wa.me/56982944893?text=" + encodeURIComponent("Hola, tengo una pregunta sobre Apto.");
  var SIN_IA = "Ahora no puedo contestar preguntas escritas. Usa las preguntas de abajo o habla con una persona.";

  var FRECUENTES = [
    ["¿Qué hace Apto?", "Te ayuda a venderle al Estado. Con el Radar ves las compras que sirven para tu negocio. Con Apto subes la cotización o ficha de tu producto y te decimos dónde postular y si cumples lo que piden. Tú ofertas en Mercado Público: Apto no envía nada por ti."],
    ["¿Cuánto cuesta?", "Plan Gratis: $0, sin tarjeta y sin vencimiento, con 5 revisiones de «¿Cumplo?».\nPlan Radar: 0,25 UF al mes + IVA (o 2,5 UF al año).\nPlan Apto: 0,5 UF al mes + IVA (o 5 UF al año), con revisiones sin límite."],
    ["¿Cómo se paga?", "Por transferencia. Entras al plan, tocas «Pagar por transferencia», transfieres el monto exacto a los datos que aparecen ahí y subes el comprobante. El plan se activa solo cuando llega el aviso del banco. No hay renovación automática."],
    ["¿Cómo empiezo a vender al Estado?", "1) Inscríbete en mercadopublico.cl. 2) Queda «hábil» en el Registro de Proveedores (obligatorio para licitaciones). 3) Declara tus rubros. 4) Busca compras que calcen contigo y revisa sus bases antes de ofertar.", "guia.html", "Ver la guía paso a paso"],
    ["¿Compra Ágil o licitación?", "La Compra Ágil es una compra pequeña (hasta 100 UTM) con cotizaciones rápidas; en la primera convocatoria solo cotizan empresas de menor tamaño. Sobre ese monto hay licitación, con bases, plazos y a veces garantías."],
    ["¿Cuándo paga el Estado?", "Dentro de 30 días desde tu factura (Ley 21.131). Confirma los detalles en las bases de cada compra."],
    ["¿Qué pasa con mis datos?", "Tus documentos se leen con una IA en el equipo de Apto y se borran al terminar. No vendemos ni compartimos tus datos y puedes borrarlos cuando quieras.", "privacidad.html", "Leer privacidad"]
  ];

  var hora = new Date().getHours();
  var SALUDO = hora >= 5 && hora < 12 ? "¡Buenos días!" : hora >= 12 && hora < 20 ? "¡Buenas tardes!" : "¡Buenas noches!";

  var CARA = '<svg viewBox="0 0 64 64" aria-hidden="true">' +
    '<circle cx="32" cy="32" r="24" fill="#fff"/>' +
    '<path d="M27.5 6.4 A26 26 0 1 0 57.7 35.6" fill="none" stroke="#1d4e9e" stroke-width="7" stroke-linecap="round"/>' +
    '<g class="am-arco"><path d="M57.7 28.4 A26 26 0 0 0 35.6 6.3" fill="none" stroke="#1E7F52" stroke-width="7" stroke-linecap="round"/>' +
    '<path d="M48.3 29.7 A16.5 16.5 0 0 0 34.3 15.7" fill="none" stroke="#1E7F52" stroke-width="4.5" stroke-linecap="round"/></g>' +
    '<g class="am-ojos" fill="#1b2430"><ellipse cx="24.5" cy="31" rx="3.6" ry="4.6"/><ellipse cx="37.5" cy="31" rx="3.6" ry="4.6"/></g>' +
    '<g fill="#fff"><circle cx="25.8" cy="29.2" r="1.3"/><circle cx="38.8" cy="29.2" r="1.3"/></g>' +
    '<path d="M24.5 40.5 Q31 46.5 37.5 40.5" fill="none" stroke="#1b2430" stroke-width="3" stroke-linecap="round"/></svg>';

  var CSS = [
    ".am-boton,.am-burbuja,.am-chat{font-family:'Atkinson Hyperlegible Next',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1b2430;box-sizing:border-box}",
    ".am-chat *,.am-burbuja *{box-sizing:border-box}",
    // cada página tiene sus propios estilos para botones y campos: aquí se parte de cero
    ".am-chat button,.am-burbuja button{display:inline-block;width:auto;min-width:0;min-height:0;margin:0;padding:0;border:0;border-radius:0;box-shadow:none;line-height:1.4;text-align:center}",
    ".am-boton{position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:40;width:68px;height:68px;padding:5px;border:0;border-radius:50%;background:rgba(255,255,255,.85);box-shadow:0 0 0 1px rgba(29,78,158,.12),0 14px 34px rgba(27,36,48,.22);cursor:pointer;transition:transform .45s cubic-bezier(.32,.72,0,1),box-shadow .45s cubic-bezier(.32,.72,0,1),opacity .3s}",
    ".am-boton svg{display:block;width:100%;height:100%;animation:am-flota 4.2s cubic-bezier(.45,.05,.55,.95) infinite}",
    "@media(hover:hover){.am-boton:hover{transform:translateY(-3px) scale(1.05);box-shadow:0 0 0 1px rgba(29,78,158,.2),0 20px 42px rgba(27,36,48,.28)}}",
    ".am-boton:active{transform:scale(.95)}",
    ".am-boton:focus-visible,.am-chat button:focus-visible,.am-chat a:focus-visible,.am-chat input:focus-visible,.am-burbuja button:focus-visible{outline:3px solid rgba(29,78,158,.55);outline-offset:2px}",
    ".am-ojos{transform-origin:32px 31px;animation:am-parpadeo 5s infinite}",
    ".am-arco{transform-origin:32px 32px}.am-pensando .am-arco{animation:am-gira 1.4s linear infinite}",
    "@keyframes am-flota{50%{transform:translateY(-2.5px)}}",
    "@keyframes am-parpadeo{0%,93%,100%{transform:scaleY(1)}95.5%{transform:scaleY(.1)}}",
    "@keyframes am-gira{to{transform:rotate(360deg)}}",
    ".am-burbuja{position:fixed;right:16px;bottom:calc(96px + env(safe-area-inset-bottom));z-index:40;width:min(264px,calc(100vw - 32px));display:flex;gap:4px;background:#fff;border-radius:20px 20px 6px 20px;box-shadow:0 0 0 1px rgba(29,78,158,.1),0 16px 40px rgba(27,36,48,.18);animation:am-entra .55s cubic-bezier(.32,.72,0,1) both}",
    ".am-burbuja button{border:0;background:none;color:inherit;font:inherit;cursor:pointer}",
    ".am-burbuja .am-abrir{flex:1;text-align:left;padding:13px 4px 13px 16px;font-size:15px!important;line-height:1.4}.am-abrir b{display:block;font-size:16px}",
    ".am-burbuja .am-no{align-self:flex-start;width:40px;height:40px;font-size:22px!important;color:#5a6577!important}",
    "@keyframes am-entra{from{opacity:0;transform:translateY(10px) scale(.96)}}",
    ".am-chat{position:fixed;top:12px;right:12px;bottom:12px;z-index:45;width:min(400px,calc(100vw - 24px));display:flex;flex-direction:column;background:#f6f8fb;border-radius:26px;box-shadow:0 0 0 1px rgba(29,78,158,.14),0 30px 80px rgba(27,36,48,.28);overflow:hidden;opacity:0;visibility:hidden;transform:translateX(28px);transition:opacity .35s cubic-bezier(.32,.72,0,1),transform .45s cubic-bezier(.32,.72,0,1),visibility 0s .45s}",
    ".am-chat.am-abierto{opacity:1;visibility:visible;transform:none;transition:opacity .35s cubic-bezier(.32,.72,0,1),transform .45s cubic-bezier(.32,.72,0,1)}",
    ".am-cab{display:flex;align-items:center;gap:10px;padding:12px 12px 12px 14px;background:#fff;border-bottom:1px solid rgba(27,36,48,.08)}",
    ".am-cab svg{width:42px;height:42px;flex:none}.am-cab div{margin-right:auto;line-height:1.3}.am-cab b{display:block;font-size:17px;color:#1d4e9e}.am-cab small{font-size:13px;color:#5a6577}",
    ".am-chat .am-cerrar{width:44px;height:44px;flex:none;border:0;border-radius:50%;background:#eef2f8;color:#1b2430;font-size:24px;line-height:1;cursor:pointer}",
    ".am-log{flex:1;overflow-y:auto;overscroll-behavior:contain;padding:14px;display:flex;flex-direction:column;gap:10px}",
    ".am-msg{max-width:88%;padding:10px 14px;border-radius:18px;font-size:15.5px;line-height:1.5;white-space:pre-line;overflow-wrap:anywhere}",
    ".am-bot{align-self:flex-start;background:#fff;border-bottom-left-radius:6px;box-shadow:0 0 0 1px rgba(27,36,48,.07)}",
    ".am-yo{align-self:flex-end;background:#1d4e9e;color:#fff;border-bottom-right-radius:6px}",
    ".am-msg a{display:block;margin-top:6px;color:#1d4e9e;font-weight:700}",
    ".am-ideas{display:flex;flex-wrap:wrap;gap:7px}",
    ".am-chat .am-ideas button{min-height:38px;padding:7px 13px;border:0;border-radius:999px;background:#e6eef9;color:#1d4e9e;font:inherit;font-size:14px;font-weight:700;text-align:left;cursor:pointer}",
    "@media(hover:hover){.am-chat .am-ideas button:hover{background:#d6e4f7}}",
    ".am-pie{padding:10px 12px calc(10px + env(safe-area-inset-bottom));background:#fff;border-top:1px solid rgba(27,36,48,.08)}",
    ".am-forma{display:flex;gap:8px;margin:0}",
    ".am-forma input{flex:1;min-width:0;min-height:46px;margin:0;padding:0 16px;border:1px solid #cdd6e3;border-radius:999px;background:#f6f8fb;color:#1b2430;font:inherit;font-size:16px}",
    ".am-chat .am-forma button{min-height:46px;margin:0;padding:0 16px;border:0;border-radius:999px;background:#1d4e9e;color:#fff;font:inherit;font-size:15px;font-weight:700;cursor:pointer}",
    ".am-chat .am-forma button:disabled{opacity:.5;cursor:default}",
    ".am-persona{display:flex;justify-content:center;align-items:center;min-height:40px;margin-top:6px;color:#17663f;font-size:14.5px;font-weight:700;text-decoration:none}",
    ".am-nota{margin:0;text-align:center;font-size:12px;color:#5a6577}",
    "@media(max-width:600px){.am-boton{width:60px;height:60px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom))}.am-burbuja{right:12px;bottom:calc(82px + env(safe-area-inset-bottom))}.am-chat{inset:0;width:auto;border-radius:0}html.am-fijo{overflow:hidden}}",
    "main#pantalla{padding-bottom:6.5rem}",
    "@media(prefers-reduced-motion:reduce){.am-boton,.am-chat,.am-chat.am-abierto{transition:none}.am-boton svg,.am-ojos,.am-pensando .am-arco,.am-burbuja{animation:none}}"
  ].join("");

  function el(etiqueta, clase, texto) {
    var e = document.createElement(etiqueta);
    if (clase) e.className = clase;
    if (texto) e.textContent = texto;
    return e;
  }

  var estilo = el("style", "", CSS);
  document.head.appendChild(estilo);

  var boton = el("button", "am-boton");
  boton.type = "button";
  boton.setAttribute("aria-label", "Abrir el asistente de Apto");
  boton.setAttribute("aria-expanded", "false");
  boton.innerHTML = CARA;

  var chat = el("aside", "am-chat");
  chat.setAttribute("role", "dialog");
  chat.setAttribute("aria-label", "Asistente de Apto");
  chat.innerHTML = '<div class="am-cab">' + CARA + '<div><b>Asistente de Apto</b><small>Apto y Mercado Público</small></div><button type="button" class="am-cerrar" aria-label="Cerrar el asistente">×</button></div>' +
    '<div class="am-log" role="log" aria-live="polite"></div>' +
    '<div class="am-pie"><form class="am-forma"><input type="text" maxlength="300" autocomplete="off" enterkeyhint="send" aria-label="Escribe tu pregunta" placeholder="Escribe tu pregunta"><button type="submit">Enviar</button></form>' +
    '<a class="am-persona" target="_blank" rel="noopener">Hablar con una persona (WhatsApp)</a>' +
    '<p class="am-nota">Las respuestas escritas son de una IA y puede equivocarse. No pongas datos personales.</p></div>';
  document.body.appendChild(chat);
  document.body.appendChild(boton);

  var log = chat.querySelector(".am-log"), forma = chat.querySelector("form"), campo = forma.querySelector("input"),
    enviar = forma.querySelector("button"), burbuja = null, anteriores = [], ocupado = false;
  chat.querySelector(".am-persona").href = WA;

  function decir(quien, texto, enlace, rotulo) {
    var m = el("div", "am-msg am-" + quien, texto);
    if (enlace) {
      var a = el("a", "", rotulo);
      a.href = enlace;
      if (/^https:/.test(enlace)) { a.target = "_blank"; a.rel = "noopener"; }
      m.appendChild(a);
    }
    log.appendChild(m);
    return m;
  }
  // deja a la vista el comienzo de lo último que se preguntó, y las preguntas frecuentes siempre al final
  function acomodar(desde) {
    log.appendChild(ideas);
    log.scrollTop = desde ? desde.offsetTop - log.offsetTop - 10 : 0;
  }

  var ideas = el("div", "am-ideas");
  FRECUENTES.forEach(function (f) {
    var b = el("button", "", f[0]);
    b.type = "button";
    b.addEventListener("click", function () {
      var mio = decir("yo", f[0]);
      decir("bot", f[1], f[2], f[3]);
      acomodar(mio);
    });
    ideas.appendChild(b);
  });
  decir("bot", SALUDO + " Soy el asistente de Apto. Elige una pregunta o escribe la tuya.");
  acomodar();

  // ---------- texto libre ----------
  async function direccion() {
    if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return "http://127.0.0.1:8787";
    var m = await (await fetch("motor.json", { cache: "no-store" })).json();
    if (!m || !/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(m.url)) throw new Error("sin motor");
    return m.url;
  }

  async function preguntar(texto) {
    var corte = new AbortController(), reloj = setTimeout(function () { corte.abort(); }, 90e3);
    try {
      var r = await fetch((await direccion()) + "/chat", {
        method: "POST", signal: corte.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pregunta: texto, anteriores: anteriores.slice(-2) })
      });
      var j = await r.json().catch(function () { return {}; });
      if (r.ok && j.respuesta) return { ok: true, texto: j.respuesta };
      // 404 es el motor anterior, que todavía no sabe conversar
      return { texto: r.status !== 404 && j.error ? j.error : SIN_IA };
    } catch (e) {
      return { texto: SIN_IA };
    } finally {
      clearTimeout(reloj);
    }
  }

  forma.addEventListener("submit", async function (ev) {
    ev.preventDefault();
    var texto = campo.value.trim();
    if (ocupado || texto.length < 2) return;
    ocupado = true; enviar.disabled = true; campo.value = "";
    chat.classList.add("am-pensando");
    var mio = decir("yo", texto), espera = decir("bot", "Pensando… puede tardar hasta un minuto.");
    acomodar(mio);
    var r = await preguntar(texto);
    espera.textContent = r.texto;
    if (r.ok) anteriores.push(texto);
    else {
      var a = el("a", "", "Hablar con una persona");
      a.href = WA; a.target = "_blank"; a.rel = "noopener";
      espera.appendChild(a);
    }
    if (log.contains(ideas)) acomodar(mio);
    ocupado = false; enviar.disabled = false;
    chat.classList.remove("am-pensando");
  });

  // ---------- abrir, cerrar y saludo ----------
  var chico = window.matchMedia("(max-width:600px)");
  function quitarBurbuja() {
    if (burbuja) { burbuja.remove(); burbuja = null; }
  }
  function abrir(si) {
    quitarBurbuja();
    chat.classList.toggle("am-abierto", si);
    document.documentElement.classList.toggle("am-fijo", si);
    boton.setAttribute("aria-expanded", String(si));
    boton.style.visibility = si ? "hidden" : "";
    if (chico.matches) chat.setAttribute("aria-modal", "true"); else chat.removeAttribute("aria-modal");
    // en el teléfono no se abre el teclado solo: primero se ven las preguntas
    if (si) (chico.matches ? chat.querySelector(".am-cerrar") : campo).focus({ preventScroll: true });
    else boton.focus({ preventScroll: true });
  }
  boton.addEventListener("click", function () { abrir(true); });
  chat.querySelector(".am-cerrar").addEventListener("click", function () { abrir(false); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && chat.classList.contains("am-abierto")) abrir(false);
  });
  var saludado = false;
  try { saludado = sessionStorage.getItem("apto_saludo") === "1"; } catch (e) {}
  if (!saludado) setTimeout(function () {
    if (chat.classList.contains("am-abierto")) return;
    try { sessionStorage.setItem("apto_saludo", "1"); } catch (e) {}
    burbuja = el("div", "am-burbuja");
    burbuja.innerHTML = '<button type="button" class="am-abrir"><b></b>¿Necesitas ayuda? Presióname.</button><button type="button" class="am-no" aria-label="Cerrar el saludo">×</button>';
    burbuja.querySelector("b").textContent = SALUDO;
    burbuja.querySelector(".am-abrir").addEventListener("click", function () { abrir(true); });
    burbuja.querySelector(".am-no").addEventListener("click", quitarBurbuja);
    document.body.appendChild(burbuja);
    setTimeout(quitarBurbuja, 14000);
  }, 1200);
})();
