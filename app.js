"use strict";
const TICKET_PRUEBA = "F8537A18-6766-4DEF-9E59-426B4FEE2844";   // ticket de ejemplo publicado por ChileCompra
const API = "https://api.mercadopublico.cl/servicios/v1/publico/licitaciones.json";
const RUBROS = {
  "Aseo y limpieza": ["aseo","limpieza","sanitizacion","desinfeccion","higiene","utiles de aseo"],
  "Control de plagas": ["control de plagas","desratizacion","desinsectacion","fumigacion"],
  "Alimentación": ["alimentacion","colaciones","coffee","coctel","banqueteria","abarrotes","viveres","almuerzos","cenas"],
  "Construcción y mantención": ["reparacion","mantencion","construccion","mejoramiento","pintura","techumbre","obras menores","habilitacion","conservacion"],
  "Ferretería y materiales": ["materiales","ferreteria","herramientas","electricos","gasfiteria","maderas"],
  "Computación": ["computadores","notebook","software","licencias","impresoras","toner","informatico","computacionales","tablet"],
  "Transporte": ["transporte","traslado","arriendo de vehiculos","buses","flete","camioneta"],
  "Imprenta y publicidad": ["impresion","imprenta","merchandising","publicidad","pendones","diseño grafico","señaletica","difusion"],
  "Insumos médicos": ["insumos medicos","insumos clinicos","medicamentos","dental","laboratorio","farmacos","curacion"],
  "Seguridad": ["vigilancia","guardias","seguridad","camaras","alarmas","televigilancia"],
  "Vestuario": ["uniformes","vestuario","calzado","ropa de trabajo","proteccion personal"],
  "Eventos y flores": ["evento","produccion","amplificacion","carpas","flores","arreglos florales","coronas","decoracion"],
  "Capacitación": ["capacitacion","curso","taller","relator","diplomado"],
  "Áreas verdes": ["areas verdes","poda","jardines","riego","paisajismo","corte de pasto"],
  "Mobiliario": ["mobiliario","muebles","sillas","escritorios","estanterias"],
  "Equipamiento clínico": ["equipamiento clinico","equipo medico","equipos medicos","camilla","monitor multiparametro","esfigmomanometro","rehabilitacion"]
};

// Tramos segun el tipo de licitacion (sale del codigo). nivel 1 = mas chica.
const TIPOS = {
  L1:{n:1,t:"Hasta 100 UTM"}, LE:{n:2,t:"100 a 1.000 UTM"}, LP:{n:3,t:"1.000 a 2.000 UTM"},
  LQ:{n:4,t:"2.000 a 5.000 UTM"}, LR:{n:5,t:"Más de 5.000 UTM"},
  E2:{n:1,t:"Privada, hasta 100 UTM"}, CO:{n:2,t:"Privada, 100 a 1.000 UTM"}, B2:{n:3,t:"Privada, 1.000 a 2.000 UTM"},
  H2:{n:4,t:"Privada, 2.000 a 5.000 UTM"}, I2:{n:5,t:"Privada, más de 5.000 UTM"},
  LS:{n:3,t:"Servicios especializados"}, O1:{n:4,t:"Obra pública"}, O2:{n:4,t:"Obra privada"}
};

// Script de la portada (index.html). La campana usa su búsqueda para los avisos personales; lo que pinta en elementos
// que la portada no tiene cae en un nodo suelto (sin efecto).
const SUELTOS = {};
const $ = id => document.getElementById(id) || (SUELTOS[id] || (SUELTOS[id] = document.createElement("div")));

// enlaces antiguos (correos de aviso) que apuntaban a la portada: se llevan a la compra en la página fácil
const compraAntigua = new URLSearchParams(location.search).get("c");
if(compraAntigua) location.replace("facil.html#c=" + encodeURIComponent(compraAntigua));
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const norm = s => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9ñ ]+/g, " ").replace(/\s+/g, " ").trim();
function leer(k, d){ try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }catch(e){ return d; } }
function guardar(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} try{ subirCuenta(); }catch(e){} }
let perfil = leer("rp_perfil", {rubros:[], extra:"", excluir:"", region:"", tamano:"5", ticket:""});
let guardadas = leer("rp_guardadas", {});
let hechos = leer("rp_pasos", {});
const INI = 12;   // la lista parte corta: las mejores compras primero, el resto con "Ver más"
let datos = [], resultados = [], mostrar = INI, origen = "", ocultas = 0;
let RES = {}, PRE = {}, DET = {}, CATMAP = {}, DICC_OK = false, motorLocal = false;   // resumenes nocturnos (n8n + IA local) y motor ¿Cumplo? local
const MOTOR_PC = "http://127.0.0.1:8787";
let MOTOR = MOTOR_PC, motorNube = false;
const esperaMotor = () => motorNube ? " En la nube una revisión tarda entre 3 y 8 minutos: puedes seguir navegando y volver." : " Puede tardar unos minutos.";
function tipoDe(codigo){
  const m = /-([A-Z]{1,2}\d?)\d{2}$/.exec(codigo || "");
  const k = m ? m[1] : "";
  return {clave:k, ...(TIPOS[k] || {n:3, t:"Otro tipo"})};
}
function diasPara(fecha){ return fecha ? (new Date(fecha) - Date.now()) / 864e5 : null; }
function fechaCorta(f){ if(!f) return "—"; const d = new Date(f); return d.toLocaleDateString("es-CL",{day:"numeric",month:"short"}) + " " + d.toLocaleTimeString("es-CL",{hour:"2-digit",minute:"2-digit"}); }
function plata(n){ return n ? "$" + Math.round(n).toLocaleString("es-CL") : "No informado"; }

// ---------- Calce ----------
function terminos(){
  const lista = [];
  perfil.rubros.forEach(r => (RUBROS[r] || []).forEach(t => lista.push(t)));
  Buscar.separar(perfil.extra).filter(Boolean).forEach(t => lista.push(t));
  const ts = [...new Set(lista.map(norm))].map(armar);
  // "balones de fútbol" que no aparece en ninguna compra: se busca también por su palabra principal ("balones"),
  // con menos puntaje. Las compras rara vez detallan tanto como escribe el vendedor.
  const extra = [];
  ts.forEach(t => {
    if(t.conceptos.length < 2 || generico(t) || datos.some(d => calza(t, d.texto, d.palabras))) return;
    const cabeza = armar(t.t.split(" ")[0]);
    if(cabeza.t.length >= 4 && !generico(cabeza) && !ts.some(x => x.t === cabeza.t) && !extra.some(x => x.t === cabeza.t)) extra.push({...cabeza, respaldo: true});
  });
  return ts.concat(extra);
}

// ---------- Aprendizaje: señales de uso (solo con cuenta; se guardan como conteos, sin datos de la empresa) ----------
// Guardar una compra = "mis palabras calzan con estos productos"; 👎 = "no calzan"; palabra sin resultados = "no la conozco".
// El diccionario aprende una relación solo cuando la confirman varios vendedores distintos (ver motor/aprender.py).
let noSirve = leer("rp_nosirve", {});
const enviadas = new Set();
function enviarSenales(filas){
  if(!sesion || !filas.length || perfil.aprender === false) return;   // el usuario puede desactivarlo en Mi cuenta
  const nuevas = filas.filter(f => { const k = f.tipo + "|" + f.termino + "|" + (f.clase || ""); if(enviadas.has(k)) return false; enviadas.add(k); return true; });
  if(nuevas.length) sb("/rest/v1/senales", {method: "POST", headers: {"Prefer": "resolution=ignore-duplicates,return=minimal"}, body: JSON.stringify(nuevas)}).catch(() => {});
}
const terminoValido = t => t.length >= 2 && t.length <= 60 && /^[a-z0-9ñ ]+$/.test(t);
function senalDesconocidas(propios){
  const filas = propios.filter(t => terminoValido(t.t) && !Buscar.clasesDe(t, 1).length && !datos.some(d => calza(t, d.texto, d.palabras)))
    .map(t => ({termino: t.t, clase: null, tipo: "desconocido"}));
  enviarSenales(filas);
}

// ---------- Competencia esperada (competencia.json: ofertas que recibieron licitaciones parecidas ya adjudicadas) ----------
let COMP = null;
function competencia(codigo){
  const det = DET[codigo];
  if(!COMP || !det || !det.c) return null;
  let n = 0, suma = 0, pocas = 0;
  for(const c of det.c){ const x = COMP.clases[c]; if(x){ n += x.n; suma += x.med * x.n; pocas += x.pocas * x.n; } }
  return n >= 5 ? {med: Math.round(10 * suma / n) / 10, n, pocas: Math.round(pocas / n)} : null;
}

