/* Hablemos Coreano — aula: verifica el acceso y muestra videoclases + enlaces a la práctica */
(function () {
  "use strict";
  var C = window.HC_CONFIG, HC = window.HC, esc = HC.esc, LS = window.HC_LESSONS;
  var $ = function (s) { return document.querySelector(s); };
  var gate = $("#gate"), aula = $("#aula"), shown = false;

  function card(html) { aula.hidden = true; gate.hidden = false; gate.innerHTML = '<div class="card">' + html + "</div>"; return gate.querySelector(".card"); }

  function me(u, until) {
    $("#me").innerHTML = u ? '<span class="mail">' + esc(u.email) + (until ? " · acceso hasta " + esc(until) : "") + '</span><button type="button" id="out">Salir</button>' : "";
    var o = $("#out"); if (o) o.onclick = function () { HC.signOut().then(function () { location.reload(); }); };
  }

  var REASON = {
    nobuy: ["🔒", "Esta cuenta todavía no tiene el curso", "Si ya pagaste, revisa que entraste con la misma cuenta que usaste al comprar (Google o correo)."],
    expired: ["⏰", "Tu periodo de acceso terminó", "Puedes renovarlo cuando quieras: los días nuevos se suman al instante."],
    suspended: ["🚫", "Esta cuenta está suspendida", "Escríbenos y lo revisamos."]
  };

  HC.initAuth().then(function () {
    HC.onUser(function (u) {
      if (u === undefined) return;
      if (!u) { me(null); var c = card('<h2 style="font-size:26px;margin-bottom:6px">Entra a tu aula</h2>'); var b = document.createElement("div"); c.appendChild(b); HC.renderLogin(b, "in", "Usa la misma cuenta con la que compraste el curso."); return; }
      if (!u.emailVerified) { me(u); var v = card('<h2 style="font-size:26px;margin-bottom:6px">Confirma tu correo</h2>'); var vb = document.createElement("div"); v.appendChild(vb); HC.renderVerify(vb, function () { location.reload(); }); return; }
      card('<div class="spin"></div><p class="center" style="color:var(--ink2)">Abriendo tu aula…</p>');
      HC.checkAccess(u).then(function (r) {
        me(u, r.expiresAt);
        if (r.ok) return open();
        var t = REASON[r.reason] || REASON.nobuy;
        card('<div class="center"><div style="font-size:44px">' + t[0] + '</div><h2 style="font-size:26px;margin:8px 0">' + t[1] + '</h2><p style="color:var(--ink2)">' + t[2] +
          '</p><div style="background:#fff;border:1px solid var(--line);border-radius:12px;padding:10px;font-size:14px;word-break:break-all;margin:12px 0">Cuenta actual: <b>' + esc(u.email) + "</b></div>" +
          (r.reason === "suspended" ? "" : '<a class="btn btn-pri btn-block" href="../?comprar=1">' + (r.reason === "expired" ? "Renovar acceso" : "Comprar el curso") + "</a>") +
          '<button class="btn btn-ghost btn-block" id="sw">Entrar con otra cuenta</button><p style="font-size:13px;color:var(--mute);margin-top:14px">¿Ayuda? <a href="mailto:' + esc(C.seller.email) + '">' + esc(C.seller.email) + "</a></p></div>");
        $("#sw").onclick = function () { HC.signOut(); };
      });
    });
  }).catch(function () {
    card('<div class="center"><div style="font-size:44px">📡</div><h2 style="font-size:24px">No pudimos conectar</h2><p style="color:var(--ink2)">Revisa tu conexión a internet.</p><button class="btn btn-pri" onclick="location.reload()">Reintentar</button></div>');
  });

  /* ---------- Aula ---------- */
  var KEY, st, vid = $("#vid"), curN = 1, saveT = 0;
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }
  function course(p) { return C.courseBase + p; }

  function open() {
    if (shown) return; shown = true;
    gate.hidden = true; aula.hidden = false;
    KEY = "hc:prog:" + HC.emailOf(HC.currentUser());
    try { st = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { st = {}; }
    st.done = st.done || []; st.pos = st.pos || {};
    $("#t-tabla").href = course("tabla.html"); $("#t-escribir").href = course("escribir.html"); $("#t-vocab").href = course("vocabulario.html");
    var q = parseInt(new URLSearchParams(location.search).get("l"), 10);
    play(q >= 1 && q <= LS.length ? q : (st.last || 1), false);
  }

  function renderList() {
    var html = "";
    [["A", "Parte 1 · El alfabeto 한글"], ["B", "Parte 2 · Primeros pasos"]].forEach(function (b) {
      html += "<h4>" + b[1] + "</h4>";
      LS.filter(function (l) { return l.block === b[0]; }).forEach(function (l) {
        var d = st.done.indexOf(l.n) >= 0;
        html += '<button class="li' + (l.n === curN ? " on" : "") + '" data-n="' + l.n + '"><span class="n">' + l.n + "</span><span>" + l.title.replace(/<[^>]+>/g, "") + '<span class="k">' + esc(l.ko) + '</span></span><span class="ck">' + (d ? "✓" : "") + "</span></button>";
      });
    });
    $("#list").innerHTML = html;
    Array.prototype.forEach.call(document.querySelectorAll(".li"), function (b) { b.onclick = function () { play(+b.dataset.n, true); }; });
    var p = Math.round(st.done.length / LS.length * 100);
    $("#pbar").style.width = p + "%";
    $("#ptext").textContent = st.done.length + " de " + LS.length + " lecciones vistas · " + p + "%";
    var m = $("#mark"), done = st.done.indexOf(curN) >= 0;
    m.textContent = done ? "✓ Vista" : "✓ Marcar como vista";
    m.classList.toggle("btn-pri", false);
  }

  function markDone(n) { if (st.done.indexOf(n) < 0) { st.done.push(n); save(); renderList(); } }

  function play(n, autoplay) {
    curN = n; st.last = n; save();
    var l = LS[n - 1];
    vid.poster = "../img/poster/" + l.poster;
    vid.src = C.videoBase + l.video;
    var pos = st.pos[n];
    vid.onloadedmetadata = function () { if (pos && pos < vid.duration - 10) vid.currentTime = pos; };
    if (autoplay) vid.play().catch(function () {});
    $("#lnum").textContent = "Lección " + n + " de " + LS.length;
    $("#ltitle").innerHTML = l.icon + " " + l.title;
    $("#lko").textContent = l.ko;
    $("#lsub").innerHTML = l.subtitle;
    $("#practice").href = course("leccion.html?n=" + n);
    $("#prev").disabled = n <= 1; $("#next").disabled = n >= LS.length;
    history.replaceState(null, "", "?l=" + n);
    renderList();
    if (autoplay) window.scrollTo({ top: 0, behavior: "smooth" });
  }

  vid.addEventListener("timeupdate", function () {
    if (!vid.duration) return;
    if (Date.now() - saveT > 4000) { saveT = Date.now(); st.pos[curN] = Math.floor(vid.currentTime); save(); }
    if (vid.currentTime / vid.duration > 0.9) markDone(curN);
  });
  vid.addEventListener("ended", function () { markDone(curN); st.pos[curN] = 0; save(); });
  $("#mark").onclick = function () {
    var i = st.done.indexOf(curN);
    if (i >= 0) st.done.splice(i, 1); else st.done.push(curN);
    save(); renderList();
  };
  $("#prev").onclick = function () { if (curN > 1) play(curN - 1, true); };
  $("#next").onclick = function () { if (curN < LS.length) play(curN + 1, true); };
})();
