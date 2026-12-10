/* TOQUIN APP · Inicio de los Toquijefes: resumen de la quincena, alertas de costos y Toquín, la mascota.
   Para la Toquijefa, el Toquijefe y el admin. Lee los datos con las funciones caja_resumen y caja_get. */
(() => {
  'use strict';
  const num = v => Number(v) || 0;
  const cop = v => '$ ' + Math.round(v || 0).toLocaleString('es-CO');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pct = v => (v * 100).toFixed(1).replace('.', ',') + '%';
  const iso = d => { const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 10); };
  const MES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const lsJ = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch (e) { return d; } };
  const lsS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  let client = null, role = '', goHome = null, last = null, loading = null, uname = '', tools = null;
  const ROLES = ['admin', 'toquijefa', 'toquijefe'];

  // ---------- quincenas ----------
  function quincena(t) {
    const y = t.getFullYear(), m = t.getMonth(), d = t.getDate(), lastDay = new Date(y, m + 1, 0).getDate();
    const p = n => String(n).padStart(2, '0'), ym = y + '-' + p(m + 1);
    return d <= 15 ? {a: ym + '-01', b: ym + '-15', first: true, m, y, len: 15} : {a: ym + '-16', b: ym + '-' + p(lastDay), first: false, m, y, len: lastDay - 15};
  }
  function prevQuincena(q) {
    if (!q.first) return quincena(new Date(q.y, q.m, 10, 12));
    return quincena(new Date(q.y, q.m, 0, 12));
  }
  const addDays = (s, n) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + n); return iso(d); };

  // ---------- números ----------
  function totals(days, tx, domiPrice, a, b) {
    const t = {venta: 0, jugos: 0, domis: 0, ndomis: 0, recibido: 0, tr: 0, gastos: 0, ingresos: 0, egresos: 0, dias: 0, cuadre: 0, prov: {}, sinTag: 0, nSinTag: 0};
    Object.entries(days || {}).forEach(([d, x]) => {
      if (d < a || d > b) return;
      const tr = num(x.trT) + Object.values(x.tr || {}).reduce((s, v) => s + num(v), 0), dv = num(x.domis) * num(x.dp || domiPrice);
      t.venta += num(x.venta); t.jugos += num(x.jugos); t.ndomis += num(x.domis); t.domis += dv; t.recibido += num(x.recibido); t.tr += tr;
      if (num(x.venta)) {
        t.dias++;
        const eg = (tx || []).filter(g => g.date === d && g.type === 'gasto' && g.method === 'Caja').reduce((s, g) => s + num(g.amount), 0);
        t.cuadre += num(x.recibido) + tr + eg - num(x.venta) - dv;
      }
    });
    (tx || []).forEach(g => {
      if (g.date < a || g.date > b) return;
      if (g.type === 'gasto') {
        t.gastos += num(g.amount); if (g.method === 'Caja') t.egresos += num(g.amount);
        const k = g.prov || '_none'; t.prov[k] = (t.prov[k] || 0) + num(g.amount);
        if (!g.tag) { t.sinTag += num(g.amount); t.nSinTag++; }
      } else t.ingresos += num(g.amount);
    });
    t.ventas = t.venta + t.domis + t.ingresos;
    t.balance = t.ventas - t.gastos;
    return t;
  }

  async function load(force) {
    if (!client) throw new Error('Sin conexión');
    if (loading && !force) return loading;
    loading = (async () => {
      const today = iso(new Date()), q = quincena(new Date()), pq = prevQuincena(q);
      const [R, G] = await Promise.all([client.rpc('caja_resumen', {a: pq.a, b: q.b}), client.rpc('caja_get')]);
      if (R.error) throw R.error; if (G.error) throw G.error;
      const days = R.data?.days || {}, dp = num(R.data?.domiPrice) || 1000, tx = G.data?.tx || [], provs = G.data?.provs || [];
      const n = Math.min(Math.round((new Date(today + 'T12:00') - new Date(q.a + 'T12:00')) / 864e5) + 1, q.len);
      const hoyVenta = num(days[today]?.venta) > 0, nc = Math.max(1, hoyVenta ? n : n - 1);
      // Si hoy todavía no se anotó la venta, se compara contra los días ya cerrados.
      const cur = totals(days, tx, dp, q.a, q.b), prev = totals(days, tx, dp, pq.a, addDays(pq.a, nc - 1));
      let sinVenta = 0; for (let i = 0; i < n - 1; i++) { const d = addDays(q.a, i); if (!num(days[d]?.venta)) sinVenta++; }
      const yd = addDays(today, -1), yNoVenta = yd >= q.a && !num(days[yd]?.venta) && new Date().getHours() >= 10;
      last = {q, pq, n, nc, today, cur, prev, provs, sinVenta, hoyVenta, yNoVenta, at: Date.now()};
      return last;
    })();
    try { return await loading; } finally { setTimeout(() => { loading = null; }, 0); }
  }

  // ---------- alertas de costos (las mismas reglas de la app de Juan Beltrán) ----------
  const MPB = 'toq_mpbase', MPH = 'toq_mph', SEEN = 'toq_costseen';
  function priceHistory(R) {
    // Junta el historial de precios que guarda la app de Juan Beltrán (ph) con los cambios vistos en este celular.
    const base = lsJ(MPB, {}), hist = lsJ(MPH, {}), td = iso(new Date());
    let ch = false;
    for (const i of R.ingredients || []) {
      if (!i.id) continue; const p = num(i.price);
      if (i.id in base && p > 0 && num(base[i.id]) > 0 && Math.abs(p - num(base[i.id])) > 0.0001) {
        const h = hist[i.id] || (hist[i.id] = [{d: td, p: num(base[i.id])}]); h.push({d: td, p}); if (h.length > 30) hist[i.id] = h.slice(-30); ch = true;
      }
      if (base[i.id] !== p) { base[i.id] = p; ch = true; }
    }
    if (ch) { lsS(MPB, base); lsS(MPH, hist); }
    return hist;
  }
  function costAlerts(days = 30) {
    const T = window.TOQUIN_RECIPES; const R = T?.getData?.(); if (!R || !T.calc) return [];
    const hist = priceHistory(R), since = addDays(iso(new Date()), -days), seen = lsJ(SEEN, {});
    const chg = new Map(), why = [];
    for (const i of R.ingredients || []) {
      const L = [...(Array.isArray(i.ph) ? i.ph : []), ...(hist[i.id] || [])].filter(x => x && x.d).sort((x, y) => x.d.localeCompare(y.d));
      if (L.length < 2) continue;
      const k = L.findIndex((x, j) => j > 0 && x.d >= since); if (k < 1) continue;
      const old = num(L[k - 1].p), cur = num(i.price);
      if (cur > old && old > 0) { chg.set(i.id, old); why.push({i, old, cur, d: L[L.length - 1].d}); }
    }
    if (!chg.size) return [];
    const Rold = Object.assign({}, R, {ingredients: R.ingredients.map(x => chg.has(x.id) ? Object.assign({}, x, {price: chg.get(x.id)}) : x)});
    const uses = (rec, id, s = new Set()) => { if (!rec || s.has(rec.id)) return false; s.add(rec.id); return (rec.items || []).some(it => it.ing === id || uses((R.recipes || []).find(r => r.id === it.ing), id, s)); };
    const lastD = why.reduce((a, w) => w.d > a ? w.d : a, '');
    const out = [];
    for (const rec of R.recipes || []) {
      if (!(num(rec.price) > 0)) continue;
      const now = T.calc(rec, R), old = T.calc(rec, Rold);
      if (!(now.perPortion > old.perPortion + 0.5)) continue;
      const key = rec.id; if (seen[key] && seen[key] >= lastD) continue;
      const tg = now.target > 0 ? now.target : 0.30;
      const mine = why.filter(w => uses(rec, w.i.id));
      out.push({rec, now, old, target: tg, below: now.margin < tg, why: mine.length ? mine : why, key, last: lastD});
    }
    return out.sort((a, b) => (b.below - a.below) || ((a.now.margin - a.old.margin) - (b.now.margin - b.old.margin)));
  }

  // ---------- pantalla de inicio ----------
  const CSS = `<style id="thCss">
  .th{max-width:1000px;margin:0 auto;color:#39251c}
  .th-hero{background:linear-gradient(135deg,#ff9a3d,#f47721 60%,#d9600f);color:#fff;border-radius:22px;padding:18px;margin:10px 0;position:relative;overflow:hidden}
  .th-hero small{opacity:.9;font-weight:700;letter-spacing:.02em}.th-hero h2{margin:2px 0 8px;font-size:24px;line-height:1.1}
  .th-bar{height:8px;background:rgba(255,255,255,.3);border-radius:6px;overflow:hidden;margin:6px 0 12px}.th-bar i{display:block;height:100%;background:#fff;border-radius:6px}
  .th-k{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
  .th-k>div{background:rgba(255,255,255,.16);border-radius:14px;padding:10px;min-width:0}
  .th-k small{display:block;font-size:12px;opacity:.95}.th-k b{display:block;font-size:19px;line-height:1.2;margin:2px 0;overflow-wrap:anywhere}
  .th-d{font-size:12px;font-weight:800;padding:2px 7px;border-radius:99px;background:rgba(255,255,255,.92);display:inline-block}
  .th-d.up{color:#1d7a43}.th-d.dn{color:#c0392b}.th-d.nn{color:#7a6a60}
  .th-card{background:#fffaf1;border:1px solid #ead9c6;border-radius:18px;padding:14px;margin:10px 0}
  .th-card h3{margin:0 0 8px;font-size:16px}
  .th-row{display:flex;justify-content:space-between;gap:10px;padding:7px 0;border-bottom:1px dashed #ecdccb;font-size:14px}.th-row:last-child{border-bottom:0}
  .th-row span{min-width:0}.th-row b{white-space:nowrap}
  .th-flag{border-radius:14px;padding:10px 12px;margin:8px 0;font-size:14px;line-height:1.4}
  .th-flag.bad{background:#fdeaea;color:#8d1f14}.th-flag.ok{background:#e7f4ea;color:#1d5a35}.th-flag.warn{background:#fff3dc;color:#7a4b00}
  .th-cr{display:block;width:100%;text-align:left;background:#fff;border:1px solid #ead9c6;border-radius:14px;padding:10px 12px;margin:6px 0;color:#39251c;font:inherit;cursor:pointer}
  .th-cr b{display:block}.th-cr small{display:block;color:#7a6a60;font-size:12.5px;margin-top:2px}
  .th-btn{border:0;border-radius:12px;padding:9px 13px;font:inherit;font-weight:800;cursor:pointer;background:#f3e3d3;color:#39251c}
  .th-muted{color:#907b6d;font-size:12.5px}
  .th-hi{display:flex;align-items:flex-end;justify-content:space-between;gap:10px;margin:6px 2px 2px}
  .th-hi small{display:block;color:#907b6d;font-size:13px;font-weight:700}.th-hi b{display:block;font-size:26px;line-height:1.15;color:#39251c}
  .th-sec{display:block;font-size:17px;font-weight:800;margin:18px 2px 10px;color:#39251c}
  .th-tools{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:24px}
  .th-tools button{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-height:96px;padding:12px 6px;border-radius:20px;background:#fffaf1;border:1px solid #ead9c6;box-shadow:0 4px 14px rgba(90,40,10,.07);font:inherit;font-size:13.5px;font-weight:800;color:#39251c;cursor:pointer;text-align:center}
  .th-tools button:active{transform:scale(.97)}
  .th-tools .ti{width:46px;height:46px;border-radius:15px;display:grid;place-items:center;background:#fde3cc;font-size:24px}
  .th-tools .cnt{position:absolute;top:8px;right:10px;min-width:20px;height:20px;padding:0 6px;border-radius:10px;background:#f47721;color:#fff;font-size:11px;display:grid;place-items:center}
  @media(min-width:700px){.th-tools{grid-template-columns:repeat(4,minmax(0,1fr))}}
  @media(max-width:420px){.th-k b{font-size:16px}.th-hero h2{font-size:21px}}
  </style>`;
  const delta = (a, b) => { if (!b) return a ? '<span class="th-d nn">nuevo</span>' : '<span class="th-d nn">—</span>'; const v = (a - b) / Math.abs(b); return '<span class="th-d ' + (v >= 0 ? 'up' : 'dn') + '">' + (v >= 0 ? '▲' : '▼') + ' ' + Math.abs(v * 100).toFixed(0) + '%</span>'; };
  const deltaCost = (a, b) => { if (!b) return '<span class="th-d nn">—</span>'; const v = (a - b) / Math.abs(b); return '<span class="th-d ' + (v <= 0 ? 'up' : 'dn') + '">' + (v >= 0 ? '▲' : '▼') + ' ' + Math.abs(v * 100).toFixed(0) + '%</span>'; };

  function homeHtml(L, A) {
    const {q, n, cur, prev} = L, nm = (q.first ? 'Primera' : 'Segunda') + ' quincena de ' + MES[q.m];
    const fd = s => +s.slice(8, 10);
    const prov = Object.entries(cur.prov).sort((x, y) => y[1] - x[1]).slice(0, 3);
    const pn = id => id === '_none' ? 'Sin proveedor' : (L.provs.find(p => p.id === id)?.name || 'Proveedor');
    const cu = cur.cuadre, flags = [];
    if (Math.abs(cu) >= 1000) flags.push(cu < 0 ? ['bad', '🔴 <b>En el cuaderno faltan ' + cop(-cu) + '</b>: lo recibido (efectivo + transferencias) no alcanza a lo vendido. Revisen los días en la Caja diaria.'] : ['warn', '🟢 En el cuaderno sobran ' + cop(cu) + ' entre lo recibido y lo vendido.']);
    else if (cur.dias) flags.push(['ok', '✅ El cuaderno cuadra en lo que va de la quincena.']);
    if (L.sinVenta) flags.push(['warn', '📒 Hay ' + L.sinVenta + ' día' + (L.sinVenta > 1 ? 's' : '') + ' de esta quincena sin venta anotada.']);
    if (cur.nSinTag) flags.push(['warn', '🏷️ ' + cur.nSinTag + ' gasto' + (cur.nSinTag > 1 ? 's' : '') + ' sin etiqueta (' + cop(cur.sinTag) + ').']);
    const dn = new Date().toLocaleDateString('es-CO', {weekday: 'long', day: 'numeric', month: 'long'});
    return CSS + '<div class="th">' +
      '<div class="th-hi"><span><small>' + esc(dn.charAt(0).toUpperCase() + dn.slice(1)) + '</small><b>Hola, ' + esc(uname || 'Toquijefe') + '</b></span></div>' +
      '<div class="th-hero"><small>RESUMEN · ' + esc(nm.toUpperCase()) + '</small><h2>' + fd(q.a) + '–' + fd(q.b) + ' de ' + MES[q.m] + '</h2>' +
      '<div class="th-muted" style="color:#fff;opacity:.92">Día ' + n + ' de ' + q.len + ' · comparado con los primeros ' + L.nc + ' día' + (L.nc > 1 ? 's' : '') + ' de la quincena pasada</div><div class="th-bar"><i style="width:' + Math.round(n / q.len * 100) + '%"></i></div>' +
      '<div class="th-k"><div><small>Ventas</small><b>' + cop(cur.ventas) + '</b>' + delta(cur.ventas, prev.ventas) + '</div><div><small>Egresos</small><b>' + cop(cur.gastos) + '</b>' + deltaCost(cur.gastos, prev.gastos) + '</div><div><small>Balance</small><b>' + cop(cur.balance) + '</b>' + (cur.balance > 0 && prev.balance > 0 ? delta(cur.balance, prev.balance) : '<span class="th-d nn">—</span>') + '</div></div></div>' +
      flags.map(f => '<div class="th-flag ' + f[0] + '">' + f[1] + '</div>').join('') +
      '<div class="th-card"><h3>Cómo va la plata</h3>' +
      '<div class="th-row"><span>Venta anotada (con jugos)</span><b>' + cop(cur.venta) + '</b></div>' +
      '<div class="th-row"><span>Domicilios (' + cur.ndomis + ')</span><b>' + cop(cur.domis) + '</b></div>' +
      (cur.ingresos ? '<div class="th-row"><span>Otros ingresos</span><b>' + cop(cur.ingresos) + '</b></div>' : '') +
      '<div class="th-row"><span>Venta promedio por día</span><b>' + cop(cur.dias ? cur.venta / cur.dias : 0) + '</b></div>' +
      '<div class="th-row"><span>💵 Efectivo recibido</span><b>' + cop(cur.recibido) + '</b></div>' +
      '<div class="th-row"><span>📲 Transferencias</span><b>' + cop(cur.tr) + '</b></div>' +
      '<div class="th-row"><span>Gastos que salieron de la caja</span><b>' + cop(cur.egresos) + '</b></div>' +
      '<div class="th-row"><span>Gastos / ventas</span><b>' + (cur.ventas ? pct(cur.gastos / cur.ventas) : '—') + '</b></div>' +
      '<p class="th-muted" style="margin:8px 0 0">El balance es ventas menos los gastos anotados en la Caja diaria. La nómina, el arriendo y los servicios se restan en el cierre de quincena.</p></div>' +
      (prov.length ? '<div class="th-card"><h3>Dónde se va más plata</h3>' + prov.map(([k, v]) => '<div class="th-row"><span>' + esc(pn(k)) + '</span><b>' + cop(v) + ' <span class="th-muted">' + (cur.gastos ? Math.round(v / cur.gastos * 100) : 0) + '%</span></b></div>').join('') + '</div>' : '') +
      costHtml(A) + toolsHtml() + '</div>';
  }
  function toolsHtml() {
    const T = typeof tools === 'function' ? tools() : [];
    if (!T.length) return '';
    return '<b class="th-sec">Herramientas</b><div class="th-tools">' + T.map((t, i) => '<button data-thtool="' + i + '" aria-label="' + esc(t.label) + '"><span class="ti">' + t.icon + '</span>' + esc(t.label) + (t.badge ? '<span class="cnt">' + esc(t.badge) + '</span>' : '') + '</button>').join('') + '</div>';
  }
  function costHtml(A) {
    if (!A.length) return '<div class="th-card"><h3>Alertas de costos</h3><p class="th-muted" style="margin:0">Ninguna receta perdió margen por subidas de materia prima en los últimos 30 días.</p></div>';
    return '<div class="th-card" style="border-color:#f2b8a8"><h3>⚠️ Alertas de costos · ' + A.length + ' receta' + (A.length > 1 ? 's perdieron' : ' perdió') + ' margen</h3>' +
      A.slice(0, 6).map(a => { const up = a.now.perPortion - a.old.perPortion, p = a.old.perPortion > 0 ? up / a.old.perPortion : 0; return '<button class="th-cr" data-threc="' + esc(a.rec.id) + '"><b>' + esc(a.rec.name) + '</b><small>' + esc(a.why.map(w => w.i.name).slice(0, 2).join(', ')) + ' subió · costo +' + cop(up) + ' (+' + (p * 100).toFixed(0) + '%)</small><small>Margen ' + pct(a.old.margin) + ' → <b style="display:inline;color:' + (a.below ? '#c0392b' : 'inherit') + '">' + pct(a.now.margin) + '</b>' + (a.below ? ' · por debajo del objetivo ' + pct(a.target) : '') + '</small></button>'; }).join('') +
      (A.length > 6 ? '<p class="th-muted">Y ' + (A.length - 6) + ' más.</p>' : '') + '<button class="th-btn" id="thSeen">Marcar como vistas</button></div>';
  }
  async function render(el) {
    if (!el) return;
    if (last) el.innerHTML = homeHtml(last, costAlerts()); else el.innerHTML = CSS + '<div class="th"><p class="th-muted">Cargando el resumen…</p>' + toolsHtml() + '</div>';
    el.querySelectorAll('[data-thtool]').forEach(b => b.onclick = () => { runTool((typeof tools === 'function' ? tools() : [])[+b.dataset.thtool]?.label); });
    try { const L = await load(); if (!el.isConnected) return; el.innerHTML = homeHtml(L, costAlerts()); }
    catch (e) { el.innerHTML = CSS + '<div class="th"><div class="th-flag bad">No se pudo cargar el resumen: ' + esc(e.message || e) + '</div>' + toolsHtml() + '</div>'; el.querySelectorAll('[data-thtool]').forEach(b => b.onclick = () => { runTool((typeof tools === 'function' ? tools() : [])[+b.dataset.thtool]?.label); }); return; }
    const T = typeof tools === 'function' ? tools() : [];
    el.querySelectorAll('[data-thtool]').forEach(b => b.onclick = () => { runTool(T[+b.dataset.thtool]?.label); });
    el.querySelectorAll('[data-threc]').forEach(b => b.onclick = () => window.TOQUIN_RECIPES?.openRecipe?.(b.dataset.threc));
    const s = el.querySelector('#thSeen'); if (s) s.onclick = () => { const seen = lsJ(SEEN, {}); costAlerts().forEach(a => seen[a.key] = a.last); lsS(SEEN, seen); render(el); };
    mood();
  }
  function slot() { setTimeout(() => render(document.getElementById('toqHome')), 0); return '<div id="toqHome"><p class="th-muted">Cargando el resumen…</p></div>'; }

  // ---------- Toquín, la mascota ----------
  const EXP = {
    feliz: ['eo', 'ms', 'bn', 'ck'], guino: ['ew', 'ms', 'bn', 'ck'], riendo: ['ec', 'mb', 'bn', 'ck'],
    sorpresa: ['eo', 'mo', 'bu', 'sm'], pensando: ['eo', 'mt', 'bu', 'lu'], preocupado: ['eo', 'mw', 'bw', 'sw', 'sm'],
    dormido: ['ez', 'mt', 'bn', 'zz'], orgulloso: ['ec', 'ms', 'bn', 'ck', 'st']
  };
  const SVG = `<svg viewBox="0 0 120 132" width="100%" height="100%" aria-hidden="true">
   <defs><radialGradient id="tqG" cx="38%" cy="28%" r="80%"><stop offset="0" stop-color="#ffb066"/><stop offset=".45" stop-color="#f47721"/><stop offset="1" stop-color="#c9530c"/></radialGradient></defs>
   <ellipse cx="60" cy="126" rx="30" ry="5" fill="#000" opacity=".16"/>
   <g class="tq-b">
    <ellipse cx="42" cy="118" rx="11" ry="6" fill="#c9530c"/><ellipse cx="78" cy="118" rx="11" ry="6" fill="#c9530c"/>
    <path d="M60 8C94 8 112 34 112 66c0 34-22 52-52 52S8 100 8 66C8 34 26 8 60 8z" fill="url(#tqG)"/>
    <ellipse cx="40" cy="26" rx="14" ry="7" fill="#fff" opacity=".28" transform="rotate(-20 40 26)"/>
    <g data-k="bn" fill="none" stroke="#3a1d0e" stroke-width="3.2" stroke-linecap="round"><path d="M33 34q8-6 16-2"/><path d="M71 32q8-4 16 2"/></g>
    <g data-k="bu" fill="none" stroke="#3a1d0e" stroke-width="3.2" stroke-linecap="round"><path d="M32 28q9-8 17-3"/><path d="M71 25q8-5 17 3"/></g>
    <g data-k="bw" fill="none" stroke="#3a1d0e" stroke-width="3.2" stroke-linecap="round"><path d="M33 31q8 2 16-4"/><path d="M71 27q8 6 16 4"/></g>
    <g class="tq-eyes" data-k="eo"><g class="tq-blink">
      <ellipse cx="41" cy="52" rx="10" ry="13" fill="#fff" stroke="#3a1d0e" stroke-width="3"/><ellipse cx="79" cy="52" rx="10" ry="13" fill="#fff" stroke="#3a1d0e" stroke-width="3"/>
      <g class="tq-pup"><circle cx="44" cy="56" r="5.6" fill="#2a140a"/><circle cx="82" cy="56" r="5.6" fill="#2a140a"/><circle cx="45.8" cy="54" r="1.8" fill="#fff"/><circle cx="83.8" cy="54" r="1.8" fill="#fff"/></g>
    </g></g>
    <g data-k="ew"><ellipse cx="41" cy="52" rx="10" ry="13" fill="#fff" stroke="#3a1d0e" stroke-width="3"/><circle cx="44" cy="56" r="5.6" fill="#2a140a"/><circle cx="45.8" cy="54" r="1.8" fill="#fff"/><path d="M70 55q9-9 18 0" fill="none" stroke="#3a1d0e" stroke-width="3.4" stroke-linecap="round"/></g>
    <g data-k="ec" fill="none" stroke="#3a1d0e" stroke-width="3.4" stroke-linecap="round"><path d="M32 56q9-10 18 0"/><path d="M70 56q9-10 18 0"/></g>
    <g data-k="ez" fill="none" stroke="#3a1d0e" stroke-width="3.2" stroke-linecap="round"><path d="M32 54q9 6 18 0"/><path d="M70 54q9 6 18 0"/></g>
    <path d="M62 66q-6 1-6 6t6 4" fill="none" stroke="#3a1d0e" stroke-width="2.6" stroke-linecap="round"/>
    <g data-k="ck" fill="#ff5a3c" opacity=".35"><ellipse cx="28" cy="72" rx="7" ry="4"/><ellipse cx="94" cy="72" rx="7" ry="4"/></g>
    <path data-k="ms" d="M40 82q22 22 46-4" fill="none" stroke="#3a1d0e" stroke-width="3.6" stroke-linecap="round"/>
    <path data-k="mb" d="M40 80q22 30 46-2z" fill="#5a1d0c" stroke="#3a1d0e" stroke-width="3" stroke-linejoin="round"/>
    <ellipse data-k="mo" cx="62" cy="88" rx="7" ry="8.5" fill="#5a1d0c" stroke="#3a1d0e" stroke-width="3"/>
    <path data-k="mt" d="M52 88q10 3 18-2" fill="none" stroke="#3a1d0e" stroke-width="3.4" stroke-linecap="round"/>
    <path data-k="mw" d="M44 90q6-6 12 0t12 0t12 0" fill="none" stroke="#3a1d0e" stroke-width="3.2" stroke-linecap="round"/>
    <path data-k="sw" d="M100 30q5 8 0 11q-5-3 0-11z" fill="#bfe6ff" stroke="#6fb7e6" stroke-width="1.5"/>
    <g data-k="zz" fill="#3a1d0e" font-family="Arial,sans-serif" font-weight="900"><text x="92" y="22" font-size="14">z</text><text x="102" y="10" font-size="10">z</text></g>
    <g data-k="st" fill="#ffd34d"><path d="M104 16l3 7 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z"/></g>
   </g></svg>`;
  let poll = null, mEl = null, bEl = null, expT = null, curExp = 'feliz', bubT = null, msgI = 0;
  const POS = 'toq_masc_pos';
  function paintExp(root, e) { const on = EXP[e] || EXP.feliz; root.querySelectorAll('[data-k]').forEach(n => n.style.display = on.includes(n.dataset.k) ? '' : 'none'); }
  function setExp(e) {
    if (!mEl) return; curExp = e; const on = EXP[e] || EXP.feliz;
    mEl.querySelectorAll('[data-k]').forEach(n => n.style.display = on.includes(n.dataset.k) ? '' : 'none');
    const pup = mEl.querySelector('.tq-pup'); if (pup) pup.setAttribute('transform', on.includes('lu') ? 'translate(-3 -6)' : on.includes('sm') ? 'translate(-1 -1) scale(1)' : '');
    mEl.setAttribute('data-exp', e);
  }
  function worried() { return !!(last && (last.cur.cuadre <= -1000 || last.sinVenta)) || costAlerts().length > 0 || (sheetEl ? reminders().some(r => r.bad) : false); }
  function pick() {
    const h = new Date().getHours();
    if (h >= 23 || h < 6) return Math.random() < .75 ? 'dormido' : 'feliz';
    const pool = worried() ? ['preocupado', 'pensando', 'preocupado', 'feliz', 'sorpresa'] : ['feliz', 'guino', 'riendo', 'pensando', 'sorpresa', 'feliz', 'orgulloso'];
    let e; do { e = pool[Math.floor(Math.random() * pool.length)]; } while (e === curExp && pool.length > 1);
    return e;
  }
  function mood() { if (!mEl) return; clearTimeout(expT); setExp(pick()); expT = setTimeout(mood, 5000 + Math.random() * 4000); }
  function msgs() {
    const out = [], hi = '¡Hola, ' + (role === 'admin' ? (uname || 'jefe') : role === 'toquijefe' ? 'Toquijefe' : 'Toquijefa') + '!';
    if (last) {
      const {cur, q} = last;
      out.push(hi + ' Esta ' + (q.first ? 'primera' : 'segunda') + ' quincena vamos en ' + cop(cur.ventas) + ' de ventas.');
      out.push('Balance hasta hoy: ' + cop(cur.balance) + ' (ventas menos gastos).');
      if (cur.cuadre <= -1000) out.push('Ojo: en el cuaderno faltan ' + cop(-cur.cuadre) + '. Revisemos la Caja diaria.');
      if (last.sinVenta) out.push('Hay ' + last.sinVenta + ' día(s) sin venta anotada en el cuaderno.');
      if (!last.hoyVenta && new Date().getHours() >= 22) out.push('Todavía no está la venta de hoy en el cuaderno.');
    } else out.push(hi + ' Toca aquí para ver cómo va la quincena.');
    const A = costAlerts(); if (A.length) out.push(A.length + ' receta' + (A.length > 1 ? 's perdieron' : ' perdió') + ' margen porque subió la materia prima.');
    return out;
  }
  function say(t, ms = 6500) {
    if (!bEl) return; bEl.innerHTML = esc(t) + '<span style="display:block;font-size:12px;opacity:.75;margin-top:4px">Toca para ver más</span>'; bEl.hidden = false; place();
    clearTimeout(bubT); bubT = setTimeout(() => { bEl.hidden = true; }, ms);
  }
  function place() {
    if (!mEl || !bEl || bEl.hidden) return; const r = mEl.getBoundingClientRect(), w = Math.min(250, innerWidth - 24);
    bEl.style.width = w + 'px'; let x = r.left + r.width / 2 - w / 2; x = Math.max(12, Math.min(innerWidth - w - 12, x));
    const above = r.top > 150; bEl.style.left = x + 'px'; bEl.style.top = above ? 'auto' : (r.bottom + 8) + 'px'; bEl.style.bottom = above ? (innerHeight - r.top + 8) + 'px' : 'auto';
  }
  function applyPos() {
    if (!mEl) return; const p = lsJ(POS, null), w = mEl.offsetWidth || 76, h = mEl.offsetHeight || 84;
    if (!p) { mEl.style.left = 'auto'; mEl.style.top = 'auto'; mEl.style.right = 'max(14px,env(safe-area-inset-right,0px))'; mEl.style.bottom = 'calc(' + (navEl ? 92 : 18) + 'px + env(safe-area-inset-bottom,0px))'; return; }
    mEl.style.right = 'auto'; mEl.style.bottom = 'auto';
    mEl.style.left = Math.max(6, Math.min(innerWidth - w - 6, p.fx * innerWidth)) + 'px'; mEl.style.top = Math.max(6, Math.min(innerHeight - h - 6, p.fy * innerHeight)) + 'px';
  }
  function mascot() {
    if (mEl || !ROLES.includes(role)) return;
    const st = document.createElement('style'); st.id = 'tqCss';
    st.textContent = `#toqMascot{position:fixed;z-index:70;width:76px;height:84px;padding:0;border:0;background:none;cursor:grab;touch-action:none;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;filter:drop-shadow(0 6px 10px rgba(80,30,0,.25))}
#toqMascot .tq-b{animation:tqBob 3.2s ease-in-out infinite;transform-origin:60px 120px}
#toqMascot .tq-blink{animation:tqBlink 4.2s infinite;transform-origin:60px 52px}
#toqMascot.tap .tq-b{animation:tqHop .5s ease}
#toqMascot[data-exp=riendo] .tq-b{animation:tqLaugh .9s ease-in-out infinite}
#toqMascot[data-exp=dormido] .tq-b{animation:tqBob 5s ease-in-out infinite}
#toqMascot [data-k],#toqMascot .tq-pup{transition:transform .25s}
#toqBub{position:fixed;z-index:71;background:#39251c;color:#fff;border-radius:18px;padding:11px 14px;font-size:14px;line-height:1.4;box-shadow:0 8px 24px rgba(0,0,0,.22);cursor:pointer;animation:tqIn .3s ease both}
#toqBub[hidden]{display:none}
@keyframes tqBob{0%,100%{transform:translateY(0) rotate(0)}50%{transform:translateY(-6px) rotate(-2deg)}}
@keyframes tqLaugh{0%,100%{transform:rotate(-4deg)}50%{transform:rotate(4deg) translateY(-3px)}}
@keyframes tqHop{0%{transform:scale(1,1)}30%{transform:scale(1.12,.86)}60%{transform:scale(.92,1.1) translateY(-12px)}100%{transform:none}}
@keyframes tqBlink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.08)}}
@keyframes tqIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){#toqMascot .tq-b,#toqMascot .tq-blink{animation:none}}`;
    document.head.appendChild(st);
    mEl = document.createElement('button'); mEl.id = 'toqMascot'; mEl.setAttribute('aria-label', 'Toquín, tu ayudante'); mEl.innerHTML = SVG; document.body.appendChild(mEl);
    bEl = document.createElement('div'); bEl.id = 'toqBub'; bEl.setAttribute('role', 'status'); bEl.hidden = true; document.body.appendChild(bEl);
    bEl.onclick = () => { bEl.hidden = true; openHelp(); };
    setExp('feliz'); applyPos(); addEventListener('resize', () => { applyPos(); place(); });
    let s = null;
    mEl.addEventListener('pointerdown', e => { if (e.button > 0) return; const r = mEl.getBoundingClientRect(); s = {x: e.clientX, y: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, mv: false}; try { mEl.setPointerCapture(e.pointerId); } catch (_) {} });
    mEl.addEventListener('pointermove', e => { if (!s) return; if (!s.mv && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 8) return; s.mv = true; mEl.style.cursor = 'grabbing';
      const w = mEl.offsetWidth, h = mEl.offsetHeight, x = Math.max(6, Math.min(innerWidth - w - 6, e.clientX - s.ox)), y = Math.max(6, Math.min(innerHeight - h - 6, e.clientY - s.oy));
      mEl.style.right = 'auto'; mEl.style.bottom = 'auto'; mEl.style.left = x + 'px'; mEl.style.top = y + 'px'; place(); });
    const end = e => { if (!s) return; const moved = s.mv; s = null; mEl.style.cursor = '';
      if (moved) { const r = mEl.getBoundingClientRect(); lsS(POS, {fx: r.left / innerWidth, fy: r.top / innerHeight}); return; }
      if (e.type !== 'pointerup') return;
      mEl.classList.remove('tap'); void mEl.offsetWidth; mEl.classList.add('tap'); setTimeout(() => mEl && mEl.classList.remove('tap'), 520);
      clearTimeout(expT); setExp(worried() ? 'sorpresa' : 'riendo'); expT = setTimeout(mood, 2600);
      if (bEl) bEl.hidden = true; openHelp();
      if (!last) load().catch(() => {}); };
    mEl.addEventListener('pointerup', end); mEl.addEventListener('pointercancel', end);
    mEl.addEventListener('click', e => { e.preventDefault(); if (e.detail === 0) end({type: 'pointerup'}); });
    mood();
    load().then(() => { mood(); setTimeout(() => { if (!mEl) return; const r = reminders()[0]; say(r ? r.t : msgs()[0], 8000); }, 1800); }).catch(() => {});
    poll = setInterval(() => { if (document.visibilityState === 'visible') load(true).catch(() => {}); }, 120000);
  }

  // ---------- barra de abajo (como la app de Juan Beltrán) ----------
  let navEl = null, navCur = 'inicio', navItems = null, sheetEl = null;
  const NAV_CSS = `#toqNav{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:60;height:64px;width:min(440px,calc(100vw - 24px));border-radius:32px;background:#2b1a12;display:flex;align-items:center;justify-content:space-around;padding:0 6px;box-shadow:0 10px 30px rgba(60,25,5,.28)}
#toqNav button{flex:1;max-width:84px;height:52px;border:0;border-radius:26px;background:none;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;color:#e9d6c4;font:inherit;font-size:10.5px;font-weight:800;position:relative;cursor:pointer;padding:0 2px}
#toqNav button .i{font-size:20px;line-height:1}
#toqNav button[aria-current="true"]{background:#f47721;color:#fff}
#toqNav .cnt{position:absolute;top:4px;right:10px;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:#ff3b30;color:#fff;font-size:10px;display:grid;place-items:center}
body.has-toqnav{padding-bottom:calc(96px + env(safe-area-inset-bottom,0px))}
#toqSheet{position:fixed;inset:0;z-index:80;background:rgba(30,15,5,.42);display:flex;align-items:flex-end;justify-content:center}
#toqSheet[hidden]{display:none}
#toqSheet .pane{width:min(560px,100vw);max-height:86vh;overflow:auto;background:#fff8ef;border-radius:24px 24px 0 0;padding:16px max(16px,env(safe-area-inset-left,0px)) calc(18px + env(safe-area-inset-bottom,0px));box-shadow:0 -10px 30px rgba(0,0,0,.2);animation:tqUp .25s ease both;color:#39251c}
#toqSheet h2{margin:2px 0 12px;font-size:20px}
#toqSheet .grip{width:44px;height:5px;border-radius:3px;background:#e3cdb8;margin:0 auto 10px}
#toqSheet .tools{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
#toqSheet .tools button{display:flex;flex-direction:column;align-items:center;gap:6px;padding:14px 6px;border-radius:18px;border:1px solid #ead9c6;background:#fffaf1;font:inherit;font-size:13px;font-weight:800;color:#39251c;cursor:pointer;position:relative}
#toqSheet .tools .ti{width:42px;height:42px;border-radius:14px;display:grid;place-items:center;background:#fde3cc;font-size:22px}
#toqSheet .x{display:block;width:100%;margin-top:14px;border:0;border-radius:14px;padding:12px;background:#f3e3d3;font:inherit;font-weight:800;color:#39251c;cursor:pointer}
#toqSheet .hd{display:flex;align-items:center;gap:10px;margin-bottom:8px}#toqSheet .hd .av{width:54px;height:58px;flex:0 0 auto}
#toqSheet .hd b{display:block;font-size:19px}#toqSheet .hd small{color:#907b6d;font-size:13px}
#toqSheet .rem{display:flex;gap:10px;align-items:flex-start;background:#fff;border:1px solid #ead9c6;border-radius:16px;padding:11px 12px;margin:8px 0}
#toqSheet .rem.bad{border-color:#f2b8a8;background:#fff3f0}
#toqSheet .rem .e{font-size:20px;line-height:1.2}#toqSheet .rem .t{flex:1;min-width:0;font-size:14px;line-height:1.35}#toqSheet .rem .t small{display:block;color:#907b6d;font-size:12.5px;margin-top:2px}
#toqSheet .rem .bt{display:flex;flex-direction:column;gap:6px}
#toqSheet .sb{border:0;border-radius:11px;padding:7px 10px;font:inherit;font-size:12.5px;font-weight:800;cursor:pointer;background:#f47721;color:#fff;white-space:nowrap}#toqSheet .sb.alt{background:#f3e3d3;color:#39251c}
#toqSheet .ask{display:flex;gap:8px;margin:12px 0 8px}#toqSheet .ask input{flex:1;min-width:0;border:1px solid #e3cdb8;border-radius:14px;padding:11px 12px;font:inherit;font-size:15px;background:#fff;color:#39251c}
#toqSheet .chips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}#toqSheet .chips button{border:1px solid #ead9c6;background:#fff;border-radius:99px;padding:6px 11px;font:inherit;font-size:12.5px;font-weight:700;color:#5a3a28;cursor:pointer}
#toqSheet .ans{background:#2b1a12;color:#fff;border-radius:16px;padding:12px 14px;margin:8px 0;font-size:14px;line-height:1.45}#toqSheet .ans ol{margin:6px 0 0;padding-left:20px}#toqSheet .ans .sb{margin-top:8px}
#toqSheet .sec{font-size:15px;font-weight:800;margin:14px 0 4px}
@keyframes tqUp{from{transform:translateY(30px);opacity:.4}to{transform:none;opacity:1}}`;
  function navRender() {
    if (!navEl) return; const N = typeof navItems === 'function' ? navItems() : [];
    navEl.innerHTML = N.map((n, i) => '<button data-nv="' + i + '" aria-label="' + esc(n.label) + '" aria-current="' + (n.id === navCur) + '"><span class="i">' + n.icon + '</span><span>' + esc(n.label) + '</span>' + (n.badge ? '<span class="cnt">' + esc(n.badge) + '</span>' : '') + '</button>').join('') +
      '<button data-nv="more" aria-label="Más herramientas" aria-current="' + (navCur === 'more') + '"><span class="i">⋯</span><span>Más</span></button>';
    navEl.querySelectorAll('[data-nv]').forEach(b => b.onclick = () => {
      if (b.dataset.nv === 'more') return openMore();
      closeSheet(); const n = N[+b.dataset.nv]; if (n) { navCur = n.id; try { n.run(); } catch (e) { console.warn(e); } navRender(); scrollTo(0, 0); }
    });
  }
  function navMount() {
    if (navEl || !ROLES.includes(role) || typeof navItems !== 'function') return;
    const st = document.createElement('style'); st.id = 'toqNavCss'; st.textContent = NAV_CSS; document.head.appendChild(st);
    navEl = document.createElement('nav'); navEl.id = 'toqNav'; navEl.setAttribute('aria-label', 'Menú principal'); document.body.appendChild(navEl);
    sheetEl = document.createElement('div'); sheetEl.id = 'toqSheet'; sheetEl.hidden = true; sheetEl.innerHTML = '<div class="pane" role="dialog"></div>'; document.body.appendChild(sheetEl);
    sheetEl.addEventListener('click', e => { if (e.target === sheetEl) closeSheet(); });
    document.body.classList.add('has-toqnav'); navRender();
  }
  function closeSheet() { if (sheetEl) sheetEl.hidden = true; }
  function pane(html) { const p = sheetEl.querySelector('.pane'); p.innerHTML = '<div class="grip"></div>' + html; sheetEl.hidden = false; p.scrollTop = 0; return p; }
  function runTool(label) { const t = (typeof tools === 'function' ? tools() : []).find(x => x.label === label); closeSheet(); if (t) { navCur = navIdFor(label); navRender(); try { t.run(); } catch (e) { console.warn(e); } scrollTo(0, 0); } }
  function navIdFor(label) { const N = typeof navItems === 'function' ? navItems() : []; return N.find(n => n.label === label || n.tool === label)?.id || 'more'; }
  function openMore() {
    if (!sheetEl) return; const T = typeof tools === 'function' ? tools() : [];
    const p = pane('<h2>Todas las herramientas</h2><div class="tools">' + T.map((t, i) => '<button data-mt="' + i + '"><span class="ti">' + t.icon + '</span>' + esc(t.label) + (t.badge ? '<span class="cnt" style="position:absolute;top:6px;right:8px;background:#f47721;color:#fff;border-radius:9px;padding:0 6px;font-size:11px">' + esc(t.badge) + '</span>' : '') + '</button>').join('') + '</div><button class="x" data-x>Cerrar</button>');
    p.querySelectorAll('[data-mt]').forEach(b => b.onclick = () => runTool(T[+b.dataset.mt].label));
    p.querySelector('[data-x]').onclick = closeSheet;
  }

  // ---------- Toquín ayuda: recordatorios y preguntas ----------
  const DONE = 'toq_rem_done';
  function reminders() {
    const out = [], now = new Date(), q = quincena(now), pq = prevQuincena(q), day = now.getDate(), lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const endDay = q.first ? 15 : lastDay, left = endDay - day, done = lsJ(DONE, {}), key = id => id + '@' + q.a;
    const S = window.TOQUIN_LEGACY?.getState?.();
    const legacy = !!S && role !== 'toquijefe';
    if (legacy) {
      const sch = (S.schedules || []).find(s => s.start === pq.a), cl = sch && (S.closes || []).find(c => c.sid === sch.id);
      if (sch && !cl?.closed) out.push({id: 'cierrePrev', e: '🔒', bad: true, t: 'La quincena del ' + +pq.a.slice(8) + ' al ' + +pq.b.slice(8) + ' de ' + MES[new Date(pq.a + 'T12:00').getMonth()] + ' todavía no está cerrada.', s: 'Ciérrala para que quede en el historial y se repartan las ganancias.', go: 'Cierre', fix: true});
      if (left <= 2) { const cs = (S.schedules || []).find(s => s.start === q.a), cc = cs && (S.closes || []).find(c => c.sid === cs.id); if (!cc?.closed) out.push({id: 'cierre', e: '🗓️', t: left <= 0 ? 'Hoy termina la quincena: toca hacer el cierre.' : 'En ' + left + ' día' + (left > 1 ? 's' : '') + ' termina la quincena. Prepara el cierre.', s: 'Revisa que la Caja diaria esté completa antes de cerrar.', go: 'Cierre', fix: true}); }
      if (left <= 3) out.push({id: 'nomina', e: '💵', t: 'Se acerca el pago de nómina de la quincena.', s: 'Revisa turnos, descuentos, bonificaciones y adelantos.', go: 'Horario y nómina'});
      if (left <= 3) out.push({id: 'papa', e: '👴', t: 'Pago del papá de la Toquijefa de esta quincena.', s: 'Se escribe el valor en Nómina.', go: 'Horario y nómina'});
      out.push(q.first ? {id: 'arriendo', e: '🏠', t: 'Pagar el arriendo y el internet de este mes.', s: 'Después escribe los valores en el Cierre (Arriendo e internet).', go: 'Cierre'} : {id: 'servicios', e: '💡', t: 'Pagar los servicios: luz, agua y gas.', s: 'Después escribe los valores del recibo en el Cierre (Servicios).', go: 'Cierre'});
    }
    if (last && last.yNoVenta) out.push({id: 'cuaderno', e: '📒', bad: true, t: 'Falta anotar la venta de ayer en el cuaderno.', s: 'Así el resumen y el cuadre salen bien.', go: 'Caja diaria', fix: true});
    const A = costAlerts(); if (A.length) out.push({id: 'costos', e: '⚠️', t: A.length + ' receta' + (A.length > 1 ? 's perdieron' : ' perdió') + ' margen porque subió la materia prima.', s: 'Revisa los precios de venta en Recetas.', go: 'Recetas', fix: true});
    return out.filter(r => r.fix || !done[key(r.id)]).map(r => Object.assign(r, {key: key(r.id)}));
  }
  const FAQ = [
    {k: 'cierre cerrar quincena reparto ganancia', q: '¿Cómo hago el cierre de quincena?', a: ['Entra a Cierre.', 'Lo que entró y lo que salió ya viene del cuaderno y del horario.', 'Escribe arriendo/internet o servicios.', 'En ③ escribe cuánta plata quedó en cada cuenta.', 'Toca Guardar y, cuando esté todo, Cerrar quincena.'], go: 'Cierre'},
    {k: 'caja cuaderno venta diaria efectivo transferencia domis domicilio jugos', q: '¿Dónde anoto la venta del día?', a: ['Entra a Caja diaria.', 'Escoge el día y escribe venta, jugos, domis, efectivo recibido y transferencias.', 'Si sale faltante, revisa los egresos de la caja.'], go: 'Caja diaria'},
    {k: 'gasto gastos factura proveedor compra egreso pagar', q: '¿Dónde anoto un gasto o una factura?', a: ['Entra a Caja diaria → Gastos (o Gastos del día si eres Toquijefe).', 'Escribe valor, proveedor, etiqueta y cómo se pagó.', 'Si la plata salió del cajón, escoge “Salió de la caja”.'], go: 'Caja diaria', go2: 'Gastos del día'},
    {k: 'nomina nómina pago trabajadores turnos sueldo', q: '¿Cómo veo cuánto se le paga a cada uno?', a: ['Entra a Horario y nómina y baja a 💵 Nómina.', 'Sale por persona según los turnos del Horario.', 'Ahí mismo agregas descuentos, bonificaciones y adelantos.'], go: 'Horario y nómina'},
    {k: 'adelanto descuento bonificacion bonificación refuerzo tarde consumo', q: '¿Cómo pongo un adelanto, descuento o bonificación?', a: ['Entra a Horario y nómina y baja a 💵 Nómina.', 'Busca a la persona.', 'Toca + Descuento, + Bonificación o + Adelanto y escribe el valor.'], go: 'Horario y nómina'},
    {k: 'horario turno turnos persona trabajador area área domis cocina mesas fechas', q: '¿Cómo armo el horario?', a: ['Entra a Horario y nómina.', 'Marca los días que trabaja cada persona en su área.', 'Si alguien trabaja en otra área un día, en Trabajadores toca “+ Otro sitio”.'], go: 'Horario y nómina'},
    {k: 'precio venta receta recetas costo margen', q: '¿Cómo cambio el precio de venta?', a: ['Entra a Recetas y abre la receta.', 'Escribe el precio en “Precio de venta”.', 'Toca Guardar precio. También se actualiza en la app de Juan Beltrán.'], go: 'Recetas'},
    {k: 'mp materia prima ingrediente precio insumo', q: '¿Cómo cambio el precio de una materia prima?', a: ['Entra a MP.', 'Busca el ingrediente y cambia su precio.', 'Se actualiza en todas las recetas que lo usan.'], go: 'MP'},
    {k: 'servicios luz agua gas arriendo internet recibo', q: '¿Dónde pongo arriendo y servicios?', a: ['Entra a Cierre.', '1ª quincena: Arriendo e internet. 2ª quincena: Servicios (luz, agua, gas).', 'Escribe el valor de cada recibo.'], go: 'Cierre'},
    {k: 'faltante falta plata sobra cuadre', q: '¿Por qué me sale que falta plata?', a: ['El cuaderno compara lo vendido con lo recibido (efectivo + transferencias + lo que salió de la caja).', 'Revisa en Caja diaria el día con faltante.', 'Muchas veces es un gasto pagado con plata del cajón marcado como “Efectivo (no de la caja)”.'], go: 'Caja diaria'},
    {k: 'historial cierres anteriores quincenas pasadas', q: '¿Dónde veo las quincenas anteriores?', a: ['Entra a Historial.', 'Toca una quincena para ver todo el detalle.'], go: 'Historial'},
    {k: 'pedido pedidos requisicion requisición tachu inventario', q: '¿Dónde veo los pedidos de Tachu?', a: ['Toca Requisiciones en la barra de abajo.', 'Ahí ves lo que pidió Tachu y su estado.'], go: 'Requisiciones', go2: 'Pedidos'},
    {k: 'produccion producción carne pollo lomo', q: '¿Dónde veo la producción?', a: ['Entra a Producción.', 'Ahí salen los reportes de producción y la merma.'], go: 'Producción'},
    {k: 'papa papá pago', q: '¿Dónde va el pago del papá de la Toquijefa?', a: ['Entra a Horario y nómina y baja a 💵 Nómina.', 'En “Pago papá Toquijefa” escribe el valor de esta quincena.', 'Se descuenta en el cierre aparte de la nómina.'], go: 'Horario y nómina'},
    {k: 'contraseña clave password', q: '¿Cómo cambio mi contraseña?', a: ['Arriba toca Contraseña.', 'Escribe la nueva (mínimo 10 caracteres) y guarda.'], go: ''}
  ];
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  function findFaq(q) {
    const w = norm(q).split(/[^a-z0-9ñ]+/).filter(x => x.length > 2);
    let best = null, bs = 0; for (const f of FAQ) { const k = norm(f.k + ' ' + f.q); const sc = w.reduce((a, x) => a + (k.includes(x) ? 1 : 0), 0); if (sc > bs) { bs = sc; best = f; } }
    return bs ? best : null;
  }
  function hasTool(l) { return !!l && (typeof tools === 'function' ? tools() : []).some(t => t.label === l); }
  function ansHtml(f) {
    const go = hasTool(f.go) ? f.go : hasTool(f.go2) ? f.go2 : '';
    return '<div class="ans"><b>' + esc(f.q) + '</b><ol>' + f.a.map(x => '<li>' + esc(x) + '</li>').join('') + '</ol>' + (go ? '<button class="sb" data-go="' + esc(go) + '">Ir a ' + esc(go) + ' →</button>' : '') + '</div>';
  }
  function openHelp(focus) {
    if (!sheetEl) return; const R = reminders();
    // El avatar usa su propio degradado: si compartiera el id con la mascota, la mascota se vería transparente.
    const av = '<span class="av">' + SVG.replace(/tqG/g, 'tqGh') + '</span>';
    const p = pane('<div class="hd">' + av + '<span><b>Toquín te ayuda</b><small>Pregúntame dónde está algo o cómo se hace</small></span></div>' +
      '<div class="sec">Recordatorios' + (R.length ? ' · ' + R.length : '') + '</div>' +
      (R.length ? R.map(r => '<div class="rem' + (r.bad ? ' bad' : '') + '"><span class="e">' + r.e + '</span><span class="t">' + esc(r.t) + (r.s ? '<small>' + esc(r.s) + '</small>' : '') + '</span><span class="bt">' + (r.go && hasTool(r.go) ? '<button class="sb" data-go="' + esc(r.go) + '">Ir</button>' : '') + (r.fix ? '' : '<button class="sb alt" data-done="' + esc(r.key) + '">Hecho</button>') + '</span></div>').join('') : '<p class="th-muted">Todo al día. 🙌</p>') +
      '<div class="sec">¿Qué necesitas?</div><form class="ask" data-ask><input data-q placeholder="Ej: ¿cómo hago el cierre?" autocomplete="off" aria-label="Pregúntale a Toquín"><button class="sb">Buscar</button></form><div data-ans></div>' +
      '<div class="chips">' + FAQ.filter(f => !f.go || hasTool(f.go) || hasTool(f.go2)).slice(0, 7).map((f, i) => '<button data-fq="' + FAQ.indexOf(f) + '">' + esc(f.q) + '</button>').join('') + '</div>' +
      '<button class="x" data-x>Cerrar</button>');
    const avEl = p.querySelector('.av'); if (avEl) paintExp(avEl, R.some(r => r.bad) ? 'pensando' : 'feliz');
    const bind = () => p.querySelectorAll('[data-go]').forEach(b => b.onclick = () => runTool(b.dataset.go));
    p.querySelector('[data-x]').onclick = closeSheet;
    p.querySelectorAll('[data-fq]').forEach(b => b.onclick = () => { p.querySelector('[data-ans]').innerHTML = ansHtml(FAQ[+b.dataset.fq]); bind(); });
    p.querySelectorAll('[data-done]').forEach(b => b.onclick = () => { const d = lsJ(DONE, {}); d[b.dataset.done] = 1; lsS(DONE, d); openHelp(); mood(); });
    p.querySelector('[data-ask]').onsubmit = e => {
      e.preventDefault(); const v = p.querySelector('[data-q]').value.trim(); if (!v) return;
      const f = findFaq(v), t = (typeof tools === 'function' ? tools() : []).find(x => norm(v).includes(norm(x.label)));
      p.querySelector('[data-ans]').innerHTML = f ? ansHtml(f) : t ? '<div class="ans">Eso está en <b>' + esc(t.label) + '</b>.<br><button class="sb" data-go="' + esc(t.label) + '">Ir a ' + esc(t.label) + ' →</button></div>' : '<div class="ans">No encontré eso. Prueba con palabras como “cierre”, “gasto”, “nómina”, “precio” o “horario”, o toca ⋯ Más en la barra de abajo para ver todas las herramientas.</div>';
      bind();
    };
    bind(); if (focus) setTimeout(() => p.querySelector('[data-q]')?.focus(), 250);
  }

  window.TOQUIN_HOME = {
    init(o) { client = o.client; role = o.role; goHome = o.goHome; uname = o.name || ''; tools = o.tools || null; navItems = o.nav || null; if (ROLES.includes(role)) { navMount(); mascot(); } },
    navSync(id) { if (id) navCur = id; navRender(); },
    help: () => openHelp(true),
    on: () => ROLES.includes(role),
    destroy() { clearTimeout(expT); clearTimeout(bubT); clearInterval(poll); mEl?.remove(); bEl?.remove(); navEl?.remove(); sheetEl?.remove(); document.body.classList.remove('has-toqnav'); mEl = bEl = navEl = sheetEl = null; role = ''; last = null; },
    render, slot, _costAlerts: costAlerts, _setExp: setExp
  };
})();
