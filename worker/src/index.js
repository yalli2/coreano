/**
 * Hablemos Coreano — 결제 확인 + 수강권 자동 부여 서버 (Cloudflare Worker)
 *
 * 흐름: 사이트 → POST /api/orders (PayPal 주문 생성, 가격은 여기서 결정)
 *       → 고객이 PayPal 창에서 승인
 *       → 사이트 → POST /api/orders/:id/capture (PayPal에서 실제 결제 확정·금액 검증)
 *       → Firestore(dainedu-sites) users/{email} 에 coreano_basico 권한 + 이용기간 기록
 *       → 같은 주문번호는 orders/{id}에 기록해 두 번 쓰이지 않게 막음
 *
 * 필요한 설정 (Cloudflare 대시보드 > Worker > Settings > Variables and Secrets)
 *   PAYPAL_CLIENT_ID   (Text)   PayPal 앱 Client ID
 *   PAYPAL_SECRET      (Secret) PayPal 앱 Secret
 *   PAYPAL_ENV         (Text)   sandbox 또는 live
 *   GCP_SA_JSON        (Secret) Firebase 서비스 계정 키 JSON 파일 내용 전체
 *   ALLOWED_ORIGINS    (Text)   https://www.hablemoscoreano.com,https://hablemoscoreano.com
 */

/* ▼ 실제 결제 금액은 여기서 정합니다 (사이트의 assets/config.js 표시값도 같이 맞춰 주세요) */
const PLANS = {
  m3:  { name: "3 meses",  price: "5.90", days: 90 },
  m12: { name: "12 meses", price: "9.90", days: 365 }
};
const CURRENCY = "USD";
const SITE_ID = "coreano_basico";
const BRAND = "Hablemos Coreano";

export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin") || "";
    const cors = corsHeaders(origin, env);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const url = new URL(req.url);
    try {
      if (req.method === "GET" && url.pathname === "/api/plans") {
        return json({ currency: CURRENCY, plans: Object.entries(PLANS).map(([id, p]) => ({ id, ...p })) }, 200, cors);
      }
      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/api/health")) {
        return json({ ok: true, service: BRAND, paypal: env.PAYPAL_ENV || "sandbox" }, 200, cors);
      }
      if (!cors["Access-Control-Allow-Origin"]) return json({ error: "FORBIDDEN_ORIGIN" }, 403, cors);

      if (req.method === "POST" && url.pathname === "/api/orders") {
        const body = await req.json().catch(() => ({}));
        return json(await createOrder(env, body), 200, cors);
      }
      const m = url.pathname.match(/^\/api\/orders\/([A-Z0-9]{8,40})\/capture$/);
      if (req.method === "POST" && m) {
        return json(await captureOrder(env, m[1]), 200, cors);
      }
      return json({ error: "NOT_FOUND" }, 404, cors);
    } catch (e) {
      const status = e.status || 500;
      console.error("ERR", e.code || "", e.message, e.detail ? JSON.stringify(e.detail).slice(0, 800) : "");
      return json({ error: e.code || "SERVER_ERROR", message: e.publicMessage || undefined }, status, cors);
    }
  }
};

/* ------------------------------------------------------------------ */
function json(obj, status, headers) {
  return new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...headers } });
}
function corsHeaders(origin, env) {
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
  const ok = allowed.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) && env.PAYPAL_ENV !== "live";
  return ok ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Vary": "Origin" } : { "Vary": "Origin" };
}
function fail(code, status, publicMessage, detail) { const e = new Error(code); e.code = code; e.status = status; e.publicMessage = publicMessage; e.detail = detail; return e; }
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function todayKST(offsetDays = 0) {
  const d = new Date(Date.now() + 9 * 3600e3 + offsetDays * 86400e3);
  return d.toISOString().slice(0, 10);
}
function addDays(ymd, days) {
  const d = new Date(ymd + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10);
}

