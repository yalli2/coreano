/* Hablemos Coreano — página principal: temario, precios y compra (PayPal) */
(function () {
  "use strict";
  var C = window.HC_CONFIG, HC = window.HC, esc = HC.esc;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var DEMO = !C.workerUrl || !C.paypalClientId;
  var api = function (p) { return C.workerUrl.replace(/\/+$/, "") + p; };

  /* ---------- Temario ---------- */
  function mmss(s) { return Math.round(s / 60) + " min"; }
  $$("[data-lessons]").forEach(function (box) {
    box.innerHTML = window.HC_LESSONS.filter(function (l) { return l.block === box.dataset.lessons; }).map(function (l) {
      return '<div class="lesson"><div class="num">' + l.n + '</div><div><div class="t">' + l.icon + " " + l.title +
        (l.n === 1 ? '<span class="free">GRATIS</span>' : "") + '</div><div class="k">' + esc(l.ko) + '</div><div class="s">' + l.subtitle +
        '</div></div><div class="d">' + mmss(l.dur) + "</div></div>";
    }).join("");
  });

  /* ---------- Video de muestra ---------- */
  var pv = $("#previewVideo");
  if (pv) pv.src = C.videoBase + "leccion1.mp4";

  /* ---------- Datos del vendedor ---------- */
  var S = C.seller, parts = [["Razón social", S.name], ["Representante", S.ceo], ["N.º de registro comercial", S.bizNo], ["Registro de venta a distancia", S.mailOrderNo], ["Dirección", S.address], ["Tel.", S.phone], ["Correo", S.email]];
  $("#biz").innerHTML = parts.filter(function (p) { return p[1]; }).map(function (p) { return "<span>" + esc(p[0]) + ": " + esc(p[1]) + "</span>"; }).join("") + "<br>© " + new Date().getFullYear() + " DAINEDU · Hablemos Coreano";
  $$("[data-refund-days]").forEach(function (e) { e.textContent = C.refundDays; });
  $$("[data-refund-lessons]").forEach(function (e) { e.textContent = C.refundMaxLessons; });

  /* ---------- Precios ---------- */
  var plans = C.plans.slice();
  function perMonth(p) { return (parseFloat(p.price) / (p.days / 30)).toFixed(2); }
  function renderPlans() {
    $("#plans").innerHTML = plans.map(function (p) {
      return '<div class="plan' + (p.popular ? " pop" : "") + '">' + (p.popular ? '<span class="badge">MÁS ELEGIDO</span>' : "") +
        "<h3>Acceso " + esc(p.name) + '</h3><div class="price">$' + esc(p.price) + " <small>" + esc(C.currency) + '</small></div><div class="per">≈ $' + perMonth(p) + " al mes · pago único</div>" +
        "<ul><li>Las 16 videoclases</li><li>Práctica interactiva de todas las lecciones</li><li>Vocabulario, tabla del hangul y taller de escritura</li><li>" + esc(p.note || "") + "</li></ul>" +
        '<button class="btn ' + (p.popular ? "btn-pri" : "btn-ghost") + '" data-buy="' + esc(p.id) + '">Elegir ' + esc(p.name) + "</button></div>";
    }).join("");
    var min = plans.reduce(function (m, p) { return Math.min(m, parseFloat(p.price)); }, Infinity);
    $$("[data-minprice]").forEach(function (e) { e.textContent = min.toFixed(2); });
  }
  renderPlans();
  if (!DEMO) {
    fetch(api("/api/plans")).then(function (r) { return r.json(); }).then(function (d) {
      if (d && d.plans && d.plans.length) {
        plans = d.plans.map(function (w) { var loc = C.plans.filter(function (p) { return p.id === w.id; })[0] || {}; return Object.assign({}, loc, w); });
        renderPlans();
      }
    }).catch(function () {});
  }

  /* ---------- Animación al hacer scroll ---------- */
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }); }, { threshold: .12 });
    $$(".reveal").forEach(function (el) { io.observe(el); });
  } else $$(".reveal").forEach(function (el) { el.classList.add("in"); });

  /* ================= Compra ================= */
  var modal = $("#buy"), body = $("#buyBody"), cur = null, step = 0, authReady = false;
  function planById(id) { return plans.filter(function (p) { return p.id === id; })[0] || plans.filter(function (p) { return p.popular; })[0] || plans[0]; }
  function setStep(n) { step = n; $$(".stepper span", modal).forEach(function (s, i) { s.classList.toggle("on", i < n); }); }
  function renderSum() {
    $("#planpick").innerHTML = plans.map(function (p) { return '<button type="button" data-p="' + esc(p.id) + '" class="' + (p.id === cur.id ? "on" : "") + '">' + esc(p.name) + "</button>"; }).join("");
    $$("#planpick button").forEach(function (b) { b.onclick = function () { cur = planById(b.dataset.p); renderSum(); if (step === 2) renderPay(); }; });
    $("#sum").innerHTML = "<div><b>Acceso " + esc(cur.name) + "</b><small>16 videoclases + práctica interactiva</small></div><div class=\"p\">$" + esc(cur.price) + "</div>";
  }

  function open(planId) {
    cur = planById(planId);
    modal.classList.add("open"); document.body.style.overflow = "hidden";
    renderSum();
    body.innerHTML = '<div class="spin"></div>';
    HC.initAuth().then(function () {
      if (!authReady) { authReady = true; HC.onUser(function () { if (modal.classList.contains("open")) route(); }); }
      else route();
    }).catch(function () {
      body.innerHTML = '<div class="au-msg au-err">No pudimos conectar. Revisa tu internet y vuelve a intentarlo.</div>';
    });
  }
  function close() { modal.classList.remove("open"); document.body.style.overflow = ""; }
  $$("[data-close]", modal).forEach(function (b) { b.onclick = close; });
  modal.addEventListener("click", function (e) { if (e.target === modal) close(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && modal.classList.contains("open")) close(); });
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-buy]");
    if (b) { e.preventDefault(); open(b.getAttribute("data-buy")); }
  });
  if (/[?&]comprar/.test(location.search) || location.hash === "#comprar") setTimeout(function () { open(); }, 300);

  function route() {
    var u = HC.currentUser();
    if (u === undefined) return;
    if (!u) { setStep(1); HC.renderLogin(body, "up", "<b>Paso 1 de 2.</b> Crea tu cuenta para guardar tu curso. Con ella entrarás al aula siempre."); return; }
    setStep(2); renderPay();
  }

  function whoBox(u) {
    var ini = (u.displayName || u.email || "?").trim().charAt(0).toUpperCase();
    return '<div class="who"><span class="av">' + esc(ini) + "</span><div>El curso quedará en la cuenta<br><b>" + esc(u.email) + '</b></div><button type="button" data-a="switch">Cambiar</button></div>';
  }

  function renderPay() {
    var u = HC.currentUser();
    body.innerHTML = whoBox(u) + '<div id="already"></div>' +
      (DEMO
        ? '<div class="demo"><b>Modo demostración.</b> Los pagos todavía no están activados (falta configurar PayPal y el servidor en <code>assets/config.js</code>). Este botón solo muestra cómo continúa el proceso.</div><button class="btn btn-pri btn-block" data-a="demo">Simular pago (demo)</button>'
        : '<div class="paybox" id="paybox"><div class="spin"></div></div><div class="secure">🔒 El pago lo procesa PayPal. Nunca vemos los datos de tu tarjeta.</div>') +
      '<div class="au-out"></div>';
    $('[data-a="switch"]', body).onclick = function () { HC.signOut(); };
    HC.checkAccess(u).then(function (r) {
      if (r.ok && $("#already")) $("#already").innerHTML = '<div class="au-msg au-ok" style="margin:0 0 12px">¡Ya tienes acceso' + (r.expiresAt ? " hasta el " + esc(r.expiresAt) : "") + '! Si compras de nuevo, los días se suman. <a href="aula/">Ir al aula →</a></div>';
    }).catch(function () {});
    if (DEMO) { $('[data-a="demo"]', body).onclick = function () { location.href = "gracias.html?demo=1&plan=" + encodeURIComponent(cur.id); }; return; }
    loadPayPal().then(mountButtons).catch(function () { fail("No se pudo cargar PayPal. Desactiva el bloqueador de anuncios o prueba otro navegador."); });
  }

  function fail(t) { var o = $(".au-out", body); if (o) o.innerHTML = '<div class="au-msg au-err">' + esc(t) + "</div>"; }

  var ppLoading = null;
  function loadPayPal() {
    if (window.paypal) return Promise.resolve();
    if (ppLoading) return ppLoading;
    ppLoading = new Promise(function (res, rej) {
      var s = document.createElement("script");
      s.src = "https://www.paypal.com/sdk/js?client-id=" + encodeURIComponent(C.paypalClientId) + "&currency=" + encodeURIComponent(C.currency) + "&intent=capture&components=buttons";
      s.onload = res; s.onerror = function () { ppLoading = null; rej(); };
      document.head.appendChild(s);
    });
    return ppLoading;
  }

  function post(path, data) {
    return fetch(api(path), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data || {}) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) { var e = new Error(j.error || "error"); e.data = j; throw e; } return j; }); });
  }

  function mountButtons() {
    var box = $("#paybox"); if (!box) return;
    box.innerHTML = "";
    var u = HC.currentUser();
    window.paypal.Buttons({
      style: { layout: "vertical", shape: "rect", label: "pay", height: 46 },
      createOrder: function () {
        fail("");
        return post("/api/orders", { plan: cur.id, email: HC.emailOf(u), name: u.displayName || "" }).then(function (d) { return d.id; });
      },
      onApprove: function (data, actions) {
        box.innerHTML = '<div class="spin"></div><p class="center" style="color:var(--ink2)">Confirmando tu pago y abriendo tu aula…</p>';
        return post("/api/orders/" + encodeURIComponent(data.orderID) + "/capture", {}).then(function (d) {
          location.href = "gracias.html?ok=1&email=" + encodeURIComponent(d.email) + "&hasta=" + encodeURIComponent(d.expiresAt || "") + "&pedido=" + encodeURIComponent(data.orderID);
        }).catch(function (e) {
          if (e.data && e.data.error === "INSTRUMENT_DECLINED") return actions.restart();
          mountButtons();
          fail(e.data && e.data.message ? e.data.message : "No se pudo completar el pago. No se te ha cobrado; inténtalo de nuevo o escríbenos a " + C.seller.email + ".");
        });
      },
      onError: function () { fail("PayPal mostró un error. Inténtalo de nuevo en unos segundos."); },
      onCancel: function () { fail("Pago cancelado. Puedes intentarlo cuando quieras."); }
    }).render(box).catch(function () { fail("No se pudieron mostrar los botones de pago."); });
  }
})();
