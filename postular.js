// Postulación guiada: bases + cotización → preguntas (una por pantalla) → cotización nueva en PDF.
// Nada se inventa: el PDF lleva solo lo leído en la cotización y lo que la persona escribe. Ella la envía.
(function (raiz) {
  "use strict";

  // ---------- Reglas (sin pantalla: se prueban con node) ----------
  var sinTildes = function (s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); };
  var entero = function (v) { return parseInt(String(v || "").replace(/[^0-9]/g, ""), 10) || 0; };

  // Límite que piden en el requisito: garantía mínima en meses o plazo máximo en días. 0 si no se entiende.
  function limite(texto, tipo) {
    var t = sinTildes(texto);
    if (tipo === "garantia") {
      var g = t.match(/(\d+)\s*(?:\([a-z ]+\)\s*)?\)?\s*(ano|mes)/);
      return g ? +g[1] * (g[2] === "ano" ? 12 : 1) : 0;
    }
    var p = t.match(/(\d+)\s*(?:\([a-z ]+\)\s*)?\)?\s*(dia|semana)/);
    return p ? +p[1] * (p[2] === "semana" ? 7 : 1) : 0;
  }

  // Avisos cuando lo que ofrece no alcanza lo que piden.
  function problemas(d) {
    var out = [], garantia = 0, plazo = 0;
    d.requisitos.forEach(function (r) {
      var n = limite(r.texto, r.tipo);
      if (r.tipo === "garantia") garantia = Math.max(garantia, n);
      if (r.tipo === "plazo" && n) plazo = plazo ? Math.min(plazo, n) : n;
      if (r.no) out.push("No cumples: " + r.texto);
    });
    if (garantia && entero(d.datos.garantia) && entero(d.datos.garantia) < garantia)
      out.push("Piden garantía de " + garantia + " meses o más y ofreces " + entero(d.datos.garantia) + ".");
    if (plazo && entero(d.datos.plazo) > plazo) out.push("Piden entregar en " + plazo + " días o menos y ofreces " + entero(d.datos.plazo) + ".");
    if (d.vigencia_min && entero(d.datos.vigencia) && entero(d.datos.vigencia) < d.vigencia_min)
      out.push("Piden que la cotización valga " + d.vigencia_min + " días y la tuya vale " + entero(d.datos.vigencia) + ".");
    d.documentos.forEach(function (x) { if (x.tengo === false) out.push("Te falta el documento: " + x.texto); });
    return out;
  }

  // Preguntas que faltan, en orden. Cada una: {k, titulo, ayuda, tipo}.
  function preguntas(d) {
    var q = [], D = d.datos;
    var pide = function (k, titulo, ayuda, tipo) { q.push({ k: k, titulo: titulo, ayuda: ayuda || "", tipo: tipo || "texto" }); };
    if (!D.empresa) pide("empresa", "¿Cómo se llama tu empresa?");
    if (!D.rut) pide("rut", "¿Cuál es el RUT de tu empresa?", "Con guion, por ejemplo 76.123.456-7.");
    if (!D.correo && !D.telefono) pide("correo", "¿A qué correo te pueden escribir?", "", "correo");
    if (!D.items.length) D.items.push({ nombre: "", detalle: "", cantidad: 0, precio: 0 });
    D.items.forEach(function (p, i) {
      var cual = p.nombre ? "«" + p.nombre + "»" : "lo que vendes";
      if (!p.nombre) pide("items." + i + ".nombre", "¿Qué producto o servicio vas a ofrecer?");
      if (!p.cantidad) pide("items." + i + ".cantidad", "¿Cuántas unidades de " + cual + "?", "Mira en las bases cuántas piden.", "numero");
      if (!p.precio) pide("items." + i + ".precio", "¿Cuánto cobras por cada " + cual + "?", "Precio de una unidad, en pesos y sin IVA.", "numero");
    });
    pide("iva", "¿Tu factura lleva IVA?", "", "sino");
    if (!D.marca) pide("marca", "¿Qué marca ofreces?", "Si no tiene marca, escribe: sin marca.");
    d.requisitos.forEach(function (r, i) {
      if (r.tipo === "plazo" || r.tipo === "garantia") {
        var n = limite(r.texto, r.tipo), v = entero(D[r.tipo]);
        var corto = v && n && (r.tipo === "garantia" ? v < n : v > n);
        if (!v || corto) {
          if (!q.some(function (x) { return x.k === r.tipo; }))
            pide(r.tipo, r.tipo === "plazo" ? "¿En cuántos días entregas?" : "¿Cuántos meses de garantía das?",
              "Las bases dicen: " + r.texto + (corto ? " Tu cotización dice " + v + "." : ""), "numero");
        }
      } else if (r.estado !== "cumple") {
        if (r.tipo === "despacho" || r.tipo === "armado") pide("req." + i, "¿Puedes cumplir esto?", r.texto, "sino");
        else pide("req." + i, "¿Qué ofreces tú en esto?", "Las bases piden: " + r.texto, "requisito");
      }
    });
    ["plazo", "garantia"].forEach(function (k) {
      if (!entero(D[k]) && !q.some(function (x) { return x.k === k; }))
        pide(k, k === "plazo" ? "¿En cuántos días entregas?" : "¿Cuántos meses de garantía das?", "", "numero");
    });
    if (!D.vigencia) pide("vigencia", "¿Por cuántos días vale tu precio?", d.vigencia_min ? "Piden " + d.vigencia_min + " días como mínimo." : "", "numero");
    d.documentos.forEach(function (x, i) { pide("doc." + i, "¿Tienes este documento?", x.texto, "documento"); });
    return q;
  }

  function responder(d, k, v) {
    var p = k.split(".");
    if (p[0] === "items") d.datos.items[+p[1]][p[2]] = p[2] === "cantidad" || p[2] === "precio" ? entero(v) : v;
    else if (p[0] === "req") { var r = d.requisitos[+p[1]]; r.no = v === false; r.respuesta = v === false ? "" : v === true ? "Sí, incluido sin costo adicional." : v; }
    else if (p[0] === "doc") d.documentos[+p[1]].tengo = v;
    else d.datos[k] = v;
  }

  function totales(D) {
    var neto = D.items.reduce(function (s, p) { return s + p.cantidad * p.precio; }, 0);
    var iva = D.iva === false ? 0 : Math.round(neto * 0.19);
    return { neto: neto, iva: iva, total: neto + iva };
  }
  var plata = function (n) { return "$" + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "."); };

  // Líneas de la cotización: [texto, tamaño, negrita, espacio antes].
  function lineas(d, fecha) {
    var D = d.datos, L = [], l = function (t, tam, neg, antes) { L.push([t, tam || 10, !!neg, antes || 0]); };
    var t = totales(D);
    l("COTIZACIÓN", 18, true);
    l("Fecha: " + fecha);
    if (d.compra) l("Compra: " + d.compra);
    l(D.empresa, 12, true, 10);
    l("RUT: " + D.rut);
    if (D.contacto) l("Contacto: " + D.contacto);
    if (D.correo) l("Correo: " + D.correo);
    if (D.telefono) l("Teléfono: " + D.telefono);
    l("Lo que ofrecemos", 12, true, 12);
    D.items.forEach(function (p, i) {
      l((i + 1) + ". " + p.nombre, 10, true, 6);
      if (p.detalle) l(p.detalle);
      l("Cantidad: " + p.cantidad + "   Precio unitario neto: " + plata(p.precio) + "   Subtotal: " + plata(p.cantidad * p.precio));
    });
    l("Neto: " + plata(t.neto), 11, false, 10);
    l(D.iva === false ? "IVA: exento / no afecto" : "IVA 19 %: " + plata(t.iva), 11);
    l("TOTAL: " + plata(t.total), 13, true);
    l("Condiciones", 12, true, 12);
    if (D.marca) l("Marca: " + D.marca);
    if (entero(D.plazo)) l("Plazo de entrega: " + entero(D.plazo) + " días desde la orden de compra.");
    if (entero(D.garantia)) l("Garantía: " + entero(D.garantia) + " meses desde la recepción conforme.");
    if (entero(D.vigencia)) l("Vigencia de esta cotización: " + entero(D.vigencia) + " días.");
    var resp = d.requisitos.filter(function (r) { return r.respuesta; });
    if (resp.length) {
      l("Respuesta a lo que piden las bases", 12, true, 12);
      resp.forEach(function (r) { l("- " + r.texto, 10, true, 4); l(r.respuesta); });
    }
    var docs = d.documentos.filter(function (x) { return x.tengo; });
    if (docs.length) { l("Documentos que se adjuntan", 12, true, 12); docs.forEach(function (x) { l("- " + x.texto); }); }
    return L;
  }

  // ---------- PDF mínimo (texto, A4, letra Helvetica): sin librerías y sin enviar nada fuera del teléfono ----------
  var limpio = function (s) {
    return String(s || "").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, "-").replace(/•/g, "-").replace(/…/g, "...")
      .replace(/≥/g, ">=").replace(/≤/g, "<=").replace(/\s+/g, " ").replace(/[^\x20-\x7e¡-ÿ]/g, "");
  };
  var ancho = function (c, tam) { return tam * (/[iljI.,:;'|! ]/.test(c) ? 0.29 : /[mwMW@%]/.test(c) ? 0.9 : /[A-ZÁÉÍÓÚÑ]/.test(c) ? 0.7 : /[ftr()-]/.test(c) ? 0.38 : 0.57); };
  function cortar(texto, tam, max) {
    var out = [], actual = "", largo = 0;
    limpio(texto).split(" ").forEach(function (w) {
      var a = 0;
      for (var i = 0; i < w.length; i++) a += ancho(w[i], tam);
      if (actual && largo + ancho(" ", tam) + a > max) { out.push(actual); actual = ""; largo = 0; }
      while (a > max) { // una «palabra» más larga que la hoja se parte
        var n = Math.floor(max / tam);
        out.push(w.slice(0, n)); w = w.slice(n); a = 0;
        for (var j = 0; j < w.length; j++) a += ancho(w[j], tam);
      }
      actual += (actual ? " " : "") + w; largo += (largo ? ancho(" ", tam) : 0) + a;
    });
    out.push(actual);
    return out;
  }
  function pdf(L) { // devuelve el PDF como texto de bytes latin-1
    var paginas = [[]], y = 790;
    L.forEach(function (x) {
      y -= x[3];
      cortar(x[0], x[1], 495).forEach(function (t) {
        if (y < 50) { paginas.push([]); y = 790; }
        paginas[paginas.length - 1].push("BT /F" + (x[2] ? 2 : 1) + " " + x[1] + " Tf 50 " + y.toFixed(1) + " Td (" + t.replace(/[\\()]/g, "\\$&") + ") Tj ET");
        y -= x[1] * 1.45;
      });
    });
    var obj = ["<< /Type /Catalog /Pages 2 0 R >>", "",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"];
    var hijos = [];
    paginas.forEach(function (p) {
      var c = p.join("\n"), n = obj.length + 1;
      hijos.push(n + " 0 R");
      obj.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents " + (n + 1) + " 0 R >>");
      obj.push("<< /Length " + c.length + " >>\nstream\n" + c + "\nendstream");
    });
    obj[1] = "<< /Type /Pages /Kids [" + hijos.join(" ") + "] /Count " + hijos.length + " >>";
    var s = "%PDF-1.4\n", pos = [];
    obj.forEach(function (o, i) { pos.push(s.length); s += (i + 1) + " 0 obj\n" + o + "\nendobj\n"; });
    var xref = s.length;
    s += "xref\n0 " + (obj.length + 1) + "\n0000000000 65535 f \n" + pos.map(function (p) { return ("000000000" + p).slice(-10) + " 00000 n \n"; }).join("");
    return s + "trailer\n<< /Size " + (obj.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF";
  }

  // ---------- Pantallas (las herramientas las entrega facil.js) ----------
  var A, S = null; // S = postulación en curso (solo en memoria: no se guardan documentos)

  function nueva(codigo, nombre) {
    if (!S || S.codigo !== codigo) S = { codigo: codigo, compra: nombre ? nombre + " (" + codigo + ")" : "", bases: [], d: null, q: [], i: 0 };
    return S;
  }

  function mostrar(herramientas, codigo, nombre) {
    A = herramientas;
    nueva(codigo || "", nombre || "");
    if (!S.d) return S.bases.length ? pedirCotizacion() : pedirBases();
    if (S.i < S.q.length) return preguntar();
    revisar();
  }

  function pedirBases() {
    A.pintar(A.volver + "<h1>Preparar mi cotización</h1><p><b>Paso 1:</b> las bases de la compra.</p>" +
      "<p>Bájalas desde el aviso oficial de Mercado Público (los archivos adjuntos) y súbelas aquí. Puedes elegir hasta 4.</p>" +
      A.elegir("bases", "Elegir las bases", true) + '<p class="suave">Tus archivos no se guardan: se borran apenas los leemos. Nunca te pediremos tu clave de Mercado Público.</p>', "Las bases");
    A.alElegir("bases", async function (fs) { S.bases = fs.slice(0, 4); pedirCotizacion(); });
  }

  function pedirCotizacion() {
    A.pintar(A.volver + "<h1>Tu cotización</h1><p><b>Paso 2:</b> sube la cotización que ya usas (foto, PDF o Word).</p>" +
      A.elegir("cot", "Elegir mi cotización") + '<button type="button" id="sin">No tengo cotización</button>' +
      '<button type="button" class="enlace" id="otras">Cambiar las bases</button>', "Tu cotización");
    document.getElementById("otras").addEventListener("click", function () { S.bases = []; pedirBases(); });
    A.alElegir("cot", async function (fs, aviso, turno) { await enviar(fs[0], aviso, turno); });
    document.getElementById("sin").addEventListener("click", async function () {
      var boton = this, el = document.getElementById("estado"), turno = A.turno();
      boton.disabled = true; el.className = "nota"; el.textContent = "Enviando…";
      try { await enviar(null, function (t) { el.textContent = t; }, turno); }
      catch (e) { if (turno === A.turno()) { el.className = "nota mal"; el.textContent = e instanceof TypeError ? "No hay conexión con Apto. Intenta en unos minutos." : e.message; boton.disabled = false; } }
    });
  }

  async function enviar(cot, aviso, turno) {
    var fd = new FormData(), mia = S;
    mia.bases.forEach(function (f) { fd.append("bases", f, f.name); });
    if (cot) fd.append("cotizacion", cot, cot.name);
    var r;
    try { r = (await A.procesar("/postular", "/trabajo/", fd, aviso)).resultado || {}; }
    catch (e) {
      if (e.motivo === "sin_empresa" && turno === A.turno()) return A.ir("rut");
      throw e;
    }
    var c = r.cotizacion || {};
    mia.d = {
      compra: mia.compra, requisitos: r.requisitos || [], vigencia_min: r.vigencia_min || 0, recortado: r.recortado,
      documentos: (r.documentos || []).map(function (t) { return { texto: t, tengo: null }; }),
      datos: { empresa: c.empresa || "", rut: c.rut || "", contacto: c.contacto || "", correo: c.correo || "", telefono: c.telefono || "",
        marca: c.marca || "", garantia: c.garantia || "", plazo: c.plazo || "", vigencia: c.vigencia || "", iva: true, items: c.items || [] }
    };
    mia.q = preguntas(mia.d); mia.i = 0;
    if (turno === A.turno() && S === mia) preguntar();
  }

  function valorActual(k) {
    var p = k.split("."), D = S.d.datos;
    if (p[0] === "items") return D.items[+p[1]][p[2]] || "";
    if (p[0] === "req") return S.d.requisitos[+p[1]].respuesta || "";
    return D[k] || "";
  }

  function preguntar(error) {
    var x = S.q[S.i], boton = "";
    if (x.tipo === "sino") boton = '<button type="button" class="principal" data-r="si">Sí</button><button type="button" data-r="no">No</button>';
    else if (x.tipo === "documento") boton = '<button type="button" class="principal" data-r="si">Sí, lo adjuntaré</button><button type="button" data-r="no">No lo tengo</button>';
    else {
      var num = x.tipo === "numero";
      boton = '<form id="f" novalidate><label for="r">Tu respuesta</label><input id="r" type="' + (x.tipo === "correo" ? "email" : "text") + '"' +
        (num ? ' inputmode="numeric"' : "") + ' value="' + A.esc(valorActual(x.k)) + '"' + (error ? ' aria-invalid="true" aria-describedby="e"' : "") + ">" +
        (error ? '<p class="error" id="e">' + A.esc(error) + "</p>" : "") + '<button class="principal" type="submit">Seguir</button></form>' +
        (x.tipo === "requisito" ? '<button type="button" data-r="no">No cumplo esto</button>' : "");
    }
    A.pintar('<button type="button" class="volver" id="atras">← Atrás</button><p class="suave">Pregunta ' + (S.i + 1) + " de " + S.q.length + "</p><h1>" + A.esc(x.titulo) + "</h1>" +
      (x.ayuda ? "<p>" + A.esc(x.ayuda) + "</p>" : "") + boton, x.titulo);
    var avanzar = function (v) {
      responder(S.d, x.k, v);
      S.i = S.editando ? S.q.length : S.i + 1;
      S.editando = false;
      if (S.i < S.q.length) preguntar(); else revisar();
    };
    document.getElementById("atras").addEventListener("click", function () { if (S.editando) { S.editando = false; S.i = S.q.length; revisar(); } else if (S.i > 0) { S.i--; preguntar(); } else { S.d = null; pedirCotizacion(); } });
    document.querySelectorAll("[data-r]").forEach(function (b) { b.addEventListener("click", function () { avanzar(b.dataset.r === "si"); }); });
    var f = document.getElementById("f");
    if (f) {
      if (error) document.getElementById("r").focus();
      f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var v = document.getElementById("r").value.trim();
        if (!v) return preguntar("Escribe una respuesta para seguir.");
        if (x.tipo === "numero" && !entero(v)) return preguntar("Escribe solo un número.");
        if (x.tipo === "correo" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return preguntar("Revisa el correo.");
        avanzar(x.tipo === "numero" ? entero(v) : v);
      });
    }
  }

  // Todo lo que irá en el PDF, con un botón para cambiar cada dato.
  function revisar() {
    var d = S.d, D = d.datos, mal = problemas(d), t = totales(D);
    var fila = function (nombre, valor, k) { return "<dt>" + A.esc(nombre) + "</dt><dd>" + A.esc(valor || "—") + ' <button type="button" data-cambiar="' + k + '">Cambiar</button></dd>'; };
    var filas = fila("Empresa", D.empresa, "empresa") + fila("RUT", D.rut, "rut") + fila("Correo", D.correo, "correo") + fila("Marca", D.marca, "marca");
    D.items.forEach(function (p, i) {
      filas += fila("Producto " + (i + 1), p.nombre, "items." + i + ".nombre") + fila("Cantidad", p.cantidad, "items." + i + ".cantidad") +
        fila("Precio de cada uno (sin IVA)", plata(p.precio), "items." + i + ".precio");
    });
    filas += fila("Días de entrega", D.plazo, "plazo") + fila("Meses de garantía", D.garantia, "garantia") + fila("Días que vale el precio", D.vigencia, "vigencia");
    d.requisitos.forEach(function (r, i) { if (r.respuesta || r.no) filas += fila(r.texto, r.no ? "No cumplo" : r.respuesta, "req." + i); });
    d.documentos.forEach(function (x, i) { filas += fila(x.texto, x.tengo ? "Lo adjuntaré" : "No lo tengo", "doc." + i); });
    filas += fila("¿Lleva IVA?", D.iva === false ? "No" : "Sí", "iva");
    A.pintar(A.volver + "<h1>Revisa antes de crear tu cotización</h1>" +
      (mal.length ? '<div class="nota mal" role="status"><b>Ojo: así como está, te pueden rechazar.</b><ul>' + mal.map(function (m) { return "<li>" + A.esc(m) + "</li>"; }).join("") + "</ul></div>"
        : '<div class="nota bien"><b>No encontramos nada que falte.</b></div>') +
      "<dl>" + filas + "<dt>Total " + (D.iva === false ? "(sin IVA)" : "con IVA") + "</dt><dd>" + plata(t.total) + "</dd></dl>" +
      (d.recortado ? '<div class="nota ojo">Las bases son muy largas y no alcanzamos a leerlas completas. Revisa el final.</div>' : "") +
      '<p>Lo leyó una inteligencia artificial y puede equivocarse: compara con las bases.</p>' +
      '<button type="button" class="principal" id="crear">Crear mi cotización en PDF</button><div id="listo"></div>' +
      '<button type="button" class="enlace" id="otra">Empezar de nuevo</button>', "Revisar");
    document.querySelectorAll("[data-cambiar]").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.dataset.cambiar, p = k.split(".");
        var n = S.q.findIndex(function (x) { return x.k === k; });
        if (n < 0) {
          var numero = /plazo|garantia|vigencia|cantidad|precio/.test(k);
          var req = p[0] === "req" ? d.requisitos[+p[1]].texto : "";
          S.q.push({ k: k, titulo: req ? "¿Qué ofreces tú en esto?" : "Escribe el dato correcto", ayuda: req, tipo: req ? "requisito" : numero ? "numero" : k === "correo" ? "correo" : "texto" });
          n = S.q.length - 1;
        }
        S.i = n; S.editando = true; preguntar();
      });
    });
    document.getElementById("otra").addEventListener("click", function () { var c = S.codigo; S = null; nueva(c, ""); pedirBases(); });
    document.getElementById("crear").addEventListener("click", function () {
      var texto = pdf(lineas(d, new Date().toLocaleDateString("es-CL"))), bytes = new Uint8Array(texto.length);
      for (var i = 0; i < texto.length; i++) bytes[i] = texto.charCodeAt(i) & 255;
      var url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      var docs = d.documentos.map(function (x) { return "<li>" + A.esc(x.texto) + (x.tengo === false ? " <b>(te falta pedirlo)</b>" : "") + "</li>"; }).join("");
      var el = document.getElementById("listo");
      el.innerHTML = '<div class="nota bien" role="status"><b>Tu cotización está lista.</b></div>' +
        '<a class="boton principal" download="cotizacion.pdf" href="' + url + '">Descargar el PDF</a>' +
        "<h2>Ahora la envías tú</h2><ol><li>Descarga el PDF y revísalo.</li>" +
        (docs ? "<li>Junta estos documentos:<ul>" + docs + "</ul></li>" : "") +
        "<li>Entra a Mercado Público con tu propia clave y busca la compra" + (S.codigo ? " <b>" + A.esc(S.codigo) + "</b>" : "") + ".</li>" +
        "<li>Sube el PDF y los documentos, y presiona enviar antes del cierre.</li></ol>" + (S.codigo ? A.botonVoy(S.codigo) : "");
      this.classList.remove("principal"); // ahora el protagonista es descargar
      document.dispatchEvent(new CustomEvent("apto:mascota", { detail: "cotizacion" })); // la mascota celebra
      el.scrollIntoView({ block: "start" });
    });
  }

  function olvidar() { S = null; }

  raiz.Postular = { olvidar: olvidar, pendiente: function () { return S && S.bases.length && !S.d ? S.codigo : null; }, mostrar: mostrar, limite: limite, problemas: problemas, preguntas: preguntas, responder: responder, totales: totales, lineas: lineas, pdf: pdf };
})(typeof window !== "undefined" ? window : globalThis);