/* ------------------------------ PayPal ------------------------------ */
function ppBase(env) { return env.PAYPAL_ENV === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com"; }
let ppTok = null;
async function ppToken(env) {
  if (ppTok && ppTok.exp > Date.now() + 60e3) return ppTok.v;
  const r = await fetch(ppBase(env) + "/v1/oauth2/token", {
    method: "POST",
    headers: { Authorization: "Basic " + btoa(env.PAYPAL_CLIENT_ID + ":" + env.PAYPAL_SECRET), "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials"
  });
  const j = await r.json();
  if (!r.ok) throw fail("PAYPAL_AUTH", 502, "No se pudo conectar con PayPal.", j);
  ppTok = { v: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return ppTok.v;
}
async function pp(env, method, path, body, idem) {
  const h = { Authorization: "Bearer " + (await ppToken(env)), "Content-Type": "application/json", Prefer: "return=representation" };
  if (idem) h["PayPal-Request-Id"] = idem;
  const r = await fetch(ppBase(env) + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, j };
}

async function createOrder(env, { plan, email, name }) {
  const p = PLANS[plan];
  email = String(email || "").trim().toLowerCase();
  if (!p) throw fail("BAD_PLAN", 400, "Plan no válido.");
  if (!EMAIL_RE.test(email) || email.length > 100) throw fail("BAD_EMAIL", 400, "Correo no válido.");
  const r = await pp(env, "POST", "/v2/checkout/orders", {
    intent: "CAPTURE",
    purchase_units: [{
      reference_id: plan,
      custom_id: (plan + "|" + email).slice(0, 127),
      description: ("Coreano Básico · acceso " + p.name).slice(0, 127),
      soft_descriptor: "HABLEMOSCOREANO",
      amount: { currency_code: CURRENCY, value: p.price, breakdown: { item_total: { currency_code: CURRENCY, value: p.price } } },
      items: [{ name: ("Curso Coreano Básico · " + p.name).slice(0, 127), quantity: "1", category: "DIGITAL_GOODS", unit_amount: { currency_code: CURRENCY, value: p.price } }]
    }],
    // 카드 결제 버튼과 PayPal 계정 결제 모두에 적용되도록 application_context 사용 (배송지 입력 없음)
    application_context: { brand_name: BRAND, shipping_preference: "NO_SHIPPING", user_action: "PAY_NOW" }
  });
  if (!r.ok) throw fail("PAYPAL_CREATE", 502, "PayPal no pudo crear el pedido.", r.j);
  return { id: r.j.id };
}

async function captureOrder(env, orderId) {
  // 1) 이미 처리한 주문이면 같은 결과를 돌려줌 (새로고침·재시도 안전)
  const prev = await fsGet(env, "orders/" + orderId);
  if (prev) return { ok: true, email: prev.email, plan: prev.plan, expiresAt: prev.expiresAt, already: true };

  // 2) PayPal에서 결제 확정
  let r = await pp(env, "POST", `/v2/checkout/orders/${orderId}/capture`, {}, "cap-" + orderId);
  if (!r.ok) {
    const issue = r.j && r.j.details && r.j.details[0] && r.j.details[0].issue;
    if (issue === "INSTRUMENT_DECLINED") throw fail("INSTRUMENT_DECLINED", 422, "Tu tarjeta fue rechazada. Prueba con otro medio de pago.");
    if (issue === "ORDER_ALREADY_CAPTURED") r = await pp(env, "GET", `/v2/checkout/orders/${orderId}`);
    if (!r.ok) throw fail("PAYPAL_CAPTURE", 502, "No se pudo confirmar el pago. No se te ha cobrado.", r.j);
  }
  const order = r.j;
  const unit = (order.purchase_units || [])[0] || {};
  const cap = ((unit.payments || {}).captures || [])[0];
  if (order.status !== "COMPLETED" || !cap || cap.status !== "COMPLETED") {
    // PENDING(검토 중) 등: 돈이 확정되지 않았으므로 권한을 주지 않음
    throw fail("PAYMENT_NOT_COMPLETED", 402, "Tu pago quedó pendiente de revisión en PayPal. Te daremos acceso en cuanto se confirme; escríbenos si tarda.", { status: order.status, cap: cap && cap.status });
  }
  const [plan, email] = String(cap.custom_id || unit.custom_id || "").split("|");
  const p = PLANS[plan];
  if (!p || !EMAIL_RE.test(email || "")) throw fail("BAD_ORDER", 400, "Pedido no válido.", { custom: cap.custom_id });
  if (cap.amount.currency_code !== CURRENCY || Number(cap.amount.value) + 1e-9 < Number(p.price)) {
    throw fail("AMOUNT_MISMATCH", 400, "El importe pagado no coincide.", cap.amount);
  }

  // 3) Firestore에 수강권 부여
  const expiresAt = await grantAccess(env, { email, plan, p, orderId, capture: cap, payer: order.payer || {} });
  return { ok: true, email, plan, expiresAt };
}

/* ---------------------------- Firestore ---------------------------- */
let gTok = null, SA = null;
function sa(env) { if (!SA) SA = JSON.parse(env.GCP_SA_JSON); return SA; }
function b64url(buf) {
  const s = typeof buf === "string" ? btoa(unescape(encodeURIComponent(buf))) : btoa(String.fromCharCode(...new Uint8Array(buf)));
  return s.replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}
async function googleToken(env) {
  if (gTok && gTok.exp > Date.now() + 60e3) return gTok.v;
  const { client_email, private_key } = sa(env);
  const now = Math.floor(Date.now() / 1000);
  const unsigned = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" })) + "." + b64url(JSON.stringify({
    iss: client_email, scope: "https://www.googleapis.com/auth/datastore", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600
  }));
  const pem = private_key.replace(/\\n/g, "\n").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=" + unsigned + "." + b64url(sig)
  });
  const j = await r.json();
  if (!r.ok) throw fail("GOOGLE_AUTH", 500, "Error interno (autenticación).", j);
  gTok = { v: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return gTok.v;
}
function docsRoot(env) { return `projects/${sa(env).project_id}/databases/(default)/documents`; }
function enc(path) { return path.split("/").map(encodeURIComponent).join("/"); }

