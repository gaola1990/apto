// Apto simple: Radar y Apto con una pregunta por pantalla y letra grande.
// Radar no pide cuenta; los planes, los contadores, el pago y Apto usan la sesión de Supabase y el motor del PC.
// Busca en las mismas licitaciones que la página principal (datos.js + detalles.json) con las reglas de buscar.js.
(function () {
  "use strict";
  var WHATSAPP = "https://wa.me/56982944893?text=";
  var FICHA = "https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?idlicitacion=";
  var EJEMPLOS = ["Aseo y limpieza", "Fletes y transporte", "Computadores", "Alimentos y colaciones", "Ropa de trabajo", "Muebles"];
  var VISIBLES = 20; // compras por tanda; la persona puede pedir 50, 100 o 200

  if (!location.hash.slice(1)) return location.replace("index.html"); // sin pedir una pantalla: a la portada
  var pantalla = document.getElementById("pantalla");
  var datos = [], DET = {}, RES = {}, pagina = 0;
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
  function montoN(codigo) { return (RES[codigo] && RES[codigo].monto) || (DET[codigo] && DET[codigo].m) || 0; }
  function monto(codigo) {
    var n = montoN(codigo);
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

  var escritorio = window.matchMedia("(min-width:900px)");
  // En pantallas anchas los filtros van en una fila, siempre a la vista.
  function abrirFiltros() {
    var det = pantalla.querySelector(".filtros details");
    if (det && escritorio.matches) det.open = true;
  }
  if (escritorio.addEventListener) escritorio.addEventListener("change", abrirFiltros); // iPhone muy antiguos no lo tienen

  // la mascota (mascota.js) reacciona a lo que va logrando la persona
  function mascota(momento) { document.dispatchEvent(new CustomEvent("apto:mascota", { detail: momento })); }
  function pintar(html, titulo) {
    recordarPanel();
    pantalla.innerHTML = html;
    pantalla.classList.toggle("ancha", !!pantalla.querySelector("ul.compras")); // tarjetas: usan todo el ancho
    abrirFiltros();
    contador();
    document.title = titulo + " · Apto fácil";
    var h = pantalla.querySelector("h1");
    h.tabIndex = -1;
    h.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  // ---------- Descargar las compras marcadas «Voy a postular» (CSV con punto y coma y BOM: Excel en español lo abre bien) ----------
  function fechaCsv(f) {
    var d = new Date(f), dos = function (n) { return (n < 10 ? "0" : "") + n; };
    return isNaN(d) ? "" : dos(d.getDate()) + "-" + dos(d.getMonth() + 1) + "-" + d.getFullYear() + " " + dos(d.getHours()) + ":" + dos(d.getMinutes());
  }
  function celdaCsv(s) {
    s = String(s == null ? "" : s).replace(/\s+/g, " ").trim();
    if (/^[=+\-@]/.test(s)) s = "'" + s; // que Excel no lo lea como fórmula
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function descargarPostulaciones() {
    var filas = [["Código", "Nombre", "Fecha de cierre"]].concat(Object.keys(marcas("rp_voy")).map(function (c) {
      var d = datos.filter(function (x) { return x.codigo === c; })[0];
      return [c, d ? legible(d.nombre) : "", d ? fechaCsv(d.cierre) : ""];
    }));
    var texto = "﻿" + filas.map(function (f) { return f.map(celdaCsv).join(";"); }).join("\r\n") + "\r\n";
    var url = URL.createObjectURL(new Blob([texto], { type: "text/csv;charset=utf-8" }));
    var a = document.createElement("a");
    a.href = url;
    a.download = "mis-postulaciones.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function inicio(error) {
    var hayVoy = Object.keys(marcas("rp_voy")).length > 0;
    pintar(
      volverApto + "<h1>¿Qué vendes?</h1>" +
      "<p>Te mostramos qué está comprando el Estado. Es gratis y sin registrarte.</p>" +
      '<form id="f" novalidate><label for="q">Escribe lo que vendes</label>' +
      '<input id="q" name="q" type="text" enterkeyhint="search" autocomplete="off"' + (error ? ' aria-invalid="true" aria-describedby="e"' : "") + ">" +
      (error ? '<p class="error" id="e">Escribe una palabra, por ejemplo: pan, muebles o fletes.</p>' : "") +
      '<button class="principal" type="submit">Buscar compras</button></form>' +
      '<h2>O toca un ejemplo</h2><div class="ejemplos">' +
      EJEMPLOS.map(function (e) { return '<button type="button" data-q="' + esc(e) + '">' + esc(e) + "</button>"; }).join("") + "</div>" +
      (hayVoy ? '<button type="button" id="descargar">Descargar mis postulaciones</button>' : ""),
      "Radar");
    if (error) document.getElementById("q").focus();
    document.getElementById("f").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var q = document.getElementById("q").value.trim();
      if (!norm(q)) return inicio(true);
      ir("q=" + encodeURIComponent(q));
    });
  }

  function ayuda(mensaje) {
    return '<a class="boton enlace" href="' + WHATSAPP + encodeURIComponent(mensaje) + '" target="_blank" rel="noopener">Pedir ayuda por WhatsApp</a>';
  }


  // ---------- Apto: la misma sesión, motor y catálogo que app.js ----------
  var SB = "https://izxhfajflqmfhgligblu.supabase.co", SB_KEY = "sb_publishable_bhXkro91FvseczW7qIU0bw_W2psbU40";
  var MOTOR = "", turno = 0;
  var leer = function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  var guardar = function (k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  var sesion = leer("apto_sesion", null);
  var docProds = function () { return leer("rp_catalogo", []).filter(function (p) { return p.doc; }); };

  function guardarSesion(j) {
    sesion = j ? { access_token: j.access_token, refresh_token: j.refresh_token, vence: Date.now() + (j.expires_in || 3600) * 1000,
      correo: (j.user || {}).email || (sesion || {}).correo, id: (j.user || {}).id || (sesion || {}).id } : null;
    guardar("apto_sesion", sesion);
  }
  async function sb(ruta, cuerpo, extra, conSesion) {
    if (conSesion !== false && sesion && Date.now() > sesion.vence - 60e3) await renovar();
    var h = Object.assign({ apikey: SB_KEY, "Content-Type": "application/json" }, extra || {});
    if (conSesion !== false && sesion) h.Authorization = "Bearer " + sesion.access_token;
    var r = await fetch(SB + ruta, { method: cuerpo ? "POST" : "GET", headers: h, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    var txt = await r.text(), j = null;
    try { j = txt ? JSON.parse(txt) : null; } catch (e) {}
    if (!r.ok) { var er = new Error((j && (j.msg || j.message || j.error_description)) || "Error " + r.status); er.estado = r.status; throw er; }
    return j;
  }
  async function renovar() {
    try { guardarSesion(await sb("/auth/v1/token?grant_type=refresh_token", { refresh_token: sesion.refresh_token }, null, false)); }
    catch (e) { if (e.estado >= 400 && e.estado < 500) guardarSesion(null); else throw e; } // sin internet no se cierra la sesión
  }
  async function motor() {
    var probar = async function (url, ms) {
      var j = await (await fetch(url + "/estado", { signal: AbortSignal.timeout(ms) })).json();
      if (!j || !j.ok) throw new Error("sin motor");
      return url;
    };
    if (MOTOR) return MOTOR;
    try {
      if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return (MOTOR = await probar("http://127.0.0.1:8787", 1500));
    } catch (e) {}
    try {
      var m = await json("motor.json");
      if (!m || !/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(m.url)) throw new Error("sin motor");
      return (MOTOR = await probar(m.url, 12000));
    } catch (e) { throw new Error("La lectura de documentos está en mantención. Vuelve a intentar en unos minutos."); }
  }
  // Envía archivos al motor y espera el resultado, avisando en qué va.
  async function procesar(ruta, rutaEstado, fd, aviso) {
    var base = await motor();
    if (sesion && Date.now() > sesion.vence - 60e3) await renovar();
    if (!sesion) throw new Error("Vuelve a entrar con tu correo.");
    var r = await fetch(base + ruta, { method: "POST", body: fd, headers: { Authorization: "Bearer " + sesion.access_token } });
    var j = await r.json();
    if (!r.ok) { var er = new Error(j.error || "No se pudo revisar. Intenta de nuevo."); er.motivo = j.motivo; throw er; }
    var desde = Date.now(), fallos = 0;
    for (;;) {
      await new Promise(function (ok) { setTimeout(ok, 2500); });
      var e;
      try {
        var x = await fetch(base + rutaEstado + j.id);
        e = x.status === 404 ? { listo: true, error: "Se perdió la revisión. Vuelve a intentarlo." } : await x.json();
        fallos = 0;
      } catch (err) { if (++fallos >= 4) throw new Error("Se perdió la conexión. Vuelve a intentarlo."); continue; }
      if (e.listo) { if (e.error) throw new Error(e.error); return e; }
      if (Date.now() - desde > 20 * 60e3) throw new Error("La revisión tardó demasiado. Vuelve a intentarlo.");
      aviso((e.paso || "Leyendo…") + " Puede tardar unos minutos.");
    }
  }

  // ---------- «Voy a postular» y «No me sirve»: quedan en el teléfono; con cuenta, Apto aprende (solo conteos) ----------
  var marcas = function (k) { return leer(k, {}); };
  var quitada = function (codigo) { return !!marcas("rp_nosirve")[codigo]; };
  // Qué palabras del vendedor calzan con la compra y qué clases de producto tiene: eso es lo único que se aprende.
  function filasSenal(codigo, q, tipo) {
    var d = datos.filter(function (x) { return x.codigo === codigo; })[0], det = DET[codigo];
    if (!d || !det || !det.c || !det.c.length) return [];
    var palabras = Buscar.separar(q || "").concat(docProds().map(function (p) { return p.nombre; })).map(norm)
      .filter(function (t) { return t.length >= 2 && t.length <= 60 && /^[a-z0-9ñ ]+$/.test(t) && Buscar.calza(Buscar.armar(t), d.texto, d.palabras); });
    var out = [];
    Array.from(new Set(palabras)).slice(0, 3).forEach(function (t) {
      det.c.slice(0, 4).forEach(function (c) { out.push({ termino: t, clase: c, tipo: tipo }); });
    });
    return out;
  }
  function marcar(clave, codigo, q, tipo) {
    var otra = clave === "rp_voy" ? "rp_nosirve" : "rp_voy"; // no puede ser las dos cosas a la vez
    if (marcas(otra)[codigo]) desmarcar(otra, codigo);
    var m = marcas(clave), filas = (leer("rp_perfil", {}) || {}).aprender === false || !sesion ? [] : filasSenal(codigo, q, tipo);
    m[codigo] = { f: filas };
    guardar(clave, m);
    if (filas.length) sb("/rest/v1/senales?on_conflict=user_id,termino,clase,tipo", filas, { Prefer: "resolution=ignore-duplicates,return=minimal" }).catch(function () {});
  }
  async function desmarcar(clave, codigo) {
    var m = marcas(clave), filas = (m[codigo] && m[codigo].f) || [];
    delete m[codigo];
    guardar(clave, m);
    // no se borra lo que otra compra marcada sigue sosteniendo
    var quedan = new Set();
    Object.keys(m).forEach(function (c) { ((m[c] && m[c].f) || []).forEach(function (f) { quedan.add(f.termino + "|" + f.clase); }); });
    for (var f of filas) {
      if (!sesion || quedan.has(f.termino + "|" + f.clase)) continue;
      if (Date.now() > sesion.vence - 60e3) await renovar().catch(function () {});
      if (!sesion) return;
      await fetch(SB + "/rest/v1/senales?termino=eq." + encodeURIComponent(f.termino) + "&clase=eq." + f.clase + "&tipo=eq." + f.tipo + "&user_id=eq." + encodeURIComponent(sesion.id),
        { method: "DELETE", headers: { apikey: SB_KEY, Authorization: "Bearer " + sesion.access_token } }).catch(function () {});
    }
  }
  function botonVoy(codigo) {
    return marcas("rp_voy")[codigo]
      ? '<div class="nota bien" role="status"><b>Anotado: vas a postular.</b></div><button type="button" data-marca="no-voy" data-cod="' + esc(codigo) + '">Deshacer</button>'
      : '<button type="button" data-marca="voy" data-cod="' + esc(codigo) + '">Voy a postular</button>';
  }
  function botonesSenal(codigo) {
    return '<div id="senales"><h2>¿Te sirve esta compra?</h2>' + (quitada(codigo)
      ? '<div class="nota ojo" role="status"><b>La quitamos de tus listas.</b></div><button type="button" data-marca="volver" data-cod="' + esc(codigo) + '">Deshacer</button>'
      : botonVoy(codigo) + '<button type="button" data-marca="nosirve" data-cod="' + esc(codigo) + '">No me sirve</button>') + "</div>";
  }
  function tocarMarca(b) {
    var c = b.dataset.cod, m = b.dataset.marca, q = new URLSearchParams(location.hash.slice(1)).get("q") || "";
    if (m === "voy") { marcar("rp_voy", c, q, "postulo"); mascota("voy"); }
    else if (m === "nosirve") { marcar("rp_nosirve", c, q, "no_sirve"); mascota("nosirve"); }
    else desmarcar(m === "volver" ? "rp_nosirve" : "rp_voy", c);
    var caja = document.getElementById("senales");
    if (caja) { caja.outerHTML = botonesSenal(c); document.querySelector("#senales button").focus(); }
    else b.outerHTML = botonVoy(c);
  }
  function avisoQuitadas(res) {
    var n = res.filter(function (x) { return quitada((x.d || x).codigo); }).length;
    return n && !verQuitadas ? '<button type="button" class="enlace" id="verquitadas">Ver las que quitaste (' + n + ")</button>" : "";
  }
  // ---------- Ordenar y filtrar las listas (se conserva al entrar a una compra y volver) ----------
  var ORDENES = [["", "Recomendadas"], ["pronto", "Las que vencen antes"], ["tarde", "Las que vencen después"], ["mayor", "Mayor monto"], ["menor", "Menor monto"]];
  var PLAZOS = [["", "Cualquier fecha"], ["3", "En 3 días o menos"], ["7", "En 7 días o menos"], ["mas", "En más de 7 días"]];
  var MONTOS = [["", "Cualquier monto"], ["0-1", "Hasta $1 millón"], ["1-10", "De $1 a $10 millones"], ["10-50", "De $10 a $50 millones"], ["50-", "Más de $50 millones"]];
  var TANDAS = [["", "20 compras"], ["50", "50 compras"], ["100", "100 compras"], ["200", "200 compras"]];
  var filtro = {}, abierto = false, repintarLista = null;
  var porTanda = function () { return +filtro.ver || VISIBLES; };
  var region = function (d) { return (DET[d.codigo] && DET[d.codigo].r) || ""; };
  function calzaFiltro(d) {
    if (filtro.region && region(d) !== filtro.region) return false;
    if (filtro.plazo) {
      var n = dias(d.cierre);
      if (filtro.plazo === "mas" ? n <= 7 : n > +filtro.plazo) return false;
    }
    if (filtro.monto) {
      var m = montoN(d.codigo), r = filtro.monto.split("-");
      if (!m || m <= r[0] * 1e6 || (r[1] && m > r[1] * 1e6)) return false;
    }
    return true;
  }
  // Recibe compras (o {d: compra}) y devuelve las que pasan el filtro, en el orden pedido. Sin monto van al final.
  function afinar(res) {
    var salida = res.filter(function (x) { return calzaFiltro(x.d || x); }), o = filtro.orden;
    if (o) salida.sort(function (x, y) {
      var a = x.d || x, b = y.d || y;
      if (o === "pronto" || o === "tarde") return (new Date(a.cierre) - new Date(b.cierre)) * (o === "tarde" ? -1 : 1);
      var ma = montoN(a.codigo), mb = montoN(b.codigo);
      return !ma - !mb || (o === "mayor" ? mb - ma : ma - mb);
    });
    return salida;
  }
  var activos = function () { return ["region", "plazo", "monto"].filter(function (k) { return filtro[k]; }).length; };
  function selector(clave, titulo, opciones) {
    return "<label>" + titulo + '<select data-f="' + clave + '">' + opciones.map(function (o) {
      return '<option value="' + esc(o[0]) + '"' + ((filtro[clave] || "") === o[0] ? " selected" : "") + ">" + esc(o[1]) + "</option>";
    }).join("") + "</select></label>";
  }
  // El panel de filtros sigue como la persona lo dejó, aunque la lista se vuelva a pintar.
  function recordarPanel() {
    var det = pantalla.querySelector(".filtros details");
    if (det) abierto = det.open;
  }
  function controles(todas) {
    recordarPanel();
    if (todas.length < 2 && !activos()) return "";
    var cuenta = {};
    todas.forEach(function (x) { var r = region(x.d || x); if (r) cuenta[r] = (cuenta[r] || 0) + 1; });
    if (filtro.region && !cuenta[filtro.region]) cuenta[filtro.region] = 0;
    var regiones = [["", "Todo Chile"]].concat(Object.keys(cuenta).sort(function (a, b) { return a.localeCompare(b, "es"); }).map(function (r) { return [r, r + " (" + cuenta[r] + ")"]; }));
    return '<div class="filtros">' + selector("orden", "Ordenar", ORDENES) +
      "<details" + (abierto ? " open" : "") + "><summary>Filtrar" + (activos() ? " (" + activos() + ")" : "") + "</summary>" +
      '<div class="campos">' + selector("region", "Región", regiones) + selector("plazo", "Cuándo vence", PLAZOS) + selector("monto", "Monto aproximado", MONTOS) + selector("ver", "Mostrar", TANDAS) + "</div>" +
      (filtro.monto ? '<p class="suave">Las compras que no informan monto no se muestran.</p>' : "") + "</details>" +
      (activos() ? '<button type="button" class="enlace" id="sinfiltros">Quitar filtros</button>' : "") + "</div>";
  }
  var ninguna = '<p class="nota ojo">Ninguna compra calza con esos filtros.</p>';
  function refiltrar(foco) {
    pagina = 0;
    repintarLista();
    var e = pantalla.querySelector(foco);
    if (e) e.focus();
  }

  var verQuitadas = false;
  function activarQuitadas(repintar) {
    var b = document.getElementById("verquitadas");
    if (b) b.addEventListener("click", function () { verQuitadas = true; repintar(); });
  }

  // ---------- Postulación guiada (postular.js) ----------
  function postular(codigo) {
    if (!sesion) return pedirCorreo();
    var d = datos.filter(function (x) { return x.codigo === codigo; })[0];
    Postular.mostrar({ pintar: pintar, procesar: procesar, elegir: elegir, alElegir: alElegir, esc: esc, volver: volverApto, ir: ir,
      botonVoy: botonVoy, turno: function () { return turno; } }, d ? codigo : "", d ? legible(d.nombre) : "");
  }

  var volverApto = '<button type="button" class="volver" data-ir="">← Volver</button>';
  // El inicio es la portada: la pantalla «¿Qué quieres hacer?» se quitó y sus accesos están allá.
  function inicioSitio() { location.replace("index.html"); }

  function campo(id, texto, tipo, extra, boton, error) {
    return '<form id="f" novalidate><label for="' + id + '">' + texto + "</label>" +
      '<input id="' + id + '" type="' + tipo + '" ' + extra + (error ? ' aria-invalid="true" aria-describedby="e"' : "") + ">" +
      (error ? '<p class="error" id="e">' + esc(error) + "</p>" : "") + '<button class="principal" type="submit">' + boton + "</button></form>";
  }
  function alEnviar(f) {
    if (pantalla.querySelector('[aria-invalid="true"]')) pantalla.querySelector("input").focus();
    document.getElementById("f").addEventListener("submit", async function (ev) {
      ev.preventDefault();
      var boton = this.querySelector("button");
      boton.disabled = true;
      try { await f(this.querySelector("input").value.trim()); } finally { boton.disabled = false; }
    });
  }
  function pedirCorreo(error) {
    pintar(volverApto + "<h1>Escribe tu correo</h1><p>Te enviamos un número para entrar. No necesitas contraseña.</p>" +
      campo("correo", "Tu correo", "email", 'autocomplete="email"', "Enviarme el número", error), "Tu correo");
    alEnviar(async function (v) {
      var correo = v.toLowerCase(), mio = turno;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return pedirCorreo("Revisa el correo: lleva una @ y termina en algo como .com o .cl");
      try { await sb("/auth/v1/otp", { email: correo, create_user: true }, null, false); }
      catch (e) { if (e.estado !== 429) { if (mio === turno) pedirCorreo("No se pudo enviar. Intenta de nuevo."); return; } }
      if (mio === turno) pedirCodigo(correo);
    });
  }
  function pedirCodigo(correo, error) {
    pintar(volverApto + "<h1>Revisa tu correo</h1><p>Escribe el número que llegó a <b>" + esc(correo) + "</b>. Mira también en «spam».</p>" +
      campo("codigo", "Número de 6 cifras", "text", 'inputmode="numeric" autocomplete="one-time-code" maxlength="10"', "Entrar", error), "Número");
    alEnviar(async function (v) {
      var token = v.replace(/\D/g, ""), mio = turno;
      if (token.length < 6) return pedirCodigo(correo, "El número tiene 6 cifras.");
      try { guardarSesion(await sb("/auth/v1/verify", { type: "email", email: correo, token: token }, null, false)); }
      catch (e) { if (mio === turno) pedirCodigo(correo, "Ese número no sirve o venció. Revisa el último correo."); return; }
      if (mio === turno) ruta();
    });
  }

  // ---------- Planes, contadores y pago por transferencia ----------
  var PLANES = {
    radar: { n: "Plan Radar", t: "0,25 UF al mes + IVA (o 2,5 UF al año).", d: "Ves qué compra el Estado de lo que vendes y revisas 2 veces al mes si cumples." },
    apto: { n: "Plan Apto", t: "0,5 UF al mes + IVA (o 5 UF al año).", d: "Subes tu cotización, Apto te dice dónde postular y revisas sin límite." }
  };
  var estadoCuenta = function () { return sb("/rest/v1/rpc/estado_prueba", {}); };
  var plata = function (n) { return "$" + Number(n).toLocaleString("es-CL"); };
  var diaMes = function (f) { return new Date(f + "T12:00:00").toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric" }); };
  function quedan(dias) { return dias <= 0 ? "Vence hoy" : dias === 1 ? "Te queda 1 día" : "Te quedan " + dias + " días"; }
  function resumenPlan(e) {
    if (!e || !e.sesion) return "";
    if (e.plan === "radar" || e.plan === "apto") return PLANES[e.plan].n + ": " + quedan(e.dias).toLowerCase() + ".";
    return e.registrada ? "Plan Gratis: te quedan " + e.restante + " de 5 revisiones." : "";
  }
  // Contador rojo de la barra superior: revisiones gratis o días del plan. Solo con sesión.
  var saldo = { token: null, cuando: 0, texto: "" };
  function textoSaldo(e) {
    if (!e || !e.sesion) return "";
    if (e.plan === "radar" || e.plan === "apto") {
      var plan = "tu plan " + (e.plan === "apto" ? "Apto" : "Radar");
      return e.dias <= 0 ? "Hoy vence " + plan : (e.dias === 1 ? "Te queda 1 día" : "Te quedan " + e.dias + " días") + " de " + plan;
    }
    if (!e.registrada) return "";
    return e.restante <= 0 ? "No te quedan revisiones en tu plan gratuito"
      : (e.restante === 1 ? "Te queda 1" : "Te quedan " + e.restante) + " de 5 revisiones en tu plan gratuito";
  }
  function pintarSaldo() {
    var el = document.querySelector("header .contador"), texto = sesion ? saldo.texto : "";
    el.textContent = texto;
    el.hidden = !texto;
    // el botón rojo no va donde hay «← Volver», ni al lado del contador
    document.querySelector("header .cta").hidden = !!texto || !!pantalla.querySelector(".volver");
  }
  async function contador(forzar) {
    var token = sesion && sesion.access_token;
    if (saldo.token !== token) saldo = { token: token, cuando: 0, texto: "" };
    pintarSaldo();
    if (!sesion || (!forzar && Date.now() - saldo.cuando < 30e3)) return;
    saldo.cuando = Date.now();
    var pedido = saldo, texto;
    try { texto = textoSaldo(await estadoCuenta()); } catch (e) { pedido.cuando = 0; return; }
    if (pedido !== saldo) return; // cambió la sesión mientras se consultaba
    saldo.texto = texto;
    pintarSaldo();
  }
  function sinConexion() { pintar(volverApto + "<h1>No pudimos revisar tu cuenta</h1><p>Revisa tu internet e intenta de nuevo.</p>", "Sin conexión"); }

  async function pantallaPlan(plan, ciclo, errorSesion) {
    var P = PLANES[plan], e = null, pedido = null, mio = turno;
    if (sesion) {
      pintar(volverApto + "<h1>" + P.n + "</h1><p>Revisando tu cuenta…</p>", P.n);
      try {
        e = await estadoCuenta();
        pedido = (await sb("/rest/v1/pedidos?select=plan,estado&estado=in.(comprobante,revision)&order=id.desc&limit=1"))[0];
      } catch (x) {
        if (mio !== turno) return;
        if (!sesion || x.estado === 401) { guardarSesion(null); return ruta(); }
        if (!e) return sinConexion();
      }
      if (mio !== turno) return;
    }
    var c = ciclo === "anio" ? "&ciclo=anio" : "";
    var activo = e && (e.plan === plan || (plan === "radar" && e.plan === "apto"));
    var pagar = '<button type="button" ' + (activo ? "" : 'class="principal" ') + 'data-ir="pagar=' + plan + c + '">' + (activo ? "Pagar más tiempo" : "Pagar por transferencia") + "</button>";
    var cuerpo = "<h1>" + P.n + '</h1><div class="tarjeta dest"><p><b>' + P.t + "</b></p><p>" + P.d + "</p>";
    var botones = "";
    if (activo) cuerpo += '<div class="nota bien"><b>' + quedan(e.dias) + " de " + PLANES[e.plan].n + ".</b><br>Termina el " + esc(diaMes(e.hasta)) + ".</div>";
    else if (e) cuerpo += '<div class="nota ojo"><b>Todavía no lo tienes activo.</b></div>';
    if (pedido) cuerpo += '<div class="nota">Recibimos tu comprobante. Se activa cuando llega el aviso del banco.</div>';
    if (activo) botones += '<button type="button" class="principal" data-ir="' + plan + '">' + (plan === "apto" ? "Ver dónde postular" : "Buscar compras") + "</button>";
    botones += e && e.plan === "apto" && plan === "radar" ? "" : pagar;
    if (!e) botones += '<button type="button" class="enlace" data-ir="plan=' + plan + c + '&entrar=1">Ya pagué: ver mis días</button>';
    else if (!activo) botones += '<button type="button" class="enlace" data-ir="radar">Buscar compras gratis</button>';
    pintar(volverApto + cuerpo + botones + "</div>" + (errorSesion || "") + ayuda("Hola, tengo una duda sobre el " + P.n + " de Apto.") +
      '<a class="boton enlace" href="index.html#planes">Ver todos los planes</a>', P.n);
  }

  async function pantallaPago(plan, ciclo) {
    if (!sesion) return pedirCorreo();
    var P = PLANES[plan], mio = turno, r;
    ciclo = ciclo === "anio" ? "anio" : "mes";
    pintar(volverApto + "<h1>Pagar " + P.n + "</h1><p>Preparando los datos…</p>", "Pagar");
    try { r = await sb("/rest/v1/rpc/crear_pedido", { p_plan: plan, p_ciclo: ciclo }); }
    catch (e) {
      if (mio !== turno) return;
      if (!sesion || e.estado === 401) { guardarSesion(null); return pedirCorreo(); }
      return sinConexion();
    }
    if (mio !== turno) return;
    if (!r || !r.ok) {
      var motivo = r && r.motivo;
      return pintar(volverApto + "<h1>" + (motivo === "ya_tienes_apto" ? "Ya tienes Apto, que incluye Radar" : "No podemos cobrarte ahora") + "</h1>" +
        "<p>Escríbenos y lo vemos contigo.</p>" + ayuda("Hola, quiero pagar el " + P.n + ". Mi correo es " + sesion.correo + "."), "Pagar");
    }
    var datos = [["Nombre", r.titular], ["RUT", r.rut], ["Banco", r.banco], [r.tipo, r.cuenta], ["Correo del destinatario", r.correo]];
    var opcion = function (id, texto) {
      return '<button type="button" aria-pressed="' + (ciclo === id) + '"' + ' data-cambia="pagar=' + plan + "&ciclo=" + id + '">' + texto + "</button>";
    };
    pintar(volverApto + "<h1>Pagar " + P.n + "</h1>" + '<div class="ciclo">' + opcion("mes", "Un mes") + opcion("anio", "Un año (2 meses gratis)") + "</div>" +
      "<h2>1. Transfiere exactamente " + plata(r.monto) + "</h2><dl>" +
      datos.map(function (x) { return "<dt>" + esc(x[0]) + "</dt><dd>" + esc(x[1]) + "</dd>"; }).join("") + "</dl>" +
      '<button type="button" id="copiar">Copiar los datos</button>' +
      '<div class="nota ojo">Escribe <b>' + esc(r.correo) + "</b> como correo del destinatario: así tu banco nos avisa y se activa solo.</div>" +
      '<h2>2. Sube el comprobante</h2><label for="nombre">Tu nombre y el de tu empresa</label><input id="nombre" type="text" autocomplete="name" maxlength="120">' +
      elegir("comp", "Subir comprobante (foto o PDF)") + ayuda("Hola, quiero pagar el " + P.n + " y necesito ayuda."), "Pagar " + P.n);
    document.getElementById("copiar").addEventListener("click", function () {
      var boton = this, texto = datos.map(function (x) { return x[0] + ": " + x[1]; }).join("\n") + "\nMonto: " + r.monto;
      navigator.clipboard.writeText(texto).then(function () { boton.textContent = "Datos copiados"; }, function () { boton.textContent = "No se pudo copiar"; });
    });
    alElegir("comp", async function (fs, aviso, turnoMio) {
      var nombre = document.getElementById("nombre").value.trim();
      if (!nombre) { document.getElementById("nombre").focus(); throw new Error("Primero escribe tu nombre."); }
      var fd = new FormData();
      fd.append("pedido", r.id);
      fd.append("nombre", nombre);
      fd.append("doc", fs[0], fs[0].name);
      var res = (await procesar("/pago", "/trabajo/", fd, aviso)).resultado || {};
      if (!res.ok) throw new Error(res.mensaje || "No pudimos leer el comprobante.");
      if (turnoMio !== turno) return;
      mascota("plan");
      pintar("<h1>Recibimos tu comprobante</h1><p>Tu plan se activa solo cuando llega el aviso del banco, normalmente en pocos minutos.</p>" +
        '<button type="button" class="principal" data-ir="plan=' + plan + '">Ver si ya está activo</button>' +
        '<a class="boton" href="' + WHATSAPP + encodeURIComponent("Hola, soy " + nombre + ". Pagué el " + P.n + " (operación " + res.operacion + "). Mi correo es " + sesion.correo + ".") +
        '" target="_blank" rel="noopener">Avisar por WhatsApp</a>', "Comprobante recibido");
    });
  }

  async function miCuenta() {
    if (!sesion) return pedirCorreo();
    var mio = turno, f, e;
    pintar(volverApto + "<h1>Mi cuenta</h1><p>Revisando tu cuenta…</p>", "Mi cuenta");
    try {
      e = await estadoCuenta();
      f = (await sb("/rest/v1/cuentas?select=avisos&user_id=eq." + encodeURIComponent(sesion.id)))[0];
    } catch (x) {
      if (mio !== turno) return;
      if (!sesion || x.estado === 401) { guardarSesion(null); return pedirCorreo(); }
      return sinConexion();
    }
    if (mio !== turno) return;
    var avisos = !f || f.avisos !== "no";
    pintar(volverApto + "<h1>Mi cuenta</h1><p>" + esc(sesion.correo) + "</p>" +
      '<div class="nota">' + esc(resumenPlan(e) || "Plan Gratis.") + "</div>" +
      '<button type="button" id="avisos" aria-pressed="' + avisos + '">' + (avisos ? "Avisos por correo (muy pronto): SÍ. Tocar para apagar" : "Avisos por correo (muy pronto): NO. Tocar para activar") + "</button>" +
      '<button type="button" id="salir">Cerrar sesión</button><button type="button" class="enlace peligro" id="borrar">Borrar mis datos</button>' +
      '<p class="error" id="falta" role="alert"></p>', "Mi cuenta");
    var falla = function () { document.getElementById("falta").textContent = "No se pudo. Intenta de nuevo."; };
    var salir = function () { guardarSesion(null); Postular.olvidar(); ["rp_catalogo", "rp_perfil", "rp_guardadas", "rp_pasos", "rp_nosirve", "rp_voy"].forEach(function (k) { guardar(k, null); }); ir(""); };
    document.getElementById("avisos").addEventListener("click", async function () {
      try { var rp = await fetch(SB + "/rest/v1/cuentas?user_id=eq." + encodeURIComponent(sesion.id), { method: "PATCH", headers: { apikey: SB_KEY, Authorization: "Bearer " + sesion.access_token, "Content-Type": "application/json" }, body: JSON.stringify({ avisos: avisos ? "no" : "diario" }) });
        if (!rp.ok) throw new Error("avisos"); }
      catch (x) { return falla(); }
      if (mio === turno) miCuenta();
    });
    document.getElementById("salir").addEventListener("click", salir);
    document.getElementById("borrar").addEventListener("click", async function () {
      if (!window.confirm("¿Borrar tus productos y datos guardados? Si tienes un plan pagado, escríbenos antes: se pierde.")) return;
      try {
        for (var tabla of ["cuentas", "senales"]) {
          var res = await fetch(SB + "/rest/v1/" + tabla + "?user_id=eq." + encodeURIComponent(sesion.id), { method: "DELETE", headers: { apikey: SB_KEY, Authorization: "Bearer " + sesion.access_token } });
          if (!res.ok) throw new Error("borrar");
        }
      } catch (x) { return falla(); }
      salir();
    });
  }

  // Compras donde puedes postular con los productos leídos (misma regla que la página principal).
  var GENERICAS = /^(insum|materia|equip|articul|product|servici|vari|otro|general|element|venta|vend|arriend|alquil|manten|repar|disen|empres|ofici|person|event|municip|tecnic|soport)/;
  function dondePostular(prods) {
    var raices = function (t) { return norm(t).split(" ").filter(function (w) { return w.length > 3; }).map(function (w) { return w.slice(0, 5); }); };
    var ts = prods.map(function (p) {
      var rn = raices(p.nombre), cab = norm(p.nombre).split(" ").filter(function (w) { return w.length >= 6; })[0];
      var lista = [p.nombre].concat(cab ? [cab] : [], (p.pal || []).filter(function (w) { return raices(w).some(function (r) { return rn.indexOf(r) >= 0; }); }))
        .map(norm).filter(function (t) { return t.length > 2; });
      return { p: p, ts: Array.from(new Set(lista)).map(Buscar.armar).filter(function (t) {
        return !t.conceptos.every(function (alts) { return !/ /.test(alts[0].w || "") && GENERICAS.test(alts[0].raiz || alts[0].w); });
      }) };
    });
    var ahora = Date.now(), salida = [];
    datos.forEach(function (d) {
      if (new Date(d.cierre) <= ahora) return;
      var mios = ts.filter(function (x) { return x.ts.some(function (t) { return Buscar.calza(t, d.texto, d.palabras); }); }).map(function (x) { return x.p.nombre; });
      if (!mios.length) return;
      var enNombre = ts.some(function (x) { return x.ts.some(function (t) { return Buscar.calza(t, d.tn, d.pn); }); });
      salida.push({ d: d, mios: mios, enNombre: enNombre ? 1 : 0 });
    });
    return salida.sort(function (a, b) { return b.enNombre - a.enNombre || b.mios.length - a.mios.length || new Date(a.d.cierre) - new Date(b.d.cierre); });
  }

  function tarjeta(d, extra) {
    var m = monto(d.codigo), reg = DET[d.codigo] && DET[d.codigo].r;
    return '<li><button type="button" class="compra" data-c="' + esc(d.codigo) + '"><strong>' + esc(legible(d.nombre)) + "</strong>" +
      '<span><span class="plazo' + (dias(d.cierre) <= 3 ? " pronto" : "") + '">' + plazo(d.cierre) + "</span></span>" +
      (extra ? "<span>" + extra + "</span>" : "") + (m ? "<span>Monto aproximado: <b>" + m + "</b></span>" : "") +
      (reg ? '<span class="suave">Región: ' + esc(reg) + "</span>" : "") + '<span class="ver">Ver esta compra</span></button></li>';
  }
  function misCompras() {
    var todas = dondePostular(docProds()), vivas = verQuitadas ? todas : todas.filter(function (x) { return !quitada(x.d.codigo); });
    var res = afinar(vivas);
    repintarLista = misCompras;
    pintar(volverApto + "<h1>" + (vivas.length ? "Puedes postular a " + (res.length < vivas.length ? res.length + " de " + vivas.length + " compras" : res.length + (res.length === 1 ? " compra" : " compras")) : "Hoy no hay compras para tus productos") + "</h1>" +
      (vivas.length ? "<p>Toca una para verla.</p>" + controles(vivas) + (res.length ? "" : ninguna) : "<p>Vuelve mañana: se publican compras nuevas cada día.</p>") +
      '<ul class="compras">' + tramo(res).map(function (x) { return tarjeta(x.d, "Calza con: <b>" + esc(x.mios.join(", ")) + "</b>"); }).join("") + "</ul>" +
      paginas(res.length) + avisoQuitadas(todas) +
      '<button type="button" data-ir="postular">Preparar una cotización</button><button type="button" data-ir="subir">Subir otra cotización</button>' + ayuda("Hola, usé Apto y quiero ayuda para postular."), "Dónde postular");
    activarQuitadas(misCompras);
    restaurar();
  }

  // Elegir el archivo ya lo envía: un solo toque.
  function elegir(id, texto, segundo) {
    return '<label class="boton ' + (segundo ? "" : "principal ") + 'archivo">' + texto + '<input type="file" id="' + id + '" accept=".pdf,.docx,.png,.jpg,.jpeg,.webp,.txt"' + (id === "docs" || id === "bases" ? " multiple" : "") + "></label>" +
      '<p class="suave" id="estado" role="status"></p>';
  }
  function alElegir(id, f) {
    var input = document.getElementById(id);
    input.addEventListener("change", async function () {
      var fs = Array.from(this.files).slice(0, 5), mio = turno, el = document.getElementById("estado");
      if (!fs.length) return;
      this.disabled = true;
      el.className = "nota"; el.textContent = "Enviando…";
      try { await f(fs, function (t) { if (mio === turno) el.textContent = t; }, mio); }
      catch (e) {
        if (mio !== turno) return;
        el.className = "nota mal";
        el.textContent = e instanceof TypeError || e instanceof SyntaxError ? "No hay conexión con Apto. Intenta de nuevo en unos minutos." : e.message;
      }
      input.disabled = false; input.value = "";
    });
  }
  async function apto(subir) {
    if (!sesion) return pedirCorreo();
    var mio = turno, plan;
    pintar(volverApto + "<h1>Apto</h1><p>Revisando tu cuenta…</p>", "Apto");
    try { plan = ((await estadoCuenta()) || {}).plan; }
    catch (e) {
      if (mio !== turno) return;
      if (!sesion || e.estado === 401) { guardarSesion(null); return pedirCorreo(); }
      return pintar(volverApto + "<h1>No pudimos revisar tu cuenta</h1><p>Revisa tu internet e intenta de nuevo.</p>", "Sin conexión");
    }
    if (mio !== turno) return;
    if (!sesion) return pedirCorreo();
    if (plan !== "apto") return pantallaPlan("apto");
    if (!subir && docProds().length) return misCompras();
    pintar(volverApto + "<h1>Sube tu cotización</h1><p>Sirve una foto, un PDF o un Word de lo que vendes, con precios.</p>" +
      elegir("docs", "Elegir foto o archivo") + '<p class="suave">Tus archivos no se guardan: se borran apenas los leemos. <a href="privacidad.html">Privacidad</a></p>' +
      ayuda("Hola, quiero ayuda para subir mi cotización a Apto."), "Sube tu cotización");
    alElegir("docs", async function (fs, aviso, turnoMio) {
      var fd = new FormData();
      fs.forEach(function (f) { fd.append("doc", f, f.name); });
      var e = await procesar("/productos", "/trabajo/", fd, aviso);
      if (turnoMio === turno) revisar(e.resultado || {});
    });
  }
  function revisar(R) {
    var prods = (R.productos || []).filter(function (p) { return String(p.nombre || "").trim().length >= 3; });
    if (!prods.length) throw new Error("No encontramos productos en ese archivo. Prueba con una foto más clara.");
    mascota("productos");
    var quitados = new Set();
    pintar("<h1>Esto leímos</h1><p>Quita lo que no vendas.</p>" +
      prods.map(function (p, i) {
        var precio = +p.precio_neto ? "$" + Number(p.precio_neto).toLocaleString("es-CL") + " neto" : "";
        return '<div class="prod"><span><b>' + esc(p.nombre) + "</b>" + (precio ? "<br>" + precio : "") + "</span>" +
          '<button type="button" data-quitar="' + i + '">Quitar</button></div>';
      }).join("") +
      '<button type="button" class="principal" id="ok">Está bien, ver dónde postular</button><p class="error" id="falta" role="alert"></p>', "Esto leímos");
    pantalla.querySelectorAll("[data-quitar]").forEach(function (b) {
      b.addEventListener("click", function () {
        var i = +b.dataset.quitar, fuera = !quitados.has(i);
        if (fuera) quitados.add(i); else quitados.delete(i);
        b.textContent = fuera ? "Quitado. Volver a poner" : "Quitar";
        b.parentElement.style.background = fuera ? "var(--linea)" : "";
      });
    });
    document.getElementById("ok").addEventListener("click", async function () {
      var nuevos = prods.filter(function (p, i) { return !quitados.has(i); }).map(function (p) {
        return { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), nombre: String(p.nombre).trim(), caract: p.caract || "Desde tu documento.",
          garantia: p.garantia == null ? "" : p.garantia, entrega: p.entrega == null ? "" : p.entrega, precio: +String(p.precio_neto || "").replace(/[^0-9]/g, "") || 0, doc: true, pal: R.palabras };
      });
      if (!nuevos.length) { document.getElementById("falta").textContent = "Deja al menos un producto."; return; }
      var mio = turno;
      this.disabled = true;
      await sumarCatalogo(nuevos);
      if (mio !== turno) return;
      pagina = 0;
      if (location.hash === "#apto") ruta(); else location.hash = "apto";
    });
  }
  // Junta lo nuevo con lo que ya había en este teléfono y en la cuenta, sin repetir.
  async function sumarCatalogo(nuevos) {
    var nube = null;
    try { var f = await sb("/rest/v1/cuentas?select=catalogo&user_id=eq." + encodeURIComponent(sesion.id)); nube = (f && f[0] && f[0].catalogo) || []; }
    catch (e) {}
    var todo = [], vistos = new Set();
    (nube || []).concat(leer("rp_catalogo", []), nuevos).forEach(function (p) {
      var k = norm(p.nombre);
      if (!vistos.has(k)) { vistos.add(k); todo.push(p); }
    });
    guardar("rp_catalogo", todo);
    if (nube === null) return; // sin haber leído la cuenta no se escribe: podría borrar productos
    try { await sb("/rest/v1/cuentas", { user_id: sesion.id, catalogo: todo }, { Prefer: "resolution=merge-duplicates,return=minimal" }); } catch (e) {}
  }

  // ¿Cumplo?: se sube el documento de la compra y se muestra qué falta.
  function bloqueCumplo() {
    return "<h2>¿Cumplo lo que piden?</h2>" + (sesion
      ? "<p>Baja las bases o la ficha técnica desde el aviso oficial y súbela aquí.</p>" + cualProducto() + elegir("eett", "Subir las bases de esta compra", true) + '<div id="resultado"></div>'
      : '<p>Entra con tu correo y revisa gratis 5 compras.</p><button type="button" data-ir="apto">Entrar para revisar</button>');
  }
  // El motor revisa un producto a la vez: si hay varios, se elige cuál.
  function cualProducto() {
    var mios = docProds();
    if (mios.length < 2) return "";
    return '<label for="cual">¿Qué producto vas a ofrecer?</label><select id="cual">' +
      mios.map(function (p, i) { return '<option value="' + i + '">' + esc(p.nombre) + "</option>"; }).join("") + "</select>";
  }
  function activarCumplo() {
    if (!document.getElementById("eett")) return;
    alElegir("eett", async function (fs, aviso, mio) {
      var fd = new FormData(), cual = document.getElementById("cual"), p = docProds()[cual ? +cual.value : 0];
      fd.append("eett", fs[0], fs[0].name);
      if (p) fd.append("producto", (p.nombre + ". " + p.caract + (p.garantia !== "" && p.garantia != null ? ". Garantía: " + p.garantia + " meses" : "") +
        (p.entrega !== "" && p.entrega != null ? ". Plazo de entrega: " + p.entrega + " días" : "")).slice(0, 4000));
      var e;
      try { e = await procesar("/cumplo", "/cumplo/", fd, aviso); }
      catch (err) {
        if (err.motivo === "sin_empresa" && mio === turno) return pedirRut();
        throw err;
      }
      contador(true); // se gastó una revisión
      if (mio !== turno) return;
      document.getElementById("estado").textContent = "";
      document.getElementById("estado").className = "suave";
      var res = e.resultado || {}, reqs = res.requisitos || [];
      var T = { CUMPLE: ["bien", "Puedes ofertar: declaras todo lo que piden."], NO_CUMPLE: ["mal", "Con tu producto no cumples lo que piden."],
        CUMPLE_CON_ALERTA: ["ojo", "Cumples, pero falta agregar algo antes de enviar."], TE_FALTA: ["ojo", "Te falta declarar datos antes de ofertar."] }[res.veredicto] || ["ojo", "Esto es lo que piden:"];
      var pend = res.veredicto ? reqs.filter(function (q) { return q.estado !== "cumple" && (q.critico || q.alerta); }) : reqs;
      mascota({ CUMPLE: "cumple", NO_CUMPLE: "nocumple", CUMPLE_CON_ALERTA: "falta", TE_FALTA: "falta" }[res.veredicto]);
      document.getElementById("resultado").innerHTML = '<div class="nota ' + T[0] + '" role="status"><b>' + T[1] + "</b></div><ul>" +
        pend.map(function (q) { return "<li>" + esc(q.texto) + "</li>"; }).join("") + "</ul><p>Lo revisó una inteligencia artificial: confírmalo con las bases.</p>";
    });
  }
  function pedirRut(error) {
    pintar(volverApto + "<h1>RUT de tu empresa</h1><p>Hay 5 revisiones gratis por empresa.</p>" +
      campo("rut", "RUT, con guion", "text", 'autocomplete="off" maxlength="12"', "Guardar", error), "RUT");
    alEnviar(async function (v) {
      var mio = turno, r;
      try { r = await sb("/rest/v1/rpc/registrar_empresa", { p_rut: v }); }
      catch (e) { if (mio === turno) pedirRut("No se pudo guardar. Intenta de nuevo."); return; }
      if (mio !== turno) return;
      var esperando = Postular.pendiente(); // venía armando una cotización: vuelve a ella
      if (r && r.ok) return location.hash !== "#rut" ? ruta() : esperando === null ? ir("radar") : ir(esperando ? "postular=" + esperando : "postular");
      pedirRut({ rut_invalido: "Ese RUT no es válido.", rut_en_uso: "Ese RUT ya usó su prueba en otra cuenta. Escríbenos.", otro_rut: "Tu cuenta ya tiene otro RUT." }[r && r.motivo] || "No se pudo guardar. Escríbenos.");
    });
  }

  // La lista va por páginas; si se acorta (filtro o «No me sirve»), queda en la última que exista.
  function tramo(res) {
    var n = porTanda();
    pagina = Math.max(0, Math.min(pagina, Math.ceil(res.length / n) - 1));
    return res.slice(pagina * n, (pagina + 1) * n);
  }
  function paginas(total) {
    var hay = Math.ceil(total / porTanda());
    if (hay < 2) return "";
    var boton = function (a, texto) {
      return '<button type="button"' + (a < 0 || a >= hay ? " disabled" : "") + ' data-pagina="' + a + '">' + texto + "</button>";
    };
    return '<nav class="paginas" aria-label="Páginas">' + boton(pagina - 1, "← Anterior") +
      "<span>Página " + (pagina + 1) + " de " + hay + "</span>" + boton(pagina + 1, "Siguiente →") + "</nav>";
  }
  function restaurar() { // al volver del detalle, queda en la misma compra
    if (!vista) return;
    var previa = pantalla.querySelector('[data-c="' + CSS.escape(vista) + '"]');
    if (previa) { previa.focus({ preventScroll: true }); previa.scrollIntoView({ block: "center" }); }
    vista = "";
  }

  function lista(q) {
    var todas = buscar(q), vivas = verQuitadas ? todas : todas.filter(function (d) { return !quitada(d.codigo); });
    var res = afinar(vivas);
    repintarLista = function () { lista(q); };
    var cambiar = '<button type="button" data-ir="radar">Buscar otra cosa</button>';
    if (!todas.length) {
      return pintar("<h1>No encontramos compras de «" + esc(q) + "»</h1>" +
        "<p>Prueba con una palabra más corta o con otro nombre de lo que vendes.</p>" + cambiar.replace("<button ", "<button class=\"principal\" ") +
        ayuda("Hola, vendo " + q + " y no encontré compras en Apto. ¿Me ayudan?"), "Sin resultados");
    }
    var uno = res.length === 1;
    pintar(
      "<h1>" + (res.length < vivas.length ? res.length + " de " + vivas.length + " compras" : res.length + (uno ? " compra" : " compras")) + " para «" + esc(q) + "»</h1>" +
      "<p>Toca una para ver de qué se trata.</p>" + controles(vivas) + (!res.length && vivas.length ? ninguna : "") +
      '<ul class="compras">' + tramo(res).map(function (d) { return tarjeta(d); }).join("") + "</ul>" +
      paginas(res.length) + avisoQuitadas(todas) + cambiar +
      ayuda("Hola, vendo " + q + " y quiero ayuda para venderle al Estado."),
      "Compras para " + q);
    activarQuitadas(function () { lista(q); });
    restaurar();
  }

  function detalle(codigo, q, de) {
    var d = datos.filter(function (x) { return x.codigo === codigo; })[0];
    if (!d) {
      return pintar('<h1>Esa compra ya no está disponible</h1><button type="button" class="principal" data-ir="radar">Buscar de nuevo</button>', "No disponible");
    }
    var det = DET[codigo] || {}, res = RES[codigo] || {};
    var piden = (res.piden || []).slice(0, 8);
    var cerrada = new Date(d.cierre) <= Date.now();
    pintar(
      '<button type="button" class="volver" data-volver="' + esc(de === "apto" ? "apto" : q ? "q=" + encodeURIComponent(q) : "radar") + '">← Volver</button>' +
      "<h1>" + esc(legible(d.nombre)) + "</h1>" +
      (res.resumen ? "<p>" + esc(res.resumen) + "</p>" : "") +
      "<dl>" +
      "<dt>¿Hasta cuándo se puede ofrecer?</dt><dd>" + (cerrada ? "Ya cerró" : esc(fechaLarga(d.cierre)) + ". " + plazo(d.cierre) + ".") + "</dd>" +
      "<dt>¿Cuánta plata es?</dt><dd>" + (monto(codigo) ? monto(codigo) + " aproximadamente" : "No lo informan") + "</dd>" +
      (det.o ? "<dt>¿Quién compra?</dt><dd>" + esc(legible(det.o)) + "</dd>" : "") +
      (det.r ? "<dt>¿En qué región?</dt><dd>" + esc(det.r) + "</dd>" : "") +
      "</dl>" +
      (piden.length ? "<h2>Qué piden</h2><ul>" + piden.map(function (p) { return "<li>" + esc(p) + "</li>"; }).join("") + "</ul>" : "") +
      (cerrada ? "" : '<button type="button" class="principal" data-ir="postular=' + esc(codigo) + '">Preparar mi cotización</button>') +
      botonesSenal(codigo) +
      '<div class="nota">Para ofrecer hay que estar inscrito en Mercado Público, la página de compras del Estado. Si quieres, te ayudamos.</div>' +
      ayuda("Hola, quiero ayuda para ofrecer en la compra " + codigo + " (" + legible(d.nombre).slice(0, 80) + ").") +
      '<a class="boton" href="' + FICHA + encodeURIComponent(codigo) + '" target="_blank" rel="noopener">Ver el aviso oficial</a>' + (cerrada ? "" : bloqueCumplo()),
      legible(d.nombre).slice(0, 60));
    activarCumplo();
  }

  // La dirección guarda en qué pantalla está, así el botón «atrás» del teléfono funciona.
  function ruta() {
    var h = location.hash.slice(1), p = new URLSearchParams(h);
    turno++; // lo que estaba esperando respuesta ya no pinta sobre esta pantalla
    if (p.get("c")) detalle(p.get("c"), p.get("q") || "", p.get("de"));
    else if (p.get("q")) lista(p.get("q"));
    else if (p.get("pagar") === "radar" || p.get("pagar") === "apto") pantallaPago(p.get("pagar"), p.get("ciclo"));
    else if (p.get("plan") === "gratis") { // sin página propia: lleva a buscar; el saldo va arriba
      if (p.get("entrar") && !sesion) pedirCorreo(); else { history.replaceState(null, "", "#radar"); inicio(false); }
    }
    else if (Object.prototype.hasOwnProperty.call(PLANES, p.get("plan") || "")) {
      if (p.get("entrar") && !sesion) pedirCorreo(); else pantallaPlan(p.get("plan"), p.get("ciclo"));
    }
    else if (h === "postular" || p.get("postular")) postular(p.get("postular") || "");
    else if (h === "cuenta") miCuenta();
    else if (h === "rut") { if (sesion) pedirRut(); else pedirCorreo(); }
    else if (h === "radar") inicio(false);
    else if (h === "apto") apto(false);
    else if (h === "subir") apto(true);
    else inicioSitio();
  }
  function ir(hash) {
    vista = "";
    verQuitadas = false;
    filtro = { ver: filtro.ver }; // cuántas ver es una preferencia: se mantiene entre búsquedas
    pagina = 0;
    abierto = false;
    pasos++;
    if (location.hash.slice(1) === hash) ruta(); else location.hash = hash;
  }

  pantalla.addEventListener("click", function (ev) {
    var b = ev.target.closest("button");
    if (!b) return;
    if (b.id === "descargar") descargarPostulaciones();
    else if (b.id === "sinfiltros") { filtro = { orden: filtro.orden, ver: filtro.ver }; refiltrar('[data-f="orden"]'); }
    else if (b.dataset.pagina !== undefined) { pagina = +b.dataset.pagina; repintarLista(); } // pintar() vuelve arriba
    else if (b.dataset.marca) tocarMarca(b);
    else if (b.dataset.q) ir("q=" + encodeURIComponent(b.dataset.q));
    else if (b.dataset.volver !== undefined) {
      // «Volver» hace lo mismo que el botón atrás; si se llegó directo a la compra, va a la lista
      if (pasos > 0) { pasos--; history.back(); } else location.hash = b.dataset.volver;
    }
    else if (b.dataset.ir !== undefined) ir(b.dataset.ir);
    else if (b.dataset.cambia) { history.replaceState(null, "", "#" + b.dataset.cambia); ruta(); }
    else if (b.dataset.c) {
      var q = new URLSearchParams(location.hash.slice(1)).get("q") || "";
      var de = location.hash === "#apto" ? "&de=apto" : "";
      vista = b.dataset.c;
      pasos++;
      location.hash = "c=" + encodeURIComponent(b.dataset.c) + "&q=" + encodeURIComponent(q) + de;
    }
  });

  pantalla.addEventListener("change", function (ev) {
    var k = ev.target.dataset.f;
    if (!k) return;
    filtro[k] = ev.target.value;
    refiltrar('[data-f="' + k + '"]');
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
      return pintar("<h1>No pudimos cargar las compras</h1><p>Revisa tu internet y vuelve a abrir la página.</p>" +
        ayuda("Hola, la página de Apto no me carga las compras."), "Error");
    }
    ruta();
  });
})();