// ---------- Compra Ágil (datos abiertos mensuales de ChileCompra, solo cifras agregadas) ----------
// No hay Compras Ágiles abiertas en la API pública: se muestra cuánto se pidió el mes pasado en lo que vende el usuario,
// quién compra y los códigos que debe declarar para que los compradores lo inviten a cotizar.
let CA = null;
function pintarCompraAgil(clases){
  const el = $("compraAgil"); if(!el) return;
  const filas = CA ? clases.map(c => [c, CA.clases[c]]).filter(([, x]) => x) : [];
  if(!filas.length){ el.hidden = true; return; }
  const sol = filas.reduce((a, [, x]) => a + x.s, 0);
  const cot = filas.reduce((a, [, x]) => a + x.s * x.cot, 0) / sol;
  const org = new Map(), reg = new Map();
  filas.forEach(([, x]) => { x.org.forEach(([o, n]) => org.set(o, (org.get(o) || 0) + n)); x.reg.forEach(([r, n]) => reg.set(r, (reg.get(r) || 0) + n)); });
  const top = m => [...m].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => esc(k.replace(/^Región (de |del |de la )?/, "")) + " (" + n + ")").join(", ");
  const mes = new Date(CA.mes + "-15").toLocaleDateString("es-CL", {month: "long", year: "numeric"});
  el.hidden = false;
  el.innerHTML = '<h2>Compra Ágil en lo que vendes</h2>' +
    '<div class="nota">Compras menores que los organismos piden directo a proveedores inscritos. Datos de ' + esc(mes) + ' (ChileCompra, datos abiertos).</div>' +
    '<div class="cifras" style="margin-top:10px">' +
    '<div class="cifra"><b>' + sol.toLocaleString("es-CL") + '</b><span>solicitudes en el mes</span></div>' +
    '<div class="cifra"><b>' + cot.toLocaleString("es-CL", {maximumFractionDigits: 1}) + '</b><span>cotizaciones por solicitud (competencia)</span></div>' +
    '<div class="cifra"><b>' + plata(filas.sort((a, b) => b[1].s - a[1].s)[0][1].monto) + '</b><span>monto típico adjudicado</span></div></div>' +
    '<p class="nota" style="margin:10px 0 4px"><b>Quiénes más piden:</b> ' + top(org) + '<br><b>Dónde:</b> ' + top(reg) + '</p>' +
    '<p class="nota" style="margin:6px 0 0"><b>Para que te inviten a cotizar</b>, declara estos rubros en tu registro de proveedor de Mercado Público: ' +
    filas.slice(0, 5).map(([c]) => "<b>" + esc(c) + "</b>").join(", ") + '. Los compradores envían las Compras Ágiles a quienes tienen esos rubros.</p>';
}

// Si el vendedor escribió mal una palabra, se le dice cómo la entendimos (y puede corregirla él).
function avisarCorrecciones(){
  const el = $("corregido"); if(!el) return;
  const c = [...Buscar.correcciones].filter(([w]) => norm(perfil.extra).split(" ").includes(w));
  el.textContent = c.length ? "Entendimos " + c.map(([w, x]) => "«" + w + "» como «" + x + "»").join(", ") + "." : "";
}

// Qué productos de Mercado Público entendió Apto (sirve también para saber qué códigos ONU declarar como proveedor).
function avisarClases(){
  const el = $("clases"); if(!el) return;
  const propios = Buscar.separar(perfil.extra).filter(Boolean).map(armar); // solo lo que escribió el vendedor, no las listas de rubros
  const vistos = new Map();
  const quitadas = new Set(perfil.noCats || []);
  for(const r of Buscar.clasesDePerfil(propios, 3)) if(!quitadas.has(r.c)) vistos.set(r.c, r.nombre);
  clasesVistas = [...vistos.values()];
  pintarCompraAgil([...vistos.keys()]);
  clearTimeout(avisarClases.t); avisarClases.t = setTimeout(() => senalDesconocidas(propios), 4000); // cuando deja de escribir
  // cada categoría con una ✕: si Apto entendió mal ("transporte aéreo" para un dueño de buses), el vendedor la quita
  const lista = [...vistos].slice(0, 10);
  el.innerHTML = lista.length ? "Según el catálogo de Mercado Público, vendes: " + lista.map(([c, n]) => '<span class="catq">' + esc(n) +
    ' <button type="button" data-quitar="' + esc(c) + '" aria-label="Quitar ' + esc(n) + '" title="No vendo esto">✕</button></span>').join(" ") +
    (vistos.size > 10 ? " y " + (vistos.size - 10) + " más." : "") +
    (quitadas.size ? ' <button type="button" class="enlace" data-reponer="1">Volver a mostrar las ' + quitadas.size + " que quité</button>" : "") : "";
}

// Por palabras, con variantes, abreviaturas, errores de escritura y sinónimos de compras públicas (ver buscar.js).
const armar = t => Buscar.armar(t);
const calza = (term, texto, palabras) => Buscar.calza(term, texto, palabras);
function calcular(){
  Buscar.correcciones.clear();
  const ts = terminos();
  avisarCorrecciones();
  const no = Buscar.separar(perfil.excluir).filter(Boolean).map(armar);
  const tope = +perfil.tamano;
  const cats = misCategorias(ts), segsMios = new Set([...cats].map(c => String(c).slice(0, 2)));
  avisarClases();
  resultados = [];
  for(const d of datos){
    const dias = diasPara(d.cierre);
    if(dias !== null && dias < 0) continue;
    if(d.tipo.n > tope) continue;
    if(perfil.vistaGuardadas){ if(guardadas[d.codigo]) resultados.push({...d, dias, pts:0, hits:[]}); continue; }
    if(noSirve[d.codigo]) continue;   // el vendedor dijo que no le sirve
    if(+perfil.plazo && dias !== null && dias > +perfil.plazo) continue; // filtro "cierra en"
    if(!ts.length) continue;
    if(no.some(t => calza(t, d.texto, d.palabras))) continue;
    const ia = RES[d.codigo], porRubro = !!(ia && perfil.rubros.includes(ia.rubro)); // la IA nocturna clasifico el rubro
    const det = DET[d.codigo], porCat = !!(det && det.c && det.c.some(c => cats.has(c))); // C: categoría de producto
    // B: nombre + descripción + productos. Una palabra genérica sola ("mantenimiento") cuenta solo si la compra es de su rubro
    const enMiSector = !!(det && det.c && det.c.some(c => segsMios.has(String(c).slice(0, 2))));
    // la búsqueda por palabra principal ("uniformes" de "uniformes deportivos") solo vale dentro de su sector
    const hits = ts.filter(t => calza(t, d.texto, d.palabras) && (porCat || porRubro || !generico(t)) && (!t.respaldo || porCat || enMiSector));
    // una compra claramente de otro sector (sus categorías no tocan ningún rubro del vendedor) no entra por una palabra
    // suelta: "balones" de un deportista no es "balón para procedimiento" de un hospital
    if(!porCat && !porRubro && hits.length && segsMios.size && det && det.c && det.c.length && !det.c.some(c => segsMios.has(String(c).slice(0, 2))) && !hits.some(h => h.frase)) continue;
    if(!hits.length && !porRubro && !porCat) continue;
    // región del comprador (la guarda el proceso automático de detalles): las de su región van primero
    const reg = det && det.r ? det.r : "", enRegion = !!(perfil.region && reg && norm(reg) === norm(perfil.region));
    if(perfil.soloRegion && perfil.region && reg && !enRegion) continue;
    const comp = competencia(d.codigo);
    // Lo que el vendedor escribió pesa más que cualquier extra: la región, el tamaño y la poca competencia solo desempatan entre compras
    // que ya calzan por su nombre (antes una compra "de tu región" sin ninguna palabra tuya podía quedar sobre una que sí las tenía).
    const hay = hits.length > 0;
    const enNombre = hay && hits.some(h => !h.respaldo && calza(h, d.tn, d.pn));   // lo que buscas está en el título de la compra: va antes que las que solo lo mencionan
    const pts = hits.reduce((a, h) => a + (h.respaldo ? 1 : h.frase ? 3 : 2), 0) + (enNombre ? 6 : 0) + (hay ? 3 : 0) + (porRubro ? 3 : 0) + (porCat ? (hay ? 4 : 2) : 0) +
      (hay ? (d.tipo.n <= 2 ? 1 : 0) + (comp && comp.med <= 2 ? 1 : 0) + (enRegion ? 3 : 0) : (enRegion ? 1 : 0));
    // calidad del calce: 3 = coincide el nombre/descripción Y la categoría o el rubro; 2 = solo las palabras; 1 = solo categoría o rubro (sin ninguna palabra tuya)
    const calidad = hay && (porCat || porRubro) ? 3 : hay ? 2 : 1;
    resultados.push({...d, dias, pts, hits, porCat, comp, reg, enRegion, calidad});
  }
  const porCierre = (a, b) => (a.dias ?? 999) - (b.dias ?? 999);
  const porCompetencia = (a, b) => ((a.comp ? a.comp.med : 99) - (b.comp ? b.comp.med : 99)) || b.pts - a.pts;
  const orden = $("orden").value;
  ocultas = 0;
  if(!perfil.vistaGuardadas && !perfil.todas){   // por defecto solo lo que calza bien (si hay al menos 5); "Ver también" muestra el resto
    for(const nivel of [3, 2]){ const buenas = resultados.filter(r => r.calidad >= nivel); if(buenas.length >= 5){ ocultas = resultados.length - buenas.length; resultados = buenas; break; } }
  }
  resultados.sort(perfil.vistaGuardadas || orden === "cierre" ? porCierre : orden === "competencia" ? porCompetencia : (a, b) => b.pts - a.pts || porCierre(a, b));
}