function toV(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toV) } };
  if (typeof v === "object") return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toV(x)])) } };
  return { stringValue: String(v) };
}
function fromV(v) {
  if (!v) return undefined;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return v.timestampValue;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(fromV);
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromV(x)]));
  return undefined;
}
async function fsGet(env, path) {
  const r = await fetch(`https://firestore.googleapis.com/v1/${docsRoot(env)}/${enc(path)}`, { headers: { Authorization: "Bearer " + (await googleToken(env)) } });
  if (r.status === 404) return null;
  const j = await r.json();
  if (!r.ok) throw fail("FIRESTORE_READ", 500, "Error interno (lectura).", j);
  return Object.fromEntries(Object.entries(j.fields || {}).map(([k, v]) => [k, fromV(v)]));
}
async function fsCommit(env, writes) {
  const r = await fetch(`https://firestore.googleapis.com/v1/${docsRoot(env).replace(/\/documents$/, "")}/documents:commit`, {
    method: "POST", headers: { Authorization: "Bearer " + (await googleToken(env)), "Content-Type": "application/json" }, body: JSON.stringify({ writes })
  });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, j };
}

/* 회원 문서 규칙 (site_main_control 관리 콘솔과 같은 구조)
   users/{email} = { email, name, groups[], sites[], status, expiresAt('YYYY-MM-DD' 또는 ''), createdAt, ... }
   - expiresAt은 회원 전체(모든 사이트)에 적용되므로, 이미 기한 없이 다른 사이트를 쓰던 회원은 기한을 새로 걸지 않습니다. */
async function grantAccess(env, { email, plan, p, orderId, capture, payer }) {
  const root = docsRoot(env);
  const u = await fsGet(env, "users/" + email);
  const today = todayKST();
  let expiresAt;
  const unlimitedMember = u && !u.expiresAt && (u.allSites || (u.sites || []).length || (u.groups || []).length || (u.orgs || []).length);
  if (unlimitedMember) expiresAt = "";
  else {
    const base = u && u.expiresAt && u.expiresAt >= today ? u.expiresAt : today; // 남은 기간이 있으면 이어서 연장
    expiresAt = addDays(base, p.days);
  }
  const payerName = [payer.name && payer.name.given_name, payer.name && payer.name.surname].filter(Boolean).join(" ");
  const userFields = {
    email,
    expiresAt,
    buyer: { source: "hablemoscoreano", plan, lastOrder: orderId, paidAt: new Date().toISOString(), country: (payer.address && payer.address.country_code) || "" }
  };
  if (!u) Object.assign(userFields, { name: payerName, groups: [], status: "active" });
  else if (!u.name && payerName) userFields.name = payerName;

  const writes = [
    { // 주문 기록 (같은 주문이 두 번 처리되지 않도록 '없을 때만 생성')
      update: { name: `${root}/orders/${orderId}`, fields: Object.fromEntries(Object.entries({
        orderId, email, plan, days: p.days, amount: capture.amount.value, currency: capture.amount.currency_code,
        captureId: capture.id, payerEmail: (payer.email_address || "").toLowerCase(), payerName, expiresAt, site: SITE_ID, env: env.PAYPAL_ENV || "sandbox"
      }).map(([k, v]) => [k, toV(v)])) },
      currentDocument: { exists: false },
      updateTransforms: [{ fieldPath: "ts", setToServerValue: "REQUEST_TIME" }]
    },
    { // 회원 문서: 필요한 칸만 갱신 + sites에 coreano_basico 추가
      update: { name: `${root}/users/${email}`, fields: Object.fromEntries(Object.entries(userFields).map(([k, v]) => [k, toV(v)])) },
      updateMask: { fieldPaths: Object.keys(userFields) },
      updateTransforms: [
        { fieldPath: "sites", appendMissingElements: { values: [toV(SITE_ID)] } },
        ...(u ? [] : [{ fieldPath: "createdAt", setToServerValue: "REQUEST_TIME" }])
      ]
    }
  ];
  const c = await fsCommit(env, writes);
  if (!c.ok) {
    // 동시에 같은 주문이 처리된 경우: 기록된 결과를 그대로 돌려줌
    const prev = await fsGet(env, "orders/" + orderId);
    if (prev) return prev.expiresAt;
    throw fail("FIRESTORE_WRITE", 500, "Tu pago se recibió, pero no pudimos activar el acceso automáticamente. Escríbenos con tu número de pedido y lo activamos enseguida.", c.j);
  }
  return expiresAt;
}
