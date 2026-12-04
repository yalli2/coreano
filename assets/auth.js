/* Hablemos Coreano — inicio de sesión y verificación de acceso
   Usa el mismo proyecto Firebase y la misma lógica de permisos que site_main_control (guard.js),
   con la interfaz en español. El nombre de la app ('smc') es el mismo que usa guard.js,
   así la sesión se comparte con las páginas del curso (/curso/) en este mismo dominio. */
(function () {
  "use strict";
  var C = window.HC_CONFIG;
  var HC = (window.HC = window.HC || {});

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function today() { return new Date().toLocaleDateString("sv-SE"); }
  HC.esc = esc; HC.today = today;

  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement("script"); s.src = src; s.async = true; s.onload = res; s.onerror = rej;
      document.head.appendChild(s);
    });
  }

  var ready = null, user, listeners = [];
  HC.fb = null;

  HC.initAuth = function () {
    if (ready) return ready;
    var v = C.firebaseVersion;
    ready = loadScript(C.smcConfigUrl + "?v=" + Math.floor(Date.now() / 3600000)).then(function () {
      var cfg = window.SMC_CONFIG;
      if (!cfg || !cfg.firebase || !cfg.firebase.apiKey) throw new Error("no-config");
      return Promise.all([
        import("https://www.gstatic.com/firebasejs/" + v + "/firebase-app.js"),
        import("https://www.gstatic.com/firebasejs/" + v + "/firebase-auth.js"),
        import("https://www.gstatic.com/firebasejs/" + v + "/firebase-firestore.js")
      ]).then(function (m) {
        var A = m[0], Au = m[1], F = m[2];
        var app = A.getApps().filter(function (a) { return a.name === "smc"; })[0] || A.initializeApp(cfg.firebase, "smc");
        var auth = Au.getAuth(app); auth.languageCode = "es";
        var db = F.getFirestore(app);
        HC.fb = { A: A, Au: Au, F: F, app: app, auth: auth, db: db, admins: (cfg.adminEmails || []).map(function (e) { return String(e).toLowerCase(); }) };
        Au.getRedirectResult(auth).catch(function () {});
        Au.onAuthStateChanged(auth, function (u) { user = u; listeners.forEach(function (fn) { fn(u); }); });
        return HC.fb;
      });
    });
    return ready;
  };
  HC.onUser = function (fn) { listeners.push(fn); if (user !== undefined) fn(user); };
  HC.currentUser = function () { return user; };
  HC.signOut = function () { return HC.fb.Au.signOut(HC.fb.auth); };
  HC.emailOf = function (u) { return u && u.email ? u.email.toLowerCase() : null; };

  /* ---------- Permisos: misma regla que guard.js ---------- */
  function lc(a) { return (a || []).map(function (s) { return String(s).toLowerCase(); }); }
  function hasSite(o) { var S = C.siteId; return !!o && (!!o.allSites || lc(o.sites).indexOf(S) >= 0 || lc(o.pkgSites).indexOf(S) >= 0); }
  function inPeriod(o) { var d = today(); return !(o.startsAt && o.startsAt > d) && !(o.expiresAt && o.expiresAt < d); }

  HC.checkAccess = function (u) {
    var fb = HC.fb, F = fb.F, email = HC.emailOf(u);
    if (!u) return Promise.resolve({ ok: false, reason: "login" });
    if (fb.admins.indexOf(email) >= 0 && u.emailVerified) return Promise.resolve({ ok: true, admin: true });
    if (!u.emailVerified) return Promise.resolve({ ok: false, reason: "verify" });
    function get(col, id) { return F.getDoc(F.doc(fb.db, col, id)).then(function (s) { return s.exists() ? s.data() : null; }, function () { return null; }); }
    return get("users", email).then(function (ud) {
      if (!ud) return { ok: false, reason: "nobuy" };
      if (ud.status === "suspended") return { ok: false, reason: "suspended" };
      if (ud.expiresAt && ud.expiresAt < today()) return { ok: false, reason: "expired", expiresAt: ud.expiresAt };
      if (hasSite(ud)) return { ok: true, expiresAt: ud.expiresAt || "" };
      var gs = ud.groups || [], os = ud.orgs || [];
      if (!gs.length && !os.length) return { ok: false, reason: "nobuy" };
      return Promise.all(gs.map(function (g) { return get("groups", g); }).concat(os.map(function (o) { return get("orgs", o); }))).then(function (list) {
        var groups = list.slice(0, gs.length), orgs = list.slice(gs.length);
        var ok = groups.some(function (G) { return G && inPeriod(G) && hasSite(G); }) ||
          orgs.some(function (O) { return O && O.status !== "paused" && O.status !== "ended" && inPeriod(O) && hasSite(O); });
        return ok ? { ok: true, expiresAt: ud.expiresAt || "" } : { ok: false, reason: "nobuy" };
      });
    });
  };

  /* ---------- Formulario de acceso (español) ---------- */
  var inApp = /(KAKAOTALK|FBAN|FBAV|Instagram|Line\/|TikTok|musical_ly|Twitter)/i.test(navigator.userAgent || "");
  function errText(e) {
    var c = (e && e.code) || "";
    if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(c)) return "Correo o contraseña incorrectos.";
    if (/email-already-in-use/.test(c)) return "Ese correo ya tiene cuenta. Entra con «Ya tengo cuenta».";
    if (/weak-password/.test(c)) return "La contraseña debe tener al menos 6 caracteres.";
    if (/invalid-email/.test(c)) return "Revisa el formato del correo.";
    if (/popup-closed|cancelled-popup/.test(c)) return "Se cerró la ventana de Google. Inténtalo otra vez.";
    if (/unauthorized-domain/.test(c)) return "Este dominio aún no está autorizado en Firebase (aviso para el administrador).";
    if (/too-many-requests/.test(c)) return "Demasiados intentos. Espera un momento.";
    if (/network/.test(c)) return "Error de conexión. Revisa tu internet.";
    return (e && e.message) || String(e);
  }

  var G_ICON = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

  /* Dibuja el formulario dentro de `box`. tab: 'up' (crear cuenta) | 'in' (entrar) */
  HC.renderLogin = function (box, tab, intro) {
    tab = tab || "up";
    box.innerHTML =
      (intro ? '<p class="au-intro">' + intro + "</p>" : "") +
      (inApp ? '<div class="au-msg au-warn">Estás dentro de una app (Instagram, Facebook…). Google no permite entrar aquí: abre esta página en Chrome o Safari (menú ⋯ → «Abrir en el navegador»), o usa tu correo.</div>' : "") +
      '<button type="button" class="btn btn-google" data-a="google">' + G_ICON + "Continuar con Google</button>" +
      '<div class="au-or">o con tu correo</div>' +
      '<div class="au-tabs"><button type="button" data-t="up" class="' + (tab === "up" ? "on" : "") + '">Soy nuevo</button><button type="button" data-t="in" class="' + (tab === "in" ? "on" : "") + '">Ya tengo cuenta</button></div>' +
      (tab === "up" ? '<input class="inp" data-f="nm" placeholder="Tu nombre" autocomplete="name">' : "") +
      '<input class="inp" data-f="em" type="email" placeholder="Correo electrónico" autocomplete="email">' +
      '<input class="inp" data-f="pw" type="password" placeholder="Contraseña (mín. 6)" autocomplete="' + (tab === "up" ? "new-password" : "current-password") + '">' +
      '<div class="au-out"></div>' +
      '<button type="button" class="btn btn-pri btn-block" data-a="go">' + (tab === "up" ? "Crear cuenta" : "Entrar") + "</button>" +
      (tab === "in" ? '<button type="button" class="btn-link" data-a="forgot">¿Olvidaste tu contraseña?</button>' : "");
    var fb = HC.fb, Au = fb.Au, auth = fb.auth;
    function q(s) { return box.querySelector(s); }
    function msg(t, ok) { q(".au-out").innerHTML = t ? '<div class="au-msg ' + (ok ? "au-ok" : "au-err") + '">' + esc(t) + "</div>" : ""; }
    box.querySelectorAll("[data-t]").forEach(function (b) { b.onclick = function () { HC.renderLogin(box, b.dataset.t, intro); }; });
    q('[data-a="google"]').onclick = function () {
      var p = new Au.GoogleAuthProvider(); p.setCustomParameters({ prompt: "select_account" });
      Au.signInWithPopup(auth, p).catch(function (e) {
        if (/popup-blocked|operation-not-supported/.test(e.code || "")) return Au.signInWithRedirect(auth, p);
        msg(errText(e));
      });
    };
    function go() {
      var em = (q('[data-f="em"]').value || "").trim(), pw = q('[data-f="pw"]').value || "";
      if (tab === "up") {
        var nm = (q('[data-f="nm"]').value || "").trim();
        Au.createUserWithEmailAndPassword(auth, em, pw).then(function (c) {
          return Promise.all([nm ? Au.updateProfile(c.user, { displayName: nm }) : null, Au.sendEmailVerification(c.user)]);
        }).catch(function (e) { msg(errText(e)); });
      } else {
        Au.signInWithEmailAndPassword(auth, em, pw).catch(function (e) { msg(errText(e)); });
      }
    }
    q('[data-a="go"]').onclick = go;
    q('[data-f="pw"]').onkeydown = function (e) { if (e.key === "Enter") go(); };
    var fg = q('[data-a="forgot"]');
    if (fg) fg.onclick = function () {
      var em = (q('[data-f="em"]').value || "").trim();
      if (!em) return msg("Escribe primero tu correo.");
      Au.sendPasswordResetEmail(auth, em).then(function () { msg("Te enviamos un correo para cambiar la contraseña.", true); }, function (e) { msg(errText(e)); });
    };
  };

  /* Pantalla «verifica tu correo» */
  HC.renderVerify = function (box, onDone) {
    var u = HC.currentUser(), Au = HC.fb.Au;
    box.innerHTML = '<p class="au-intro">Te enviamos un enlace a <b>' + esc(u.email) + "</b>. Ábrelo para confirmar tu correo y luego pulsa el botón.</p>" +
      '<div class="au-out"></div><button type="button" class="btn btn-pri btn-block" data-a="done">Ya confirmé mi correo</button>' +
      '<button type="button" class="btn btn-ghost btn-block" data-a="resend">Reenviar el correo</button>' +
      '<button type="button" class="btn-link" data-a="out">Usar otra cuenta</button>';
    function msg(t, ok) { box.querySelector(".au-out").innerHTML = '<div class="au-msg ' + (ok ? "au-ok" : "au-err") + '">' + esc(t) + "</div>"; }
    box.querySelector('[data-a="done"]').onclick = function () {
      u.reload().then(function () { return u.getIdToken(true); }).then(function () {
        if (HC.fb.auth.currentUser.emailVerified) onDone && onDone(); else msg("Todavía no aparece confirmado. Revisa también la carpeta de spam.");
      });
    };
    box.querySelector('[data-a="resend"]').onclick = function () { Au.sendEmailVerification(u).then(function () { msg("Correo reenviado.", true); }, function () { msg("Espera un momento antes de reenviar."); }); };
    box.querySelector('[data-a="out"]').onclick = function () { HC.signOut(); };
  };
})();