// ---------- Pintar ----------
function resaltar(nombre, hits){
  let h = esc(nombre);
  hits.flatMap(t => t.conceptos.flat()).forEach(a => {
    const base = a.multi ? a.w : a.raiz;
    const patron = base.replace(/[aeiounñ]/g, c => ({a:"[aá]",e:"[eé]",i:"[ií]",o:"[oó]",u:"[uúü]",n:"[nñ]","ñ":"[nñ]"}[c])).replace(/ /g, "\\s+");
    try{ h = h.replace(new RegExp("(^|[^\\p{L}])(" + patron + "[\\p{L}]*)", "giu"), "$1<mark>$2</mark>"); }catch(e){}
  });
  return h;
}
function etiquetaCierre(dias){
  if(dias === null) return ["gr", "sin fecha"];
  if(dias < 1) return ["ro", "cierra hoy"];
  if(dias < 3) return ["al", "quedan " + Math.floor(dias) + " d"];
  return ["ok", "quedan " + Math.floor(dias) + " días"];
}

// En el celular la lista queda debajo del formulario: un botón flotante avisa que hay compras y lleva a ellas.
function botonResultados(){
  const b = $("irResultados"); if(!b) return;
  const lista = $("lista"), visible = lista && lista.getBoundingClientRect().top < innerHeight * 0.8;
  const n = perfil.vistaGuardadas ? 0 : resultados.length;
  const m = document.querySelector("main[data-vista]");
  b.hidden = !n || visible || innerWidth > 860 || (m && m.dataset.vista === "oportunidades");
  b.textContent = "Ver " + n.toLocaleString("es-CL") + (n === 1 ? " compra para ti ↓" : " compras para ti ↓");
}
addEventListener("scroll", () => botonResultados(), {passive: true});
document.addEventListener("click", e => { const t = e.target.closest && e.target.closest("[data-todas]"); if(t){ perfil.todas = t.dataset.todas === "1"; cambio(); return; } if(e.target.id === "irResultados"){ verVista("oportunidades"); scrollTo({top: 0}); } });
addEventListener("resize", () => botonResultados());
function pintar(){
  calcular();
  setTimeout(botonResultados, 0);
  const semana = resultados.filter(r => r.dias !== null && r.dias <= 7).length;
  const chicas = resultados.filter(r => r.tipo.n <= 2).length;
  $("cifras").innerHTML =
    cifra(datos.length.toLocaleString("es-CL"), "licitaciones abiertas hoy") +
    cifra(resultados.length.toLocaleString("es-CL"), "sirven para tu negocio") +
    cifra(semana, "cierran en 7 días") +
    cifra(chicas, "de tamaño pyme (hasta 1.000 UTM)");
  pintarNegocio();
  try{ pintarDonde(); }catch(e){}   // prueba se declara más abajo
  const L = $("lista");
  const info = $("calceInfo");
  if(info) info.innerHTML = perfil.vistaGuardadas ? "" : ocultas ? 'Te mostramos las <b>' + resultados.length + '</b> que más te sirven. <button type="button" class="enlace" data-todas="1">Ver también las ' + ocultas + " que te sirven menos</button>" :
    perfil.todas && resultados.length ? 'Mostrando todas, de la que más te sirve a la que menos. <button type="button" class="enlace" data-todas="0">Ver solo las que más te sirven</button>' : "";
  if(!datos.length){ L.innerHTML = '<div class="vacio">No se pudieron cargar licitaciones. Revisa tu conexión y recarga.</div>'; return; }
  if(!resultados.length){
    L.innerHTML = '<div class="vacio">' + (perfil.vistaGuardadas ? "Aún no guardas ninguna oportunidad." :
      (perfil.rubros.length || perfil.extra.trim() ? "Hoy no hay licitaciones abiertas que calcen. Prueba agregando otro rubro o producto." : "Elige un rubro o escribe lo que vendes para empezar.")) + "</div>";
    $("mas").hidden = true; return;
  }
  L.innerHTML = resultados.slice(0, mostrar).map(r => {
    const [cl, tx] = etiquetaCierre(r.dias);
    return '<article class="op" tabindex="0" role="button" data-c="' + esc(r.codigo) + '">' +
      "<div><h3>" + (guardadas[r.codigo] ? "★ " : "") + resaltar(r.nombre, r.hits) + "</h3>" +
      '<div class="meta"><span class="et gr">' + esc(r.codigo) + '</span><span class="et">' + esc(r.tipo.t) + "</span>" + (RES[r.codigo] ? '<span class="et">En simple</span>' : "") + (r.enRegion ? '<span class="et region">En tu región</span>' : r.reg ? '<span class="et">' + esc(r.reg) + "</span>" : "") + (r.hits.length ? '<span class="et calza">Coincide: «' + esc(r.hits.slice(0, 2).map(h => h.t || h.w || "").filter(Boolean).join("», «")) + '»</span>' : "") + (r.porCat ? '<span class="et">Coincide por categoría</span>' : "") + (r.comp && r.comp.med <= 2 ? '<span class="et poca">Poca competencia</span>' : "") + "</div></div>" +
      '<div class="cierre"><b>' + (r.cierre ? new Date(r.cierre).toLocaleDateString("es-CL",{day:"numeric",month:"short"}) : "—") + '</b><span class="et ' + cl + '">' + tx + "</span></div></article>";
  }).join("");
  $("mas").hidden = resultados.length <= mostrar;
  $("mas").textContent = "Ver más (" + (resultados.length - mostrar) + " restantes)";
}

// ---------- A. El negocio en plata y B. lo que Apto hace por ti ----------
// Monto de cada compra: el informado por el comprador; si no hay, el mínimo de su tramo (cálculo conservador).
const UTM_CLP = 69000, UF_CLP = 41378;   // UF del 21-11-2026 (SII); la UTM es aproximada; el precio real se calcula al momento de cobrar
const MINIMO_TRAMO = {1: 20, 2: 100, 3: 1000, 4: 2000, 5: 5000};   // UTM
function montoDe(r){ const det = DET[r.codigo]; return (det && det.m) || (MINIMO_TRAMO[r.tipo.n] || 100) * UTM_CLP; }
function millones(n){ return n >= 1e9 ? "$" + (n / 1e9).toLocaleString("es-CL", {maximumFractionDigits: 1}) + " mil millones" : n >= 1e6 ? "$" + (n / 1e6).toLocaleString("es-CL", {maximumFractionDigits: 1}) + " millones" : "$" + Math.round(n).toLocaleString("es-CL"); }
function pintarNegocio(){
  const el = $("negocio"); if(!el) return;
  if(perfil.vistaGuardadas || !resultados.length){ el.innerHTML = ""; return; }
  const montos = resultados.map(montoDe).sort((a, b) => a - b);
  const total = montos.reduce((a, b) => a + b, 0), tipico = montos[Math.floor(montos.length / 2)];
  const planApto = 0.5 * UF_CLP;   // Plan Apto: 0,5 UF al mes (5 UF al año)
  let logueado = false; try{ logueado = !!sesion; }catch(e){} // sesion se declara más abajo
  el.innerHTML = '<div class="negocio"><p class="grande">💰 Hoy hay ' + resultados.length.toLocaleString("es-CL") + (resultados.length === 1 ? " compra abierta" : " compras abiertas") + " para ti, por al menos " + millones(total) + ".</p>" +
    "<p>Una compra de tamaño típico para ti vale unos <b>" + millones(tipico) + "</b>. El Plan Apto cuesta 0,5 UF al mes (unos " + millones(planApto) + "): " +
      (planApto / tipico < 0.01 ? "<b>menos del 1 % de una sola compra</b>." : "<b>el " + Math.ceil(100 * planApto / tipico) + " % de una sola compra</b>.") + "</p>" +
    '<p class="nota" style="margin-top:6px">Montos informados por los compradores o, si no los publican, el mínimo de cada tramo de tamaño (cálculo conservador).</p></div>' +
    '<details class="porti"' + (leer("rp_porti_visto", false) ? "" : " open") + '><summary>Lo que Apto hace por ti</summary><ul>' +
    '<li><span class="ic">📩</span><div><b>Pronto te avisará cada mañana por correo</b> de las compras nuevas que te sirven, para que no tengas que entrar a buscar.<br>' +
      (logueado ? '<span class="nota">Tus avisos se configuran en "Mi cuenta".</span>' : '<button type="button" class="sec" id="activarAvisos">Activar avisos por correo</button>') + "</div></li>" +
    '<li><span class="ic">📅</span><div><b>Te recuerda los plazos.</b> Guarda una compra (☆) y toca "Agregar todos los plazos a mi calendario": tu teléfono te avisa antes de cada fecha.</div></li>' +
    '<li><span class="ic">💲</span><div><b>Te dice cuánto cobrar.</b> En cada compra ves a cuánto se adjudicó ese mismo producto antes, y en la campana 🔔 cuánto bajo el presupuesto ofertan los que ganan.</div></li>' +
    '<li><span class="ic">✅</span><div><b>Te dice si cumples</b> con ¿Cumplo?: subes la ficha técnica y te muestra qué te falta escribir para que no te rechacen.</div></li>' +
    '<li><span class="ic">🧭</span><div><b>¿Es tu primera vez?</b> <a href="guia.html">Lee cómo hacer tu primera oferta, paso a paso</a>.</div></li></ul></details>';
  const det = el.querySelector(".porti"); if(det) det.ontoggle = () => { if(!det.open) guardar("rp_porti_visto", true); };
  const b = $("activarAvisos");
  if(b) b.onclick = () => { verVista("negocio"); const c = $("correo") || $("cuenta"); if(c){ c.scrollIntoView({behavior: "smooth", block: "center"}); if(c.focus) setTimeout(() => c.focus(), 400); } };
}
const cifra = (n, t) => '<div class="cifra"><b>' + n + "</b><span>" + t + "</span></div>";
function plan(d, base){
  const F = d.Fechas || {};
  const pasos = [
    ["Leer las bases y los anexos completos", "Están en la ficha de Mercado Público."],
    ["Enviar mis dudas en el foro de preguntas", F.FechaFinal ? "Hasta el " + fechaCorta(F.FechaFinal) : "Revisa el plazo en la ficha."],
    ["Leer las respuestas del comprador", F.FechaPubRespuestas ? "Se publican el " + fechaCorta(F.FechaPubRespuestas) : ""],
    ["Verificar que estoy hábil en el Registro de Proveedores", "Sin deudas previsionales ni tributarias que inhabiliten."],
    ["Calcular costos y precio de la oferta", d.MontoEstimado ? "Presupuesto estimado del comprador: " + plata(d.MontoEstimado) : "El comprador no publicó presupuesto."],
    ["Completar anexos y declaración jurada", "Usa los formatos que entregan las bases."],
    ["Subir la oferta y confirmar el envío", "Cierre: " + fechaCorta(F.FechaCierre || base.cierre) + " — no lo dejes para la última hora"]
  ];
  if(F.FechaVisitaTerreno) pasos.splice(1, 0, ["Asistir a la visita a terreno", fechaCorta(F.FechaVisitaTerreno)]);
  const h = hechos[base.codigo] || {};
  return '<ul class="pasos">' + pasos.map((p, i) => '<li><input type="checkbox" id="p' + i + '" data-i="' + i + '"' + (h[i] ? " checked" : "") + '><label for="p' + i + '" style="margin:0;font-weight:400;font-size:inherit">' + esc(p[0]) + (p[1] ? "<small>" + esc(p[1]) + "</small>" : "") + "</label></li>").join("") + "</ul>";
}
function abrir(codigo){ location.href = "facil.html#c=" + encodeURIComponent(codigo); }

