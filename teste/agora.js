/* GMI – Central › "Agora" (29/12/2026): a tela inicial da Central, com o que pede ação agora.
   Usa o que a Central já calcula, sem regra nova de permissão:
   - Avisos da operação: os mesmos chips de #alertas (sem sinal, fora do setor, plantão terminou, na base, parada fora de PO, pausas).
   - Pendências de pessoal e de gestão: os contadores das abas que a pessoa já vê (vis() + badgeN()), ou seja,
     cada um só vê o que já tem acesso. O operador da Central (perfil central) vê só a operação, nada de pessoal.
   - Celulares desatualizados em serviço: só Adm e Supervisão (versão da página e do aplicativo que o app grava em turnos.diag).
   Recebe da Central o contexto (agCtx no central.html: T, STB, stInfo, vis, badgeN, nomeT, MENU_G, irPara, verVtr, ME…). */
(function () {
  "use strict";
  let MODO = "central", C = {}, T = {}, STB = {}, ME = null, stInfo, vis, badgeN, nomeT, MENU_G = [], irPara, verVtr, ago, SET = {}, STALE = 300000, mostraVSub = null;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const CSS = `#t-agora{max-width:1400px}
.ag h2{margin:0;font-size:18px}.ag .top{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;margin-bottom:14px}
.ag .top h1{margin:0;font-size:26px}.ag .kp{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:16px}
@media(max-width:900px){.ag .kp{grid-template-columns:repeat(2,minmax(0,1fr))}}
.ag .kp>div{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px}.ag .kp .v{font-size:32px;font-weight:800;line-height:1.1;margin-top:4px}
.ag .kp .l{font-size:13px;color:var(--mut)}.ag .bar{height:6px;background:#22304f;border-radius:99px;margin-top:8px}.ag .bar i{display:block;height:6px;background:var(--gold);border-radius:99px}
.ag .cols{display:flex;gap:16px;flex-wrap:wrap;align-items:flex-start}.ag .c1{flex:3 1 480px;min-width:0}.ag .c2{flex:2 1 320px;min-width:0;display:flex;flex-direction:column;gap:16px}
.ag .bx{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px}
.ag .it{display:flex;align-items:center;gap:12px;padding:11px 12px;border-radius:10px;background:#1d2947;border:1px solid #27355a;margin-top:8px}
.ag .it .p{width:10px;height:10px;border-radius:50%;flex:none;background:#7aa2ff}.ag .it .tx{flex:1;min-width:0}.ag .it .tx b{display:block}.ag .it .tx span{font-size:13px;color:var(--mut)}
.ag .it.no{background:#2a1420;border-color:#7a2232}.ag .it.no .p{background:#ff6b6b}.ag .it.w{background:#2a1f12;border-color:#7a5a1e}.ag .it.w .p{background:var(--gold)}
.ag .it button{min-height:38px;padding:0 14px;border-radius:9px;font-weight:700;font-size:13px;white-space:nowrap}
.ag .agv{display:flex;gap:10px;padding:9px 0;border-bottom:1px solid var(--line);font-size:14px;align-items:center}.ag .agv:last-child{border-bottom:0}
.ag .agv b{width:78px;flex:none}.ag .agv span{flex:1;color:var(--mut);min-width:0}.ag .agv em{font-style:normal;font-weight:800}
.ag .agv button{min-height:30px;padding:0 10px;font-size:12px}
.ag .at{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:10px}.ag .at button{min-height:44px;font-size:14px}
.ag .vaz{padding:18px;text-align:center;color:var(--mut)}`;
  let VER = { web: "", apk: 0, em: 0 };
  async function versoes() {
    if (Date.now() - VER.em < 10 * 60000) return; VER.em = Date.now();
    try { const [w, a] = await Promise.all([fetch("versao.json?" + Date.now(), { cache: "no-store" }).then(r => r.json()), fetch("apk.json?" + Date.now(), { cache: "no-store" }).then(r => r.json())]);
      VER.web = String(w.web || ""); VER.apk = +a.versionCode || 0; } catch (_) { }
  }
  const operador = () => !!ME && ME.role === "central";
  const veCelulares = () => ME && (ME.role === "comando" || ME.role === "supervisao");
  /* abas de pessoal e gestão: as dos grupos Pessoal e Gestão do menu (MENU_G), menos as do mapa */
  function abasPessoal() {
    const L = [];
    MENU_G.filter(([gt]) => gt !== "Operação" && gt !== "ROMU").forEach(([, itens]) => itens.forEach(g => (g.length > 2 ? g.slice(0, -1) : g).forEach(t => { if (t !== "AREA" && !["hist", "est", "sup"].includes(t)) L.push(t); })));
    return L;
  }
  /* a ação do chip, sem depender do botão (que a Central redesenha a cada 30 s) */
  const naCentral = () => window.open("central.html?modo=central", "gmi_central");   // no link do Comando o mapa fica na Central
  const acao = (vtr, ir, vs) => () => { if (!vis("vivo") && (vtr || ["vivo", "st", "sup"].includes(ir) && !vis(ir))) { naCentral(); return; } if (vtr) { irPara("vivo"); setTimeout(() => verVtr(vtr), 80); } else if (ir) { irPara(ir); if (vs && mostraVSub) setTimeout(() => mostraVSub(vs), 60); } };
  function itens() {
    const R = [];
    /* 1) operação: os chips da Central, do mais grave (vermelho) ao menos */
    document.querySelectorAll("#alertas button").forEach((b, i) => {
      const op = b.dataset.vtr || ["sup", "st", "vivo"].includes(b.dataset.ir);
      if (b.dataset.ir === "vivo" && b.classList.contains("ok")) return;
      if (b.dataset.ir === "vivo" && /^\s*0\s/.test(b.textContent)) return;   // "0 VTRs em serviço" não é pendência   // "N VTRs em serviço" já está nos números
      if (!op && operador()) return;                                        // operador: só a operação
      if (b.dataset.ir && abasPessoal().includes(b.dataset.ir)) return;     // já aparece pelo contador da aba (não repete)
      const gr = b.classList.contains("no") ? 0 : b.classList.contains("w") ? 1 : 2;
      R.push({ gr, cls: gr === 0 ? "no" : gr === 1 ? "w" : "", t: b.textContent, s: b.title && b.title !== "Ver no mapa" ? b.title : "", bt: b.dataset.vtr ? (!vis("vivo") ? "Ver na Central" : "Ver no mapa") : "Abrir", f: acao(b.dataset.vtr, b.dataset.ir, b.dataset.vs) });
    });
    /* 1b) check-up do celular com pendência (o guarda tocou em "Continuar mesmo assim" ou ainda não corrigiu): todos veem, é operação */
    const CKN = { gps: "localização desligada", sempre: "localização não está \"o tempo todo\"", notif: "notificações bloqueadas", bat: "bateria com restrição", eco: "economia de energia ligada" };
    Object.keys(T).forEach(id => { const d = T[id].d || {}, c = d.checkup; if (!c || c.ok !== false || !(c.faltam || []).length || d.fim) return;
      R.push({ gr: 1, cls: "w", t: `VTR ${d.viatura}: celular com pendência no check-up`, s: "Falta: " + c.faltam.map(k => CKN[k] || k).join(", ") + ". O GPS pode parar com a tela bloqueada.", bt: "Ver no mapa", f: acao(id) }); });
    if (!operador()) {
      /* 2) pessoal e gestão: só as abas que a pessoa já vê, com o contador de pendências */
      abasPessoal().forEach(t => { if (!vis(t)) return; const x = badgeN(t); if (!x.v) return;
        R.push({ gr: 2, cls: "", t: `${nomeT(t)}: ${x.v} ${x.v > 1 ? "pendências" : "pendência"}`, s: "", bt: "Abrir", f: () => irPara(t) }); });
    }
    /* 2a) horas extras em conflito com a escala (troca de plantão, escala nova): vão sozinhas para a Supervisão (30/12/2026) */
    if (!operador() && (vis("he") || (ME && GMI.podeHE(ME))) && window.GMI_HE && GMI_HE.conflitos) { const n = GMI_HE.conflitos().length;
      if (n) R.push({ gr: 0, cls: "no", t: `${n} hora(s) extra(s) em conflito com a escala`, s: "A escala mudou depois da reserva (troca de plantão…). Analise: recuse com motivo ou peça a exceção do art. 7º.", bt: "Analisar", f: () => irPara("he") }); }
    /* 2b) relatório mensal: do dia 1º ao dia 7, para quem vê o Resumo (Comando) */
    if (!operador() && vis("res") && new Date().getDate() <= 7) {
      const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
      const nm = d.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
      R.push({ gr: 2, cls: "", t: `Relatório mensal de ${nm} pronto`, s: "Números do mês passado comparados com o mês anterior, com PDF.", bt: "Abrir", f: () => { irPara("res"); setTimeout(() => { const b = document.getElementById("rsMes"); if (b) b.click(); }, 120); } });
    }
    /* 3) celulares desatualizados em serviço: Adm e Supervisão */
    if (veCelulares() && (VER.web || VER.apk)) {
      const des = Object.keys(T).map(id => ({ id, d: T[id].d })).filter(({ d }) => d && d.diag && ((VER.web && d.diag.v && String(d.diag.v) < VER.web) || (VER.apk && +d.diag.apk > 0 && +d.diag.apk < VER.apk)));
      if (des.length) R.push({ gr: 1, cls: "w", t: `${des.length} ${des.length > 1 ? "celulares" : "celular"} com o app desatualizado em serviço`,
        s: des.map(({ d }) => { const pg = VER.web && d.diag.v && String(d.diag.v) < VER.web, ap = +d.diag.apk > 0 && +d.diag.apk < VER.apk; return "VTR " + d.viatura + " (" + (pg && ap ? "página e aplicativo" : ap ? "aplicativo" : "página") + ")"; }).join(" · ") + " · pedir para tocar em Atualizar agora", bt: "Ver", f: acao(des[0].id) });
    }
    return R.sort((a, b) => a.gr - b.gr);
  }
  function render(ctx) {
    if (ctx) { C = ctx; ({ MODO = "central", T, STB, ME, stInfo, vis, badgeN, nomeT, MENU_G, irPara, verVtr, ago, SET, STALE, mostraVSub } = ctx); }
    const el = $("#t-agora"); if (!el || el.hidden || !ME) return;
    versoes().then(() => { if (!el.hidden) desenha(el); }); desenha(el);
  }
  function desenha(el) {
    if (!document.getElementById("agCss")) { const st = document.createElement("style"); st.id = "agCss"; st.textContent = CSS; document.head.appendChild(st); }
    const agora = Date.now(), ids = Object.keys(T).filter(id => agora - (T[id].d.lastSeen || T[id].d.inicio || 0) <= 12 * 3600000);
    const comSinal = ids.filter(id => agora - (T[id].d.lastSeen || 0) <= STALE).length;
    let feitos = 0, total = 0, gms = 0;
    ids.forEach(id => { const d = T[id].d, s = SET[d.setor] || SET.livre, P = d.pos || {}; total += s.pos.length; feitos += s.pos.filter(p => P[p[0]] && P[p[0]].status === "realizado").length;
      const g = d.guarnicao || {}; gms += [g.comandante, g.motorista, ...(g.patrulheiros || [])].filter(Boolean).length; });
    const st = ids.map(id => STB[id] ? stInfo(STB[id]).cod : "J1"), atend = st.filter(c => c !== "J1" && c !== "J4" && c !== "J12").length;
    const R = itens(), pct = total ? Math.round(feitos / total * 100) : 0;
    const dia = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" }), hora = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    const vts = ids.sort((a, b) => String(T[a].d.viatura).localeCompare(String(T[b].d.viatura), "pt", { numeric: true })).map(id => {
      const d = T[id].d, semS = agora - (d.lastSeen || 0) > STALE, i = STB[id] ? stInfo(STB[id]) : null;
      return `<div class="agv"><b>VTR ${esc(d.viatura)}</b><span>${esc(d.guarnicao && d.guarnicao.tipo || "")}${d.setor ? " · " + esc(d.setor) : ""}${semS ? " · sem sinal " + esc(ago(d.lastSeen)) : ""}</span>
        <em style="color:${semS ? "#ff8a8d" : i ? i.j[1] : "#7ee2a0"}">${semS ? "sem sinal" : i ? esc(i.cod) : "J1"}</em><button type="button" data-agv="${esc(id)}" aria-label="Ver a VTR ${esc(d.viatura)} no mapa">Mapa</button></div>`; }).join("");
    const atalhos = (MODO === "supervisao" ? [["sup", "Painel do supervisor"], ["rot", "Roteiro do dia"], ["vtr", "Viaturas"], ["arm", "Armamento"], ["alm", "Almoxarifado"], ["bol", "Boletim"]] : [["gu", "Guarnições do dia"], ["os", "Ordens de serviço"], ["bol", "Boletim do dia"], ["st", "Status das guarnições"], ["hist", "Histórico"], ["res", "Resumo e relatório"]]).filter(([t]) => vis(t)).slice(0, 6);
    el.innerHTML = `<div class="ag"><div class="top"><h1>Agora</h1><span class="mut" style="font-size:14px">${esc(dia)} · ${esc(hora)} · atualiza sozinho</span></div>
      <div class="kp"><div><div class="l">VTRs em serviço</div><div class="v">${ids.length}</div><div class="l" style="color:${comSinal < ids.length ? "#ff8a8d" : "#7ee2a0"}">${comSinal} transmitindo GPS</div></div>
        <div><div class="l">Guardas nas guarnições</div><div class="v">${gms}</div><div class="l">nas VTRs em serviço</div></div>
        <div><div class="l">POs cumpridos hoje</div><div class="v">${feitos} <span style="font-size:15px;color:var(--mut);font-weight:600">de ${total}</span></div><div class="bar"><i style="width:${pct}%"></i></div></div>
        <div><div class="l">Em atendimento ou pausa</div><div class="v">${atend}</div><div class="l">fora do J1 agora</div></div></div>
      <div class="cols"><section class="c1 bx" aria-label="Pede ação agora"><div style="display:flex;align-items:center;gap:10px"><h2>Pede ação agora</h2>${R.length ? `<span class="badge" style="background:#EA580C;color:#fff;border-radius:99px;padding:1px 10px;font-size:12px;font-weight:800">${R.length}</span>` : ""}<span class="mut" style="margin-left:auto">do mais urgente ao menos</span></div>
        ${R.length ? R.map((r, i) => `<div class="it ${r.cls}"><span class="p"></span><div class="tx"><b>${esc(r.t)}</b>${r.s ? `<span>${esc(r.s)}</span>` : ""}</div><button type="button" data-agi="${i}">${esc(r.bt)}</button></div>`).join("") : `<div class="vaz">Nada pendente agora.</div>`}</section>
      <div class="c2"><section class="bx" aria-label="Viaturas"><h2 style="margin-bottom:6px">Viaturas</h2>${vts || '<div class="vaz">Nenhuma VTR em serviço.</div>'}<button type="button" data-agm style="margin-top:10px;width:100%">${!vis("vivo") ? "Abrir a Central (mapa ao vivo)" : "Abrir o mapa ao vivo"}</button></section>
        ${atalhos.length ? `<section class="bx" aria-label="Atalhos"><h2>Atalhos</h2><div class="at">${atalhos.map(([t, n]) => `<button type="button" data-aga="${t}">${esc(n)}</button>`).join("")}</div></section>` : ""}</div></div></div>`;
    el.querySelectorAll("[data-agi]").forEach(b => b.onclick = () => R[+b.dataset.agi].f());
    el.querySelectorAll("[data-agv]").forEach(b => b.onclick = () => { if (!vis("vivo")) return naCentral(); irPara("vivo"); setTimeout(() => verVtr(b.dataset.agv), 80); });
    el.querySelectorAll("[data-aga]").forEach(b => b.onclick = () => irPara(b.dataset.aga));
    const m = el.querySelector("[data-agm]"); if (m) m.onclick = () => !vis("vivo") ? naCentral() : irPara("vivo");
  }
  window.GMI_AGORA = { render };
})();
