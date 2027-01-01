/* GMI – Estatísticas operacionais da Central (apresentação). Ver ESTATISTICAS.md.
   Os dados continuam sendo carregados e somados pela Central (central.html: botão Gerar estatísticas → calcEst).
   Este arquivo cuida da tela: cabeçalho com o brasão, indicadores com comparação ao período anterior, abas,
   gráficos que respondem ao mouse, painel por setor (patrulha × furtos da SMSP), filtros (setor, equipe, tipo,
   turno) que recalculam sem baixar de novo, comparação entre equipes, tema claro, relatório em PDF e Excel.
   Usa funções da Central (calcEst, estDirecionar, desenhaEst, preencheRuas, ruasHTML, legenda, fmtMin, dataBR, hhmm,
   nomeSetor, JST, esc, celula, dadosMapaImp, EST) e de setores.js (GMI_SETORES). Nenhum nome de pessoa fica aqui. */
window.GMI_EST = (function () {
  "use strict";
  let C = {}, RAW = null, F = { setor: "", equipe: "", tipo: "" }, ABA = "geral", EQ = null, SETCEL = {}, ULT = null;
  let CLARO = false; try { CLARO = localStorage.gmiEstClaro === "1"; } catch (e) { }
  const G = () => window.GMI_SETORES;
  const pctf = (a, b) => b ? Math.round(a / b * 100) : null;
  const fold = s => String(s || "").toLocaleLowerCase("pt").normalize("NFD").replace(/\p{M}/gu, "").replace(/\(.*?\)/g, "").replace(/^gm\.?\s+/, "").replace(/\s+/g, " ").trim();
  const num = n => Number(n || 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  const ABAS = [["geral", "Visão geral"], ["pat", "Patrulhamento"], ["pos", "POs e missões"], ["st", "Pausas e status"], ["gps", "Qualidade do GPS"], ["gu", "Por guarnição e equipe"]];

  /* ---------- estilo (tema escuro da Central ou claro para apresentar e imprimir) ---------- */
  function estilo() {
    if (document.getElementById("evCss")) return;
    const s = document.createElement("style"); s.id = "evCss";
    s.textContent = `
.estv{--e-bg:transparent;--e-card:#18223a;--e-card2:#1f2a45;--e-ink:#eef2fb;--e-mut:#9aa6c2;--e-line:#2c3756;--e-acc:#F2C200;--e-navy:#001A67;color:var(--e-ink)}
.estv.claro{--e-bg:#f4f6fb;--e-card:#ffffff;--e-card2:#eef2f9;--e-ink:#0b1b3f;--e-mut:#55627d;--e-line:#dbe1ee;--e-acc:#001A67;background:var(--e-bg);border-radius:14px;padding:10px}
.estv .evh{display:flex;align-items:center;gap:12px;background:#001A67;color:#fff;border-radius:12px;padding:12px 14px;margin:6px 0 10px}
.estv .evh img{width:44px;height:50px;object-fit:contain}.estv .evh h2{margin:0;font-size:18px;color:#fff}.estv .evh p{margin:2px 0 0;font-size:12.5px;opacity:.85}
.estv .evh .sp{flex:1}.estv .evh button{background:rgba(255,255,255,.14);color:#fff;min-height:32px;padding:5px 10px;font-size:13px}.estv .evh button.pri{background:#F2C200;color:#001A67}
.estv .evf{display:flex;gap:8px;flex-wrap:wrap;align-items:end;margin:0 0 8px}.estv .evf label{font-size:12px;color:var(--e-mut);margin:0}.estv .evf select{min-width:150px;padding:6px;font-size:13.5px}
.estv.claro .evf select{background:#fff;color:#0b1b3f;border-color:#c9d2e6}
.estv .evt{display:flex;gap:4px;flex-wrap:wrap;border-bottom:2px solid var(--e-line);margin:4px 0 10px}.estv .evt button{background:none;color:var(--e-mut);border-radius:8px 8px 0 0;min-height:34px;padding:6px 12px;font-size:13.5px}
.estv .evt button.on{color:var(--e-ink);background:var(--e-card);box-shadow:inset 0 -3px 0 var(--e-acc)}
.estv .kp{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:6px 0}
.estv .kp>div{background:var(--e-card);border:1px solid var(--e-line);border-radius:12px;padding:12px 14px}.estv .kp small{display:block;color:var(--e-mut);font-size:12.5px}
.estv .kp b{display:block;font-size:28px;line-height:1.15;margin:2px 0}.estv .kp i{font-style:normal;font-size:12.5px}.estv .eup{color:#22c55e}.estv .edn{color:#ef4444}.estv .eeq{color:var(--e-mut)}
.estv.claro .eup{color:#15803d}.estv.claro .edn{color:#b91c1c}
.estv .ch{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}.estv .ch span{background:var(--e-card2);border-radius:20px;padding:4px 10px;font-size:12.5px;color:var(--e-mut)}.estv .ch b{color:var(--e-ink)}
.estv .g2{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:10px}.estv .cd{background:var(--e-card);border:1px solid var(--e-line);border-radius:12px;padding:12px 14px;margin:0 0 10px}
.estv .cd h4{margin:0 0 8px;font-size:14.5px}.estv .cd .mut,.estv .mut{color:var(--e-mut)}.estv .rs{font-size:14px;line-height:1.55;margin:0}
.estv .br{display:grid;grid-template-columns:130px 1fr 92px;gap:6px 8px;align-items:center;font-size:13px;margin:3px 0}.estv .br.cl{cursor:pointer;border-radius:6px}.estv .br.cl:hover{background:var(--e-card2)}
.estv .bt{height:9px;border-radius:5px;background:var(--e-card2);position:relative;overflow:hidden}.estv .bt i{position:absolute;left:0;top:0;bottom:0;border-radius:5px}
.estv .bt2{height:4px;border-radius:3px;margin-top:3px;background:var(--e-line)}.estv .bt2 i{display:block;height:4px;border-radius:3px;background:var(--e-mut)}
.estv .vb{display:flex;align-items:flex-end;gap:3px;height:120px;margin-top:6px}.estv .vb>div{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%;min-width:0}
.estv .vb>div>i{display:block;width:100%;border-radius:3px 3px 0 0;min-height:1px;background:var(--e-acc)}.estv .vb>div>i:hover{filter:brightness(1.25)}.estv .vb small{font-size:9.5px;color:var(--e-mut);margin-top:2px;white-space:nowrap}
.estv .vb>div>em{font-style:normal;font-size:9.5px;color:var(--e-mut)}
.estv .sk{display:flex;height:16px;border-radius:5px;overflow:hidden;background:var(--e-card2)}.estv .sk i{display:block;height:100%}
.estv .lg{display:flex;gap:10px;flex-wrap:wrap;font-size:12px;color:var(--e-mut);margin:4px 0}.estv .lg span::before{content:"";display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:4px;vertical-align:-1px;background:var(--c)}
.estv .al{border-left:4px solid #ef4444;background:rgba(239,68,68,.1);border-radius:0;padding:7px 10px;margin:5px 0;font-size:13.5px}.estv .al.w{border-color:#eab308;background:rgba(234,179,8,.1)}.estv .al.i{border-color:#3b82f6;background:rgba(59,130,246,.1)}
.estv.claro table{color:#0b1b3f}.estv.claro th,.estv.claro td{border-color:#dbe1ee}.estv.claro .dir{border-color:#dbe1ee}.estv.claro .att{background:#fff4f4}.estv.claro .att.w{background:#fffbea}
.estv .vazio{color:var(--e-mut);font-size:13.5px}
@media (max-width:900px){.estv .g2{grid-template-columns:1fr}}`;
    document.head.appendChild(s);
  }

  /* ---------- equipes (escala de dezembro/janeiro: config/escalaDez) ---------- */
  async function carregaEquipes() {
    if (EQ) return EQ; EQ = {};
    try {
      const d = await C.db.collection("config").doc("escalaDez").get(); if (!d.exists) return EQ;
      const m = d.data(), L = []; try { if (m.json) L.push(JSON.parse(m.json)); } catch (e) { } for (const v of Object.values(m.meses || {})) try { L.push(JSON.parse(v)); } catch (e) { }
      for (const D of L) for (const [eq, ms] of Object.entries(D.equipes || {})) for (const x of ms) { const k = fold(x.n); if (k && !EQ[k]) EQ[k] = eq === "REFORCADA" ? "REFORÇADA" : eq; }
    } catch (e) { }
    return EQ;
  }
  function equipeDe(t, gd) {
    if (gd && gd.equipe) return String(gd.equipe).toUpperCase();
    const g = t.guarnicao || {}, nomes = [g.comandante, g.motorista, ...(g.patrulheiros || []), t.comandante].filter(Boolean), cont = {};
    for (const n of nomes) { const e = EQ && EQ[fold(n)]; if (e) cont[e] = (cont[e] || 0) + 1; }
    const o = Object.entries(cont).sort((a, b) => b[1] - a[1]); return o.length ? o[0][0] : "";
  }
  const setoresDe = t => { const g = t.guarnicao || {}; return [g.setor, g.setor2].filter(x => G() && G().num(x)); };

  /* ---------- filtros e cálculo ---------- */
  function filtra(R) {
    const gPor = {}; for (const g of R.G) gPor[g.turnoId || g.id] = g;
    const T = R.T.filter(t => (!F.setor || setoresDe(t).includes(F.setor)) && (!F.tipo || (t.guarnicao || {}).tipo === F.tipo) && (!F.equipe || equipeDe(t, gPor[t.id]) === F.equipe));
    const ativo = F.setor || F.tipo || F.equipe, ids = new Set(T.map(t => t.id));
    const E = ativo ? R.E.filter(e => ids.has(e.turnoId)) : R.E, Gs = ativo ? R.G.filter(g => ids.has(g.turnoId || g.id)) : R.G;
    const tr = {}; for (const id of ids) if (R.trilhas[id]) tr[id] = R.trilhas[id];
    const OC = F.setor && G() ? (R.OCp || []).filter(o => o.lat != null && G().doPonto(o.lat, o.lon) === F.setor) : (R.OCp || []);
    return { T, E, M: R.M, G: Gs, trilhas: tr, OC, gPor };
  }
  /* tempo de patrulha por setor, pela trilha (sem pausas J4/J12 e sem os arredores da base, como o mapa de calor) */
  function porSetor(f) {
    const out = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }; if (!G()) return out;
    for (const t of f.T) {
      const p = f.trilhas[t.id]; if (!p || p.length < 2) continue;
      const Lp = GMI.janelasPausa(t, (f.gPor[t.id] || {}).stHist);
      for (let i = 0; i < p.length - 1; i++) {
        const dt = Math.min(3, Math.max(0, (p[i + 1][2] - p[i][2]) / 60000)); if (!dt) continue;
        if (GMI.pertoBase(p[i][0], p[i][1]) || GMI.emPausa(p[i][2], Lp) || (t.inicio && p[i][2] < t.inicio) || (t.fim && p[i][2] > t.fim)) continue;
        const k = C.celula(p[i][0], p[i][1]); let s = SETCEL[k]; if (s === undefined) s = SETCEL[k] = G().num(G().doPonto(p[i][0], p[i][1]));
        if (s) out[s] += dt;
      }
    }
    return out;
  }
  /* tempo de cada turno fora do município (dentro do horário do turno e também depois do encerramento) */
  function foraItajai(f) {
    const L = []; if (!G() || !C.emItajai) return L;
    for (const t of f.T) {
      const p = f.trilhas[t.id]; if (!p || p.length < 2) continue;
      let min = 0, dep = 0, ini = 0, fim = 0;
      for (let i = 0; i < p.length - 1; i++) { if (C.emItajai(p[i][0], p[i][1])) continue; const dt = Math.min(30, Math.max(0, (p[i + 1][2] - p[i][2]) / 60000)); if (t.fim && p[i][2] > t.fim) dep += dt; else min += dt; if (!ini) ini = p[i][2]; fim = p[i][2]; }
      if (min + dep >= 30) L.push({ vtr: t.viatura, data: t.data, min, dep, ini, fim });
    }
    return L.sort((a, b) => (b.min + b.dep) - (a.min + a.dep));
  }
  function extras(S, f, R) {
    const tot = Object.values(S.jt || {}).reduce((a, b) => a + b, 0);
    S.j1pct = tot ? Math.round((S.jt.J1 || 0) / tot * 100) : null;
    S.poVisPct = S.pontos.length ? Math.round(S.pontos.filter(p => p.v).length / S.pontos.length * 100) : null;
    S.misPct = S.espT ? Math.round(S.okT / S.espT * 100) : null;
    S.setMin = porSetor(f); S.fora = foraItajai(f);
    S.ocSet = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }; if (G()) for (const o of f.OC) if (o.lat != null) { const n = G().num(G().doPonto(o.lat, o.lon)); if (n) S.ocSet[n]++; }
    /* por dia */
    S.dias = []; for (let d = S.de; d <= S.ate; d = C.addDia(d, 1)) { const Td = f.T.filter(t => t.data === d); S.dias.push({ d, km: Td.reduce((a, t) => a + (+t.km || 0), 0), pos: S.fim.filter(e => e.data === d).length, turnos: Td.length }); if (S.dias.length > 62) break; }
    /* por equipe */
    S.eq = {};
    for (const t of f.T) {
      const e = equipeDe(t, f.gPor[t.id]) || "sem equipe identificada", o = S.eq[e] = S.eq[e] || { turnos: 0, km: 0, pos: 0, abord: 0, j1: 0, tot: 0 };
      o.turnos++; o.km += +t.km || 0;
      const ev = S.fim.filter(x => x.turnoId === t.id); o.pos += ev.length; o.abord += ev.reduce((a, x) => a + (+x.abord || 0), 0);
      const g = f.gPor[t.id]; if (g && g.stHist) { const h = g.stHist.slice().sort((a, b) => a.t - b.t), end = g.fim || t.fim || Date.now(); h.forEach((x, i) => { const m = Math.max(0, ((i < h.length - 1 ? h[i + 1].t : end) - x.t) / 60000); o.tot += m; if (x.cod === "J1") o.j1 += m; }); }
    }
    /* status por viatura */
    S.stVtr = {};
    for (const g of f.G) { const h = (g.stHist || []).slice().sort((a, b) => a.t - b.t); if (!h.length) continue; const t = f.T.find(x => x.id === g.turnoId), end = g.fim || (t && t.fim) || Math.min(Date.now(), h[h.length - 1].t + 12 * 3600e3), o = S.stVtr[g.vtr] = S.stVtr[g.vtr] || {};
      h.forEach((x, i) => { const m = Math.max(0, ((i < h.length - 1 ? h[i + 1].t : end) - x.t) / 60000); const c = x.cod === "NB" ? "J12" : x.cod; o[c] = (o[c] || 0) + m; }); }
    S.filtros = { ...F }; S.nTiposDisp = R.tipos; return S;
  }
  function calcula() {
    const R = RAW, f = filtra(R);
    const S = C.calcEst(f.T, f.E, f.M, f.G, f.trilhas, R.de, R.ate, R.tf);
    S.hDe = R.hDe || ""; S.hAte = R.hAte || "";   // horário de começo e término (01/01/2027)
    C.estDirecionar(S, f.OC, !!Object.keys(f.trilhas).length, R.muitos);
    extras(S, f, R);
    if (R.prev) { const fp = filtra({ ...R.prev, trilhas: {}, OCp: [] }); const P = C.calcEst(fp.T, fp.E, fp.M, fp.G, {}, R.prev.de, R.prev.ate, R.tf); const tot = Object.values(P.jt || {}).reduce((a, b) => a + b, 0);
      S.prev = { de: R.prev.de, ate: R.prev.ate, km: P.km, abord: P.abord, pos: P.fim.length, j1pct: tot ? Math.round((P.jt.J1 || 0) / tot * 100) : null, poVisPct: P.pontos.length ? Math.round(P.pontos.filter(p => p.v).length / P.pontos.length * 100) : null, turnos: P.T.length }; }
    C.setEst(S); ULT = { S, f };
    return { S, f };
  }

  /* ---------- pedaços de tela ---------- */
  function delta(atual, ant, unid, pontos) {
    if (ant == null || atual == null) return `<i class="eeq">sem comparação</i>`;
    if (pontos) { const d = atual - ant; return d === 0 ? `<i class="eeq">= período anterior</i>` : `<i class="${d > 0 ? "eup" : "edn"}">${d > 0 ? "▲" : "▼"} ${Math.abs(d)} ponto${Math.abs(d) === 1 ? "" : "s"} sobre o período anterior</i>`; }
    if (!ant) return atual ? `<i class="eup">▲ novo no período</i>` : `<i class="eeq">= período anterior</i>`;
    const p = Math.round((atual - ant) / ant * 100); return p === 0 ? `<i class="eeq">= período anterior</i>` : `<i class="${p > 0 ? "eup" : "edn"}">${p > 0 ? "▲" : "▼"} ${Math.abs(p)}% sobre o período anterior</i>`;
  }
  const kpi = (rot, val, dl, tip) => `<div title="${C.esc(tip || "")}"><small>${rot}</small><b>${val}</b>${dl}</div>`;
  function resumoTexto(S) {
    const per = (S.hDe || S.hAte) ? `De ${C.dataBR(S.de)} ${S.hDe || "00:00"} a ${C.dataBR(S.ate)} ${S.hAte || "23:59"}` : S.de === S.ate ? "Em " + C.dataBR(S.de) : `De ${C.dataBR(S.de)} a ${C.dataBR(S.ate)}`, P = S.prev;
    const um = S.vtrs === 1;
    let t = `${per}, ${S.vtrs} viatura${um ? " fez" : "s fizeram"} ${S.T.length} turno${S.T.length === 1 ? "" : "s"} e ${um ? "patrulhou" : "patrulharam"} ${num(S.km)} km`;
    if (P && P.km) { const d = Math.round((S.km - P.km) / P.km * 100); t += d ? ` (${d > 0 ? "+" : ""}${d}% sobre o período anterior)` : ""; }
    t += `. ${S.fim.length === 1 ? "Foi realizado 1 PO" : "Foram realizados " + S.fim.length + " POs"}${S.poVisPct != null ? ` (${S.poVisPct}% dos POs do roteiro visitados)` : ""} e ${S.abord === 1 ? "1 abordagem" : S.abord + " abordagens"}.`;
    if (S.j1pct != null) t += ` As guarnições ficaram ${S.j1pct}% do tempo disponíveis em patrulha (J1).`;
    if (S.misPct != null) t += ` As missões foram ${S.misPct}% cumpridas.`;
    if (G() && S.temTrj) { const tot = Object.values(S.setMin).reduce((a, b) => a + b, 0); if (tot) { const pior = [1, 2, 3, 4, 5].map(n => ({ n, d: Math.round(S.setMin[n] / tot * 100) - G().REF[n].furtos })).sort((a, b) => a.d - b.d)[0]; if (pior.d <= -8) t += ` O setor ${pior.n} – ${G().NOME[pior.n]} recebeu ${Math.round(S.setMin[pior.n] / tot * 100)}% da patrulha para ${G().REF[pior.n].furtos}% dos furtos da cidade.`; } }
    if (S.gapMin >= 30) t += ` Houve ${C.fmtMin(S.gapMin)} sem GPS no total.`;
    return t;
  }
  function alertas(S) {
    const a = [];
    if (G() && S.temTrj) { const tot = Object.values(S.setMin).reduce((x, y) => x + y, 0); if (tot) for (const n of [1, 2, 3, 4, 5]) { const p = Math.round(S.setMin[n] / tot * 100), r = G().REF[n].furtos; if (r - p >= 8) a.push(["", `<b>Setor ${n} – ${G().NOME[n]}</b>: ${r}% dos furtos da cidade e só ${p}% da patrulha no período.`]); } }
    for (const x of (S.fora || []).slice(0, 5)) a.push(["", `<b>VTR ${C.esc(x.vtr)} fora de Itajaí</b>: ${x.min >= 1 ? C.fmtMin(x.min) + " durante o turno" : ""}${x.min >= 1 && x.dep >= 1 ? " e " : ""}${x.dep >= 1 ? C.fmtMin(x.dep) + " depois do encerramento" : ""} (de ${new Date(x.ini).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} a ${new Date(x.fim).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}). Esse tempo não entra no mapa de calor nem nas ruas mais patrulhadas.`]);
    if (S.naoVis.length) a.push(["", `<b>${S.naoVis.length} PO(s) sem nenhuma visita</b>: ${S.naoVis.slice(0, 8).map(p => `${p.c} ${C.esc(p.n)}`).join("; ")}${S.naoVis.length > 8 ? "…" : ""}.`]);
    if (S.misFal.length) a.push(["", `<b>${S.misFal.length} missão(ões) não cumprida(s) integralmente</b>: ${S.misFal.slice(0, 5).map(x => `${C.dataBR(x.m.data).slice(0, 5)} ${C.esc(x.m.titulo || "")} – ${C.esc(x.m.local || "")} (${x.x}/${x.e})`).join("; ")}${S.misFal.length > 5 ? "…" : ""}.`]);
    if (S.pausas.length) a.push(["w", `<b>${S.pausas.length} pausa(s) acima do limite</b>: ${S.pausas.slice(0, 5).map(p => `VTR ${C.esc(p.vtr)} ${p.cod} ${C.fmtMin(p.min)}`).join("; ")}${S.pausas.length > 5 ? "…" : ""}.`]);
    if (S.gapMin >= 30) a.push(["w", `<b>${C.fmtMin(S.gapMin)} sem GPS</b>: ${S.gapVtr.slice(0, 4).map(g => `VTR ${C.esc(g.vtr)} ${C.fmtMin(g.min)}`).join("; ")}.`]);
    for (const [k, q] of Object.entries(S.reg)) { const e = Object.entries(q).sort((x, y) => x[1] - y[1]); if (e.length && e[e.length - 1][1] > 0 && e[0][1] < e[e.length - 1][1] * 0.35) a.push(["w", `<b>${C.esc(C.nomeSetor(k))}</b>: região <b>${e[0][0]}</b> pouco patrulhada (${(e[0][1] / 1000).toFixed(1)} km contra ${(e[e.length - 1][1] / 1000).toFixed(1)} km na ${e[e.length - 1][0]}).`]); }
    if (S.nao.length) a.push(["i", `<b>${S.nao.length} PO(s) não realizado(s)</b>. Motivos: ${S.motivos.slice(0, 4).map(m => `${C.esc(m.k)} (${m.n})`).join("; ")}.`]);
    if (S.avLoc.length) a.push(["i", `<b>Locais escolhidos pelas guarnições para PO</b>: ${S.avLoc.slice(0, 5).map(x => `${C.esc(x.k)} (${x.n})`).join("; ")}. Avaliar inclusão como ponto fixo.`]);
    return a;
  }
  const alertasHTML = S => { const a = alertas(S); return a.length ? a.map(([c, t]) => `<div class="al ${c}">${t}</div>`).join("") : `<p class="vazio">Nenhum ponto de atenção no período.</p>`; };
  function setorHTML(S, clic) {
    if (!G()) return "";
    const tot = Object.values(S.setMin).reduce((a, b) => a + b, 0), mx = Math.max(1, ...[1, 2, 3, 4, 5].map(n => Math.max(tot ? S.setMin[n] / tot * 100 : 0, G().REF[n].furtos)));
    if (!S.temTrj) return `<p class="vazio">Marque “carregar trajetos” e gere de novo para ver a patrulha por setor.</p>`;
    return [1, 2, 3, 4, 5].map(n => { const p = tot ? Math.round(S.setMin[n] / tot * 100) : 0, r = G().REF[n].furtos, sel = S.filtros.setor === "Setor " + n;
      return `<div class="br${clic ? " cl" : ""}" ${clic ? `data-evset="Setor ${n}" role="button" tabindex="0"` : ""} title="Setor ${n} – ${G().NOME[n]}: ${C.fmtMin(S.setMin[n])} de patrulha (${p}%) • ${r}% dos furtos e ${G().REF[n].roubos}% dos roubos da cidade${S.ocSet[n] ? " • " + S.ocSet[n] + " furto(s)/roubo(s) registrados no período" : ""}${clic ? " • clique para filtrar" : ""}">
        <span style="${sel ? "font-weight:800;" : ""}color:${G().COR[n]}">${n} · ${G().NOME[n]}</span><div><div class="bt"><i style="width:${p / mx * 100}%;background:${G().COR[n]}"></i></div><div class="bt2"><i style="width:${r / mx * 100}%"></i></div></div><span>${p}% <span class="mut">/ ${r}%</span></span></div>`; }).join("") +
      `<div class="lg"><span style="--c:#d6338a">patrulha no setor (tempo)</span><span style="--c:var(--e-mut)">furtos da cidade (SMSP)</span></div>`;
  }
  function horasHTML(S) {
    const mx = Math.max(1, ...S.hora);
    return `<div class="vb">${S.hora.map((v, h) => `<div title="${h}h: ${v} PO(s)${h >= 23 || h < 5 ? " • faixa prioritária da OS 135" : ""}"><em>${v || ""}</em><i style="height:${Math.round(v / mx * 100)}%;${h >= 23 || h < 5 ? "background:#f97316" : ""}"></i><small>${h % 3 === 0 ? h + "h" : ""}</small></div>`).join("")}</div><div class="lg"><span style="--c:#f97316">faixa prioritária da OS 135 (23h às 05h)</span></div>`;
  }
  function diasHTML(S) {
    if (S.dias.length < 2) return `<p class="vazio">Escolha um período de 2 dias ou mais para ver a evolução.</p>`;
    const mx = Math.max(1, ...S.dias.map(d => d.km));
    return `<div class="vb">${S.dias.map(d => `<div title="${C.dataBR(d.d)}: ${num(d.km)} km, ${d.pos} PO(s), ${d.turnos} turno(s)"><em>${d.pos || ""}</em><i style="height:${Math.round(d.km / mx * 100)}%"></i><small>${S.dias.length <= 15 || +d.d.slice(8) % 5 === 1 ? d.d.slice(8) + "/" + d.d.slice(5, 7) : ""}</small></div>`).join("")}</div><div class="lg"><span style="--c:var(--e-acc)">km patrulhados por dia</span><span style="--c:transparent">número acima: POs realizados</span></div>`;
  }
  function stVtrHTML(S) {
    const L = Object.entries(S.stVtr).sort((a, b) => String(a[0]).localeCompare(String(b[0]), "pt", { numeric: true })); if (!L.length) return `<p class="vazio">Sem registro de status no período.</p>`;
    const cods = Object.keys(C.JST);
    return L.map(([v, o]) => { const tot = Object.values(o).reduce((a, b) => a + b, 0) || 1; return `<div class="br" style="grid-template-columns:80px 1fr 64px"><span><b>VTR ${C.esc(v)}</b></span><div class="sk">${cods.filter(c => o[c]).map(c => `<i style="width:${o[c] / tot * 100}%;background:${C.JST[c][1]}" title="VTR ${C.esc(v)} – ${c} ${C.esc(C.JST[c][0])}: ${C.fmtMin(o[c])} (${Math.round(o[c] / tot * 100)}%)"></i>`).join("")}</div><span>${Math.round((o.J1 || 0) / tot * 100)}% J1</span></div>`; }).join("") +
      `<div class="lg">${cods.filter(c => L.some(([, o]) => o[c])).map(c => `<span style="--c:${C.JST[c][1]}">${c} ${C.esc(C.JST[c][0])}</span>`).join("")}</div>`;
  }
  function barras(rows, unid) {
    const mx = Math.max(1, ...rows.map(r => r.v));
    return rows.map(r => `<div class="br" title="${C.esc(r.tip || "")}"><span>${r.lab}</span><div class="bt"><i style="width:${r.v / mx * 100}%;background:${r.cor || "var(--e-acc)"}"></i></div><span>${r.txt != null ? r.txt : r.v}</span></div>`).join("");
  }
  function equipeHTML(S) {
    const L = Object.entries(S.eq).sort((a, b) => a[0].localeCompare(b[0])); if (!L.length) return `<p class="vazio">Sem turnos no período.</p>`;
    const mxk = Math.max(1, ...L.map(([, o]) => o.km)), mxp = Math.max(1, ...L.map(([, o]) => o.pos));
    return `<table><thead><tr><th>Equipe</th><th>Turnos</th><th style="width:28%">km</th><th style="width:22%">POs</th><th>Abord.</th><th>Tempo em J1</th></tr></thead><tbody>${L.map(([e, o]) => `<tr><td><b>${C.esc(e)}</b></td><td>${o.turnos}</td><td><div class="bt" title="${num(o.km)} km"><i style="width:${o.km / mxk * 100}%;background:var(--e-acc)"></i></div><small>${num(o.km)} km</small></td><td><div class="bt"><i style="width:${o.pos / mxp * 100}%;background:#22c55e"></i></div><small>${o.pos}</small></td><td>${o.abord}</td><td>${o.tot ? Math.round(o.j1 / o.tot * 100) + "%" : "—"}</td></tr>`).join("")}</tbody></table><p class="mut" style="font-size:12px">A equipe sai da escala publicada (nomes da guarnição) ou da guarnição criada pela escala. Comparação entre equipes, sem classificar guardas.</p>`;
  }
  function tabela(cab, linhas) { return `<table><thead><tr>${cab.map(c => `<th>${c}</th>`).join("")}</tr></thead><tbody>${linhas.join("")}</tbody></table>`; }

  function secoes(S, imp) {
    const per = (S.hDe || S.hAte) ? `${C.dataBR(S.de)} ${S.hDe || "00:00"} a ${C.dataBR(S.ate)} ${S.hAte || "23:59"}` : S.de === S.ate ? C.dataBR(S.de) : `${C.dataBR(S.de)} a ${C.dataBR(S.ate)}`, P = S.prev || {};
    const geral = `<div class="kp">
        ${kpi("km patrulhados", num(S.km), delta(S.km, P.km), "Soma dos km dos turnos")}
        ${kpi("POs do roteiro visitados", S.poVisPct == null ? "—" : S.poVisPct + "%", delta(S.poVisPct, P.poVisPct, "", true), "Pontos do roteiro com pelo menos uma visita")}
        ${kpi("tempo em patrulha (J1)", S.j1pct == null ? "—" : S.j1pct + "%", delta(S.j1pct, P.j1pct, "", true), "Parte do tempo dos turnos em J1 – Disponível")}
        ${kpi("abordagens", num(S.abord), delta(S.abord, P.abord), "Abordagens informadas ao concluir os POs")}</div>
      <div class="ch"><span><b>${S.T.length}</b> turnos</span><span><b>${S.vtrs}</b> viaturas</span><span><b>${S.fim.length}</b> POs realizados (${S.fSet.length} setor • ${S.fMis.length} missão • ${S.fAv.length} outro local)</span><span><b>${S.nao.length}</b> não realizados</span><span>missões <b>${S.misPct == null ? "—" : S.misPct + "%"}</b></span><span>duração média do PO <b>${C.fmtMin(S.durMed)}</b></span><span>sem GPS <b>${C.fmtMin(S.gapMin)}</b></span>${S.prev ? `<span>comparado com ${C.dataBR(P.de)}${P.de !== P.ate ? " a " + C.dataBR(P.ate) : ""}</span>` : ""}</div>
      <div class="cd"><h4>Resumo</h4><p class="rs">${resumoTexto(S)}</p></div>
      <div class="g2"><div class="cd"><h4>Patrulha por setor × furtos do setor</h4>${setorHTML(S, !imp)}</div><div class="cd"><h4>Onde merece atenção</h4>${alertasHTML(S)}</div></div>
      <div class="g2"><div class="cd"><h4>Evolução no período</h4>${diasHTML(S)}</div><div class="cd"><h4>POs por horário</h4>${horasHTML(S)}</div></div>`;
    const pat = `<div class="cd"><h4>Mapa de calor do patrulhamento</h4>${S.temTrj ? C.legenda("pat", "pouco", "muito patrulhado") + `<p class="mut" style="margin:4px 0 0;font-size:13px">No mapa, cada quadra de ~130 m tem a cor do tempo que as viaturas passaram ali, sem os arredores da base e as pausas de J4 e J12.</p>${imp ? '<p class="mut" style="font-size:9.5pt;margin:4px 0 0">O mapa está na página seguinte, em folha inteira.</p>' : ""}` : `<p class="vazio">${S.muitos ? "Período com mais de 150 turnos: reduza o período para ver o mapa de calor." : "Marque “carregar trajetos” e gere de novo."}</p>`}</div>
      <div class="g2"><div class="cd"><h4>Ruas mais patrulhadas</h4>${S.temTrj ? `<div id="eRuas">${C.ruasHTML(S)}</div>` : `<p class="vazio">Precisa dos trajetos.</p>`}</div>
      <div class="cd"><h4>Onde direcionar o patrulhamento</h4>${S.dir.length ? `<p class="mut" style="margin:0 0 4px;font-size:13px">Números roxos no mapa: POs pouco visitados e locais de furto e roubo com pouca patrulha por perto.</p>` + S.dir.map((d, i) => `<div class="dir"><b class="k">${i + 1}</b><span>${d.txt}</span></div>`).join("") : `<p class="vazio">Nada a direcionar.</p>`}</div></div>
      <div class="g2"><div class="cd"><h4>Paradas fora de PO (mais de 30 min)</h4>${Object.keys(S.parad || {}).length ? tabela(["Viatura", "Paradas", "Tempo parado"], Object.entries(S.parad).sort((a, b) => b[1].min - a[1].min).map(([v, o]) => `<tr><td>VTR ${C.esc(v)}</td><td>${o.n}</td><td>${C.fmtMin(o.min)}</td></tr>`)) : `<p class="vazio">Nenhuma (sem contar base e pausas de J4/J12).</p>`}</div>
      <div class="cd"><h4>Tempo na base</h4>${Object.keys(S.base || {}).length ? tabela(["Viatura", "Entradas", "Tempo", "Motivos"], Object.entries(S.base).sort((a, b) => b[1].min - a[1].min).map(([v, o]) => `<tr><td>VTR ${C.esc(v)}</td><td>${o.n}</td><td>${C.fmtMin(o.min)}</td><td>${Object.entries(o.mot).map(([m, x]) => `${C.esc(m)} ${C.fmtMin(x)}`).join("; ")}</td></tr>`)) : `<p class="vazio">Nenhuma entrada na base.</p>`}</div></div>`;
    const setores = [...new Set(S.pontos.map(p => p.setor))];
    const pos = `<div class="cd"><h4>Visitas por PO do roteiro</h4>${S.pontos.length ? setores.map(k => `<p style="margin:8px 0 2px;font-weight:700;color:var(--e-acc)">${C.esc(C.nomeSetor(k))}</p>` + barras(S.pontos.filter(p => p.setor === k).map(p => ({ lab: `${C.esc(p.c)} ${C.esc(p.n)}`, v: p.v, cor: p.v ? "#22c55e" : "#ef4444", txt: p.v ? p.v : "0 ⚠", tip: `${p.c} – ${p.n}: ${p.v} visita(s)` })))).join("") : `<p class="vazio">Nenhum PO de roteiro no período.</p>`}</div>
      <div class="g2"><div class="cd"><h4>POs não realizados – motivos</h4>${S.motivos.length ? barras(S.motivos.map(m => ({ lab: C.esc(m.k || "sem motivo"), v: m.n, cor: "#eab308", tip: (m.vtrs || []).map(v => "VTR " + v).join(", ") }))) : `<p class="vazio">Nenhum PO não realizado.</p>`}</div>
      <div class="cd"><h4>Missões</h4><p style="margin:0 0 6px">${S.espT ? `${S.okT} de ${S.espT} POs de missão cumpridos (${S.misPct}%).` : "Nenhuma missão no período."}</p>${S.misFal.length ? tabela(["Data", "Missão", "Feito"], S.misFal.map(x => `<tr><td>${C.dataBR(x.m.data).slice(0, 5)}</td><td>${C.esc(x.m.titulo || "")} – ${C.esc(x.m.local || "")}</td><td>${x.x}/${x.e}</td></tr>`)) : ""}</div></div>
      ${S.avLoc.length ? `<div class="cd"><h4>Outros locais escolhidos para PO</h4>${barras(S.avLoc.slice(0, 12).map(a => ({ lab: C.esc(a.k), v: a.n, cor: "#f97316" })))}</div>` : ""}`;
    const st = `<div class="kp">${Object.entries(C.JST).filter(([k]) => k !== "NB" && (S.jt[k] || 0) > 0).map(([k, [n, cor]]) => `<div style="border-top:4px solid ${cor}"><small>${k} – ${C.esc(n)}</small><b style="font-size:22px">${C.fmtMin(S.jt[k] || 0)}</b></div>`).join("") || `<p class="vazio">Sem registro de status.</p>`}</div>
      <div class="cd"><h4>Tempo em cada status, por viatura</h4>${stVtrHTML(S)}</div>
      <div class="g2"><div class="cd"><h4>Pausas acima do limite</h4>${S.pausas.length ? tabela(["Data", "VTR", "Status", "Duração"], S.pausas.slice().sort((a, b) => b.min - a.min).map(p => `<tr><td>${p.data ? C.dataBR(p.data).slice(0, 5) : ""} ${C.hhmm(p.t)}</td><td>VTR ${C.esc(p.vtr)}</td><td>${p.cod}</td><td>${C.fmtMin(p.min)}</td></tr>`)) : `<p class="vazio">Nenhuma pausa acima do limite.</p>`}</div>
      <div class="cd"><h4>Empenho em J2 por local</h4>${Object.keys(S.j2 || {}).length ? tabela(["Local", "Vezes", "Tempo", "Viaturas"], Object.entries(S.j2).sort((a, b) => b[1].min - a[1].min).map(([k, o]) => `<tr><td>${C.esc(k)}</td><td>${o.n}</td><td>${C.fmtMin(o.min)}</td><td>${[...o.vtrs].map(v => "VTR " + C.esc(v)).join(", ")}</td></tr>`)) : `<p class="vazio">Nenhum J2 no período.</p>`}</div></div>`;
    const gps = `<div class="kp">${kpi("tempo sem GPS", C.fmtMin(S.gapMin), "", "Soma dos intervalos sem posição dentro dos turnos")}${kpi("viaturas com falha", S.gapVtr.length, "", "")}</div>
      <div class="cd"><h4>Tempo sem GPS por viatura</h4>${S.gapVtr.length ? barras(S.gapVtr.map(g => ({ lab: "VTR " + C.esc(g.vtr), v: g.min, cor: "#ef4444", txt: C.fmtMin(g.min), tip: `${g.n} intervalo(s)` }))) : `<p class="vazio">Nenhum intervalo sem GPS no período.</p>`}<p class="mut" style="font-size:12px">Para o detalhe de cada aparelho (bateria, permissão, versão do app), veja “Qualidade do sinal GPS” no Ao vivo.</p></div>`;
    const gu = `<div class="cd"><h4>Comparação entre equipes</h4>${equipeHTML(S)}</div>
      <div class="cd"><h4>O que foi feito – por guarnição</h4>${tabela(["Data / VTR", "Guarnição", "Turno", "POs (S/M/O)", "Abord.", "km"], S.linhas.map(l => `<tr><td>${C.dataBR(l.t.data).slice(0, 5)}<br><b>VTR ${C.esc(l.t.viatura)}</b></td><td>${C.esc(l.g.tipo || (C.SET[l.t.setor] || {}).nome || "")}<br><span class="mut">${C.esc(l.t.comandante || "")}</span></td><td>${C.hhmm(l.t.inicio)}–${l.t.fim ? C.hhmm(l.t.fim) : "…"}${l.gap ? `<br><span class="err" style="font-size:12px">${C.fmtMin(l.gap)} sem GPS</span>` : ""}</td><td>${l.s}/${l.mi}/${l.av}${l.nao ? `<br><span class="mut">${l.nao} não realizado(s)</span>` : ""}</td><td>${l.ab}</td><td>${(+l.t.km || 0).toFixed(1)}</td></tr>`))}</div>`;
    return { geral, pat, pos, st, gps, gu, per };
  }
  function filtroTxt(S) { const f = S.filtros || {}; const L = [f.setor && (f.setor + (G() ? " – " + G().NOME[G().num(f.setor)] : "")), f.equipe && "equipe " + f.equipe, f.tipo, { "": "", d: "turno diurno", n: "turno noturno" }[S.tf]].filter(Boolean); return L.length ? L.join(" • ") : "todos os setores, equipes e turnos"; }

  function render() {
    estilo();
    const out = document.getElementById("eOut"); if (!out || !RAW) return;
    const { S } = calcula(), x = secoes(S, false);
    const opt = (L, v, tod) => `<option value="">${tod}</option>` + L.map(o => `<option${o === v ? " selected" : ""}>${C.esc(o)}</option>`).join("");
    if (!S.T.length) {
      out.innerHTML = `<div class="estv${CLARO ? " claro" : ""}">${cab(S, x.per)}${filtros()}<p class="vazio" style="padding:10px">Nenhum turno em ${x.per} com esses filtros.</p></div>`;
    } else {
      out.innerHTML = `<div class="estv${CLARO ? " claro" : ""}">${cab(S, x.per)}${filtros()}
        <div class="evt" role="tablist">${ABAS.map(([k, t]) => `<button role="tab" aria-selected="${k === ABA}" class="${k === ABA ? "on" : ""}" data-evaba="${k}">${t}</button>`).join("")}</div>
        ${ABAS.map(([k]) => `<div data-evpan="${k}" ${k === ABA ? "" : "hidden"}>${x[k]}</div>`).join("")}</div>`;
    }
    function filtros() {
      return `<div class="evf"><div><label for="evSet">Setor</label><select id="evSet">${opt(G() ? [1, 2, 3, 4, 5].map(n => "Setor " + n) : [], F.setor, "Todos os setores")}</select></div>
        <div><label for="evEq">Equipe</label><select id="evEq">${opt(RAW.equipes, F.equipe, "Todas as equipes")}</select></div>
        <div><label for="evTipo">Tipo de guarnição</label><select id="evTipo">${opt(RAW.tipos, F.tipo, "Todos os tipos")}</select></div>
        ${F.setor || F.equipe || F.tipo ? `<button class="sm" id="evLimpa">Limpar filtros</button>` : ""}</div>`;
    }
    ligar(out);
    const f = ULT.f; try { C.desenhaEst(S, f.trilhas, f.T, f.OC); } catch (e) { }
    if (G() && F.setor && window.GMI_SETLAYER && GMI_SETLAYER.destacar) GMI_SETLAYER.destacar(G().num(F.setor));
    try { C.preencheRuas(S); } catch (e) { }
    const p = document.getElementById("ePrint"); if (p) p.disabled = false;
  }
  function cab(S, per) {
    return `<div class="evh"><img src="img/brasao_gm.png" alt="Brasão da Guarda Municipal de Itajaí"><div class="sp"><h2>Estatísticas operacionais</h2><p>Guarda Municipal de Itajaí • ${per} • ${C.esc(filtroTxt(S))}</p></div>
      <button id="evTema" title="Tema claro para apresentar ou escuro para o dia a dia">${CLARO ? "Tema escuro" : "Tema claro"}</button><button id="evXls" title="Planilha com as tabelas">Excel</button><button class="pri" id="evPdf" title="Relatório completo para imprimir ou salvar em PDF">Relatório PDF</button></div>`;
  }
  function ligar(out) {
    const q = s => out.querySelector(s);
    out.querySelectorAll("[data-evaba]").forEach(b => b.onclick = () => { ABA = b.dataset.evaba; out.querySelectorAll("[data-evaba]").forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-selected", x === b); }); out.querySelectorAll("[data-evpan]").forEach(p => p.hidden = p.dataset.evpan !== ABA); });
    const muda = () => { F.setor = (q("#evSet") || {}).value || ""; F.equipe = (q("#evEq") || {}).value || ""; F.tipo = (q("#evTipo") || {}).value || ""; render(); };
    ["#evSet", "#evEq", "#evTipo"].forEach(s => { const e = q(s); if (e) e.onchange = muda; });
    const l = q("#evLimpa"); if (l) l.onclick = () => { F = { setor: "", equipe: "", tipo: "" }; if (window.GMI_SETLAYER && GMI_SETLAYER.destacar) GMI_SETLAYER.destacar(0); render(); };
    out.querySelectorAll("[data-evset]").forEach(b => { const go = () => { F.setor = F.setor === b.dataset.evset ? "" : b.dataset.evset; if (!F.setor && window.GMI_SETLAYER && GMI_SETLAYER.destacar) GMI_SETLAYER.destacar(0); render(); }; b.onclick = go; b.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } }; });
    const t = q("#evTema"); if (t) t.onclick = () => { CLARO = !CLARO; try { localStorage.gmiEstClaro = CLARO ? "1" : "0"; } catch (e) { } render(); };
    const p = q("#evPdf"); if (p) p.onclick = imprimir;
    const x = q("#evXls"); if (x) x.onclick = excel;
  }

  /* ---------- entrada: chamado pela Central depois de carregar os dados ---------- */
  async function carregar(raw, ctx) {
    C = ctx || C;
    await carregaEquipes();
    const gPor = {}; for (const g of raw.G) gPor[g.turnoId || g.id] = g;
    raw.tipos = [...new Set(raw.T.map(t => (t.guarnicao || {}).tipo).filter(Boolean))].sort();
    raw.equipes = [...new Set(raw.T.map(t => equipeDe(t, gPor[t.id])).filter(Boolean))].sort();
    RAW = raw; if (F.equipe && !raw.equipes.includes(F.equipe)) F.equipe = ""; if (F.tipo && !raw.tipos.includes(F.tipo)) F.tipo = "";
    render();
  }

  /* ---------- relatório PDF (impressão, tema claro, capa com o brasão) ---------- */
  /* quem assina: os GMs marcados como Diretor Operacional e Comandante (função no cadastro; Comandante = chave "coordenador") */
  async function assinaturas(dbx) {
    const D0 = dbx || C.db;
    const nome = async (fn, rot) => { try { const q = await D0.collection("users").where("funcao", "==", fn).get(); const u = q.docs.map(d => d.data()).filter(u => u.role !== "inativo")[0]; return u ? { n: u.nome || "", m: u.matricula || "", rot } : { n: "", m: "", rot }; } catch (e) { return { n: "", m: "", rot }; } };
    return Promise.all([nome("diretor_op", "Diretor Operacional"), nome("coordenador", "Comandante da Guarda Municipal")]);
  }
  const ex = t => String(t == null ? "" : t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const assHTML = L => `<div class="ass">${L.map(a => `<div>${a.n ? `<b>${ex(a.n)}</b>${a.m ? "<br>Matrícula " + ex(a.m) : ""}<br>` : ""}${ex(a.rot)}</div>`).join("")}</div>`;
  async function imprimir() {
    if (!ULT) return; const S = ULT.S, x = secoes(S, true), w = window.open("", "_blank"); if (!w) { alert("Libere as janelas (pop-ups) deste site para gerar o relatório."); return; }
    w.document.write('<p style="font-family:sans-serif;padding:20px">Montando o relatório…</p>');
    const ASS = await assinaturas();
    const comMapa = S.temTrj && Object.keys(S.heat || {}).length, MD = comMapa ? JSON.stringify(C.dadosMapaImp(S)) : "null", SG = comMapa && G() ? JSON.stringify(G().GEO) : "null", SC = G() ? JSON.stringify(G().COR) : "{}",
      SEL = S.filtros && S.filtros.setor && G() ? G().num(S.filtros.setor) : 0,
      BND = (() => { if (SEL) { const f = G().GEO.features.find(x => x.properties.setor === SEL), P = (f.geometry.type === "Polygon" ? f.geometry.coordinates : f.geometry.coordinates.flat()).flat(); return JSON.stringify([[Math.min(...P.map(p => p[1])), Math.min(...P.map(p => p[0]))], [Math.max(...P.map(p => p[1])), Math.max(...P.map(p => p[0]))]]); } return JSON.stringify([[-26.962, -48.752], [-26.858, -48.618]]); })(), css = document.getElementById("evCss").textContent;
    const brasao = new URL("img/brasao_gm.png", location.href).href;
    w.document.open();
    w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório estatístico – GMI – ${C.esc(x.per)}</title>${comMapa ? '<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">' : ""}
      <style>@page{size:A4 portrait;margin:12mm}body{font:10.5pt Calibri,Carlito,Arial,sans-serif;margin:0;color:#0b1b3f;-webkit-print-color-adjust:exact;print-color-adjust:exact}${css}
      .estv{padding:0!important;background:#fff!important}.estv .cd,.estv .kp>div{break-inside:avoid}.estv .g2{grid-template-columns:1fr 1fr}h3.sec{font-size:14pt;color:#001A67;border-bottom:2px solid #F2C200;padding-bottom:3px;margin:16px 0 8px;break-after:avoid}
      table{width:100%;border-collapse:collapse;font-size:9.5pt}th,td{border:1px solid #dbe1ee;padding:3px 5px;text-align:left;vertical-align:top}th{background:#eef2f9}
      .capa{height:255mm;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;break-after:page}.capa img{width:42mm}.capa h1{font-size:22pt;color:#001A67;margin:10mm 0 2mm}.capa h2{font-size:14pt;font-weight:400;margin:0}.capa p{color:#55627d}
      .ass{margin-top:22mm;display:flex;justify-content:space-around;text-align:center}.ass div{border-top:1px solid #0b1b3f;width:65mm;padding-top:2mm;font-size:9.5pt}
      .pgmapa{break-before:page;break-after:page}#pm{width:186mm;height:240mm;margin:4px 0;border:1px solid #dbe1ee}body{max-width:186mm;margin:0 auto}.pml{font-size:9pt;color:#55627d}.pt{display:inline-block;width:9px;height:9px;border-radius:50%;margin:0 3px 0 10px}.dn{background:#a855f7;color:#fff;border-radius:50%;width:20px;height:20px;display:flex;align-items:center;justify-content:center;font:700 10px sans-serif}
      .dir{display:grid;grid-template-columns:26px 1fr;gap:6px;padding:4px 0;border-bottom:1px solid #dbe1ee}.dir b.k{background:#a855f7;color:#fff;border-radius:50%;width:20px;height:20px;display:flex;align-items:center;justify-content:center;font-size:9pt}
      .leg{display:flex;gap:6px;align-items:center;font-size:9pt}.leg i{flex:1;height:8px;border-radius:4px}#aguarde{position:fixed;top:8px;right:8px;background:#001A67;color:#fff;padding:6px 10px;border-radius:6px}@media print{#aguarde{display:none}}</style></head><body>
      ${comMapa ? '<div id="aguarde">Carregando o mapa…</div>' : ""}
      <div class="capa"><img src="${brasao}" alt=""><h1>Relatório estatístico do patrulhamento</h1><h2>Guarda Municipal de Itajaí</h2><p style="margin-top:8mm;font-size:13pt;color:#0b1b3f"><b>${C.esc(x.per)}</b></p><p>${C.esc(filtroTxt(S))}</p><p style="margin-top:20mm">Gerado em ${new Date().toLocaleString("pt-BR")} por ${C.esc(C.ME.nome || "")}<br>Secretaria Municipal de Segurança Pública • uso interno</p></div>
      <div class="estv claro"><h3 class="sec">1. Visão geral</h3>${x.geral}<h3 class="sec">2. Patrulhamento</h3>${x.pat}${comMapa ? `<div class="pgmapa"><h3 class="sec" style="margin-top:0">Mapa de calor do patrulhamento – ${C.esc(x.per)}${S.filtros && S.filtros.setor && G() ? " – " + C.esc(S.filtros.setor + " · " + G().NOME[G().num(S.filtros.setor)]) : ""}</h3><div id="pm"></div>
        <div class="pml"><span class="pt" style="background:#1fa463"></span>PO visitado <span class="pt" style="background:#e5484d"></span>PO sem visita <span class="pt" style="background:#a855f7"></span>onde direcionar (número da lista “Onde direcionar”) <span style="margin-left:10px">Calor: azul = pouco, vermelho = muito patrulhado. Contornos tracejados: setores da GMI.</span></div></div>` : ""}<h3 class="sec">3. POs e missões</h3>${x.pos}<h3 class="sec">4. Pausas e status</h3>${x.st}<h3 class="sec">5. Qualidade do GPS</h3>${x.gps}<h3 class="sec">6. Por guarnição e equipe</h3>${x.gu}
      <p class="mut" style="font-size:9pt;margin-top:10px">Participação dos setores nos furtos e roubos: ${C.esc(G() ? G().REF.fonte : "")}. Dados do Sistema GMI (turnos, eventos e trajetos das viaturas).</p>
      ${assHTML(ASS)}</div>
      ${comMapa ? `<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"><\/script><script>(function(){const D=${MD};let feito=false;const imprime=()=>{if(feito)return;feito=true;const a=document.getElementById("aguarde");if(a)a.remove();setTimeout(()=>print(),400)};
        try{const m=L.map("pm",{zoomControl:false,attributionControl:true,zoomSnap:.25,fadeAnimation:false,zoomAnimation:false,inertia:false});const tl=L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(m);m.fitBounds(${BND},{padding:[6,6]});   /* Itajaí urbano fixo (setores 1 a 4); com um setor escolhido, o enquadramento é o dele */
        const SG=${SG},SC=${SC},SEL=${SEL};if(SG)L.geoJSON(SG,{interactive:false,style:f=>({color:SC[f.properties.setor]||"#333",weight:f.properties.setor===SEL?3.5:2,opacity:SEL&&f.properties.setor!==SEL?.45:.9,fill:false,dashArray:f.properties.setor===SEL?null:"6 4"})}).addTo(m);
        for(const c of D.cel)L.rectangle([[c[0],c[1]],[c[2],c[3]]],{stroke:false,fillColor:c[4],fillOpacity:c[5],interactive:false}).addTo(m);
        for(const p of D.po)L.circleMarker([p[0],p[1]],{radius:3.5,color:"#111",weight:1,fillColor:p[2]?"#1fa463":"#e5484d",fillOpacity:1,interactive:false}).addTo(m);
        D.dir.forEach((d,i)=>{L.circle(d,{radius:160,color:"#a855f7",weight:1.5,dashArray:"5 4",fillOpacity:.08,interactive:false}).addTo(m);L.marker(d,{interactive:false,icon:L.divIcon({className:"",html:'<span class="dn">'+(i+1)+'</span>',iconSize:[20,20],iconAnchor:[10,10]})}).addTo(m)});
        tl.on("load",imprime);setTimeout(imprime,9000)}catch(e){imprime()}})();<\/script>` : `<script>setTimeout(()=>print(),600)<\/script>`}</body></html>`);
    w.document.close();
  }

  /* ---------- Excel (planilha XML com várias abas; abre no Excel e no LibreOffice) ---------- */
  function excel() {
    if (!ULT) return; const S = ULT.S, x = v => String(v == null ? "" : v).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const cel = v => typeof v === "number" && isFinite(v) ? `<Cell><Data ss:Type="Number">${Math.round(v * 100) / 100}</Data></Cell>` : `<Cell><Data ss:Type="String">${x(v)}</Data></Cell>`;
    const aba = (nome, cab, linhas) => `<Worksheet ss:Name="${x(nome)}"><Table><Row>${cab.map(c => `<Cell ss:StyleID="h"><Data ss:Type="String">${x(c)}</Data></Cell>`).join("")}</Row>${linhas.map(l => `<Row>${l.map(cel).join("")}</Row>`).join("")}</Table></Worksheet>`;
    const per = (S.hDe || S.hAte) ? `${C.dataBR(S.de)} ${S.hDe || "00:00"} a ${C.dataBR(S.ate)} ${S.hAte || "23:59"}` : S.de === S.ate ? C.dataBR(S.de) : `${C.dataBR(S.de)} a ${C.dataBR(S.ate)}`, tot = Object.values(S.setMin).reduce((a, b) => a + b, 0);
    const abas = [
      aba("Resumo", ["Indicador", "Valor"], [["Período", per], ["Filtros", filtroTxt(S)], ["Turnos", S.T.length], ["Viaturas", S.vtrs], ["km patrulhados", S.km], ["POs realizados", S.fim.length], ["POs não realizados", S.nao.length], ["POs do roteiro visitados (%)", S.poVisPct == null ? "" : S.poVisPct], ["Tempo em J1 (%)", S.j1pct == null ? "" : S.j1pct], ["Abordagens", S.abord], ["Missões cumpridas (%)", S.misPct == null ? "" : S.misPct], ["Minutos sem GPS", S.gapMin], ["Resumo", resumoTexto(S).replace(/<[^>]+>/g, "")]]),
      aba("Por guarnição", ["Data", "VTR", "Tipo", "Comandante", "Início", "Fim", "POs setor", "POs missão", "POs outro local", "Não realizados", "Abordagens", "km", "Min sem GPS"], S.linhas.map(l => [C.dataBR(l.t.data), String(l.t.viatura), l.g.tipo || "", l.t.comandante || "", C.hhmm(l.t.inicio), l.t.fim ? C.hhmm(l.t.fim) : "", l.s, l.mi, l.av, l.nao, l.ab, +l.t.km || 0, l.gap || 0])),
      aba("Por setor", ["Setor", "Minutos de patrulha", "% da patrulha", "% dos furtos (SMSP)", "% dos roubos (SMSP)", "Furtos/roubos registrados no período"], G() ? [1, 2, 3, 4, 5].map(n => [`${n} – ${G().NOME[n]}`, Math.round(S.setMin[n]), tot ? Math.round(S.setMin[n] / tot * 100) : 0, G().REF[n].furtos, G().REF[n].roubos, S.ocSet[n]]) : []),
      aba("Por equipe", ["Equipe", "Turnos", "km", "POs", "Abordagens", "Tempo em J1 (%)"], Object.entries(S.eq).map(([e, o]) => [e, o.turnos, o.km, o.pos, o.abord, o.tot ? Math.round(o.j1 / o.tot * 100) : ""])),
      aba("Por dia", ["Data", "Turnos", "km", "POs realizados"], S.dias.map(d => [C.dataBR(d.d), d.turnos, d.km, d.pos])),
      aba("Visitas por PO", ["Setor", "PO", "Nome", "Visitas"], S.pontos.map(p => [C.nomeSetor(p.setor), p.c, p.n, p.v])),
      aba("Status por VTR", ["VTR", ...Object.keys(C.JST).map(k => k + " (min)")], Object.entries(S.stVtr).map(([v, o]) => [String(v), ...Object.keys(C.JST).map(k => Math.round(o[k] || 0))])),
      aba("Sem GPS", ["VTR", "Intervalos", "Minutos"], S.gapVtr.map(g => [String(g.vtr), g.n, g.min]))];
    const xml = `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles><Style ss:ID="h"><Font ss:Bold="1"/><Interior ss:Color="#DCE3F2" ss:Pattern="Solid"/></Style></Styles>${abas.join("")}</Workbook>`;
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + xml], { type: "application/vnd.ms-excel" })); a.download = `estatisticas-gmi-${S.de}${S.ate !== S.de ? "-a-" + S.ate : ""}.xls`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  return { carregar, render, imprimir, excel, estilo, assinaturas, assHTML, css: () => { estilo(); return document.getElementById("evCss").textContent; }, claro: () => CLARO, setClaro: v => { CLARO = !!v; try { localStorage.gmiEstClaro = CLARO ? "1" : "0"; } catch (e) { } }, _calc: () => ULT };
})();