// Espera el resultado de un trabajo del motor (catálogo, ¿Cumplo?, productos). Si el motor se reinició (404), dejó de responder
// o tarda demasiado, termina con un mensaje claro en vez de quedar girando para siempre.
async function esperarTrabajo(ruta, id, out){
  const t0 = Date.now(); let fallos = 0;
  for(;;){
    await new Promise(ok => setTimeout(ok, 2500));
    let e;
    try{
      const r = await fetch(MOTOR + ruta + id);
      e = r.status === 404 ? {listo: true, error: "El motor de Apto se reinició y perdió tu revisión. Vuelve a intentarlo."} : await r.json();
      fallos = 0;
    }catch(err){ if(++fallos >= 4) throw new Error("Se perdió la conexión con el motor de Apto. Vuelve a intentarlo en un momento."); continue; }
    if(e.listo) return e;
    if(Date.now() - t0 > 20 * 60e3) throw new Error("La revisión tardó demasiado. Vuelve a intentarlo.");
    out.innerHTML = '<p class="nota">' + esc(e.paso || "Procesando…") + esperaMotor() + "</p>";
  }
}

// ---------- Mis productos y revisión "¿Cumplo?" ----------
let catalogo = leer("rp_catalogo", []);
function pintarCatalogo(){
  $("catalogo").innerHTML = catalogo.map(p => '<div class="prod"><div><b>' + esc(p.nombre) + "</b><small>" + esc(p.caract.slice(0, 110)) + (p.caract.length > 110 ? "…" : "") + "</small><small>" +
    (p.garantia !== "" ? "Garantía " + esc(p.garantia) + " meses" : "Sin garantía indicada") + " · " + (p.entrega !== "" ? "entrega en " + esc(p.entrega) + " días" : "sin plazo indicado") + '</small></div><button class="sec" data-id="' + esc(p.id) + '" aria-label="Quitar ' + esc(p.nombre) + '">Quitar</button></div>').join("");
}

// ---------- Carga ----------
function preparar(filas){
  datos = filas.map(f => { const t = Buscar.expandir(norm(f[1])); return {codigo:f[0], nombre:f[1] || "", cierre:f[2], texto:t, palabras:t.split(" "), tn:t, pn:t.split(" "), tipo:tipoDe(f[0])}; });   // tn/pn: solo el nombre (para dar más peso a lo que está en el título)
  enriquecer();
}

// Forma B del radar: además del nombre, calza con la descripción y los productos de la compra (detalles.json, nocturno)
// y con el resumen de la IA. Medido con 999 licitaciones adjudicadas: el nombre solo encuentra 25 %, B 67 %, B o C 72 %.
function enriquecer(){
  for(const d of datos){
    const x = DET[d.codigo], r = RES[d.codigo];
    if(!x && !r) continue;
    const t = Buscar.expandir(norm(d.nombre + " " + (x ? x.t : "") + " " + (r ? (r.resumen || "") + " " + (r.piden || []).join(" ") : "")));
    d.texto = t; d.palabras = t.split(" ");
  }
  Buscar.vocabulario(datos.map(d => d.palabras)); // vocabulario real para corregir errores de escritura
}

// Palabras que por sí solas no dicen qué vende alguien ("mantenimiento", "servicios municipales", "venta")
const GENERICAS = /^(insum|materia|equip|articul|product|servici|vari|otro|general|element|venta|vend|arriend|alquil|manten|repar|disen|empres|ofici|person|event|municip|tecnic|soport)/;   // por raíz
const generico = t => t.conceptos.every(alts => !/ /.test(alts[0].w || "") && GENERICAS.test(alts[0].raiz || alts[0].w));   // una frase de varias palabras («insumos médicos») no es genérica aunque empiece con una palabra genérica

// Forma C: categorías de producto de Mercado Público (código ONU) que calzan con lo que vende el usuario.
// Salen de las palabras de su perfil (comparadas con los productos adjudicados de cada categoría) y de su catálogo por RUT.
let clasesVistas = [];
function misCategorias(ts){
  const s = new Set(perfil.cats || []);
  if(!ts.length) return s;
  if(DICC_OK){
    // Diccionario oficial de Mercado Público + palabras reales de compradores (diccionario.json)
    for(const r of Buscar.clasesDePerfil(ts)) s.add(r.c); // con el contexto de todo lo que escribió (ver buscar.js)
    // y además el mapa aprendido de compras adjudicadas (abajo): juntos encuentran más (medido: 52 % vs 26 % solo diccionario)
  }
  // cada concepto del vendedor (con sus sinónimos) se compara con los productos de cada categoría;
  // las palabras genéricas ("insumos", "equipos") no definen una categoría por sí solas
  // y cada término debe calzar ENTERO (todos sus conceptos): antes bastaba una palabra suelta y "eventos" o "personal"
  // traían categorías de otro rubro (medido con clientes simulados, 2026-11-20)
  const utiles = ts.map(t => t.conceptos.filter(alts => !alts[0].exacto && !GENERICAS.test(alts[0].raiz || alts[0].w))).filter(cs => cs.length && cs.length <= 3);
  // del mapa de adjudicadas solo entran categorías de un rubro que el diccionario ya reconoce para este vendedor
  const segs = new Set([...s].map(c => String(c).slice(0, 2)));
  for(const [c, pal] of Object.entries(CATMAP)){
    const txt = pal.slice(0, 6).join(" "), ps = pal.slice(0, 6);
    if((!segs.size || segs.has(c.slice(0, 2))) && utiles.some(cs => cs.every(alts => alts.some(a => Buscar.calzaAlt(a, txt, ps))))) s.add(c);
  }
  (perfil.noCats || []).forEach(c => s.delete(c)); // las que el vendedor quitó con la ✕
  return s;
}
async function cargar(){
  const copia = window.SNAPSHOT;
  if(copia && copia.listado){ preparar(copia.listado); origen = "Copia guardada del " + new Date(copia.fecha).toLocaleString("es-CL",{dateStyle:"medium",timeStyle:"short"}); avisar(); pintar(); }
  // enlace directo a una compra (lo usan los correos de aviso): ?c=código
  const cDirecto = new URLSearchParams(location.search).get("c");
  if(cDirecto && datos.some(d => d.codigo === cDirecto)) setTimeout(() => abrir(cDirecto), 600);
  try{
    const ctl = new AbortController(); const reloj = setTimeout(() => ctl.abort(), 45000);
    const r = await fetch(API + "?estado=activas&ticket=" + TICKET_PRUEBA, {signal: ctl.signal});
    clearTimeout(reloj);
    const j = await r.json();
    if(j.Listado && j.Listado.length){ preparar(j.Listado.map(x => [x.CodigoExterno, x.Nombre, x.FechaCierre])); origen = "Datos en vivo de Mercado Público, " + new Date().toLocaleTimeString("es-CL",{hour:"2-digit",minute:"2-digit"}); }
  }catch(e){ if(!datos.length) origen = "Sin conexión con Mercado Público"; }
  avisar(); pintar();
}
function avisar(){
  // si la API en vivo no respondió y la copia guardada es vieja, se avisa (la copia se renueva cada 4 horas)
  const copia = window.SNAPSHOT, horas = copia && copia.fecha ? (Date.now() - new Date(copia.fecha)) / 36e5 : 0;
  const viejo = origen.startsWith("Copia") && horas > 12 ? " ⚠ Los datos tienen " + Math.round(horas) + " horas: pueden faltar compras nuevas." : "";
  $("fuente").textContent = origen + ". Fuente: API pública de ChileCompra." + viejo;
  $("fuente").style.color = viejo ? "var(--rojo, #B83A2B)" : "";
  const sello = $("sello");   // junto al contador de la portada: cuándo se actualizaron los datos
  if(sello){
    const enVivo = origen.startsWith("Datos en vivo"), f = enVivo ? new Date() : (copia && copia.fecha ? new Date(copia.fecha) : null);
    if(f && !isNaN(f)){
      const hoy = f.toDateString() === new Date().toDateString(), hora = f.toLocaleTimeString("es-CL", {hour: "2-digit", minute: "2-digit", hour12: false});
      sello.innerHTML = "Actualizado " + (hoy ? "hoy a las " + hora : f.toLocaleDateString("es-CL", {day: "numeric", month: "short"}) + ", " + hora) + " · cada 4 h · " + '<a href="estado.html">ver estado</a>';
    }
  }
  const n = datos.filter(d => { const x = diasPara(d.cierre); return x === null || x >= 0; }).length;
  $("hnum").dataset.meta = n;
  if($("tnum").classList.contains("in") || !visto) contar($("hnum"), n);
}

