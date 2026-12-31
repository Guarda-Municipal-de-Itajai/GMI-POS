/* GMI – Central: "Erros do sistema" (só o Adm). Lê a coleção "erros" gravada por erros.js em todas as páginas,
   agrupa os iguais, mostra quantas vezes, em quantos aparelhos e em quais versões, e deixa marcar como resolvido
   (errosResolvidos/{chave}: o grupo some até o erro acontecer de novo depois da marcação). */
(function () {
  "use strict";
  const $ = s => document.querySelector(s), esc = GMI.esc;
  const ORIG = { erro: "Erro de programa", promessa: "Falha não tratada", console: "Erro no console", arquivo: "Arquivo não carregou", aviso: "Aviso de erro na tela", registrado: "Registrado pelo sistema" };
  const PAG = { "index.html": "App das viaturas", "central.html": "Central", "escala.html": "Minha escala", "instrucao.html": "Instruções", "horasextras.html": "Horas extras", "psicologia.html": "Psicologia" };
  let db, ME, L = [], RES = {}, dias = 7, verRes = false, ini = false, SEM = null;
  const dh = t => t ? new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
  function iniciar(o) {
    db = o.db; ME = o.ME; const b = $("#tabErr"); if (!b) return;
    b.hidden = !GMI.pode(ME, "erros"); if (b.hidden || ini) return; ini = true;
    b.addEventListener("click", carregar);
    db.collection("errosResolvidos").onSnapshot(q => { RES = {}; q.docs.forEach(d => RES[d.id] = d.data()); render(); }, () => { });
    db.collection("errosResumo").orderBy("em", "desc").limit(2).get().then(q => { SEM = q.docs.map(d => d.data()); render(); }).catch(() => { });
    carregar();
  }
  async function carregar() {
    const el = $("#t-err"); if (!el) return;
    if (!el.innerHTML) el.innerHTML = '<h2>Erros do sistema</h2><p class="mut">Carregando…</p>';
    try { const q = await db.collection("erros").where("t", ">=", Date.now() - dias * 864e5).orderBy("t", "desc").limit(3000).get(); L = q.docs.map(d => ({ id: d.id, ...d.data() })); render(); }
    catch (e) { el.innerHTML = `<h2>Erros do sistema</h2><p class="err">Sem acesso: ${esc(e.code || e.message)}</p>`; }
  }
  function grupos() {
    const G = {};
    for (const x of L) { const k = x.k || (x.pagina + "|" + x.msg); const g = G[k] || (G[k] = { k, msg: x.msg, origem: x.origem, pagina: x.pagina, n: 0, ult: 0, pri: Infinity, uids: new Set(), vers: new Set(), ex: x, nativo: 0, off: 0 });
      g.n += x.n || 1; g.ult = Math.max(g.ult, x.t || 0); g.pri = Math.min(g.pri, x.t || 0); g.uids.add(x.uid); if (x.versao) g.vers.add(x.versao); if (x.nativo) g.nativo++; if (x.online === false) g.off++; if ((x.t || 0) >= (g.ex.t || 0)) g.ex = x; }
    return Object.values(G).filter(g => verRes || !(RES[g.k] && RES[g.k].em >= g.ult)).sort((a, b) => b.ult - a.ult);
  }
  function render() {
    const el = $("#t-err"); if (!el || !ini) return; const G = grupos(), tot = G.reduce((a, g) => a + g.n, 0);
    const s0 = SEM && SEM[0], s1 = SEM && SEM[1];
    const semana = s0 ? `<div class="card" style="padding:12px 14px;margin:8px 0;border-left:4px solid ${s0.tipos ? "#d4a000" : "#15803d"}"><b>Revisão semanal</b> <span class="mut" style="font-size:12.5px">(${esc(dh(s0.em))}, aviso no celular toda segunda às 7h43)</span>
      <div style="margin-top:4px">${s0.tipos ? `${s0.tipos} tipo(s) de erro em aberto, ${s0.ocorr} ocorrência(s) em 7 dias${s0.antes != null ? `; na semana anterior: ${s0.antes}` : ""}.` : "Nenhum erro em aberto na semana. ✅"}${s1 ? ` <span class="mut">Revisão anterior: ${s1.tipos} tipo(s) em aberto.</span>` : ""}</div>
      ${(s0.top || []).length ? `<div class="mut" style="font-size:12.5px;margin-top:4px">Mais frequentes: ${s0.top.slice(0, 3).map(x => esc(String(x.msg).slice(0, 70)) + " (" + x.n + "×)").join(" · ")}</div>` : ""}</div>` : "";
    el.innerHTML = `<div id="supBox"></div><h2>Erros do sistema</h2>${semana}
      <p class="mut" style="margin-top:0">Tudo o que deu errado nos aparelhos: erros de programa, falhas, arquivos que não carregaram e mensagens de erro mostradas aos usuários (app das viaturas, Central, escala, instruções, horas extras). Erros iguais ficam agrupados. Só o Adm vê.</p>
      <div class="row" style="gap:8px;align-items:center;flex-wrap:wrap"><select id="erDias" style="width:auto">${[1, 7, 30, 90].map(n => `<option value="${n}" ${n === dias ? "selected" : ""}>últimos ${n === 1 ? "1 dia" : n + " dias"}</option>`).join("")}</select>
      <label style="display:flex;gap:6px;align-items:center;margin:0"><input type="checkbox" id="erRes" ${verRes ? "checked" : ""} style="width:auto"> mostrar os resolvidos</label><button class="sec" id="erAtu" style="width:auto">Atualizar</button></div>
      <p style="margin:10px 0">${G.length ? `<b>${G.length}</b> tipo(s) de erro, <b>${tot}</b> ocorrência(s) no período.` : '<span style="color:#86efac">Nenhum erro em aberto no período.</span>'}</p>
      ${G.map(g => { const r = RES[g.k] && RES[g.k].em >= g.ult; return `<div class="card" style="padding:12px 14px;margin:8px 0;${r ? "opacity:.55" : ""}">
        <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><div style="min-width:0"><span class="badge" style="background:${g.origem === "aviso" ? "#8a6d00" : g.origem === "arquivo" ? "#475569" : "#a61b1b"}">${esc(ORIG[g.origem] || g.origem)}</span> <span class="mut" style="font-size:12.5px">${esc(PAG[g.pagina] || g.pagina)}</span>
          <div style="margin-top:6px;font-weight:600;word-break:break-word">${esc(g.msg)}</div></div><div style="text-align:right;flex:none"><b style="font-size:18px">${g.n}×</b><div class="mut" style="font-size:12px">${g.uids.size} usuário(s)</div></div></div>
        <div class="mut" style="font-size:12.5px;margin-top:6px">Última: ${esc(dh(g.ult))} • primeira no período: ${esc(dh(g.pri))} • versões: ${esc([...g.vers].slice(0, 4).join(", ") || "—")}${g.nativo ? ` • ${g.nativo} no app Android` : ""}${g.off ? ` • ${g.off} sem internet` : ""}</div>
        <div class="mut" style="font-size:12.5px">Último: ${esc(g.ex.nome || g.ex.email || "")}${g.ex.role ? " (" + esc(g.ex.role) + ")" : ""}${g.ex.tela ? " • tela " + esc(g.ex.tela) : ""}</div>
        ${g.ex.stack ? `<details style="margin-top:6px"><summary class="mut" style="font-size:12.5px">Detalhe técnico</summary><pre style="white-space:pre-wrap;font-size:11.5px;margin:6px 0 0">${esc(g.ex.stack)}</pre><div class="mut" style="font-size:11px">${esc(g.ex.ua || "")}</div></details>` : ""}
        <div style="margin-top:8px">${r ? `<span class="mut" style="font-size:12.5px">Resolvido por ${esc(RES[g.k].por || "")} em ${esc(dh(RES[g.k].em))}</span>` : `<button class="sec" data-erok="${esc(g.k)}" style="width:auto">Marcar como resolvido</button>`}</div></div>`; }).join("")}`;
    el.querySelector("#erDias").onchange = e => { dias = +e.target.value; carregar(); };
    el.querySelector("#erRes").onchange = e => { verRes = e.target.checked; render(); };
    el.querySelector("#erAtu").onclick = carregar;
    if (window.GMI_SUP) GMI_SUP.painel({ db, ME });
    el.querySelectorAll("[data-erok]").forEach(b => b.onclick = async () => { b.disabled = true; try { await db.collection("errosResolvidos").doc(b.dataset.erok).set({ em: Date.now(), por: ME.nome || "", uid: ME.uid }); } catch (e) { b.disabled = false; alert("Não foi possível marcar: " + (e.code || e.message)); } });
  }
  window.GMI_ERRP = { iniciar };
})();
