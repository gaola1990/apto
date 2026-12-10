// El panel antiguo (app.html) se reemplazó por la página fácil; los enlaces ya enviados siguen sirviendo.
(function () {
  var p = new URLSearchParams(location.search), c = p.get("c"), plan = p.get("plan");
  location.replace("facil.html" + (c ? "#c=" + encodeURIComponent(c) : plan ? "#plan=" + encodeURIComponent(plan) : ""));
})();
