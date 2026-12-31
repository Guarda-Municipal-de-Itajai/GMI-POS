/* GMI – Indicadores mensais de furtos e roubos (30/12/2026), no alto da aba Furtos e roubos da Central.
   Números agregados do relatório da planilha de ocorrências (por mês do registro do boletim): tipo, bairro (com o setor), vias,
   itens levados, horário, tipo de local e o comparativo 2026 × 2025 da própria planilha. Sem nomes nem endereços de vítimas.
   Firestore: ocIndicadores/{AAAA-MM} e ocIndicadores/periodo_{de}_{ate} (gravados pela importação do GMI-APP › "Importar indicadores"). */
(function () {
  "use strict";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const NM = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"], NML = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const rot = m => NM[+m.slice(5, 7) - 1] + "/" + m.slice(2, 4);
  const num = n => n == null ? "—" : Number(n).toLocaleString("pt-BR");
  const TIPOS = [["furto", "Furto", "#f59e0b"], ["roubo", "Roubo", "#ef4444"], ["recuperacao", "Recuperação ou receptação", "#22c55e"], ["outros", "Outros ou não informado", "#94a3b8"]];
  const HOR = [["madrugada", "Madrugada (0h–5h59)"], ["manha", "Manhã (6h–11h59)"], ["tarde", "Tarde (12h–17h59)"], ["noite", "Noite (18h–23h59)"]];
  const LOC = [["interno", "Ambiente interno"], ["via", "Via pública"], ["virtual", "Meio virtual"]];
  let M = [], P = null, carregado = false, erro = "";
  const setor = b => { try { const s = window.GMI_SETOR_DO_BAIRRO && GMI_SETOR_DO_BAIRRO(b); return s ? GMI_AREA_ROTULO(s) : ""; } catch (_) { return ""; } };
  const barra = (n, mx, cor) => `<div style="display:flex;align-items:center;gap:6px"><div style="flex:1;height:8px;background:rgba(148,163,184,.15);border-radius:4px;overflow:hidden"><i style="display:block;height:100%;width:${mx ? Math.round(n / mx * 100) : 0}%;background:${cor || "#f59e0b"}"></i></div><b style="min-width:34px;text-align:right">${num(n)}</b></div>`;
  const delta = (a, b) => { if (a == null || b == null || !b) return ""; const p = Math.round((a - b) / b * 100); return `<span style="font-size:12px;color:${p > 0 ? "#f87171" : p < 0 ? "#22c55e" : "var(--muted)"}">${p > 0 ? "▲" : p < 0 ? "▼" : "="} ${Math.abs(p)}%</span>`; };
  async function carregar(db) {
    try { const s = await db.collection("ocIndicadores").get(); const D = s.docs.map(d => ({ id: d.id, ...d.data() }));
      M = D.filter(d => /^\d{4}-\d{2}$/.test(d.id)).sort((a, b) => a.id.localeCompare(b.id)); P = D.filter(d => d.id.startsWith("periodo_")).sort((a, b) => b.id.localeCompare(a.id))[0] || null; erro = ""; }
    catch (e) { erro = e.code || e.message; }
    carregado = true;
  }
  function tabela(titulo, chaves, val, opts) {
    opts = opts || {}; const tot = k => M.reduce((s, m) => s + (+val(m, k) || 0), 0), L = chaves.slice().sort((a, b) => opts.ordem === false ? 0 : tot(b) - tot(a)), mx = Math.max(1, ...L.map(tot));
    return `<h3 style="margin:16px 0 6px">${esc(titulo)}</h3>${opts.nota ? `<p class="mut" style="margin:0 0 6px;font-size:12.5px">${opts.nota}</p>` : ""}
      <div style="overflow:auto"><table><thead><tr><th>${esc(opts.col || "")}</th>${opts.extra ? `<th>${esc(opts.extra[0])}</th>` : ""}${M.map(m => `<th style="text-align:right">${rot(m.id)}${m.parcial ? "*" : ""}</th>`).join("")}<th style="min-width:150px">Total</th></tr></thead>
      <tbody>${L.map(k => `<tr><td>${esc(opts.nome ? opts.nome(k) : k)}</td>${opts.extra ? `<td class="mut">${esc(opts.extra[1](k))}</td>` : ""}${M.map(m => `<td style="text-align:right">${num(val(m, k))}</td>`).join("")}<td>${barra(tot(k), mx, opts.cor && opts.cor(k))}</td></tr>`).join("")}</tbody></table></div>`;
  }
  function html() {
    if (erro) return `<p class="err">Sem acesso aos indicadores (${esc(erro)}).</p>`;
    if (!M.length) return `<p class="mut">Ainda não há indicadores mensais importados.</p>`;
    const u = M[M.length - 1], ant = M[M.length - 2];
    const chaves = f => [...new Set(M.flatMap(m => Object.keys(m[f] || {})))];
    const tot = M.reduce((s, m) => s + (m.total || 0), 0), tf = M.reduce((s, m) => s + ((m.tipos || {}).furto || 0), 0), tr = M.reduce((s, m) => s + ((m.tipos || {}).roubo || 0), 0);
    const bairrosTot = {}; M.forEach(m => Object.entries(m.bairros || {}).forEach(([b, n]) => bairrosTot[b] = (bairrosTot[b] || 0) + n));
    const setores = {}; Object.entries(bairrosTot).forEach(([b, n]) => { const s = setor(b) || "Sem setor"; setores[s] = (setores[s] || 0) + n; });
    const smx = Math.max(1, ...Object.values(setores));
    const kpi = (v, t, d) => `<div><b>${v}</b><span>${t}</span>${d ? `<div>${d}</div>` : ""}</div>`;
    const pl = (k, n) => `<tr><td>${n}</td>${M.map(m => { const v = ((m.planilha || {})[k]) || []; return `<td style="text-align:right">${num(v[0])} <span class="mut">(${num(v[1])})</span></td>`; }).join("")}</tr>`;
    let h = `<div class="kpi">${kpi(num(tot), `ocorrências de ${rot(M[0].id)} a ${rot(u.id)}`)}${kpi(num(tf), "furtos")}${kpi(num(tr), "roubos")}${kpi(num((u.tipos || {}).furto), `furtos em ${NML[+u.id.slice(5, 7) - 1]}`, ant ? delta((u.tipos || {}).furto, (ant.tipos || {}).furto) + ` <span class="mut" style="font-size:12px">vs ${rot(ant.id)}</span>` : "")}</div>`;
    h += tabela("Comparativo mensal", TIPOS.map(t => t[0]), (m, k) => (m.tipos || {})[k], { col: "Tipo", ordem: false, nome: k => TIPOS.find(t => t[0] === k)[1], cor: k => TIPOS.find(t => t[0] === k)[2], nota: "Pelo mês do registro do boletim. Quando há mais de um crime, vale o primeiro: roubo, furto, recuperação, outros." });
    h += `<h3 style="margin:16px 0 6px">Por setor (soma dos bairros abaixo)</h3>${Object.entries(setores).sort((a, b) => b[1] - a[1]).map(([s, n]) => `<div style="display:grid;grid-template-columns:200px 1fr;gap:8px;align-items:center;margin:3px 0;max-width:640px"><span>${esc(s)}</span>${barra(n, smx, "#38bdf8")}</div>`).join("")}`;
    h += tabela("Bairros com mais ocorrências", chaves("bairros"), (m, k) => (m.bairros || {})[k], { col: "Bairro", extra: ["Setor", setor] });
    h += tabela("Itens levados com mais frequência", chaves("itens"), (m, k) => (m.itens || {})[k], { col: "Item", cor: () => "#a78bfa", nota: "Só as ocorrências com dados completos." });
    h += tabela("Vias com mais ocorrências", chaves("vias"), (m, k) => (m.vias || {})[k], { col: "Via", cor: () => "#fb923c", nota: "Só as ocorrências com endereço completo." });
    if (P) {
      const hmx = Math.max(1, ...HOR.map(([k]) => ((P.horario || {})[k] || {}).todas || 0)), lmx = Math.max(1, ...LOC.map(([k]) => ((P.local || {})[k] || {}).todas || 0));
      h += `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px">
        <div><h3 style="margin:16px 0 6px">Horário do fato <span class="mut" style="font-size:12.5px;font-weight:400">(${rot(P.de)} a ${rot(P.ate)})</span></h3>
          <table><thead><tr><th>Período</th><th style="text-align:right">Furto</th><th style="text-align:right">Roubo</th><th style="min-width:140px">Todas</th></tr></thead><tbody>${HOR.map(([k, n]) => { const x = (P.horario || {})[k] || {}; return `<tr><td>${n}</td><td style="text-align:right">${num(x.furto)}</td><td style="text-align:right">${num(x.roubo)}</td><td>${barra(x.todas, hmx, "#ef4444")}</td></tr>`; }).join("")}</tbody></table>
          ${P.horaAproximada ? `<p class="mut" style="font-size:12px;margin:4px 0 0">Em ${num(P.horaAproximada)} a hora é aproximada.</p>` : ""}</div>
        <div><h3 style="margin:16px 0 6px">Tipo de local</h3>
          <table><thead><tr><th>Local</th><th style="text-align:right">Furto</th><th style="text-align:right">Roubo</th><th style="min-width:140px">Todas</th></tr></thead><tbody>${LOC.map(([k, n]) => { const x = (P.local || {})[k] || {}; return `<tr><td>${n}</td><td style="text-align:right">${num(x.furto)}</td><td style="text-align:right">${num(x.roubo)}</td><td>${barra(x.todas, lmx, "#64748b")}</td></tr>`; }).join("")}</tbody></table>
          <p class="mut" style="font-size:12.5px;margin:4px 0 0">${Object.entries(P.lugares || {}).map(([k, n]) => `${esc(k)}: <b>${num(n)}</b>`).join(" · ")}${P.flagrantes ? ` · Prisão em flagrante: <b>${num(P.flagrantes)}</b>${P.completas ? ` (${Math.round(P.flagrantes / P.completas * 100)}%)` : ""}` : ""}${P.roubosBairro ? `<br>Roubos por bairro: ${Object.entries(P.roubosBairro).map(([k, n]) => `${esc(k)} <b>${num(n)}</b>`).join(", ")}` : ""}</p></div></div>`;
    }
    h += `<h3 style="margin:16px 0 6px">Planilha: 2026 <span class="mut">(2025)</span></h3><div style="overflow:auto"><table><thead><tr><th>Crime</th>${M.map(m => `<th style="text-align:right">${rot(m.id)}</th>`).join("")}</tr></thead><tbody>${pl("roubos", "Roubos")}${pl("furtosGeral", "Furtos, geral")}${pl("furtosVeiculos", "Furtos de veículos")}${pl("furtosBicicleta", "Furtos de bicicleta")}</tbody></table></div>
      <p class="mut" style="font-size:12px;margin:4px 0 0">Números lançados na aba Indicadores da planilha; "—" é célula vazia. Diferem da contagem acima nos furtos: confirmar o critério antes de divulgar os dois juntos.</p>`;
    const pico = M.filter(m => (m.diasPico || []).length);
    if (pico.length) h += `<h3 style="margin:16px 0 6px">Dias com mais ocorrências</h3><p class="mut" style="margin:0">${pico.map(m => `<b>${rot(m.id)}</b>: ${m.diasPico.map(([d, n]) => `${esc(d)} (${n})`).join(", ")}`).join(" · ")}</p>`;
    const obs = M.filter(m => m.obs).map(m => `<li><b>${rot(m.id)}:</b> ${esc(m.obs)}</li>`).join("") + ((P && P.notas) || []).map(n => `<li>${esc(n)}</li>`).join("");
    if (obs) h += `<details style="margin-top:12px"><summary style="cursor:pointer;color:var(--gold,#F2C200)">Como os números foram contados (e o que está incompleto)</summary><ul class="mut" style="font-size:12.5px;margin:6px 0 0;padding-left:18px">${obs}</ul></details>`;
    h += `<p class="mut" style="font-size:12px;margin:8px 0 0">* mês com dados incompletos. Fonte: ${esc(u.fonte || "")}.</p>`;
    return h;
  }
  function resumo() {
    if (erro) return `<p class="err">Sem acesso aos indicadores (${esc(erro)}).</p>`;
    if (!M.length) return `<p class="mut">Ainda não há indicadores mensais importados.</p>`;
    const u = M[M.length - 1], ant = M[M.length - 2], bt = {}; M.forEach(m => Object.entries(m.bairros || {}).forEach(([b, n]) => bt[b] = (bt[b] || 0) + n));
    const top = Object.entries(bt).sort((a, b) => b[1] - a[1]).slice(0, 5), mx = Math.max(1, ...top.map(x => x[1]));
    const tot = k => M.reduce((s, m) => s + ((m.tipos || {})[k] || 0), 0);
    return `<p class="mut" style="margin:4px 0 8px;font-size:12.5px">${rot(M[0].id)} a ${rot(u.id)} · ${num(M.reduce((s, m) => s + (m.total || 0), 0))} ocorrências · ${num(tot("furto"))} furtos · ${num(tot("roubo"))} roubos</p>
      <div style="font-size:13px;margin-bottom:6px">Furtos em ${NML[+u.id.slice(5, 7) - 1]}: <b>${num((u.tipos || {}).furto)}</b> ${ant ? delta((u.tipos || {}).furto, (ant.tipos || {}).furto) + ` <span class="mut" style="font-size:12px">vs ${rot(ant.id)}</span>` : ""}</div>
      ${top.map(([b, n]) => `<div style="display:grid;grid-template-columns:110px 1fr;gap:6px;align-items:center;margin:2px 0;font-size:13px"><span>${esc(b)}</span>${barra(n, mx)}</div>`).join("")}
      <button class="pri" id="oiAbre" style="width:100%;margin-top:10px">📊 Abrir indicadores completos</button>`;
  }
  function abrirTela() {
    let m = document.getElementById("mOcInd"); if (!m) { m = document.createElement("div"); m.className = "modal"; m.id = "mOcInd"; document.body.appendChild(m); }
    m.innerHTML = `<div class="box" style="max-width:1180px;width:96vw;max-height:92vh;overflow:auto"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;position:sticky;top:-1px;background:inherit;padding-bottom:6px;z-index:1"><h2 style="margin:0">Indicadores de furtos e roubos</h2><div style="display:flex;gap:6px"><button id="oiPrint" style="width:auto">Imprimir / PDF</button><button id="oiX" style="width:auto">Fechar</button></div></div>${html()}</div>`;
    m.querySelector("#oiX").onclick = () => m.classList.remove("on");
    m.querySelector("#oiPrint").onclick = () => { const w = window.open("", "_blank"); if (!w) return; w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Indicadores de furtos e roubos · Guarda Municipal de Itajaí</title><style>body{font:13px system-ui,sans-serif;color:#111;margin:24px}table{border-collapse:collapse;width:100%;margin:4px 0}th,td{border-bottom:1px solid #ddd;padding:4px 6px;text-align:left}h3{margin:16px 0 4px}.kpi{display:flex;gap:12px}.kpi>div{border:1px solid #ccc;border-radius:8px;padding:8px 12px}.kpi b{font-size:20px;display:block}.mut{color:#555}details{display:block}summary{font-weight:700}</style></head><body>${GMI.timbre("Indicadores de furtos e roubos")}${html().replace(/<details/g, "<details open")}</body></html>`); w.document.close(); setTimeout(() => w.print(), 400); };
    m.classList.add("on");
  }
  async function render(el, db) {
    if (!el) return;
    if (!carregado) { el.innerHTML = `<p class="mut">Carregando os indicadores…</p>`; await carregar(db); }
    el.innerHTML = `<div class="card" style="margin:4px 0 14px"><h3 style="margin:0">Indicadores mensais <span class="mut" style="font-size:12.5px;font-weight:400">planilha de ocorrências</span></h3>${resumo()}</div>`;
    const b = el.querySelector("#oiAbre"); if (b) b.onclick = abrirTela;
  }
  window.GMI_OCIND = { render, recarregar: async (el, db) => { carregado = false; await render(el, db); } };
})();
