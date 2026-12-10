// Apto simple: Radar y Apto con una pregunta por pantalla y letra grande.
// Radar no pide cuenta; Apto usa la misma sesión, motor y catálogo que app.js.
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
      volverApto + "<h1>¿Qué vendes?</h1>" +
      "<p>Te mostramos qué está comprando el Estado. Es gratis y sin registrarte.</p>" +
      '<form id="f" novalidate><label for="q">Escribe lo que vendes</label>' +
      '<input id="q" name="q" type="text" enterkeyhint="search" autocomplete="off"' + (error ? ' aria-invalid="true" aria-describedby="e"' : "") + ">" +
      (error ? '<p class="error" id="e">Escribe una palabra, por ejemplo: pan, muebles o fletes.</p>' : "") +
      '<button class="principal" type="submit">Buscar compras</button></form>' +
      '<h2>O toca un ejemplo</h2><div class="ejemplos">' +
      EJEMPLOS.map(function (e) { return '<button type="button" data-q="' + esc(e) + '">' + esc(e) + "</button>"; }).join("") + "</div>",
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
    return '<a class="boton" href="' + WHATSAPP + encodeURIComponent(mensaje) + '" target="_blank" rel="noopener">Pedir ayuda por WhatsApp</a>';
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

  var volverApto = '<button type="button" data-ir="">← Volver</button>';
  function puertas() {
    pintar("<h1>¿Qué quieres hacer?</h1>" +
      '<button type="button" class="puerta" data-ir="radar"><b>Radar</b><span>Ver qué compra el Estado de lo que vendes. Sin registrarte.</span></button>' +
      '<button type="button" class="puerta" data-ir="apto"><b>Apto</b><span>Subir tu cotización y ver dónde puedes postular.</span></button>' +
      ayuda("Hola, necesito ayuda para usar Apto."), "Comienzo");
  }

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
    var res = dondePostular(docProds());
    pintar(volverApto + "<h1>" + (res.length ? "Puedes postular a " + res.length + (res.length === 1 ? " compra" : " compras") : "Hoy no hay compras para tus productos") + "</h1>" +
      (res.length ? "<p>Toca una para verla.</p>" : "<p>Vuelve mañana: se publican compras nuevas cada día.</p>") +
      '<ul class="compras">' + res.slice(0, mostrar).map(function (x) { return tarjeta(x.d, "Calza con: <b>" + esc(x.mios.join(", ")) + "</b>"); }).join("") + "</ul>" +
      (res.length > mostrar ? '<button type="button" id="mas">Ver más compras</button>' : "") +
      '<button type="button" data-ir="subir">Subir otra cotización</button>' + ayuda("Hola, usé Apto y quiero ayuda para postular."), "Dónde postular");
    verMas(misCompras);
    restaurar();
  }

  // Elegir el archivo ya lo envía: un solo toque.
  function elegir(id, texto) {
    return '<label class="boton principal archivo">' + texto + '<input type="file" id="' + id + '" accept=".pdf,.docx,.png,.jpg,.jpeg,.webp,.txt"' + (id === "docs" ? " multiple" : "") + "></label>" +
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
    if (!subir && docProds().length) return misCompras();
    var mio = turno, plan;
    pintar(volverApto + "<h1>Apto</h1><p>Revisando tu cuenta…</p>", "Apto");
    try { plan = ((await sb("/rest/v1/rpc/estado_prueba", {})) || {}).plan; }
    catch (e) {
      if (mio !== turno) return;
      if (!sesion || e.estado === 401) { guardarSesion(null); return pedirCorreo(); }
      return pintar(volverApto + "<h1>No pudimos revisar tu cuenta</h1><p>Revisa tu internet e intenta de nuevo.</p>", "Sin conexión");
    }
    if (mio !== turno) return;
    if (!sesion) return pedirCorreo();
    if (plan !== "apto") {
      return pintar(volverApto + "<h1>Falta activar Apto en tu cuenta</h1><p>Escríbenos y lo activamos. Mientras tanto puedes usar Radar.</p>" +
        ayuda("Hola, quiero activar Apto. Mi correo es " + (sesion.correo || "") + ".") +
        '<button type="button" data-ir="radar">Usar Radar</button>', "Activar Apto");
    }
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
    var quitados = new Set();
    pintar("<h1>Esto leímos</h1><p>Quita lo que no vendas.</p>" +
      prods.map(function (p, i) {
        var precio = +p.precio_neto ? "$" + Number(p.precio_neto).toLocaleString("es-CL") + " neto" : "";
        return '<div class="prod"><b>' + esc(p.nombre) + "</b>" + (precio ? "<br>" + precio : "") +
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
      mostrar = VISIBLES;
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
      ? "<p>Baja las bases o la ficha técnica desde el aviso oficial y súbela aquí.</p>" + cualProducto() + elegir("eett", "Subir las bases de esta compra") + '<div id="resultado"></div>'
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
      if (mio !== turno) return;
      document.getElementById("estado").textContent = "";
      document.getElementById("estado").className = "suave";
      var res = e.resultado || {}, reqs = res.requisitos || [];
      var T = { CUMPLE: ["bien", "Puedes ofertar: declaras todo lo que piden."], NO_CUMPLE: ["mal", "Con tu producto no cumples lo que piden."],
        CUMPLE_CON_ALERTA: ["ojo", "Cumples, pero falta agregar algo antes de enviar."], TE_FALTA: ["ojo", "Te falta declarar datos antes de ofertar."] }[res.veredicto] || ["ojo", "Esto es lo que piden:"];
      var pend = res.veredicto ? reqs.filter(function (q) { return q.estado !== "cumple" && (q.critico || q.alerta); }) : reqs;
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
      if (r && r.ok) return ruta();
      pedirRut({ rut_invalido: "Ese RUT no es válido.", rut_en_uso: "Ese RUT ya usó su prueba en otra cuenta. Escríbenos.", otro_rut: "Tu cuenta ya tiene otro RUT." }[r && r.motivo] || "No se pudo guardar. Escríbenos.");
    });
  }

  function verMas(repintar) {
    var mas = document.getElementById("mas");
    if (mas) mas.addEventListener("click", function () {
      var desde = mostrar;
      mostrar += VISIBLES;
      repintar();
      var nuevo = pantalla.querySelectorAll(".compra")[desde];
      if (nuevo) nuevo.focus();
    });
  }
  function restaurar() { // al volver del detalle, queda en la misma compra
    if (!vista) return;
    var previa = pantalla.querySelector('[data-c="' + CSS.escape(vista) + '"]');
    if (previa) { previa.focus({ preventScroll: true }); previa.scrollIntoView({ block: "center" }); }
    vista = "";
  }

  function lista(q) {
    var res = buscar(q);
    var cambiar = '<button type="button" data-ir="radar">Buscar otra cosa</button>';
    if (!res.length) {
      return pintar("<h1>No encontramos compras de «" + esc(q) + "»</h1>" +
        "<p>Prueba con una palabra más corta o con otro nombre de lo que vendes.</p>" + cambiar +
        ayuda("Hola, vendo " + q + " y no encontré compras en Apto. ¿Me ayudan?"), "Sin resultados");
    }
    var uno = res.length === 1;
    pintar(
      "<h1>" + res.length + (uno ? " compra" : " compras") + " para «" + esc(q) + "»</h1>" +
      "<p>Toca una para ver de qué se trata.</p>" +
      '<ul class="compras">' + res.slice(0, mostrar).map(function (d) { return tarjeta(d); }).join("") + "</ul>" +
      (res.length > mostrar ? '<button type="button" id="mas">Ver más compras</button>' : "") + cambiar +
      ayuda("Hola, vendo " + q + " y quiero ayuda para venderle al Estado."),
      "Compras para " + q);
    verMas(function () { lista(q); });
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
      '<button type="button" data-volver="' + esc(de === "apto" ? "apto" : q ? "q=" + encodeURIComponent(q) : "radar") + '">← Volver</button>' +
      "<h1>" + esc(legible(d.nombre)) + "</h1>" +
      (res.resumen ? "<p>" + esc(res.resumen) + "</p>" : "") +
      "<dl>" +
      "<dt>¿Hasta cuándo se puede ofrecer?</dt><dd>" + (cerrada ? "Ya cerró" : esc(fechaLarga(d.cierre)) + ". " + plazo(d.cierre) + ".") + "</dd>" +
      "<dt>¿Cuánta plata es?</dt><dd>" + (monto(codigo) ? monto(codigo) + " aproximadamente" : "No lo informan") + "</dd>" +
      (det.o ? "<dt>¿Quién compra?</dt><dd>" + esc(legible(det.o)) + "</dd>" : "") +
      (det.r ? "<dt>¿En qué región?</dt><dd>" + esc(det.r) + "</dd>" : "") +
      "</dl>" +
      (piden.length ? "<h2>Qué piden</h2><ul>" + piden.map(function (p) { return "<li>" + esc(p) + "</li>"; }).join("") + "</ul>" : "") +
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
    else if (h === "radar") inicio(false);
    else if (h === "apto") apto(false);
    else if (h === "subir") apto(true);
    else puertas();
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
      var de = location.hash === "#apto" ? "&de=apto" : "";
      vista = b.dataset.c;
      pasos++;
      location.hash = "c=" + encodeURIComponent(b.dataset.c) + "&q=" + encodeURIComponent(q) + de;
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
      return pintar("<h1>No pudimos cargar las compras</h1><p>Revisa tu internet y vuelve a abrir la página.</p>" +
        ayuda("Hola, la página de Apto no me carga las compras."), "Error");
    }
    ruta();
  });
})();
