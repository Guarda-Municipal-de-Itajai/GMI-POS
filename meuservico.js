/* GMI – Meu serviço no mês (31/12/2026): os números do próprio guarda nos turnos em que esteve na guarnição (comandante,
   motorista ou patrulheiro). Calculados toda madrugada pela função estatMensal (GMI-APP) em servicoMes/{uid}; só o próprio
   guarda lê (regras). Não compara guardas: é reconhecimento do serviço, não cobrança. */
window.GMI_MEUS = (function () {
  "use strict";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const nf = v => Number(v || 0).toLocaleString("pt-BR");
  const hojeMes = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 7);
  const mesAnt = m => { const [a, b] = m.split("-").map(Number), d = new Date(Date.UTC(a, b - 2, 1)); return d.toISOString().slice(0, 7); };
  const curto = m => { const [a, b] = m.split("-").map(Number); return MESES[b - 1].slice(0, 3) + "/" + a; };
  const nomeMes = m => { const [a, b] = m.split("-").map(Number); return MESES[b - 1] + " de " + a; };
  const CSS = `.gms h2{margin:0 0 4px}.gms .m{color:var(--mut,#5b6884);font-size:13.5px;line-height:1.45}
  .gms .sel{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0}.gms .sel button{width:auto;min-height:0;flex:0 0 auto;margin:0;border:1px solid var(--line,#dde3ef);background:var(--card,#fff);color:inherit;border-radius:999px;padding:7px 12px;font-weight:700;cursor:pointer}
  .gms .sel button.on{background:#001A67;color:#fff;border-color:#001A67}
  .gms .k{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0}@media(min-width:520px){.gms .k{grid-template-columns:repeat(3,minmax(0,1fr))}}
  .gms .k div{background:var(--soft,#EEF2FA);border-radius:14px;padding:10px 12px}.gms .k b{display:block;font-size:24px;line-height:1.15;color:var(--ink,#001A67)}.gms .k small{font-size:12.5px;color:var(--mut,#5b6884)}
  .gms .v{display:block;font-size:11.5px;font-weight:700;color:var(--mut,#5b6884);margin-top:2px}
  .gms .bx{background:var(--soft,#EEF2FA);border-radius:14px;padding:12px;margin:10px 0;font-size:14.5px;line-height:1.5}
  .gms .sl{display:inline-flex;align-items:center;gap:6px;background:#E8F5EC;color:#14532d;border-radius:999px;padding:4px 10px;font-size:12.5px;font-weight:700}
  body.noturno .gms .sl{background:#12351f;color:#bbf7d0}`;
  function estilo() { if (document.getElementById("gmsCss")) return; const s = document.createElement("style"); s.id = "gmsCss"; s.textContent = CSS; document.head.appendChild(s); }
  function vari(a, b) { if (b == null) return ""; if (!b) return a ? "novo no mês" : ""; const p = Math.round((a - b) / b * 100); return p ? `${p > 0 ? "▲" : "▼"} ${Math.abs(p)}% sobre o mês anterior` : "igual ao mês anterior"; }
  /* o = { db, uid, el, abrirResultados() } */
  async function render(o) {
    estilo(); const el = o.el; if (!el || !o.uid) return;
    let m = hojeMes(); const ms = [hojeMes(), mesAnt(hojeMes()), mesAnt(mesAnt(hojeMes()))];
    el.innerHTML = `<div class="gms"><h2>Meu serviço no mês</h2><span class="sl">🔒 Só você vê esta tela</span>
      <p class="m" style="margin:8px 0 0">Seus números nos turnos em que você esteve na guarnição. Servem para você acompanhar o seu trabalho, não para comparar guardas.</p>
      <div class="sel">${ms.map(x => `<button type="button" data-msm="${x}"${x === m ? ' class="on"' : ""}>${esc(curto(x))}</button>`).join("")}</div><div data-mso><p class="m">Carregando…</p></div></div>`;
    const out = el.querySelector("[data-mso]");
    let D = null, G = {};
    try { const d = await o.db.collection("servicoMes").doc(o.uid).get(); D = d.exists ? (d.data().m || {}) : {}; }
    catch (e) { out.innerHTML = `<p class="m">Não foi possível carregar: ${esc(e.code || e.message)}</p>`; return; }
    async function gmi(mm) { if (G[mm] !== undefined) return G[mm]; try { const d = await o.db.collection("estatPublica").doc(mm).get(); G[mm] = d.exists ? d.data().kpi || null : null; } catch (_) { G[mm] = null; } return G[mm]; }
    async function desenha() {
      const r = D[m], a = D[mesAnt(m)] || null, A = x => a ? +a[x] || 0 : null, parcial = m === hojeMes();
      if (!r || !r.turnos) { out.innerHTML = `<div class="bx">Nenhum turno de viatura seu em ${esc(nomeMes(m))}${parcial ? " até agora" : ""}.<br><span class="m">Os números são atualizados toda madrugada. Se você trabalhou e o turno não aparece, avise a Supervisão: pode ser o seu nome escrito diferente na guarnição.</span></div>`; return; }
      const c = (v, l, x) => `<div><b>${nf(v)}</b><small>${l}</small>${a ? `<span class="v">${esc(vari(+v || 0, A(x)))}</span>` : ""}</div>`;
      const pap = [["comandante", "comandante"], ["motorista", "motorista"], ["patrulheiro", "patrulheiro"]].filter(([k]) => r[k]).map(([k, l]) => `${l} em ${r[k]}`).join(", ");
      const k = await gmi(m);
      out.innerHTML = `${parcial ? `<p class="m" style="margin:0">Mês em andamento: números parciais, atualizados em ${new Date(r.em || Date.now()).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}.</p>` : ""}
        <div class="k">${c(r.turnos, `turno(s) em ${nf(r.dias)} dia(s)`, "turnos")}${c(r.horas, "horas de patrulhamento", "horas")}${c(r.km, "km rodados", "km")}${c(r.pos, "pontos de observação", "pos")}${c(r.rondas, "rondas", "rondas")}${c(r.abord, "abordagens", "abord")}${r.atend || (a && a.atend) ? c(r.atend, "atendimentos (J2)", "atend") : ""}</div>
        <div class="bx">${pap ? `Você foi ${esc(pap)}.` : ""}${k && k.pos ? ` A Guarda cumpriu ${nf(k.pos)} pontos de observação em ${esc(nomeMes(m))}${parcial ? " até agora" : ""}: <b>${nf(r.pos)}</b> foram com você na guarnição.` : ""}
          <br><span class="m">Obrigado pelo seu serviço. Cada PO e cada ronda registrados ajudam a mostrar onde a presença da Guarda faz diferença.</span></div>
        ${o.abrirResultados ? '<button type="button" class="sec" data-msr style="width:100%">Ver o efeito do patrulhamento nos setores</button>' : ""}
        <p class="m" style="margin:10px 0 0">Contam os turnos em que você estava na guarnição (comandante, motorista ou patrulheiro). A guarnição inteira recebe os números do turno. Se faltar algum turno, avise a Supervisão.</p>`;
      const b = out.querySelector("[data-msr]"); if (b) b.onclick = () => o.abrirResultados();
    }
    el.querySelectorAll("[data-msm]").forEach(b => b.onclick = () => { m = b.dataset.msm; el.querySelectorAll("[data-msm]").forEach(x => x.classList.toggle("on", x === b)); desenha(); });
    await desenha();
  }
  return { render };
})();