// ---------- Portada: aparicion al hacer scroll y contador ----------
function contar(el, n){
  const ini = +(el.dataset.v || 0); el.dataset.v = n;
  if(matchMedia("(prefers-reduced-motion: reduce)").matches || ini === n){ el.textContent = n.toLocaleString("es-CL"); return; }
  const t0 = performance.now(), dur = 1600;
  const paso = t => { const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = Math.round(ini + (n - ini) * e).toLocaleString("es-CL"); if(p < 1) requestAnimationFrame(paso); };
  requestAnimationFrame(paso);
}
const visto = "IntersectionObserver" in window ? new IntersectionObserver(es => es.forEach(e => {
  if(!e.isIntersecting) return;
  e.target.classList.add("in"); visto.unobserve(e.target);
  if(e.target.id === "tnum" && $("hnum").dataset.meta) contar($("hnum"), +$("hnum").dataset.meta);
}), {threshold: .15, rootMargin: "0px 0px -40px 0px"}) : null;
document.querySelectorAll(".rv").forEach(el => visto ? visto.observe(el) : el.classList.add("in"));

// Respaldo: lo que ya esta en pantalla aparece al cargar, y si el navegador no avisa del scroll, se muestra todo.
requestAnimationFrame(() => requestAnimationFrame(() => document.querySelectorAll(".rv").forEach(el => { if(el.getBoundingClientRect().top < innerHeight) el.classList.add("in"); })));
function mostrarTodo(){ document.querySelectorAll(".rv:not(.in)").forEach(el => el.classList.add("in")); if($("hnum").dataset.meta) contar($("hnum"), +$("hnum").dataset.meta); }
let quietos = 0;
addEventListener("scroll", () => { clearTimeout(quietos); quietos = setTimeout(() => document.querySelectorAll(".rv:not(.in)").forEach(el => { if(el.getBoundingClientRect().top < innerHeight - 40){ el.classList.add("in"); if(el.id === "tnum" && $("hnum").dataset.meta) contar($("hnum"), +$("hnum").dataset.meta); } }), 120); }, {passive: true});
setTimeout(() => { if(!document.querySelector(".rv.in")) mostrarTodo(); }, 3000);
let espera;
function cambio(){ const {vistaGuardadas, ...p} = perfil; guardar("rp_perfil", p); mostrar = INI; clearTimeout(espera); espera = setTimeout(pintar, 180); }

// ---------- Mi cuenta: acceso con código de un solo uso por correo (Supabase Auth, sin contraseña) ----------
// El código llega al correo, vence en 10 minutos y sirve una vez. Cada empresa solo puede leer y escribir su propia
// fila (reglas RLS en la base de datos). La clave publicable es pública por diseño: no da acceso a datos de nadie.
const SB = "https://izxhfajflqmfhgligblu.supabase.co", SB_KEY = "sb_publishable_bhXkro91FvseczW7qIU0bw_W2psbU40";
let sesion = leer("apto_sesion", null), subida = 0;
async function sb(ruta, opciones = {}, conSesion = true){
  if(conSesion && sesion && Date.now() > sesion.vence - 60e3) await renovar();
  const h = {"apikey": SB_KEY, "Content-Type": "application/json", ...(opciones.headers || {})};
  if(conSesion && sesion) h.Authorization = "Bearer " + sesion.access_token;
  const r = await fetch(SB + ruta, {...opciones, headers: h});
  const txt = await r.text(); let j = null; try{ j = txt ? JSON.parse(txt) : null; }catch(e){}
  if(!r.ok) throw new Error((j && (j.msg || j.message || j.error_description)) || "Error " + r.status);
  return j;
}
function guardarSesion(j){
  sesion = j ? {access_token: j.access_token, refresh_token: j.refresh_token, vence: Date.now() + (j.expires_in || 3600) * 1000, correo: (j.user || {}).email || (sesion || {}).correo, id: (j.user || {}).id || (sesion || {}).id} : null;
  try{ sesion ? localStorage.setItem("apto_sesion", JSON.stringify(sesion)) : localStorage.removeItem("apto_sesion"); }catch(e){}
}
async function renovar(){
  try{ guardarSesion(await sb("/auth/v1/token?grant_type=refresh_token", {method: "POST", body: JSON.stringify({refresh_token: sesion.refresh_token})}, false)); }
  catch(e){ guardarSesion(null); pintarCuenta(); }
}
const datosCuenta = () => { const {vistaGuardadas, ticket, ...p} = perfil; return {perfil: p, catalogo, guardadas, pasos: hechos}; };   // el ticket de la API queda solo en este navegador
function subirCuenta(){
  if(!sesion) return;
  clearTimeout(subida);
  subida = setTimeout(() => sb("/rest/v1/cuentas", {method: "POST", headers: {"Prefer": "resolution=merge-duplicates,return=minimal"},
    body: JSON.stringify({user_id: sesion.id, ...datosCuenta()})}).then(() => nota("Guardado en tu cuenta.")).catch(e => nota("No se pudo guardar en tu cuenta: " + e.message)), 1500);
}
async function bajarCuenta(){
  const filas = await sb("/rest/v1/cuentas?select=perfil,catalogo,guardadas,pasos,avisos");
  if(filas && filas.length){
    const c = filas[0];
    avisosPref = c.avisos || "diario"; if($("avisosOk")) $("avisosOk").checked = avisosPref === "diario";
    const ticket = perfil.ticket; perfil = {...perfil, ...c.perfil, ticket}; catalogo = c.catalogo || []; guardadas = c.guardadas || {}; hechos = c.pasos || {};
    try{ localStorage.setItem("rp_perfil", JSON.stringify(perfil)); localStorage.setItem("rp_catalogo", JSON.stringify(catalogo)); localStorage.setItem("rp_guardadas", JSON.stringify(guardadas)); localStorage.setItem("rp_pasos", JSON.stringify(hechos)); }catch(e){}
    ["extra","excluir","region","tamano"].forEach(k => $(k).value = perfil[k] || (k === "tamano" ? "5" : ""));
    document.querySelectorAll("#rubros .chip").forEach(b => b.setAttribute("aria-pressed", perfil.rubros.includes(b.textContent)));
    pintarCatalogo(); pintar();
    nota("Recuperamos tus datos guardados.");
  } else { subirCuenta(); nota("Tu catálogo y tus compras guardadas ahora quedan en tu cuenta."); }
}
const nota = t => { const n = $("cuentaNota"); if(n) n.textContent = t; };
let avisosPref = "diario";   // los avisos por correo vienen marcados por defecto; la persona puede desmarcarlos cuando quiera

