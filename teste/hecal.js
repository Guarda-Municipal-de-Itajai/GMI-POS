/* Calendário das horas extras confirmadas (01/01/2027): Central › Operação › "Extras do mês".
   Só leitura, para a Central, a Supervisão e acima saberem quem vai fazer hora extra em cada dia (horário, local e missão).
   Lê a coleção horasextras (leitura liberada a qualquer cadastro ativo). Nenhum dado fica no repositório. */
(function () {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const SEM = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const hh = s => String(s || "").replace(":", "h").replace(/h00$/, "h");
  const vira = v => String(v.fim || "") <= String(v.inicio || "");
  let db = null, el = null, mes = null, sub = null, VAGAS = [], sel = null, onN = null;
  const nomeDe = r => r.nomeEscala || r.nome || "GM";
  /* confirmados por dia: [{v, r}] */
  function doDia(d) {
    const L = [];
    for (const v of VAGAS) if (v.data === d && !v.cancelada) for (const r of Object.values(v.res || {})) if (r && r.status === "confirmada") L.push({ v, r });
    return L.sort((a, b) => String(a.v.inicio || "").localeCompare(String(b.v.inicio || "")) || nomeDe(a.r).localeCompare(nomeDe(b.r), "pt-BR"));
  }
  function ligar() {
    if (sub) sub(); const a = mes + "-01", b = mes + "-31";
    el.querySelector("#hcL").innerHTML = '<p class="mut">Carregando…</p>';
    sub = db.collection("horasextras").where("data", ">=", a).where("data", "<=", b).onSnapshot(q => { VAGAS = q.docs.map(d => ({ id: d.id, ...d.data() })); render(); },
      e => { el.querySelector("#hcL").innerHTML = `<p class="err">Não foi possível carregar as horas extras (${esc(e.code || e.message)}).</p>`; });
  }
  function render() {
    const [y, m] = mes.split("-").map(Number), hoje = iso(new Date()), pri = new Date(y, m - 1, 1), dias = new Date(y, m, 0).getDate();
    el.querySelector("#hcT").textContent = MES[m - 1] + " de " + y;
    let h = `<div class="hc-g">${SEM.map(s => `<div class="hc-s">${s}</div>`).join("")}`;
    for (let i = 0; i < pri.getDay(); i++) h += '<div class="hc-d hc-v"></div>';
    let tot = 0;
    for (let d = 1; d <= dias; d++) {
      const s = `${mes}-${String(d).padStart(2, "0")}`, L = doDia(s); tot += L.length;
      h += `<button type="button" class="hc-d${s === hoje ? " hc-h" : ""}${s === sel ? " hc-on" : ""}" data-hc="${s}"><b>${d}</b>${L.length ? `<span class="hc-n">${L.length} GM${L.length > 1 ? "s" : ""}</span>` +
        L.slice(0, 3).map(({ v, r }) => `<span class="hc-p">${esc(hh(v.inicio))} ${esc(nomeDe(r).split(" ")[0])}</span>`).join("") + (L.length > 3 ? `<span class="hc-p">+${L.length - 3}</span>` : "") : ""}</button>`;
    }
    h += "</div>";
    el.querySelector("#hcL").innerHTML = h + `<p class="mut" style="margin:6px 0 0">${tot} hora(s) extra(s) confirmada(s) no mês. Toque num dia para ver a lista completa.</p>`;
    if (onN) onN(doDia(hoje).length);
    dia();
  }
  function dia() {
    const box = el.querySelector("#hcD"); if (!sel || sel.slice(0, 7) !== mes) { box.innerHTML = ""; return; }
    const L = doDia(sel), [y, m, d] = sel.split("-");
    box.innerHTML = `<h3 style="margin:14px 0 6px">${d}/${m}/${y} – ${SEM[new Date(+y, +m - 1, +d).getDay()]}</h3>` + (L.length ? `<table><thead><tr><th>Horário</th><th>GM</th><th>Local / missão</th></tr></thead><tbody>${L.map(({ v, r }) =>
      `<tr><td style="white-space:nowrap">${esc(hh(v.inicio))} às ${esc(hh(v.fim))}${vira(v) ? " (dia seguinte)" : ""}</td><td>${esc(nomeDe(r))}${r.mat ? ` <span class="mut">${esc(r.mat)}</span>` : ""}</td><td>${esc([v.local, v.missao].filter(Boolean).join(" – "))}${v.obs ? `<div class="mut">${esc(v.obs)}</div>` : ""}</td></tr>`).join("")}</tbody></table>`
      : '<p class="mut">Nenhuma hora extra confirmada neste dia.</p>');
  }
  function iniciar(o) {
    db = o.db; el = o.el; onN = o.aoHoje || null; if (!el || mes) return;
    const d = new Date(); mes = iso(d).slice(0, 7); sel = iso(d);
    el.innerHTML = `<style>#t-hec .hc-g{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px}#t-hec .hc-s{font-size:12px;font-weight:700;text-align:center;color:var(--mut,#8a94a6);padding:2px 0}
      #t-hec .hc-d{min-height:78px;text-align:left;display:flex;flex-direction:column;align-items:flex-start;gap:1px;padding:5px 6px;border:1px solid #ffffff22;border-radius:8px;background:#ffffff08;color:inherit;font:inherit;cursor:pointer}
      #t-hec .hc-v{border:0;background:transparent;cursor:default}#t-hec .hc-h{border-color:#f4b400}#t-hec .hc-on{outline:2px solid #4c8dff}
      #t-hec .hc-n{font-size:11.5px;font-weight:700;color:#7ee2a8}#t-hec .hc-p{font-size:11px;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}</style>
      <h2 style="margin-top:0">Horas extras confirmadas</h2><p class="mut" style="margin-top:0">Quem vai fazer hora extra em cada dia. Só aparecem as já confirmadas.</p>
      <div class="acts" style="align-items:center"><button id="hcA" aria-label="Mês anterior">‹</button><b id="hcT" style="min-width:150px;text-align:center"></b><button id="hcP" aria-label="Próximo mês">›</button><button id="hcHj">Hoje</button></div>
      <div id="hcL"></div><div id="hcD"></div>`;
    const mv = k => { const [y, m] = mes.split("-").map(Number), n = new Date(y, m - 1 + k, 1); mes = iso(n).slice(0, 7); ligar(); };
    el.querySelector("#hcA").onclick = () => mv(-1); el.querySelector("#hcP").onclick = () => mv(1);
    el.querySelector("#hcHj").onclick = () => { const h = iso(new Date()); sel = h; if (mes !== h.slice(0, 7)) { mes = h.slice(0, 7); ligar(); } else render(); };
    el.querySelector("#hcL").onclick = e => { const b = e.target.closest("[data-hc]"); if (!b) return; sel = b.dataset.hc; render(); el.querySelector("#hcD").scrollIntoView({ behavior: "smooth", block: "nearest" }); };
    ligar();
  }
  window.GMI_HECAL = { iniciar };
})();
