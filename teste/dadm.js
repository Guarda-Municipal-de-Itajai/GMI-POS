/* Área do Diretor Administrativo (01/01/2027): Central › Pessoal › "Área do Dir. Adm".
   Um painel só com o que pede ação do Diretor Administrativo: atestados a conferir, faltas sem atestado, perícia a enviar,
   trocas de plantão a aprovar, horas extras a confirmar, afastados hoje, audiências da semana e acesso à ficha funcional.
   Só lê (as ações continuam nas abas de cada assunto, com as mesmas permissões). Veem: Diretor Administrativo, Comandante e Adm
   (GMI.pode(ME,"atestadoVer")). Nenhum dado fica no repositório. */
(function () {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const dBr = s => { const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}` : String(s || ""); };
  const dh = t => t ? new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
  const AF = { ferias: "Férias", licenca_premio: "Licença prêmio", licenca_medica: "Licença médica / atestado", licenca_maternidade: "Licença maternidade", licenca_paternidade: "Licença paternidade", licenca_luto: "Licença luto", licenca_matrimonio: "Licença matrimônio", licenca_nao_remunerada: "Licença não remunerada", exonerado: "Exonerado" };
  let db = null, el = null, ME = null, D = { faltas: [], trocas: [], he: [], afs: [], aud: [], gp: {} }, ok = {}, onN = null, subs = [];
  const nomeMat = m => { const g = D.gp[m]; return g ? (g.nomeGuerra ? "GM " + g.nomeGuerra : g.nome) : "matrícula " + m; };
  function ir(t) { const b = document.querySelector(`#menu [data-t="${t}"]`); if (b && !b.hidden) b.click(); }
  function card(cor, titulo, n, itens, aba, rotAba, vazio) {
    return `<div class="card da-c" style="border-left:5px solid ${n ? cor : "#3b4a66"}"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
      <h3 style="margin:0">${esc(titulo)}</h3>${n == null ? "" : `<b style="font-size:22px;color:${n ? cor : "var(--muted,#8a94a6)"}">${n}</b>`}</div>
      ${itens.length ? `<ul class="da-l">${itens.slice(0, 6).map(x => `<li>${x}</li>`).join("")}${itens.length > 6 ? `<li class="mut">e mais ${itens.length - 6}…</li>` : ""}</ul>` : `<p class="mut" style="margin:6px 0">${esc(vazio)}</p>`}
      ${aba ? `<button class="sm" data-dair="${aba}">${esc(rotAba)} ›</button>` : ""}</div>`;
  }
  function render() {
    if (!el) return; const hoje = iso(new Date()), ag = Date.now();
    const F = D.faltas.filter(f => f.status !== "cancelada");
    const rec = F.filter(f => f.status === "recebido"), sem = F.filter(f => ["aguardando", "semJust"].includes(f.status)), per = F.filter(f => f.status === "lancado" && f.atestado && !f.pericia);
    const trc = D.trocas.filter(t => t.status === "aceita");
    const heP = []; for (const v of D.he) if (!v.cancelada && v.data >= hoje) for (const r of Object.values(v.res || {})) if (r && r.status === "pendente") heP.push({ v, r });
    heP.sort((a, b) => (a.v.data + a.v.inicio).localeCompare(b.v.data + b.v.inicio));
    const afs = D.afs.filter(a => a.inicio <= hoje && (!a.fim || a.fim >= hoje) && !a.cancelado && a.tipo !== "exonerado").sort((a, b) => String(a.fim || "9").localeCompare(String(b.fim || "9")));
    const lim = iso(new Date(ag + 7 * 864e5)), aud = D.aud.filter(a => !a.cancelada && a.data >= hoje && a.data <= lim).sort((a, b) => (a.data + (a.hora || "")).localeCompare(b.data + (b.hora || "")));
    const pede = rec.length + trc.length + heP.length + sem.filter(f => ag > f.prazo).length + per.length; if (onN) onN(pede);
    const carreg = k => ok[k] ? "" : " (carregando…)";
    el.innerHTML = `<style>#t-dadm .da-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px}#t-dadm .da-c{margin:0}#t-dadm .da-l{margin:8px 0;padding-left:18px}#t-dadm .da-l li{margin:3px 0;font-size:13.5px}</style>
      <h2 style="margin-top:0">Área do Diretor Administrativo</h2>
      <p class="mut" style="margin-top:0">O que está pedindo a sua decisão agora. Toque no botão de cada quadro para abrir a aba e resolver.${pede ? ` <b style="color:#f4b400">${pede} item(ns) aguardando você.</b>` : " Nada pendente."}</p>
      <div class="da-g">
      ${card("#38bdf8", "Atestados a conferir e lançar" + carreg("faltas"), rec.length, rec.map(f => `<b>${esc(f.nome)}</b> · falta de ${esc(dBr(f.data))}<br><span class="mut">enviado ${esc(dh(f.atestado && f.atestado.em))}</span>`), "falt", "Faltas e atestados", "Nenhum atestado aguardando.")}
      ${card("#f87171", "Faltas sem atestado" + carreg("faltas"), sem.length, sem.sort((a, b) => a.prazo - b.prazo).map(f => `<b>${esc(f.nome)}</b> · ${esc(dBr(f.data))} · ${ag > f.prazo ? '<span style="color:#f87171">passou das 48 h</span>' : "prazo até " + esc(dh(f.prazo))}`), "falt", "Faltas e atestados", "Nenhuma falta em aberto.")}
      ${card("#a78bfa", "Atestados a enviar à perícia" + carreg("faltas"), per.length, per.map(f => `<b>${esc(f.nome)}</b> · falta de ${esc(dBr(f.data))}${f.lancado && f.lancado.dias ? ` · ${f.lancado.dias} dia(s)` : ""}`), "falt", "Faltas e atestados", "Nenhum atestado esperando a perícia.")}
      ${card("#f4b400", "Trocas de plantão a aprovar" + carreg("trocas"), trc.length, trc.map(t => `<b>${esc(t.solicitante)}</b> ⇄ <b>${esc(t.colega)}</b><br><span class="mut">plantão de ${esc(dBr(t.dataSol))}${t.dataCol ? " · devolve " + esc(dBr(t.dataCol)) : " · só cobre"}</span>`), "trc", "Trocas de plantão", "Nenhuma troca aguardando aprovação.")}
      ${card("#22c55e", "Horas extras a confirmar" + carreg("he"), heP.length, heP.map(({ v, r }) => `<b>${esc(r.nomeEscala || r.nome)}</b> · ${esc(dBr(v.data))}, ${esc(String(v.inicio || "").replace(":", "h").replace(/h00$/, "h"))}`), "he", "Horas extras", "Nenhuma reserva aguardando confirmação.")}
      ${card("#94a3b8", "Afastados hoje" + carreg("afs"), afs.length, afs.map(a => `<b>${esc(nomeMat(a.matricula))}</b> · ${esc(AF[a.tipo] || a.tipo || "afastamento")}${a.fim ? " até " + esc(dBr(a.fim)) : ""}`), "gd", "Guardas e afastamentos", "Ninguém afastado hoje.")}
      ${card("#60a5fa", "Audiências nos próximos 7 dias" + carreg("aud"), aud.length, aud.map(a => `${esc(dBr(a.data))} ${esc(a.hora || "")} · ${esc((a.gms || []).map(g => g.nome).join(", "))}${(a.gms || []).some(g => !(a.ciencia || {})[g.uid]) ? ' <span style="color:#f4b400">sem ciência</span>' : ""}`), "aud", "Audiências", "Nenhuma audiência nesta semana.")}
      ${card("#64748b", "Ficha funcional", null, [], "gf", "Abrir a gestão funcional", "Admissão, turma, escolaridade, comportamento e registros de cada guarda; imprimir e PDF.")}
      </div>`;
  }
  function iniciar(o) {
    db = o.db; el = o.el; ME = o.ME; onN = o.aoPendentes || null; if (!el || subs.length) return;
    el.addEventListener("click", e => { const b = e.target.closest("[data-dair]"); if (b) ir(b.dataset.dair); });
    const hoje = iso(new Date()), ant = iso(new Date(Date.now() - 120 * 864e5));
    const ouvir = (k, q, map) => subs.push(q.onSnapshot(s => { D[k] = s.docs.map(d => ({ id: d.id, ...d.data() })); if (map) map(); ok[k] = true; render(); }, () => { ok[k] = true; render(); }));
    ouvir("faltas", db.collection("faltas").where("data", ">=", ant));
    ouvir("trocas", db.collection("trocasPlantao").where("status", "==", "aceita"));
    ouvir("he", db.collection("horasextras").where("data", ">=", hoje));
    ouvir("afs", db.collection("afastamentos"));
    ouvir("aud", db.collection("audiencias").where("data", ">=", hoje));
    db.collection("guardas_pub").get().then(s => { s.docs.forEach(d => D.gp[d.id] = d.data()); render(); }).catch(() => { });
    render();
  }
  window.GMI_DADM = { iniciar };
})();
