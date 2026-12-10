// Contador de visitas anónimo: sin cookies, sin IP y sin identificar a nadie.
// Para no contar tus propias visitas abre cualquier página con ?nocontar=1 (?nocontar=0 lo revierte).
(function () {
  "use strict";
  var q = new URLSearchParams(location.search), guarda = null;
  try { guarda = window.localStorage; } catch (e) {}
  if (guarda && q.get("nocontar") === "1") guarda.setItem("apto_no_contar", "1");
  if (guarda && q.get("nocontar") === "0") guarda.removeItem("apto_no_contar");
  if ((guarda && guarda.getItem("apto_no_contar")) || navigator.webdriver || q.has("demo") ||
      !/(^|\.)aptopyme\.cl$/.test(location.hostname)) return;

  var pagina = location.pathname.split("/").pop().replace(".html", "") || "inicio";
  if (pagina === "index") pagina = "inicio";

  var hoy = new Date().toISOString().slice(0, 10), nuevo = !!guarda && guarda.getItem("apto_visto") !== hoy;
  if (nuevo) guarda.setItem("apto_visto", hoy);

  var origen = "";
  try { origen = new URL(document.referrer).hostname; } catch (e) {}
  if (origen === location.hostname) origen = "";

  var clave = "sb_publishable_bhXkro91FvseczW7qIU0bw_W2psbU40";
  fetch("https://izxhfajflqmfhgligblu.supabase.co/rest/v1/rpc/registrar_visita", {
    method: "POST",
    keepalive: true,
    headers: { apikey: clave, "Content-Type": "application/json" },
    body: JSON.stringify({ p_pagina: pagina, p_origen: origen, p_nuevo: nuevo })
  }).catch(function () {});
})();