// ---------- Entrada por plan: la herramienta se abre al elegir un plan e ingresar los datos ----------
// (Solo es la puerta de entrada de la página; el límite de revisiones ¿Cumplo? lo exige el servidor.)
const NOMBRES_PLAN = {gratis: "Plan Gratis", radar: "Plan Radar", apto: "Plan Apto"};
const entradaAbierta = () => $("entrada").classList.contains("abierta");
function cerrarEntrada(){ const E = $("entrada"); E.classList.remove("abierta"); E.inert = true; }
function desbloquear(conScroll){
  const H = $("herramienta"); if(!H || !H.hidden) return;
  H.hidden = false; cerrarEntrada();
  const lado = document.querySelector('main section.tarjeta[aria-label="Perfil de mi negocio"]'), titulo = lado && lado.querySelector("h2");
  if(titulo) titulo.insertAdjacentElement("afterend", $("cuenta"));   // "Mi cuenta" vuelve a su lugar en la columna
  pintar();
  if(conScroll) setTimeout(() => $("app").scrollIntoView({behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start"}), 60);
}
function irAlPanel(plan){
  if(!NOMBRES_PLAN[plan]) plan = "gratis";
  const g = document.querySelector(".planes");
  location.href = "facil.html#plan=" + plan + (g && g.dataset.ciclo === "anio" ? "&ciclo=anio" : "");
}

// Pestañas del panel en pantallas angostas (en escritorio se ven las dos columnas)
function verVista(v){
  const m = document.querySelector("main[data-vista]"); if(!m) return;
  m.dataset.vista = v;
  document.querySelectorAll("#apTabs button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.vista === v)));
}
document.addEventListener("click", e => { const b = e.target.closest && e.target.closest(".plan-btn"); if(b) irAlPanel(b.dataset.plan);
  const cc = e.target.closest && e.target.closest(".ciclo button"); if(cc){   // Mensual / Anual
    const g = document.querySelector(".planes"); if(g) g.dataset.ciclo = cc.dataset.ciclo;
    document.querySelectorAll(".ciclo button").forEach(x => { const on = x === cc; x.classList.toggle("on", on); x.setAttribute("aria-pressed", on); });
    try{ localStorage.setItem("apto_ciclo", cc.dataset.ciclo); }catch(_){}
  } });

// ---------- Plan gratis: 5 revisiones ¿Cumplo? por empresa (RUT) ----------
// El conteo vive en Supabase (funciones registrar_empresa / consumir_cumplo): una prueba por RUT, y el motor la descuenta con tu sesión.
const rutLimpio = t => String(t).toUpperCase().replace(/[^0-9K]/g, "");
function rutOk(t){
  const n = rutLimpio(t), cuerpo = n.slice(0, -1), dv = n.slice(-1);
  if(!/^\d{7,8}$/.test(cuerpo)) return false;
  let sum = 0, m = 2; for(let i = cuerpo.length - 1; i >= 0; i--){ sum += +cuerpo[i] * m; m = m === 7 ? 2 : m + 1; }
  const r = 11 - (sum % 11); return (r === 11 ? "0" : r === 10 ? "K" : String(r)) === dv;
}
const rutBonito = t => { const n = rutLimpio(t); return n.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "-" + n.slice(-1); };
let prueba = null;
async function cargarPrueba(){
  const D = $("prueba"); if(!D || !sesion) return;
  try{ prueba = await sb("/rest/v1/rpc/estado_prueba", {method: "POST", body: "{}"}); }catch(e){ D.innerHTML = ""; return; }
  pintarDonde();
  const abre = prueba.registrada || prueba.plan === "apto";
  if(abre) desbloquear(entradaAbierta());
  // con sesión pero sin RUT no se abre nada solo: el panel se despliega únicamente cuando la persona aprieta un plan
  if(prueba.plan === "apto"){ panelApto(D); return; }
  if(prueba.registrada){
    const r = prueba.restante;
    D.innerHTML = '<div class="caja-prueba"><b>Plan gratis</b> · ' + (r > 0 ? "te quedan <b>" + r + " de 5</b> revisiones ¿Cumplo?." : "usaste tus 5 revisiones ¿Cumplo?. Con el plan Apto las tienes sin límite.") + "</div>"; return;
  }
  D.innerHTML = '<div class="caja-prueba"><b>Plan gratis: 5 revisiones ¿Cumplo?</b><p class="nota" style="margin:4px 0 8px">Registra el RUT de tu empresa, el mismo con el que ofertas. Hay una prueba gratis por empresa.</p>' +
    '<label for="rutEmp">RUT de tu empresa</label><input id="rutEmp" autocomplete="off" inputmode="text" maxlength="12" placeholder="76.123.456-7">' +
    '<div class="acciones" style="margin-top:8px"><button class="principal" id="verRut">Verificar mi empresa</button></div><p class="nota" id="rutNota" aria-live="polite"></p></div>';
  const nota2 = t => { $("rutNota").innerHTML = t; };
  const registrar = async n => {
    try{
      const r = await sb("/rest/v1/rpc/registrar_empresa", {method: "POST", body: JSON.stringify({p_rut: n})});
      if(r.ok){ nota("Listo: tienes 5 revisiones ¿Cumplo? gratis."); return cargarPrueba(); }
      nota2({rut_invalido: "Ese RUT no es válido. Revisa el dígito verificador.", rut_en_uso: "Ese RUT ya usó su prueba gratis desde otra cuenta. Si es tu empresa, escríbenos y lo revisamos.",
        demasiadas_desde_esta_red: "Desde esta conexión ya se registraron varias empresas. Escríbenos y lo revisamos.", otro_rut: "Tu cuenta ya tiene otro RUT registrado."}[r.motivo] || "No se pudo registrar. Intenta de nuevo.");
    }catch(e){ nota2("No se pudo registrar: " + esc(e.message)); }
  };
  $("verRut").onclick = async () => {
    const v = $("rutEmp").value;
    if(!rutOk(v)){ nota2("Ese RUT no es válido. Revisa el dígito verificador."); return; }
    const n = rutBonito(v); nota2("Buscando tu empresa en Mercado Público…");
    let nombre = "";
    try{ const r = await fetch(MOTOR + "/proveedor/" + encodeURIComponent(rutLimpio(v)), {signal: AbortSignal.timeout(25000)}); if(r.ok) nombre = (await r.json()).nombre || ""; }catch(e){}
    if(nombre){
      nota2("¿<b>" + esc(nombre) + "</b> (" + esc(n) + ") es tu empresa? <button type=\"button\" class=\"principal\" id=\"siEmp\" style=\"margin-left:6px\">Sí, es mi empresa</button>");
    }else{
      nota2("No pudimos confirmar el nombre de <b>" + esc(n) + "</b> en Mercado Público ahora (o aún no está inscrita). Puedes registrarla igual: <button type=\"button\" class=\"principal\" id=\"siEmp\" style=\"margin-left:6px\">Registrar este RUT</button>");
    }
    $("siEmp").onclick = () => registrar(n);
  };
}

// ---------- Plan Apto: cargas documentos de tus productos y Apto te dice dónde postular ----------
// Los documentos (cotizaciones, fichas) los lee el motor de Apto, devuelve los productos y borra los archivos: no se guardan.
const docProds = () => catalogo.filter(p => p.doc);
function panelApto(D){
  D.innerHTML = '<div class="caja-prueba"><b>Plan Apto</b> · revisiones ¿Cumplo? sin límite.</div>' +
    '<div class="caja-prueba" id="aptoDocs"><b>Mis documentos de producto</b><p class="nota" style="margin:4px 0 8px">Sube una cotización o ficha de lo que vendes: PDF, Word, foto o texto, hasta 5 archivos de 25 MB en total. Apto lee los productos y te busca dónde postular.</p>' +
    '<p class="nota" style="margin:0 0 8px">🔒 <b>Tus documentos no se guardan.</b> Los lee la IA de Apto en su propio computador (sin enviarlos a servicios de terceros) y el archivo se borra apenas termina. Solo queda la lista de productos, en tu cuenta, y tú la revisas antes.</p>' +
    '<input type="file" id="docsProd" accept=".pdf,.docx,.png,.jpg,.jpeg,.webp,.txt" multiple aria-label="Documentos de tus productos">' +
    '<div class="acciones" style="margin-top:8px"><button class="principal" id="docsIr">Leer mis documentos</button></div><div id="docsOut" aria-live="polite"></div></div>';
  $("docsIr").onclick = async () => {
    const out = $("docsOut"), fs = [...$("docsProd").files].slice(0, 5);
    if(!fs.length){ out.innerHTML = '<p class="nota" style="color:var(--rojo)">Elige al menos un documento.</p>'; return; }
    if(!motorLocal){ out.innerHTML = '<p class="nota">El motor de Apto no responde ahora. Intenta de nuevo en un rato.</p>'; return; }
    const fd = new FormData(); fs.forEach(f => fd.append("doc", f, f.name));
    $("docsIr").disabled = true; out.innerHTML = '<p class="nota">Enviando a la IA de Apto…</p>';
    try{
      if(Date.now() > sesion.vence - 60e3) await renovar();
      const r = await fetch(MOTOR + "/productos", {method: "POST", body: fd, headers: {"Authorization": "Bearer " + sesion.access_token}}); const j = await r.json();
      if(!r.ok) throw new Error(j.error || "Error del motor");
      const e = await esperarTrabajo("/trabajo/", j.id, out);
      if(e.error) throw new Error(e.error);
      $("docsProd").value = ""; out.innerHTML = ""; revisarProductos(e.resultado, out);
    }catch(err){ out.innerHTML = '<p class="nota" style="color:var(--rojo)">' + esc(err.message) + "</p>"; }
    $("docsIr").disabled = false;
  };
}

// Paso de revisión: la IA puede equivocarse al leer; la persona corrige y confirma antes de que los productos entren al catálogo.
function revisarProductos(R, out){
  const n = v => (v === "" || v == null) ? "" : v;
  out.innerHTML = '<p class="nota"><b>Esto leímos de tus documentos.</b> Revisa nombres, precios y plazos: corrige lo que esté mal y desmarca lo que no quieras. El archivo ya se borró.</p><div class="rev-prods">' +
    R.productos.map((p, k) => '<div class="prod rev-p" data-k="' + k + '"><label class="check"><input type="checkbox" class="rv-ok" checked> <b>Incluir</b></label>' +
      '<label>Producto<input class="rv-n" value="' + esc(p.nombre) + '"></label>' +
      '<label>Características<input class="rv-c" value="' + esc(p.caract || "") + '"></label>' +
      '<label>Precio neto ($)<input class="rv-pr" inputmode="numeric" value="' + esc(n(p.precio_neto || "")) + '"></label>' +
      '<label>Entrega (días)<input class="rv-e" inputmode="numeric" value="' + esc(n(p.entrega)) + '"></label>' +
      '<label>Garantía (meses)<input class="rv-g" inputmode="numeric" value="' + esc(n(p.garantia)) + '"></label></div>').join("") +
    '</div><div class="acciones" style="margin-top:8px"><button class="principal" id="rvOk">Confirmar y ver dónde postular</button></div>';
  $("rvOk").onclick = () => {
    let nuevos = 0;
    out.querySelectorAll(".rev-p").forEach(el => {
      if(!el.querySelector(".rv-ok").checked) return;
      const nombre = el.querySelector(".rv-n").value.trim(); if(nombre.length < 3 || catalogo.some(c => norm(c.nombre) === norm(nombre))) return;
      const v = c => el.querySelector(c).value.trim();
      catalogo.push({id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), nombre, caract: v(".rv-c") || "Desde tu documento.", garantia: v(".rv-g"), entrega: v(".rv-e"),
        precio: +v(".rv-pr").replace(/[^0-9]/g, "") || 0, doc: true, pal: R.palabras}); nuevos++;
    });
    guardar("rp_catalogo", catalogo); pintarCatalogo(); cambio();
    out.innerHTML = '<p class="nota">Listo: agregamos ' + nuevos + " productos a tu catálogo. Abajo ves dónde postular.</p>";
    verVista("oportunidades"); const d = $("dondeApto"); if(d && d.scrollIntoView) d.scrollIntoView({behavior: "smooth", block: "start"});
  };
}

// Compras abiertas donde puedes ofertar según los productos de tus documentos: más productos tuyos = más arriba; a igual, cierra antes.
function dondePostular(){
  const ps = docProds(), tope = +perfil.tamano;
  if(!ps.length) return [];
  // Términos de CADA producto: su nombre, su palabra principal y las palabras clave de la IA que comparten una palabra con ese nombre
  // (antes todas las palabras clave valían para todos los productos y «equipo impresión» llenaba la lista de compras sin relación).
  const raices = t => norm(t).split(" ").filter(w => w.length > 3).map(w => w.slice(0, 5));
  const ts = ps.map(p => {
    const rn = raices(p.nombre), cab = norm(p.nombre).split(" ").find(w => w.length >= 6);
    const lista = [p.nombre].concat(cab ? [cab] : [], (p.pal || []).filter(w => raices(w).some(r => rn.includes(r)))).map(norm).filter(t => t.length > 2);
    return {p, ts: [...new Set(lista)].map(armar).filter(t => !generico(t))};
  }).filter(x => x.ts.length);
  const out = [];
  for(const d of datos){
    const dias = diasPara(d.cierre);
    if((dias !== null && dias < 0) || d.tipo.n > tope || noSirve[d.codigo]) continue;
    const prods = ts.map(x => ({x, t: x.ts.find(t => calza(t, d.texto, d.palabras))})).filter(y => y.t);
    if(prods.length) out.push({...d, dias, prods: prods.map(y => y.x.p), porque: prods.map(y => ({p: y.x.p.nombre, t: y.t.t})), pts: prods.length * 10 + (prods.some(y => y.t === y.x.ts[0]) ? 5 : 0)});
  }
  return out.sort((a, b) => b.pts - a.pts || (a.dias ?? 999) - (b.dias ?? 999));
}
function pintarDonde(){
  const el = $("dondeApto"); if(!el) return;
  if(typeof prueba === "undefined" || !prueba || prueba.plan !== "apto" || !docProds().length){ el.innerHTML = ""; return; }
  const L = dondePostular().slice(0, 15);
  el.innerHTML = '<div class="negocio"><p class="grande">🎯 Dónde postular con tus productos</p>' + (L.length ? '<p class="nota">Ordenadas: primero las que piden más de tus productos (cuenta cuántos de los tuyos calzan), luego las que cierran antes.</p>' +
    L.map(r => { const [cl, tx] = etiquetaCierre(r.dias); return '<article class="op" tabindex="0" role="button" data-c="' + esc(r.codigo) + '"><div><h3>' + esc(r.nombre) + '</h3><div class="meta"><span class="et gr">' + esc(r.codigo) + "</span>" +
      r.prods.map(p => '<span class="et">' + esc(p.nombre) + "</span>").join("") + '</div><p class="nota" style="margin:4px 0 0">Por qué te calza: ' +
      r.porque.map(q => "tu <b>" + esc(q.p) + "</b> coincide con «" + esc(q.t) + "» en esta compra").join("; ") + ".</p></div>" + '<div class="cierre"><b>' + (r.cierre ? new Date(r.cierre).toLocaleDateString("es-CL", {day: "numeric", month: "short"}) : "—") +
      '</b><span class="et ' + cl + '">' + tx + "</span></div></article>"; }).join("") + '<p class="nota">Abre una compra para ver si cumples con ¿Cumplo?.</p>'
    : '<p class="nota">Hoy no hay compras abiertas que calcen con tus productos. Te avisamos cuando aparezcan.</p>') + "</div>";
}
;
function pintarCuenta(){
  const C = $("cuenta"); if(!C) return;
  if(sesion){
    C.innerHTML = '<div class="nota">Conectado como <b>' + esc(sesion.correo || "") + '</b>. Tus datos se guardan en tu cuenta y los ves en cualquier dispositivo.</div><div id="prueba"></div>' +
      '<label style="display:flex;gap:8px;align-items:flex-start;font-weight:400;margin-top:10px"><input type="checkbox" id="aprenderOk"' + (perfil.aprender !== false ? " checked" : "") + ' style="width:auto;margin-top:4px">' +
      '<span>Ayudar a mejorar Apto <span class="nota" style="display:block">Cuando guardas o descartas una compra, Apto registra de forma anónima qué palabras van con qué productos. <a href="privacidad.html">Más información</a></span></span></label>' +
      '<label style="display:flex;gap:8px;align-items:flex-start;font-weight:400;margin-top:10px"><input type="checkbox" id="avisosOk"' + (avisosPref === "diario" ? " checked" : "") + ' style="width:auto;margin-top:4px">' +
      '<span>Recibir por correo los avisos de compras de Mercado Público <span class="nota" style="display:block">Muy pronto te enviaremos cada mañana las compras nuevas que sirven para lo que vendes. Puedes desactivarlo cuando quieras; cada correo trae un enlace para darte de baja.</span></span></label>' +
      '<div class="acciones" style="margin-top:8px"><button class="sec" id="salir">Salir</button><button class="sec" id="borrarDatos">Borrar mis datos</button></div><p class="nota" id="cuentaNota"></p>';
    cargarPrueba();
    $("avisosOk").onchange = async e => {
      const nuevo = e.target.checked ? "diario" : "no";
      try{ await sb("/rest/v1/cuentas?user_id=eq." + sesion.id, {method: "PATCH", headers: {"Prefer": "return=minimal"}, body: JSON.stringify({avisos: nuevo})});
        avisosPref = nuevo; nota(e.target.checked ? "Listo: te enviaremos cada mañana las compras nuevas que te sirven." : "Listo: no te enviaremos avisos por correo."); }
      catch(err){ e.target.checked = !e.target.checked; nota("No se pudo guardar: " + err.message); }
    };
    $("salir").onclick = async () => { try{ await sb("/auth/v1/logout", {method: "POST"}); }catch(e){} guardarSesion(null); pintarCuenta(); };
    $("aprenderOk").onchange = e => { perfil.aprender = e.target.checked; cambio(); nota(e.target.checked ? "Gracias: Apto aprenderá de forma anónima con tu uso." : "Listo: Apto ya no registrará tu uso."); };
    $("borrarDatos").onclick = async () => {
      if(!confirm("Se borrarán tu perfil, tu catálogo, tus compras guardadas y tus señales de aprendizaje de tu cuenta. ¿Continuar?")) return;
      try{
        await sb("/rest/v1/senales?user_id=eq." + sesion.id, {method: "DELETE"});
        await sb("/rest/v1/cuentas?user_id=eq." + sesion.id, {method: "DELETE"});
        nota("Listo: borramos tus datos de la cuenta. Para borrar también tu correo de acceso, escríbenos.");
      }catch(e){ nota("No se pudo borrar: " + e.message); }
    };
    return;
  }
  C.innerHTML = '<div class="nota">Entra con tu correo para guardar tu catálogo y tus compras en tu cuenta. Sin contraseña: te enviamos un código. <a href="privacidad.html">Privacidad</a></div>' +
    '<label for="correo">Correo</label><input type="email" id="correo" autocomplete="email" placeholder="tu@empresa.cl">' +
    '<div class="acciones" style="margin-top:8px"><button class="principal" id="pedirCodigo">Enviarme un código</button></div>' +
    '<div id="pasoCodigo" hidden><label for="codigo">Código que llegó a tu correo</label><input type="text" id="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="123456">' +
    '<div class="acciones" style="margin-top:8px"><button class="principal" id="entrar">Entrar</button></div></div><p class="nota" id="cuentaNota"></p>';
  $("pedirCodigo").onclick = async () => {
    const correo = $("correo").value.trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)){ nota("Revisa el correo."); $("correo").focus(); return; }
    $("pedirCodigo").disabled = true;
    try{ await sb("/auth/v1/otp", {method: "POST", body: JSON.stringify({email: correo, create_user: true})}, false);
      $("pasoCodigo").hidden = false; $("codigo").focus(); nota("Si el correo es válido, te llegará un código en un minuto. Revisa también spam. Vence en 10 minutos."); }
    catch(e){ nota(/rate|seconds|limit/i.test(e.message) ? "Ya te enviamos un código hace poco. Espera un minuto antes de pedir otro." : "No se pudo enviar el código. Intenta de nuevo."); }
    setTimeout(() => { if($("pedirCodigo")) $("pedirCodigo").disabled = false; }, 60000);
  };
  $("entrar").onclick = async () => {
    const token = $("codigo").value.replace(/\D/g, "");
    if(token.length < 6){ nota("El código tiene 6 dígitos."); return; }
    try{ guardarSesion(await sb("/auth/v1/verify", {method: "POST", body: JSON.stringify({type: "email", email: $("correo").value.trim().toLowerCase(), token})}, false));
      pintarCuenta(); await bajarCuenta(); }
    catch(e){ nota("Código incorrecto o vencido. Pide uno nuevo si pasaron más de 10 minutos."); }
  };
}
cargar();   // portada: contador de compras abiertas

// Demo de "Cómo funciona": cada vuelta de 15 s muestra un producto distinto (deportes, ferretería, imprenta y aseo). Son ejemplos ilustrativos.
(function(){
  const demo = document.getElementById("demo"); if(!demo) return;
  const E = [
    {rubro: "artículos deportivos", tipea: "bandas elásticas, pesas, colchonetas", entendi: "Entendimos: artículos deportivos",
     compras: [["Adquisición de 2 bandas elásticas de resistencia", "bandas elásticas", "24 nov", "quedan 3 d", "al"], ["Implementos para gimnasio municipal", "pesas", "27 nov", "quedan 6 días", "ok"], ["Colchonetas para taller de movimiento", "colchonetas", "2 dic", "quedan 11 días", "ok"]],
     reqs: [["ok", "Cumple", "Ancho de 15 cm"], ["ok", "Cumple", "Largo de 45 m"], ["al", "Te falta indicarlo", "Garantía de 6 meses"]]},
    {rubro: "ferretería", tipea: "tornillos, clavos, herramientas, pintura", entendi: "Entendimos: ferretería y materiales",
     compras: [["Herramientas manuales para taller municipal", "herramientas", "25 nov", "quedan 4 días", "al"], ["Pintura látex para mantención de escuela", "pintura", "28 nov", "quedan 7 días", "ok"], ["Tornillos y fijaciones para edificio público", "tornillos", "3 dic", "quedan 12 días", "ok"]],
     reqs: [["ok", "Cumple", "Tornillos de 2 pulgadas"], ["ro", "No cumple", "Piden llave de 12 mm; ofreces 10 mm"], ["al", "Te falta indicarlo", "Plazo de entrega en días"]]},
    {rubro: "imprenta", tipea: "pendones, volantes, lienzos, tarjetas", entendi: "Entendimos: imprenta y publicidad",
     compras: [["Impresión de pendones institucionales", "pendones", "24 nov", "quedan 3 d", "al"], ["Servicio de impresión de folletería", "volantes", "29 nov", "quedan 8 días", "ok"], ["Lienzos para campaña de difusión", "lienzos", "4 dic", "quedan 13 días", "ok"]],
     reqs: [["ok", "Cumple", "Pendón de 90 × 200 cm"], ["al", "Te falta indicarlo", "Material: lona de 13 onzas"], ["al", "Te falta indicarlo", "Plazo de entrega: 7 días"]]},
    {rubro: "aseo", tipea: "servicio de aseo, detergente, papel higiénico", entendi: "Entendimos: aseo y limpieza",
     compras: [["Servicio de aseo para oficinas municipales", "servicio de aseo", "26 nov", "quedan 5 días", "al"], ["Insumos de limpieza para escuela", "detergente", "30 nov", "quedan 9 días", "ok"], ["Papel higiénico y toallas para consultorio", "papel higiénico", "5 dic", "quedan 14 días", "ok"]],
     reqs: [["ok", "Cumple", "Cloro al 5 %"], ["ro", "No cumple", "Piden 12 rollos por caja; ofreces 8"], ["al", "Te falta indicarlo", "Plazo de entrega: 5 días"]]}
  ];
  const q = s => demo.querySelector(s), qa = s => [...demo.querySelectorAll(s)];
  window.demoEjemplo = function(i){
    const e = E[((i % E.length) + E.length) % E.length];
    q(".tipeo").textContent = e.tipea; q(".ventendi .et").textContent = e.entendi;
    qa(".vop").forEach((c, k) => { const d = e.compras[k]; c.querySelector("h3").textContent = d[0]; c.querySelector(".calza").textContent = "Coincide: «" + d[1] + "»"; c.querySelector(".cierre b").textContent = d[2];
      const t = c.querySelector(".cierre .et"); t.textContent = d[3]; t.className = "et " + d[4]; });
    q(".vnota").textContent = "Ejemplo ilustrativo (" + e.rubro + "), con datos de muestra.";
    demo.dataset.ejemplo = i;
  };
  let n = 0;
  const marca = q(".ve1"); if(marca) marca.addEventListener("animationiteration", ev => { if(ev.target !== marca) return; n = (n + 1) % E.length; window.demoEjemplo(n); });   // cambia justo al reiniciar, cuando todo está invisible
  window.demoEjemplo(0);
})();

// Precios en pesos junto a la UF: cada [data-uf] muestra uf × valor de la UF, redondeado a la centena; [data-ufval] muestra el valor de 1 UF.
(function(){
  const clp = n => "$" + n.toLocaleString("es-CL");
  document.querySelectorAll("[data-uf]").forEach(el => { el.textContent = clp(Math.round(+el.dataset.uf * UF_CLP * (el.dataset.iva ? 1.19 : 1) / 100) * 100); });
  document.querySelectorAll("[data-ufval]").forEach(el => { el.textContent = clp(UF_CLP); });
})();

// Ventanitas de ayuda: al acercar el puntero (o enfocar con el teclado, o tocar el "?" en el celular) a una tarjeta con data-ayuda,
// aparece una ventanita que explica en simple y con un ejemplo de qué se habla.
(function(){
  const els = [...document.querySelectorAll("[data-ayuda]")]; if(!els.length) return;
  const pop = document.createElement("div"); pop.className = "ayuda"; pop.setAttribute("role", "tooltip"); pop.id = "ayudaPop"; document.body.appendChild(pop);
  const esc2 = t => String(t).replace(/[&<>]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;"}[c]));
  let actual = null, espera = null, cierre = null;
  // tooltip: burbuja oscura con flechita, pegada al puntero (o al "?" / a la tarjeta si no hay puntero)
  function ubicar(el, x, y){
    const r = el.getBoundingClientRect(), W = innerWidth, H = innerHeight, w = pop.offsetWidth, hh = pop.offsetHeight;
    const px = x != null ? x : r.left + r.width / 2, py = y != null ? y : r.top;
    const left = Math.max(10, Math.min(W - w - 10, px - w / 2));
    let bajo = false, top = py - hh - 14;
    if(top < 64){ bajo = true; top = Math.min(H - hh - 10, py + 22); }   // si no cabe arriba (bajo el encabezado), va debajo
    pop.classList.toggle("bajo", bajo);
    pop.style.left = left + "px"; pop.style.top = top + "px";
    pop.style.setProperty("--ax", Math.max(16, Math.min(w - 16, px - left)) + "px");
  }
  function mostrar(el, x, y){
    clearTimeout(cierre); actual = el;
    pop.innerHTML = '<p>' + esc2(el.dataset.ayuda) + '</p>' + (el.dataset.ejemplo ? '<p><b>Ejemplo:</b> ' + esc2(el.dataset.ejemplo) + '</p>' : "");
    el.setAttribute("aria-describedby", "ayudaPop");
    pop.style.visibility = "hidden"; pop.classList.remove("on"); pop.style.left = "0px"; pop.style.top = "0px";
    ubicar(el, x, y); pop.style.visibility = "";
    requestAnimationFrame(() => pop.classList.add("on"));
  }
  function ocultar(){ clearTimeout(espera); clearTimeout(cierre); cierre = setTimeout(() => { pop.classList.remove("on"); if(actual) actual.removeAttribute("aria-describedby"); actual = null; }, 80); }
  els.forEach(el => {
    el.addEventListener("pointerenter", e => { if(e.pointerType === "touch") return; clearTimeout(espera); const cx = e.clientX, cy = e.clientY; espera = setTimeout(() => mostrar(el, cx, cy), 220); });
    el.addEventListener("pointermove", e => { if(actual === el && e.pointerType !== "touch") ubicar(el, e.clientX, e.clientY); });
    el.addEventListener("pointerleave", ocultar);
    el.addEventListener("focus", () => mostrar(el)); el.addEventListener("blur", ocultar);
    const b = document.createElement("button"); b.type = "button"; b.className = "ayuda-btn"; b.setAttribute("aria-label", "Explicar en simple"); b.textContent = "?";
    b.addEventListener("click", e => { e.stopPropagation(); if(actual === el){ ocultar(); } else { const r = b.getBoundingClientRect(); mostrar(el, r.left + r.width / 2, r.top); } });
    el.appendChild(b);
  });
  document.addEventListener("keydown", e => { if(e.key === "Escape") ocultar(); });
  document.addEventListener("click", e => { if(actual && !e.target.closest("[data-ayuda]")) ocultar(); });
  addEventListener("scroll", () => { if(actual) ocultar(); }, {passive: true});
})();
