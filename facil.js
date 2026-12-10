// Apto fácil: una pregunta por pantalla, letra grande y sin cuenta.
// Busca en las mismas licitaciones que la página principal (datos.js + detalles.json) con las reglas de buscar.js.
(function () {
  "use strict";
  var WHATSAPP = "https://wa.me/56982944893?text=";
  var FICHA = "https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?idlicitacion=";
  var EJEMPLOS = ["Aseo y limpieza", "Fletes y transporte", "Computadores", "Alimentos y colaciones", "Ropa de trabajo", "Muebles"];
  var VISIBLES = 8;

  var pantalla = document.getElementById("pantalla");
  var datos = [], DET = {}, RES = {}, mostrar = VISIBLES;
  var vista = "", pasos = 0; // última compra abierta y cuántas pantallas se avanzó dentro de la página

  var norm = Buscar.norm || function (s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9ñ ]+/g, " ").replace(/\s+/g, " ").trim();
  };
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; });
  };
  var json = function (url) {
    return fetch(url, { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  };

  // Los nombres vienen muchas veces EN MAYÚSCULAS, que se leen mucho peor.
  function legible(s) {
    var t = String(s || "").replace(/\s+/g, " ").trim();
    var letras = t.replace(/[^a-záéíóúñA-ZÁÉÍÓÚÑ]/g, "");
    var mayus = letras.replace(/[^A-ZÁÉÍÓÚÑ]/g, "").length;
    if (letras && mayus / letras.length > 0.6) t = t.toLowerCase();
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  function dias(cierre) {
    var d = new Date(cierre), h = new Date();
    return Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(h.getFullYear(), h.getMonth(), h.getDate())) / 864e5);
  }
  function plazo(cierre) {
    var n = dias(cierre);
    return n <= 0 ? "Cierra hoy" : n === 1 ? "Cierra mañana" : "Quedan " + n + " días";
  }
  function fechaLarga(f) {
    var d = new Date(f);
    return d.toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" }) + ", a las " +
      d.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false });
  }
  function monto(codigo) {
    var n = (RES[codigo] && RES[codigo].monto) || (DET[codigo] && DET[codigo].m) || 0;
    return n > 0 ? "$" + Math.round(n).toLocaleString("es-CL") : "";
  }

  function buscar(texto) {
    var terminos = Buscar.separar(texto).filter(Boolean).map(Buscar.armar);
    // también cada parte de "aseo y limpieza" por separado, para no exigir la frase completa
    Buscar.separar(String(texto).replace(/\s+y\s+/gi, ",")).filter(Boolean).forEach(function (t) { terminos.push(Buscar.armar(t)); });
    // categorías de producto de Mercado Público que corresponden a lo escrito: sirven para ordenar, no para agregar
    var cats = new Set(Buscar.clasesDePerfil(terminos).map(function (c) { return c.c; }));
    var ahora = Date.now(), salida = [];
    datos.forEach(function (d) {
      if (new Date(d.cierre) <= ahora) return;
      var hits = terminos.filter(function (t) { return Buscar.calza(t, d.texto, d.palabras); });
      if (!hits.length) return;
      var enNombre = hits.some(function (t) { return Buscar.calza(t, d.tn, d.pn); });
      var x = DET[d.codigo], enRubro = !!(x && x.c && x.c.some(function (c) { return cats.has(c); }));
      salida.push({ d: d, orden: (enRubro ? 0 : 2) + (enNombre ? 0 : 1) });
    });
    // primero lo de su rubro y lo que dice en el título; dentro de eso, lo que da al menos 2 días para prepararse
    salida.sort(function (a, b) {
      return a.orden - b.orden || (dias(a.d.cierre) < 2) - (dias(b.d.cierre) < 2) || new Date(a.d.cierre) - new Date(b.d.cierre);
    });
    return salida.map(function (x) { return x.d; });
  }

  function pintar(html, titulo) {
    pantalla.innerHTML = html;
    document.title = titulo + " · Apto fácil";
    var h = pantalla.querySelector("h1");
    h.tabIndex = -1;
    h.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  function inicio(error) {
    pintar(
      "<h1>¿Qué vende usted?</h1>" +
      "<p>Le mostramos qué está comprando el Estado. Es gratis y no necesita registrarse.</p>" +
      '<form id="f" novalidate><label for="q">Escriba lo que vende</label>' +
      '<input id="q" name="q" type="text" enterkeyhint="search" autocomplete="off"' + (error ? ' aria-invalid="true" aria-describedby="e"' : "") + ">" +
      (error ? '<p class="error" id="e">Escriba una palabra, por ejemplo: pan, muebles o fletes.</p>' : "") +
      '<button class="principal" type="submit">Buscar compras</button></form>' +
      '<h2>O toque un ejemplo</h2><div class="ejemplos">' +
      EJEMPLOS.map(function (e) { return '<button type="button" data-q="' + esc(e) + '">' + esc(e) + "</button>"; }).join("") + "</div>",
      "¿Qué vende?");
    if (error) document.getElementById("q").focus();
    document.getElementById("f").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var q = document.getElementById("q").value.trim();
      if (!norm(q)) return inicio(true);
      ir("q=" + encodeURIComponent(q));
    });
  }

  function ayuda(mensaje) {
    return '<a class="boton" href="' + WHATSAPP + encodeURIComponent(mensaje) + '" target="_blank" rel="noopener">Pedir ayuda por WhatsApp</a>';
  }

  function lista(q) {
    var res = buscar(q);
    var cambiar = '<button type="button" data-ir="">Buscar otra cosa</button>';
    if (!res.length) {
      return pintar("<h1>No encontramos compras de «" + esc(q) + "»</h1>" +
        "<p>Pruebe con una palabra más corta o con otro nombre de lo que vende.</p>" + cambiar +
        ayuda("Hola, vendo " + q + " y no encontré compras en Apto. ¿Me ayudan?"), "Sin resultados");
    }
    var uno = res.length === 1;
    pintar(
      "<h1>" + res.length + (uno ? " compra" : " compras") + " para «" + esc(q) + "»</h1>" +
      "<p>Toque una para ver de qué se trata.</p>" +
      '<ul class="compras">' + res.slice(0, mostrar).map(function (d) {
        var m = monto(d.codigo), reg = DET[d.codigo] && DET[d.codigo].r;
        return '<li><button type="button" class="compra" data-c="' + esc(d.codigo) + '">' +
          "<strong>" + esc(legible(d.nombre)) + "</strong>" +
          '<span><span class="plazo' + (dias(d.cierre) <= 3 ? " pronto" : "") + '">' + plazo(d.cierre) + "</span></span>" +
          (m ? "<span>Monto aproximado: <b>" + m + "</b></span>" : "") +
          (reg ? '<span class="suave">Región: ' + esc(reg) + "</span>" : "") +
          '<span class="ver">Ver esta compra</span></button></li>';
      }).join("") + "</ul>" +
      (res.length > mostrar ? '<button type="button" id="mas">Ver más compras</button>' : "") + cambiar +
      ayuda("Hola, vendo " + q + " y quiero ayuda para venderle al Estado."),
      "Compras para " + q);
    if (vista) { // al volver del detalle, queda en la misma compra
      var previa = pantalla.querySelector('[data-c="' + CSS.escape(vista) + '"]');
      if (previa) { previa.focus({ preventScroll: true }); previa.scrollIntoView({ block: "center" }); }
      vista = "";
    }
    var mas = document.getElementById("mas");
    if (mas) mas.addEventListener("click", function () {
      var desde = mostrar;
      mostrar += VISIBLES;
      lista(q);
      var nuevo = pantalla.querySelectorAll(".compra")[desde];
      if (nuevo) nuevo.focus();
    });
  }

  function detalle(codigo, q) {
    var d = datos.filter(function (x) { return x.codigo === codigo; })[0];
    if (!d) {
      return pintar('<h1>Esa compra ya no está disponible</h1><button type="button" class="principal" data-ir="">Buscar de nuevo</button>', "No disponible");
    }
    var det = DET[codigo] || {}, res = RES[codigo] || {};
    var piden = (res.piden || []).slice(0, 8);
    var cerrada = new Date(d.cierre) <= Date.now();
    pintar(
      '<button type="button" data-volver="' + esc(q ? "q=" + encodeURIComponent(q) : "") + '">← Volver</button>' +
      "<h1>" + esc(legible(d.nombre)) + "</h1>" +
      (res.resumen ? "<p>" + esc(res.resumen) + "</p>" : "") +
      "<dl>" +
      "<dt>¿Hasta cuándo se puede ofrecer?</dt><dd>" + (cerrada ? "Ya cerró" : esc(fechaLarga(d.cierre)) + ". " + plazo(d.cierre) + ".") + "</dd>" +
      "<dt>¿Cuánta plata es?</dt><dd>" + (monto(codigo) ? monto(codigo) + " aproximadamente" : "No lo informan") + "</dd>" +
      (det.o ? "<dt>¿Quién compra?</dt><dd>" + esc(legible(det.o)) + "</dd>" : "") +
      (det.r ? "<dt>¿En qué región?</dt><dd>" + esc(det.r) + "</dd>" : "") +
      "</dl>" +
      (piden.length ? "<h2>Qué piden</h2><ul>" + piden.map(function (p) { return "<li>" + esc(p) + "</li>"; }).join("") + "</ul>" : "") +
      '<div class="nota">Para ofrecer hay que estar inscrito en Mercado Público, la página de compras del Estado. Si quiere, le ayudamos.</div>' +
      ayuda("Hola, quiero ayuda para ofrecer en la compra " + codigo + " (" + legible(d.nombre).slice(0, 80) + ").") +
      '<a class="boton" href="' + FICHA + encodeURIComponent(codigo) + '" target="_blank" rel="noopener">Ver el aviso oficial</a>',
      legible(d.nombre).slice(0, 60));
  }

  // La dirección guarda en qué pantalla está, así el botón «atrás» del teléfono funciona.
  function ruta() {
    var p = new URLSearchParams(location.hash.slice(1));
    if (p.get("c")) detalle(p.get("c"), p.get("q") || "");
    else if (p.get("q")) lista(p.get("q"));
    else inicio(false);
  }
  function ir(hash) {
    mostrar = VISIBLES;
    vista = "";
    pasos++;
    if (location.hash.slice(1) === hash) ruta(); else location.hash = hash;
  }

  pantalla.addEventListener("click", function (ev) {
    var b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.q) ir("q=" + encodeURIComponent(b.dataset.q));
    else if (b.dataset.volver !== undefined) {
      // «Volver» hace lo mismo que el botón atrás; si se llegó directo a la compra, va a la lista
      if (pasos > 0) { pasos--; history.back(); } else location.hash = b.dataset.volver;
    }
    else if (b.dataset.ir !== undefined) ir(b.dataset.ir);
    else if (b.dataset.c) {
      var q = new URLSearchParams(location.hash.slice(1)).get("q") || "";
      vista = b.dataset.c;
      pasos++;
      location.hash = "c=" + encodeURIComponent(b.dataset.c) + "&q=" + encodeURIComponent(q);
    }
  });

  Promise.all([json("detalles.json"), json("resumenes.json"), json("sinonimos.json"), json("diccionario.json")]).then(function (r) {
    DET = (r[0] && r[0].items) || {};
    RES = (r[1] && r[1].items) || {};
    if (r[2] && r[2].grupos) Buscar.sumarSinonimos(r[2].grupos);
    if (r[3] && r[3].clases) Buscar.cargarDiccionario(r[3].clases);
    var listado = (window.SNAPSHOT && window.SNAPSHOT.listado) || [];
    datos = listado.map(function (f) {
      var x = DET[f[0]], s = RES[f[0]], tn = Buscar.expandir(norm(f[1]));
      var t = Buscar.expandir(norm((f[1] || "") + " " + (x ? x.t : "") + " " + (s ? (s.resumen || "") + " " + (s.piden || []).join(" ") : "")));
      return { codigo: f[0], nombre: f[1] || "", cierre: f[2], texto: t, palabras: t.split(" "), tn: tn, pn: tn.split(" ") };
    });
    Buscar.vocabulario(datos.map(function (d) { return d.palabras; })); // para corregir errores al escribir
    window.addEventListener("hashchange", ruta);
    if (!datos.length) {
      return pintar("<h1>No pudimos cargar las compras</h1><p>Revise su internet y vuelva a abrir la página.</p>" +
        ayuda("Hola, la página de Apto no me carga las compras."), "Error");
    }
    ruta();
  });
})();
