/* Resultados e inteligência (29/12/2026) – números do mês SEM NOMES, calculados pela função estatMensal (GMI-APP) em
   estatPublica/{AAAA-MM}. No app ("Resultados do mês", para a tropa) e na Central ("Resultados e inteligência", com os
   pontos quentes, a sugestão de patrulhamento e o boletim mensal em PDF). Ver INTELIGENCIA.md. */
window.GMI_INTEL = (function () {
  "use strict";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
  const FAIXAS = ["madrugada (0h–6h)", "manhã (6h–12h)", "tarde (12h–18h)", "noite (18h–24h)"];
  const nf = v => Number(v || 0).toLocaleString("pt-BR");
  const hojeMes = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 7);
  const mesAnt = m => { const [a, b] = m.split("-").map(Number), d = new Date(Date.UTC(a, b - 2, 1)); return d.toISOString().slice(0, 7); };
  const curto = m => { const [a, b] = m.split("-").map(Number); return MESES[b - 1].slice(0, 3) + "/" + a; };
  const nomeMes = m => { const [a, b] = m.split("-").map(Number); return MESES[b - 1] + " de " + a; };
  const CSS = `.gi{color:var(--gi-ink,#0b1b3f)}.gi h2{margin:0 0 4px}.gi .gim{color:var(--gi-mut,#5b6884);font-size:13.5px}
  .gi .gik{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin:12px 0}
  .gi .gik div{background:var(--gi-card,#fff);border:1px solid var(--gi-bd,#dde3ef);border-radius:14px;padding:10px 12px}
  .gi .gik b{display:block;font-size:24px;line-height:1.15}.gi .gik small{color:var(--gi-mut,#5b6884);font-size:12.5px}
  .gi .giv{font-size:12px;font-weight:700}.gi .up{color:#15803d}.gi .dn{color:#b91c1c}.gi .eq{color:var(--gi-mut,#5b6884)}
  .gi .gic{background:var(--gi-card,#fff);border:1px solid var(--gi-bd,#dde3ef);border-radius:14px;padding:12px;margin:10px 0}
  .gi .gic h3{margin:0 0 8px;font-size:15.5px}.gi table{width:100%;border-collapse:collapse;font-size:13.5px}.gi td,.gi th{padding:6px 5px;border-bottom:1px solid var(--gi-bd,#eef1f7);text-align:left}
  .gi th{color:var(--gi-mut,#5b6884);font-weight:700;font-size:12.5px}.gi .bar{height:9px;border-radius:5px;background:#3b82f6;display:block}.gi .bar.r{background:#dc2626}
  .gi .gimap{height:340px;border-radius:12px;overflow:hidden;border:1px solid var(--gi-bd,#dde3ef)}
  .gi .gisel{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}.gi .gisel button{width:auto;min-height:0;flex:0 0 auto;margin:0;border:1px solid var(--gi-bd,#dde3ef);background:var(--gi-card,#fff);color:inherit;border-radius:999px;padding:7px 12px;font-weight:700;cursor:pointer}
  .gi .gisel button.on{background:#001A67;color:#fff;border-color:#001A67}.gi .gileg{display:flex;gap:14px;flex-wrap:wrap;font-size:12.5px;margin-top:6px}
  .gi .gileg i{display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:5px;vertical-align:-1px}
  .gi .hot{display:flex;gap:10px;padding:9px 0;border-bottom:1px solid var(--gi-bd,#eef1f7);align-items:flex-start}.gi .hot b.n{background:#dc2626;color:#fff;border-radius:8px;padding:2px 8px;font-size:13px}
  .gi .aviso{background:#FEF3C7;color:#5a3d00;border-radius:12px;padding:10px 12px;font-size:13.5px;margin:10px 0}`;
  function estilo() { if (document.getElementById("giCss")) return; const s = document.createElement("style"); s.id = "giCss"; s.textContent = CSS; document.head.appendChild(s); }
  function vari(a, b, menorMelhor) {
    if (b == null) return `<span class="giv eq">sem mês anterior</span>`;
    if (!b) return a ? `<span class="giv ${menorMelhor ? "dn" : "up"}">novo no mês</span>` : `<span class="giv eq">= mês anterior</span>`;
    const p = Math.round((a - b) / b * 100); if (!p) return `<span class="giv eq">= mês anterior</span>`;
    const bom = menorMelhor ? p < 0 : p > 0; return `<span class="giv ${bom ? "up" : "dn"}">${p > 0 ? "▲" : "▼"} ${Math.abs(p)}% sobre o mês anterior</span>`;
  }
  /* parcial do mês corrente: compara com o mesmo número de dias do mês anterior seria o ideal; aqui avisamos que é parcial */
  function textoResumo(d) {
    const k = d.kpi || {}, parcial = d.mes === hojeMes();
    let t = `${parcial ? "Até agora, em " : "Em "}${nomeMes(d.mes)}, a Guarda Municipal fez ${nf(k.turnos)} turnos de viatura, somando ${nf(k.horas)} horas de patrulhamento e ${nf(k.km)} km. Foram cumpridos ${nf(k.pos)} pontos de observação, registradas ${nf(k.rondas)} rondas e ${nf(k.abord)} abordagens${k.pessoas ? `, com ${nf(k.pessoas)} pessoas abordadas` : ""}.`;
    if (k.atend) t += ` As guarnições entraram ${nf(k.atend)} vezes em atendimento (J2)${k.oper ? ` e ${nf(k.oper)} em operação (J13)` : ""}.`;
    if (k.furtos) t += ` Foram lançados ${nf(k.furtos)} furtos e roubos no sistema.`;
    return t;
  }
  /* até 10 setores; o resto vira "outros" (o setor vem do que a guarnição informou ao iniciar o turno) */
  function top10(o) { const L = Object.entries(o || {}).sort((x, y) => /^Setor \d/.test(x[0]) && /^Setor \d/.test(y[0]) ? x[0].localeCompare(y[0]) : /^Setor \d/.test(x[0]) ? -1 : /^Setor \d/.test(y[0]) ? 1 : (y[1].pos + y[1].rondas) - (x[1].pos + x[1].rondas)); if (L.length <= 10) return L;
    const r = L.slice(9).reduce((a, [, v]) => ({ pos: a.pos + v.pos, rondas: a.rondas + v.rondas }), { pos: 0, rondas: 0 }); return L.slice(0, 9).concat([[`outros (${L.length - 9})`, r]]); }
  /* Efeito do patrulhamento (31/12/2026): por setor oficial, presença da GMI (horas) × furtos e roubos lançados, contra o mês
     anterior. No mês em andamento compara a média por dia (o mês anterior inteiro × os dias já passados). Mostra tendência, não causa. */
  function diasDe(m, D) { const [a, b] = m.split("-").map(Number), tot = new Date(Date.UTC(a, b, 0)).getUTCDate(); if (m !== hojeMes()) return tot;
    const g = new Date((D && D.geradoEm || Date.now()) - 3 * 3600e3); return Math.max(1, Math.min(tot, g.getUTCDate() - (g.getUTCHours() < 6 ? 1 : 0))); }
  function efeito(D) {
    const S = D.porSetor || {}, A = D.antSetor || null, L = Object.keys(S).filter(s => /^Setor \d/.test(s)).sort();
    if (!L.length) return "";
    const dA = diasDe(mesAnt(D.mes), null), dM = diasDe(D.mes, D), parcial = D.mes === hojeMes();
    const temF = L.some(s => S[s].furtos != null) || !!(D.kpi && D.kpi.furtos), temFA = !!A && L.some(s => A[s] && A[s].furtos != null);
    const pd = (v, d) => (+v || 0) / d, seta = (a, b, menor) => { if (b == null) return ""; if (!b) return a ? `<span class="giv ${menor ? "dn" : "up"}">novo</span>` : ""; const p = Math.round((a - b) / b * 100); if (!p) return '<span class="giv eq">=</span>'; const bom = menor ? p < 0 : p > 0; return `<span class="giv ${bom ? "up" : "dn"}">${p > 0 ? "▲" : "▼"} ${Math.abs(p)}%</span>`; };
    let mais = 0, caiu = 0;
    const lin = L.map(s => { const v = S[s], w = A && A[s] || null, h = Math.round((v.min || 0) / 60);
      const pa = w ? pd(w.min, dA) : null, pm = pd(v.min, dM), fa = w && w.furtos != null ? pd(w.furtos, dA) : null, fm = pd(v.furtos, dM);
      if (pa != null && pm > pa && fa != null) { mais++; if (fm < fa) caiu++; }
      return `<tr><td>${esc(s)}</td><td>${nf(h)} h ${seta(pm, pa)}</td><td>${temF ? nf(v.furtos || 0) + " " + seta(fm, fa, true) : "—"}</td></tr>`; }).join("");
    const frase = temF && temFA && mais ? `Nos <b>${mais}</b> setor(es) em que a presença da Guarda aumentou, os furtos e roubos caíram em <b>${caiu}</b>.` : temF && !temFA ? "A comparação com o mês anterior aparece quando os dois meses tiverem furtos e roubos lançados." : !temF ? "Os furtos e roubos aparecem aqui quando a Central lançar as ocorrências do mês." : "";
    return `<div class="gic"><h3>O efeito do patrulhamento</h3><p class="gim" style="margin:0 0 8px">Onde a Guarda esteve mais e o que aconteceu com os furtos e roubos em cada setor, comparado ao mês anterior${parcial ? " (pela média por dia, porque o mês ainda está em andamento)" : ""}.</p>
      <table><thead><tr><th>Setor</th><th>Presença</th><th>Furtos e roubos</th></tr></thead><tbody>${lin}</tbody></table>
      ${frase ? `<p style="margin:10px 0 0">${frase}</p>` : ""}<p class="gim" style="margin:6px 0 0">Mostra uma tendência, não prova a causa: o furto também depende de outros fatores. ▲▼ em verde é melhora; em vermelho, piora.</p></div>`;
  }
  async function carregar(db, m) { const d = await db.collection("estatPublica").doc(m).get(); return d.exists ? d.data() : null; }
  function mapa(el, d, comHot) {
    if (!window.L || !el) return null;
    const m = L.map(el, { zoomControl: true, attributionControl: false }).setView([-26.91, -48.67], 12);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18 }).addTo(m);
    const C = d.cel || 0.0025, mx = Math.max(1, ...(d.presenca || []).map(x => x[2])), fx = Math.max(1, ...(d.furtos || []).map(x => x[2])), B = [];
    (d.presenca || []).forEach(([a, b, v]) => { const r = [[a * C, b * C], [(a + 1) * C, (b + 1) * C]]; B.push(r[0], r[1]);
      L.rectangle(r, { stroke: false, fillColor: "#2563eb", fillOpacity: Math.min(0.6, 0.08 + 0.52 * Math.sqrt(v / mx)) }).bindTooltip(`Presença: ${nf(v)} min`).addTo(m); });
    (d.furtos || []).forEach(([a, b, v]) => { const c = [(a + 0.5) * C, (b + 0.5) * C]; B.push(c);
      L.circleMarker(c, { radius: 5 + 9 * Math.sqrt(v / fx), color: "#fff", weight: 1.5, fillColor: "#dc2626", fillOpacity: 0.85 }).bindTooltip(`${v} furto(s)/roubo(s)`).addTo(m); });
    (d.abgs || []).forEach(([a, b, v]) => { const c = [(a + 0.5) * C, (b + 0.5) * C]; B.push(c);
      L.circleMarker(c, { radius: 4 + 3 * Math.sqrt(v), color: "#fff", weight: 1, fillColor: "#7c3aed", fillOpacity: 0.85 }).bindTooltip(`${v} abordagem(ns)`).addTo(m); });
    if (comHot) (d.hot || []).slice(0, 10).forEach((h, i) => L.marker(h.c, { icon: L.divIcon({ className: "", html: `<div style="background:#111;color:#fff;border:2px solid #F2C200;border-radius:999px;width:24px;height:24px;display:grid;place-items:center;font:800 12px system-ui">${i + 1}</div>`, iconSize: [24, 24] }) }).addTo(m));
    if (B.length) try { m.fitBounds(B, { padding: [10, 10], maxZoom: 14 }); } catch (_) { }
    setTimeout(() => m.invalidateSize(), 200);
    return m;
  }
  function sugestao(h) {
    const quando = `${h.dia >= 0 ? DIAS[h.dia] : ""}${h.faixa >= 0 ? ", " + FAIXAS[h.faixa] : ""}`;
    const pres = h.min < 60 ? "presença baixa da GMI nos últimos 30 dias" : `${nf(Math.round(h.min / 60))} h de presença da GMI nos últimos 30 dias`;
    const rec = h.min < 60 ? "Sugestão: incluir como ponto de observação ou ronda" : "Sugestão: manter a presença e ajustar o horário ao pico";
    return { quando, pres, rec };
  }
  /* Central: abordagens registradas no mês (sem nomes; as pessoas ficam nos Abordados) */
  async function listaAbg(out, db, mes) {
    const box = document.createElement("div"); box.className = "gic"; box.innerHTML = `<h3>Abordagens registradas no mês</h3><p class="gim">Carregando…</p>`; out.appendChild(box);
    try { const [de, ate] = [mes + "-01", mes + "-31"]; const q = await db.collection("abordagens").where("data", ">=", de).where("data", "<=", ate).limit(500).get();
      const L = q.docs.map(d => d.data()).sort((a, b) => b.t - a.t);
      box.innerHTML = `<h3>Abordagens registradas no mês (${L.length})</h3>` + (L.length ? `<div style="max-height:360px;overflow:auto"><table><thead><tr><th>Quando</th><th>Local</th><th>VTR</th><th>Pessoas</th><th>Motivo</th><th>Resultado</th></tr></thead><tbody>${L.map(a => `<tr><td>${esc(a.data.split("-").reverse().slice(0, 2).join("/"))} ${esc(a.hora)}</td><td>${esc(a.local)}</td><td>${esc(a.vtr || "—")}</td><td>${nf(a.qtd)}${(a.abordadoIds || []).length ? ` <span class="gim">(${a.abordadoIds.length} nos Abordados)</span>` : ""}</td><td>${esc(a.motivo)}</td><td>${esc(a.resultado)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="gim" style="margin:0">Nenhuma abordagem registrada pelo botão do app neste mês.</p>`);
    } catch (e) { box.innerHTML = `<h3>Abordagens registradas no mês</h3><p class="gim">Sem acesso: ${esc(e.code || e.message)}</p>`; }
  }
  /* o = { db, el, modo:"app"|"central", ME, chamar?(nome,dados) } */
  async function render(o) {
    estilo(); const el = o.el; if (!el) return;
    let m = o.mes || hojeMes(); const ms = [hojeMes(), mesAnt(hojeMes()), mesAnt(mesAnt(hojeMes()))];
    const central = o.modo === "central";
    el.innerHTML = `<div class="gi"><h2>${central ? "Resultados e inteligência" : "Resultados do mês"}</h2>
      <div class="gim">${central ? "Números do mês, presença da GMI × furtos e roubos, pontos quentes e sugestão de patrulhamento. Sem nomes." : "O que a Guarda fez no mês, todos juntos. Sem nomes: ninguém é comparado aqui."}</div>
      <div class="gisel">${ms.map(x => `<button type="button" data-gim="${x}"${x === m ? ' class="on"' : ""}>${esc(curto(x))}</button>`).join("")}${central ? `<button type="button" data-gia>Atualizar agora</button><button type="button" data-gip>Boletim mensal (PDF)</button>` : ""}</div>
      <div data-gio><p class="gim">Carregando…</p></div></div>`;
    const out = el.querySelector("[data-gio]");
    let D = null, mp = null;
    async function desenha() {
      out.innerHTML = `<p class="gim">Carregando…</p>`;
      try { D = await carregar(o.db, m); } catch (e) { out.innerHTML = `<p class="gim">Não foi possível carregar: ${esc(e.code || e.message)}</p>`; return; }
      if (!D) { out.innerHTML = `<div class="aviso">Os números de ${esc(nomeMes(m))} ainda não foram calculados. ${central ? 'Toque em "Atualizar agora".' : "Eles são atualizados todo dia de madrugada."}</div>`; return; }
      const k = D.kpi || {}, a = D.ant || null, A = x => a ? a[x] : null;
      const card = (v, l, x, menor) => `<div><b>${nf(v)}</b><small>${l}</small><br>${vari(v, A(x), menor)}</div>`;
      const ss = top10(D.porSetor), smx = Math.max(1, ...ss.map(([, v]) => v.pos + v.rondas));
      const hot = D.hot || [];
      out.innerHTML = `${D.mes === hojeMes() ? `<div class="gim" style="margin-top:6px">Mês em andamento: números parciais, atualizados em ${new Date(D.geradoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}.</div>` : ""}
        <div class="gik">${card(k.horas, "horas de patrulhamento", "horas")}${card(k.km, "km rodados", "km")}${card(k.pos, "pontos de observação", "pos")}${card(k.rondas, "rondas", "rondas")}${card(k.abord, "abordagens", "abord")}${card(k.atend, "atendimentos (J2)", "atend")}${k.furtos || (a && a.furtos) ? card(k.furtos, "furtos e roubos lançados", "furtos", true) : ""}</div>
        <div class="gic"><p style="margin:0">${esc(textoResumo(D))}</p></div>
        <div class="gic"><h3>Presença da GMI × furtos e roubos</h3><div class="gimap" data-gimap></div>
          <div class="gileg"><span><i style="background:#2563eb;opacity:.6"></i>onde as viaturas estiveram (mais escuro = mais tempo)</span><span><i style="background:#dc2626;border-radius:50%"></i>furtos e roubos lançados</span>${(D.abgs || []).length ? '<span><i style="background:#7c3aed;border-radius:50%"></i>abordagens registradas</span>' : ""}${central && hot.length ? '<span><i style="background:#111;border:2px solid #F2C200;border-radius:50%"></i>pontos quentes (nº da lista)</span>' : ""}</div>
          ${k.furtos ? "" : `<div class="aviso">Ainda não há furtos e roubos lançados em ${esc(nomeMes(D.mes))}. O mapa mostra só a presença das viaturas. ${central ? "Lance as ocorrências em Gestão › Furtos e roubos (ou importe a planilha) para cruzar com o patrulhamento." : "Eles aparecem aqui quando a Central lançar as ocorrências."}</div>`}</div>
        ${ss.length ? `<div class="gic"><h3>Por setor</h3><table><thead><tr><th>Setor</th><th>Horas de presença</th><th>POs</th><th>Rondas</th><th style="width:34%"></th></tr></thead><tbody>${ss.map(([s, v]) => `<tr><td>${esc(s)}</td><td>${v.min != null ? nf(Math.round(v.min / 60)) : "—"}</td><td>${nf(v.pos)}</td><td>${nf(v.rondas)}</td><td><span class="bar" style="width:${Math.round((v.pos + v.rondas) / smx * 100)}%"></span></td></tr>`).join("")}</tbody></table><p class="gim" style="margin:6px 0 0">Setor pela posição: a ronda pelo GPS e o PO pelo local do ponto; a presença pelas quadras onde a viatura esteve.</p></div>` : ""}
        ${efeito(D)}
        ${k.furtos ? `<div class="gic"><h3>Quando acontecem os furtos e roubos</h3><table><tbody>${(D.dias || []).map((v, i) => `<tr><td style="width:90px">${DIAS[i]}</td><td>${nf(v)}</td><td style="width:60%"><span class="bar r" style="width:${Math.round(v / Math.max(1, ...D.dias) * 100)}%"></span></td></tr>`).join("")}</tbody></table>
          <p class="gim" style="margin:8px 0 0">Faixa com mais casos: ${esc(FAIXAS[[0, 1, 2, 3].map(f => (D.horas || []).slice(f * 6, f * 6 + 6).reduce((x, y) => x + y, 0)).reduce((bi, v, i, arr) => v > arr[bi] ? i : bi, 0)])}.</p></div>` : ""}
        ${central ? `<div class="gic"><h3>Pontos quentes e sugestão de patrulhamento</h3>${hot.length ? `<p class="gim" style="margin:0 0 6px">Quadras com mais furtos e roubos nos últimos 90 dias, com o dia e a faixa de pico e a presença da GMI ali nos últimos 30 dias.</p>` + hot.slice(0, 10).map((h, i) => { const s = sugestao(h); return `<div class="hot"><b class="n">${i + 1}</b><div style="flex:1"><b>${nf(h.n)} caso(s)</b> · pico: ${esc(s.quando || "sem horário informado")}<br><span class="gim">${esc(s.pres)}. ${esc(s.rec)}.</span></div><button type="button" data-gih="${i}">Ver</button></div>`; }).join("") : `<p class="gim" style="margin:0">Sem pontos quentes: é preciso ter furtos e roubos lançados (com o local no mapa) nos últimos 90 dias.</p>`}</div>` : ""}`;
      if (central) listaAbg(out, o.db, D.mes);
      if (mp) { try { mp.remove(); } catch (_) { } } mp = mapa(out.querySelector("[data-gimap]"), D, central);
      out.querySelectorAll("[data-gih]").forEach(b => b.onclick = () => { const h = hot[+b.dataset.gih]; if (mp && h) { mp.setView(h.c, 16); out.querySelector("[data-gimap]").scrollIntoView({ behavior: "smooth", block: "center" }); } });
    }
    el.querySelectorAll("[data-gim]").forEach(b => b.onclick = () => { m = b.dataset.gim; el.querySelectorAll("[data-gim]").forEach(x => x.classList.toggle("on", x === b)); desenha(); });
    const ba = el.querySelector("[data-gia]"); if (ba) ba.onclick = async () => { ba.disabled = true; ba.textContent = "Calculando… (até 1 min)"; try { await o.chamar("estatAtualizar", { mes: m }); await desenha(); ba.textContent = "Atualizado"; } catch (e) { ba.textContent = "Erro: " + (e.message || e); } setTimeout(() => { ba.disabled = false; ba.textContent = "Atualizar agora"; }, 4000); };
    const bp = el.querySelector("[data-gip]"); if (bp) bp.onclick = () => boletim(D, o.ME);
    await desenha();
  }
  /* Boletim mensal em PDF (Central): números, resumo, setores e pontos quentes, com o brasão; sem nomes */
  function boletim(D, ME) {
    if (!D) { alert("Carregue o mês antes."); return; }
    const w = window.open("", "_blank"); if (!w) { alert("Libere as janelas (pop-ups) deste site para gerar o PDF."); return; }
    const k = D.kpi || {}, a = D.ant || {}, br = new URL("img/brasao_gm.png", location.href).href;
    const lin = (l, v, x) => `<tr><td>${l}</td><td><b>${nf(v)}</b></td><td>${D.ant ? nf(a[x]) : "—"}</td></tr>`;
    const ss = top10(D.porSetor);
    w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Boletim mensal GMI – ${esc(nomeMes(D.mes))}</title><style>
      body{font-family:Arial,Helvetica,sans-serif;color:#0b1b3f;margin:0;font-size:13px}.topo{background:#001A67;color:#fff;padding:16px 22px;border-bottom:5px solid #F2C200;display:flex;gap:14px;align-items:center}
      .topo img{width:52px;height:60px;object-fit:contain}.topo b{font-size:20px;display:block}.topo span{color:#F2C200;font-weight:700}main{padding:16px 22px}h2{font-size:15px;margin:18px 0 6px;color:#001A67}
      table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #dde3ef;padding:6px 6px;text-align:left}th{background:#eef2fa;font-size:12px}.rod{margin-top:18px;font-size:11px;color:#5b6884;border-top:1px solid #dde3ef;padding-top:6px}@page{margin:12mm}</style></head><body>
      <div class="topo"><img src="${br}" alt=""><div><b>Boletim mensal da Guarda Municipal de Itajaí</b><span>${esc(nomeMes(D.mes))}${D.mes === hojeMes() ? " (parcial)" : ""}</span></div></div><main>
      <p>${esc(textoResumo(D))}</p>
      <h2>Números do mês</h2><table><thead><tr><th>Indicador</th><th>${esc(nomeMes(D.mes))}</th><th>Mês anterior</th></tr></thead><tbody>
      ${lin("Turnos de viatura", k.turnos, "turnos")}${lin("Horas de patrulhamento", k.horas, "horas")}${lin("Km rodados", k.km, "km")}${lin("Pontos de observação cumpridos", k.pos, "pos")}${lin("Rondas", k.rondas, "rondas")}${lin("Abordagens", k.abord, "abord")}${lin("Atendimentos (J2)", k.atend, "atend")}${lin("Operações (J13)", k.oper, "oper")}${lin("Acionamentos do SOS", k.sos, "sos")}${lin("Furtos e roubos lançados", k.furtos, "furtos")}</tbody></table>
      ${ss.length ? `<h2>Por setor</h2><table><thead><tr><th>Setor</th><th>Horas de presença</th><th>POs</th><th>Rondas</th></tr></thead><tbody>${ss.map(([s, v]) => `<tr><td>${esc(s)}</td><td>${v.min != null ? nf(Math.round(v.min / 60)) : "—"}</td><td>${nf(v.pos)}</td><td>${nf(v.rondas)}</td></tr>`).join("")}</tbody></table>` : ""}
      ${(D.hot || []).length ? `<h2>Pontos quentes (últimos 90 dias)</h2><table><thead><tr><th>Nº</th><th>Casos</th><th>Pico</th><th>Presença GMI (30 dias)</th><th>Sugestão</th></tr></thead><tbody>${D.hot.slice(0, 10).map((h, i) => { const s = sugestao(h); return `<tr><td>${i + 1}</td><td>${nf(h.n)}</td><td>${esc(s.quando)}</td><td>${nf(Math.round(h.min / 60))} h</td><td>${esc(s.rec)}</td></tr>`; }).join("")}</tbody></table>` : ""}
      <div class="rod">Gerado pelo Sistema GMI em ${new Date().toLocaleString("pt-BR")}${ME && ME.nome ? " por " + esc(ME.nome) : ""}. Dados agregados, sem identificação de servidores ou de pessoas.</div></main></body></html>`);
    w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (_) { } }, 500);
  }
  return { render, boletim };
})();
