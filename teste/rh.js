/* Pessoal da Diretoria Administrativa (01/01/2027): Plano de férias e Folha de frequência (LC 274/2014, art. 45, V e XVI).
   - Plano de férias (Central › Pessoal › "Plano de férias"): até 3 períodos e 30 dias por guarda no ano, limite de GMs de férias ao mesmo
     tempo configurável por equipe, aviso de conflito e "Lançar nos afastamentos" (entra em Guardas e afastamentos e bloqueia a escala).
     Dados: planoFerias/{ano} { limites:{EQUIPE:n}, periodos:{id:{mat,nome,eq,inicio,dias,fim,afId}} }. Edita quem pode lançar afastamentos
     (Diretor Administrativo e Adm: GMI.pode(ME,"atestadoLancar")); veem os da Gestão funcional.
   - Folha de frequência (Central › Pessoal › "Frequência"): por guarda e mês, os plantões da escala com faltas, atestados, afastamentos,
     trocas aprovadas e horas extras confirmadas; imprime ou salva em PDF, com campo para assinatura.
   Nada de nomes no repositório: tudo vem do Firestore. A escala é a mesma de "Minha escala" (config/escalaDez). */
(function () {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fold = s => String(s || "").toLocaleLowerCase("pt").normalize("NFD").replace(/\p{M}/gu, "").replace(/\(.*?\)/g, "").replace(/^gm\s+/, "").replace(/\s+/g, " ").trim();
  const p2 = n => String(n).padStart(2, "0");
  const iso = d => d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
  const D = s => new Date(s + "T12:00:00");
  const soma = (s, n) => { const d = D(s); d.setDate(d.getDate() + n); return iso(d); };
  const dBr = s => { const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
  const dBr2 = s => dBr(s).slice(0, 5);
  const hoje = () => iso(new Date());
  const MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const WD = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  const ORD_EQ = ["ALPHA", "BRAVO", "CHARLIE", "DELTA", "ECHO", "FOX", "REFORCADA"], NOME_EQ = e => e === "REFORCADA" ? "Reforçada" : e === "SEM" ? "Sem equipe na escala" : e;
  const AFAST = { ferias: "Férias", licenca_premio: "Licença prêmio", licenca_medica: "Licença médica / atestado", licenca_maternidade: "Licença maternidade", licenca_paternidade: "Licença paternidade", licenca_luto: "Licença luto", licenca_matrimonio: "Licença matrimônio", licenca_nao_remunerada: "Licença não remunerada", exonerado: "Exonerado" };
  const FALTA = { aguardando: "Falta (aguardando atestado)", recebido: "Falta (atestado a conferir)", semJust: "Falta (48 h sem atestado)", lancado: "Falta com atestado lançado", faltaFicha: "Falta sem justificativa", justificada: "Falta justificada sem atestado" };
  const MAXP = 3, MAXD = 30;

  /* ---------- escala (mesma lógica de escaladez.js) ---------- */
  let MESES = [], ESC_OK = false;
  async function carregaEscala(db, ateISO) {
    try { const s = await db.collection("config").doc("escalaDez").get(), meta = s.exists ? s.data() : null, L = [];
      if (meta) { try { if (meta.json) L.push(JSON.parse(meta.json)); } catch (_) { } for (const v of Object.values(meta.meses || {})) try { L.push(JSON.parse(v)); } catch (_) { } }
      const V = L.filter(x => x && x.inicio && x.fim && Array.isArray(x.ciclo24) && Array.isArray(x.ciclo12) && x.equipes).sort((a, b) => a.inicio.localeCompare(b.inicio));
      MESES = window.GMI && GMI.projetarEscalas ? GMI.projetarEscalas(V, ateISO) : V; } catch (_) { MESES = []; }
    ESC_OK = true;
  }
  const mesDe = s => MESES.find(x => x.inicio <= s && s <= x.fim) || null;
  const atual = () => mesDe(hoje()) || MESES[MESES.length - 1] || null;
  function doDia(M, s) { const i = ((Math.round((D(s) - D(M.inicio)) / 864e5) % 4) + 4) % 4, t12 = M.ciclo12[i] || ""; return { t24: M.ciclo24[i], eq12: t12.split(" ")[0], ref: (M.reforcadaDias || []).includes(M.ciclo24[i]) }; }
  const h7 = m => !!m && (m.f === "insp" || m.f === "coi" || m.h7 === true);
  function plantao(M, eq, m, s) {
    if (!M || (m && ((m.desde && s < m.desde) || (m.ate && s > m.ate)))) return null; const x = doDia(M, s);
    if (["ALPHA", "BRAVO", "CHARLIE", "DELTA"].includes(eq)) return x.t24 === eq ? (h7(m) ? "07h às 07h" : "08h às 08h") : null;
    if (eq === "ECHO" || eq === "FOX") return x.eq12 === eq ? "07h às 19h" : null;
    if (eq === "REFORCADA") return x.ref ? "13h à 01h" : null;
    return null;
  }
  const casa = (g, m) => { const n = fold(m.n); return !!n && (n === fold(g.nomeGuerra) || n === fold(g.nome)); };
  /* membros do guarda num mês: [{eq, m}] (pode ter 2 se trocou de equipe no mês) */
  const membros = (M, g) => { const L = []; if (!M) return L; for (const [eq, ms] of Object.entries(M.equipes || {})) for (const m of ms || []) if (casa(g, m)) L.push({ eq, m }); return L; };
  const equipeAtual = g => { const M = atual(), L = membros(M, g).filter(x => window.GMI && GMI.naEquipe ? GMI.naEquipe(x.m, hoje()) : true); return (L[0] || membros(M, g)[0] || {}).eq || "SEM"; };

  /* ---------- dados comuns ---------- */
  let C = null, G = [], AFS = [], okG = false;
  const exonerado = mat => AFS.some(a => a.matricula === mat && a.tipo === "exonerado" && !a.cancelado && a.inicio <= hoje());
  const ativos = () => G.filter(g => !exonerado(g.id)).sort((a, b) => String(a.nomeGuerra || a.nome).localeCompare(String(b.nomeGuerra || b.nome), "pt-BR"));
  const nomeG = g => g ? (g.nomeGuerra ? "GM " + g.nomeGuerra : g.nome || g.id) : "";
  function baseDados(db, cb) {
    if (okG) return cb && cb();
    Promise.all([db.collection("guardas_pub").get().then(s => { G = s.docs.map(d => ({ id: d.id, ...d.data() })); }).catch(() => { }),
      new Promise(r => db.collection("afastamentos").onSnapshot(s => { AFS = s.docs.map(d => ({ id: d.id, ...d.data() })); r(); if (okG) { FER.render(); FRQ.render(); } }, () => r()))]).then(() => { okG = true; cb && cb(); });
  }

  /* ================= PLANO DE FÉRIAS ================= */
  const FER = (function () {
    let el = null, ano = String(new Date().getFullYear() + (new Date().getMonth() >= 9 ? 1 : 0)), P = null, sub = null, eqVer = "", msg = "", podeEd = false;
    const periodos = () => Object.entries((P && P.periodos) || {}).map(([id, x]) => ({ id, ...x })).sort((a, b) => a.inicio.localeCompare(b.inicio));
    const limite = eq => { const v = ((P && P.limites) || {})[eq]; return v === 0 || v ? +v : 1; };
    const doAno = s => s.slice(0, 4) === ano;
    /* quem está de férias em cada dia do ano, por equipe: plano + férias já lançadas por fora do plano */
    function ocupacao() {
      const O = {}, add = (eq, s, quem) => { (O[eq] = O[eq] || {})[s] = (O[eq][s] || []); O[eq][s].push(quem); };
      const doPlano = new Set();
      for (const p of periodos()) { if (p.afId) doPlano.add(p.afId); for (let s = p.inicio; s <= p.fim; s = soma(s, 1)) if (doAno(s)) add(p.eq || "SEM", s, p.nome); }
      for (const a of AFS) { if (a.cancelado || a.tipo !== "ferias" || doPlano.has(a.id) || !a.inicio) continue; const g = G.find(x => x.id === a.matricula); if (!g) continue;
        for (let s = a.inicio; s <= (a.fim || a.inicio); s = soma(s, 1)) if (doAno(s)) add(equipeAtual(g), s, nomeG(g) + " (lançada)"); }
      return O;
    }
    function conflitos(O) {
      const out = []; for (const [eq, dias] of Object.entries(O)) { const lim = limite(eq); let ini = null, fim = null, quem = new Set();
        const fecha = () => { if (ini) out.push({ eq, ini, fim, quem: [...quem], lim }); ini = null; quem = new Set(); };
        for (const s of Object.keys(dias).sort()) { if (dias[s].length > lim) { if (ini && soma(fim, 1) === s) fim = s; else { fecha(); ini = fim = s; } dias[s].forEach(q => quem.add(q)); } }
        fecha(); }
      return out.sort((a, b) => a.ini.localeCompare(b.ini));
    }
    function plantoesNo(g, ini, fim) { let n = 0; for (let s = ini; s <= fim; s = soma(s, 1)) { const M = mesDe(s); for (const { eq, m } of membros(M, g)) if (plantao(M, eq, m, s)) { n++; break; } } return n; }
    function render() {
      if (!el) return;
      if (!okG || !ESC_OK) { el.innerHTML = '<p class="mut">Carregando guardas e escala…</p>'; return; }
      const L = ativos(), PP = periodos(), O = ocupacao(), CF = conflitos(O);
      const porEq = {}; L.forEach(g => { const e = equipeAtual(g); (porEq[e] = porEq[e] || []).push(g); });
      const eqs = [...ORD_EQ.filter(e => porEq[e]), ...Object.keys(porEq).filter(e => !ORD_EQ.includes(e) && e !== "SEM"), ...(porEq.SEM ? ["SEM"] : [])];
      if (!eqVer || !porEq[eqVer]) eqVer = eqs[0] || "";
      const dePor = mat => PP.filter(p => p.mat === mat), totalDe = mat => dePor(mat).reduce((a, p) => a + (+p.dias || 0), 0);
      const sem = L.filter(g => !dePor(g.id).length).length, pend = PP.filter(p => !p.afId).length;
      const anoAt = new Date().getFullYear();
      el.innerHTML = `<style>#t-fer .fc{display:grid;grid-template-columns:60px repeat(31,1fr);gap:1px;font-size:10px}#t-fer .fc div{height:16px;border-radius:2px}#t-fer .fc .m{font-weight:700;display:flex;align-items:center}
        #t-fer .c0{background:#ffffff10}#t-fer .c1{background:#2563eb}#t-fer .cx{background:#dc2626}#t-fer .cn{background:transparent}#t-fer .chip{display:inline-block;padding:2px 8px;border-radius:999px;background:#ffffff14;margin:2px 4px 2px 0;font-size:12.5px}
        #t-fer .chip.ok{background:#14532d}#t-fer td,#t-fer th{vertical-align:top}</style>
        <h2 style="margin-top:0">Plano de férias</h2>
        <p class="mut" style="margin-top:0">Até ${MAXP} períodos e ${MAXD} dias por guarda no ano. O sistema avisa quando passa do limite de GMs de férias ao mesmo tempo na equipe. "Lançar nos afastamentos" registra as férias em Guardas e afastamentos (e bloqueia a escala nesses dias).${podeEd ? "" : " <b>Só o Diretor Administrativo edita.</b>"}</p>
        <div class="acts" style="align-items:center"><label>Ano <select id="frAno">${[anoAt, anoAt + 1].map(a => `<option ${String(a) === ano ? "selected" : ""}>${a}</option>`).join("")}</select></label>
          <button id="frImp">🖨 Imprimir o plano</button>${podeEd && pend ? `<button class="ok" id="frLancaTudo">Lançar ${pend} período(s) nos afastamentos</button>` : ""}</div>
        <p class="err">${esc(msg)}</p>
        <div class="card" style="margin:0 0 10px"><b>Limite de GMs de férias ao mesmo tempo, por equipe</b>
          <div class="acts" style="margin-top:6px">${eqs.map(e => `<label style="display:flex;align-items:center;gap:4px">${esc(NOME_EQ(e))} <input type="number" min="0" max="20" data-frlim="${e}" value="${limite(e)}" style="width:64px" ${podeEd ? "" : "disabled"}></label>`).join("")}
          ${podeEd ? '<button id="frLimS">Salvar limites</button>' : ""}</div></div>
        <div class="card" style="margin:0 0 10px"><b>Resumo de ${ano}</b>: ${L.length - sem} de ${L.length} guardas com férias no plano · ${PP.length} período(s), ${pend} a lançar ·
          ${CF.length ? `<b style="color:#f87171">${CF.length} conflito(s)</b>` : '<span style="color:#22c55e">sem conflitos</span>'}
          ${CF.length ? `<ul style="margin:6px 0 0">${CF.map(c => `<li>${esc(NOME_EQ(c.eq))}: ${dBr2(c.ini)}${c.fim !== c.ini ? " a " + dBr2(c.fim) : ""} – ${c.quem.length} de férias (limite ${c.lim}): ${esc(c.quem.join(", "))}</li>`).join("")}</ul>` : ""}</div>
        ${podeEd ? `<div class="card" style="margin:0 0 10px"><b>+ Período de férias</b><div class="acts" style="margin-top:6px;align-items:flex-end">
          <label style="flex:1 1 240px">Guarda<select id="frG"><option value=""></option>${eqs.map(e => `<optgroup label="${esc(NOME_EQ(e))}">${porEq[e].map(g => `<option value="${esc(g.id)}">${esc(nomeG(g))} · ${totalDe(g.id)} de ${MAXD} dias</option>`).join("")}</optgroup>`).join("")}</select></label>
          <label>Início<input type="date" id="frI" min="${ano}-01-01" max="${ano}-12-31"></label><label>Dias<input type="number" id="frD" min="1" max="30" value="15" style="width:80px"></label>
          <button class="pri" id="frAdd">Adicionar</button></div><p class="mut" id="frPrev" style="margin:4px 0 0;font-size:12.5px"></p></div>` : ""}
        <div class="card" style="margin:0 0 10px"><div class="acts" style="align-items:center"><b>Calendário da equipe</b><select id="frEq">${eqs.map(e => `<option value="${e}" ${e === eqVer ? "selected" : ""}>${esc(NOME_EQ(e))}</option>`).join("")}</select>
          <span class="mut" style="font-size:12px"><span style="display:inline-block;width:10px;height:10px;background:#2563eb;border-radius:2px"></span> de férias · <span style="display:inline-block;width:10px;height:10px;background:#dc2626;border-radius:2px"></span> acima do limite</span></div>
          <div class="fc" style="margin-top:8px"><div></div>${Array.from({ length: 31 }, (_, i) => `<div style="text-align:center;height:auto">${i + 1}</div>`).join("")}
          ${MES.map((mn, mi) => { const nd = new Date(+ano, mi + 1, 0).getDate(); return `<div class="m">${mn.slice(0, 3)}</div>` + Array.from({ length: 31 }, (_, i) => { if (i >= nd) return '<div class="cn"></div>'; const s = `${ano}-${p2(mi + 1)}-${p2(i + 1)}`, q = ((O[eqVer] || {})[s]) || [];
            return `<div class="${q.length ? (q.length > limite(eqVer) ? "cx" : "c1") : "c0"}" title="${esc(dBr(s) + (q.length ? ": " + q.join(", ") : ""))}"></div>`; }).join(""); }).join("")}</div></div>
        ${eqs.map(e => `<div class="card" style="margin:0 0 10px"><h3 style="margin:0 0 6px">${esc(NOME_EQ(e))} <span class="mut" style="font-weight:400;font-size:13px">limite ${limite(e)} ao mesmo tempo</span></h3>
          <table><thead><tr><th>Guarda</th><th>Períodos</th><th>Total</th></tr></thead><tbody>${porEq[e].map(g => { const ps = dePor(g.id), t = totalDe(g.id);
            return `<tr><td>${esc(nomeG(g))}<div class="mut" style="font-size:11.5px">${esc(g.id)}</div></td><td>${ps.length ? ps.map(p => `<span class="chip ${p.afId ? "ok" : ""}">${dBr2(p.inicio)} a ${dBr2(p.fim)} (${p.dias}d)${p.afId ? " ✓ lançado" : ""}${podeEd && !p.afId ? ` <a href="#" data-frx="${p.id}" title="Tirar do plano" style="color:#f87171;text-decoration:none">✕</a>` : ""}</span>`).join("") : '<span class="mut">sem férias no plano</span>'}</td>
              <td style="white-space:nowrap;${t > MAXD ? "color:#f87171;font-weight:700" : ""}">${t} de ${MAXD}${ps.length > MAXP ? ` <span style="color:#f87171">(${ps.length} períodos)</span>` : ""}</td></tr>`; }).join("")}</tbody></table></div>`).join("")}`;
      ligar(porEq, dePor, totalDe);
    }
    function ligar(porEq, dePor, totalDe) {
      const $ = s => el.querySelector(s);
      $("#frAno").onchange = e => { ano = e.target.value; carregaEscala(C.db, ano + "-12-31").then(ouvir); };
      $("#frEq").onchange = e => { eqVer = e.target.value; render(); };
      $("#frImp").onclick = imprimir;
      if (!podeEd) return;
      const prev = () => { const g = G.find(x => x.id === $("#frG").value), i = $("#frI").value, d = +$("#frD").value; if (!g || !i || !(d > 0)) { $("#frPrev").textContent = ""; return; }
        const f = soma(i, d - 1); $("#frPrev").textContent = `${nomeG(g)}: ${dBr(i)} a ${dBr(f)} · ${totalDe(g.id) + d} de ${MAXD} dias no ano · cerca de ${plantoesNo(g, i, f)} plantão(ões) da escala nesse período.`; };
      ["#frG", "#frI", "#frD"].forEach(s => $(s).addEventListener("input", prev));
      $("#frAdd").onclick = async () => {
        const g = G.find(x => x.id === $("#frG").value), i = $("#frI").value, d = Math.round(+$("#frD").value); msg = "";
        if (!g) { msg = "Escolha o guarda."; return render(); } if (!i || !doAno(i)) { msg = `O início precisa ser em ${ano}.`; return render(); }
        if (!(d >= 1 && d <= MAXD)) { msg = `Dias entre 1 e ${MAXD}.`; return render(); }
        const ps = dePor(g.id), f = soma(i, d - 1);
        if (ps.length >= MAXP) { msg = `${nomeG(g)} já tem ${MAXP} períodos em ${ano} (máximo).`; return render(); }
        if (totalDe(g.id) + d > MAXD) { msg = `Passaria de ${MAXD} dias no ano (${nomeG(g)} já tem ${totalDe(g.id)}).`; return render(); }
        if (ps.some(p => !(f < p.inicio || i > p.fim))) { msg = "Esse período se sobrepõe a outro do mesmo guarda."; return render(); }
        const id = "p" + Date.now().toString(36);
        try { await C.db.collection("planoFerias").doc(ano).set({ periodos: { [id]: { mat: g.id, nome: nomeG(g), eq: equipeAtual(g), inicio: i, dias: d, fim: f, por: C.ME.nome || "", em: Date.now() } }, atualizadoPor: C.ME.nome || "", atualizadoUid: C.ME.uid, atualizadoEm: Date.now() }, { merge: true }); }
        catch (e) { msg = "Não gravou: " + (e.code || e.message); render(); }
      };
      $("#frLimS").onclick = async () => { const lim = {}; el.querySelectorAll("[data-frlim]").forEach(x => lim[x.dataset.frlim] = Math.max(0, Math.min(20, Math.round(+x.value || 0))));
        try { await C.db.collection("planoFerias").doc(ano).set({ limites: lim, atualizadoPor: C.ME.nome || "", atualizadoUid: C.ME.uid, atualizadoEm: Date.now() }, { merge: true }); msg = "Limites salvos."; } catch (e) { msg = "Não gravou: " + (e.code || e.message); } render(); };
      el.querySelectorAll("[data-frx]").forEach(a => a.onclick = async e => { e.preventDefault(); if (!confirm("Tirar este período do plano?")) return;
        try { await C.db.collection("planoFerias").doc(ano).update({ ["periodos." + a.dataset.frx]: firebase.firestore.FieldValue.delete(), atualizadoPor: C.ME.nome || "", atualizadoUid: C.ME.uid, atualizadoEm: Date.now() }); } catch (er) { msg = "Não gravou: " + (er.code || er.message); render(); } });
      if ($("#frLancaTudo")) $("#frLancaTudo").onclick = async () => {
        const L = periodos().filter(p => !p.afId); if (!confirm(`Lançar ${L.length} período(s) de férias em Guardas e afastamentos? Os dias ficam bloqueados para a escala nas Guarnições.`)) return;
        let n = 0; try { for (const p of L) { const r = await C.db.collection("afastamentos").add({ matricula: p.mat, tipo: "ferias", inicio: p.inicio, fim: p.fim, obs: `Plano de férias ${ano} (${p.dias} dias)`, plano: ano, criadoPor: C.ME.nome || "", criadoUid: C.ME.uid, criadoEm: Date.now() });
            await C.db.collection("planoFerias").doc(ano).update({ ["periodos." + p.id + ".afId"]: r.id, atualizadoPor: C.ME.nome || "", atualizadoUid: C.ME.uid, atualizadoEm: Date.now() }); n++; } msg = `${n} período(s) lançado(s).`; }
        catch (e) { msg = `Lançados ${n}; parou com erro: ${e.code || e.message}`; } render(); };
    }
    function imprimir() {
      const w = window.open("", "_blank"); if (!w) { alert("Libere as janelas (pop-ups) deste site para imprimir."); return; }
      const PP = periodos(), porEq = {}; ativos().forEach(g => { const e = equipeAtual(g); (porEq[e] = porEq[e] || []).push(g); });
      const eqs = [...ORD_EQ.filter(e => porEq[e]), ...Object.keys(porEq).filter(e => !ORD_EQ.includes(e) && e !== "SEM"), ...(porEq.SEM ? ["SEM"] : [])];
      w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Plano de férias ${ano}</title><style>body{font:10pt Arial,Helvetica,sans-serif;margin:0}h1{font-size:14pt;margin:4px 0 8px}h2{font-size:11pt;color:#0b2a5b;margin:12px 0 4px}
        table{width:100%;border-collapse:collapse}td,th{border:1px solid #bbb;padding:3px 6px;text-align:left}th{background:#eef1f7}@page{size:A4;margin:12mm}.ass{margin-top:36px;width:45%;border-top:1px solid #333;text-align:center;padding-top:4px;font-size:9pt}</style></head><body>
        ${GMI.timbre("Diretoria Administrativa")}<h1>Plano de férias ${ano}</h1>
        ${eqs.map(e => `<h2>${esc(NOME_EQ(e))}</h2><table><tr><th style="width:32%">Guarda</th><th>Períodos</th><th style="width:12%">Total</th></tr>${porEq[e].map(g => { const ps = PP.filter(p => p.mat === g.id);
          return `<tr><td>${esc(nomeG(g))} · ${esc(g.id)}</td><td>${ps.map(p => `${dBr(p.inicio)} a ${dBr(p.fim)} (${p.dias} dias)${p.afId ? " – lançado" : ""}`).join("; ") || "—"}</td><td>${ps.reduce((a, p) => a + (+p.dias || 0), 0)} dias</td></tr>`; }).join("")}</table>`).join("")}
        <div class="ass">Diretor Administrativo</div>${GMI.rodapeDoc(C.ME.nome || "")}</body></html>`);
      w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (_) { } }, 400);
    }
    function ouvir() { if (sub) sub(); P = null; render(); sub = C.db.collection("planoFerias").doc(ano).onSnapshot(s => { P = s.exists ? s.data() : {}; render(); }, e => { msg = "Sem acesso ao plano: " + (e.code || e.message); P = {}; render(); }); }
    function iniciar(o) { el = o.el; podeEd = !!o.podeEd; if (!el) return; render(); baseDados(C.db, () => carregaEscala(C.db, `${+ano + 0}-12-31`).then(() => { ouvir(); })); }
    return { iniciar, render };
  })();

  /* ================= FOLHA DE FREQUÊNCIA ================= */
  const FRQ = (function () {
    let el = null, mes = hoje().slice(0, 7), eqF = "", busca = "", DAT = null, carregando = false;
    async function carregar() {
      carregando = true; DAT = null; render(); const ini = mes + "-01", fim = iso(new Date(+mes.slice(0, 4), +mes.slice(5, 7), 0)), db = C.db;
      const [fa, tr, he] = await Promise.all([
        db.collection("faltas").where("data", ">=", ini).where("data", "<=", fim).get().then(s => s.docs.map(d => ({ id: d.id, ...d.data() }))).catch(() => []),
        db.collection("trocasPlantao").where("status", "==", "aprovada").get().then(s => s.docs.map(d => d.data())).catch(() => []),
        db.collection("horasextras").where("data", ">=", ini).where("data", "<=", fim).get().then(s => s.docs.map(d => ({ id: d.id, ...d.data() }))).catch(() => [])]);
      DAT = { ini, fim, fa: fa.filter(f => f.status !== "cancelada"), tr, he }; carregando = false; render();
    }
    const horas = v => { const [a, b] = [v.inicio, v.fim].map(x => { const [h, m] = String(x || "0:0").split(":").map(Number); return h * 60 + (m || 0); }); let d = b - a; if (d <= 0) d += 1440; return d / 60; };
    function folha(g) {
      const L = [], { ini, fim, fa, tr, he } = DAT; let prev = 0, faltas = 0, afd = 0, trC = 0, trF = 0, heN = 0, heH = 0;
      for (let s = ini; s <= fim; s = soma(s, 1)) {
        const M = mesDe(s); let pl = null, eq = ""; for (const x of membros(M, g)) { const p = plantao(M, x.eq, x.m, s); if (p) { pl = p; eq = x.eq; break; } }
        const af = AFS.find(a => a.matricula === g.id && !a.cancelado && a.inicio <= s && (!a.fim || a.fim >= s));
        const ft = fa.find(f => f.matricula === g.id && f.data === s);
        const cedeu = tr.find(t => (t.solicitanteMat === g.id && t.dataSol === s) || (t.colegaMat === g.id && t.dataCol === s));
        const cobriu = tr.find(t => (t.colegaMat === g.id && t.dataSol === s) || (t.solicitanteMat === g.id && t.dataCol === s));
        const hx = []; for (const v of he) if (v.data === s && !v.cancelada) for (const r of Object.values(v.res || {})) if (r && r.status === "confirmada" && String(r.mat || "") === g.id) hx.push(v);
        let sit = "";
        if (pl) { prev++; if (af) { sit = AFAST[af.tipo] || "Afastado"; afd++; } else if (cedeu) { sit = "Troca: plantão coberto por " + (cedeu.solicitanteMat === g.id ? cedeu.colega : cedeu.solicitante); trC++; } else if (ft) { sit = FALTA[ft.status] || "Falta"; faltas++; } else sit = "Sem ocorrência registrada"; }
        else if (cobriu) { sit = "Troca: cobriu o plantão de " + (cobriu.colegaMat === g.id ? cobriu.solicitante : cobriu.colega); trF++; }
        else if (af && af.tipo !== "exonerado") sit = AFAST[af.tipo] || "Afastado";
        else if (ft) { sit = FALTA[ft.status] || "Falta"; faltas++; }
        hx.forEach(v => { heN++; heH += horas(v); });
        if (pl || sit || hx.length) L.push({ s, pl: pl ? (NOME_EQ(eq) + " · " + pl) : "", sit, hx });
      }
      return { L, prev, faltas, afd, trC, trF, heN, heH };
    }
    function render() {
      if (!el) return;
      if (!okG || !ESC_OK) { el.innerHTML = '<p class="mut">Carregando guardas e escala…</p>'; return; }
      const L = ativos(), eqs = [...new Set(L.map(equipeAtual))].sort((a, b) => (ORD_EQ.indexOf(a) + 1 || 99) - (ORD_EQ.indexOf(b) + 1 || 99));
      const V = L.filter(g => (!eqF || equipeAtual(g) === eqF) && (!busca || fold(g.nome + " " + g.nomeGuerra + " " + g.id).includes(fold(busca))));
      const meses = []; { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + 1); for (let i = 0; i < 13; i++) { meses.push(iso(d).slice(0, 7)); d.setMonth(d.getMonth() - 1); } }
      el.innerHTML = `<h2 style="margin-top:0">Folha de frequência</h2>
        <p class="mut" style="margin-top:0">Por guarda e mês: os plantões da escala com faltas, atestados, afastamentos, trocas aprovadas e horas extras confirmadas, como estão registrados no sistema. Confira antes de assinar.</p>
        <div class="acts" style="align-items:flex-end"><label>Mês<select id="fqM">${meses.map(m => `<option value="${m}" ${m === mes ? "selected" : ""}>${MES[+m.slice(5) - 1]} de ${m.slice(0, 4)}</option>`).join("")}</select></label>
          <label>Equipe<select id="fqE"><option value="">Todas</option>${eqs.map(e => `<option value="${e}" ${e === eqF ? "selected" : ""}>${esc(NOME_EQ(e))}</option>`).join("")}</select></label>
          <label style="flex:1 1 200px">Buscar<input id="fqB" value="${esc(busca)}" placeholder="nome ou matrícula"></label>
          <button class="pri" id="fqTodos" ${DAT ? "" : "disabled"}>🖨 Imprimir as ${V.length} folhas</button></div>
        ${!DAT ? `<p class="mut">${carregando ? "Carregando faltas, trocas e horas extras…" : ""}</p>` : `<table><thead><tr><th>Guarda</th><th>Equipe</th><th>Plantões na escala</th><th>Faltas</th><th>Afastado (plantões)</th><th>Trocas (cedeu / cobriu)</th><th>Horas extras</th><th></th></tr></thead><tbody>
          ${V.map(g => { const F = folha(g); return `<tr><td>${esc(nomeG(g))}<div class="mut" style="font-size:11.5px">${esc(g.id)}</div></td><td>${esc(NOME_EQ(equipeAtual(g)))}</td><td>${F.prev}</td><td ${F.faltas ? 'style="color:#f87171;font-weight:700"' : ""}>${F.faltas}</td><td>${F.afd}</td><td>${F.trC} / ${F.trF}</td><td>${F.heN ? F.heN + " (" + String(+F.heH.toFixed(1)).replace(".", ",") + " h)" : "0"}</td>
            <td><button class="sm" data-fqg="${esc(g.id)}">🖨 Folha</button></td></tr>`; }).join("")}</tbody></table>`}`;
      const $ = s => el.querySelector(s);
      $("#fqM").onchange = e => { mes = e.target.value; carregar(); };
      $("#fqE").onchange = e => { eqF = e.target.value; render(); };
      $("#fqB").oninput = e => { busca = e.target.value; clearTimeout(render.t); render.t = setTimeout(() => { render(); const b = el.querySelector("#fqB"); if (b) { b.focus(); b.setSelectionRange(b.value.length, b.value.length); } }, 300); };
      $("#fqTodos").onclick = () => imprimir(V);
      el.querySelectorAll("[data-fqg]").forEach(b => b.onclick = () => imprimir([G.find(x => x.id === b.dataset.fqg)]));
    }
    function imprimir(lista) {
      const w = window.open("", "_blank"); if (!w) { alert("Libere as janelas (pop-ups) deste site para imprimir."); return; }
      const titulo = `${MES[+mes.slice(5) - 1]} de ${mes.slice(0, 4)}`;
      const pag = g => { const F = folha(g); return `<section>${GMI.timbre("Diretoria Administrativa")}<h1>Folha de frequência – ${esc(titulo)}</h1>
        <p><b>${esc(g.nome || "")}</b>${g.nomeGuerra ? " (GM " + esc(g.nomeGuerra) + ")" : ""} · Matrícula ${esc(g.id)} · Equipe ${esc(NOME_EQ(equipeAtual(g)))}</p>
        <table><tr><th style="width:16%">Dia</th><th style="width:26%">Escala</th><th>Situação</th><th style="width:26%">Hora extra</th></tr>
        ${F.L.map(x => `<tr><td>${dBr2(x.s)} ${WD[D(x.s).getDay()]}</td><td>${esc(x.pl || "—")}</td><td>${esc(x.sit || "—")}</td><td>${x.hx.map(v => `${esc(String(v.inicio).replace(":", "h"))} às ${esc(String(v.fim).replace(":", "h"))} (${String(+horas(v).toFixed(1)).replace(".", ",")} h)`).join("; ") || ""}</td></tr>`).join("") || '<tr><td colspan="4">Nenhum plantão nem registro no mês.</td></tr>'}</table>
        <p class="res">Plantões na escala: <b>${F.prev}</b> · faltas: <b>${F.faltas}</b> · plantões afastado: <b>${F.afd}</b> · trocas: cedeu <b>${F.trC}</b>, cobriu <b>${F.trF}</b> · horas extras: <b>${F.heN}</b> (${String(+F.heH.toFixed(1)).replace(".", ",")} h)</p>
        <p class="nota">Gerada a partir dos registros do sistema (escala publicada, faltas, afastamentos, trocas aprovadas e horas extras confirmadas). "Sem ocorrência registrada" significa que não há falta, afastamento ou troca lançados para o dia.</p>
        <div class="ass"><div>Guarda Municipal</div><div>Diretor Administrativo</div></div>${GMI.rodapeDoc(C.ME.nome || "")}</section>`; };
      w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Frequência ${esc(titulo)}</title><style>body{font:9.5pt Arial,Helvetica,sans-serif;margin:0}h1{font-size:13pt;margin:2px 0 6px}
        table{width:100%;border-collapse:collapse}td,th{border:1px solid #bbb;padding:2px 5px;text-align:left}th{background:#eef1f7}.res{margin:8px 0 2px}.nota{font-size:8pt;color:#555}
        .ass{display:flex;gap:40px;margin-top:34px}.ass div{flex:1;border-top:1px solid #333;text-align:center;padding-top:4px;font-size:9pt}section{page-break-after:always}section:last-child{page-break-after:auto}@page{size:A4;margin:11mm}</style></head><body>
        ${lista.filter(Boolean).map(pag).join("")}</body></html>`);
      w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (_) { } }, 500);
    }
    function iniciar(o) { el = o.el; if (!el) return; render(); baseDados(C.db, () => carregaEscala(C.db, iso(new Date(new Date().getFullYear() + 1, 11, 31))).then(() => carregar())); }
    return { iniciar, render };
  })();

  window.GMI_RH = {
    ferias(o) { C = C || o; FER.iniciar(o); },
    frequencia(o) { C = C || o; FRQ.iniciar(o); }
  };
})();
