/* =====================================================================
   Composição da escala – modelo de dezembro (vale enquanto a escala híbrida não for confirmada: GMI.ESCALA_HIBRIDA = false)
   ---------------------------------------------------------------------
   Equipes: ALPHA, BRAVO, CHARLIE e DELTA (24x72, 08h às 08h; inspetores e COI 07h às 07h), ECHO e FOX (12h, 07h às 19h, 2 dias sim
   e 2 não) e REFORÇADA. A fonte é a mesma de "Minha escala": config/escalaDez (json = dezembro; meses.AAAA-MM = meses seguintes).
   Mês sem publicação aparece como continuação do último publicado (GMI.projetarEscalas).
   O Diretor Administrativo e o Adm (regras: dirAdm) editam e publicam o mês. A aba Guarnições usa o plantão do dia para "Montar pelo
   plantão". Nenhum nome fica neste repositório.
   ===================================================================== */
window.GMI_CPDEZ = (function () {
  const esc = s => GMI.esc(s);
  const EQ24 = ["ALPHA", "BRAVO", "CHARLIE", "DELTA"], EQ12 = ["ECHO", "FOX"], ORDEM = [...EQ24, ...EQ12, "REFORCADA"];
  const FUN = { "": "—", insp: "Inspetor", coi: "COI", nic: "NIC", esp: "Especializada", adm: "Assessoria" };
  const MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const nomeEq = e => e === "REFORCADA" ? "REFORÇADA" : e;
  const p2 = n => String(n).padStart(2, "0"), dia = iso => new Date(iso + "T12:00:00");
  const isoD = d => d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
  let K = null, META = null, MESES = [], sel = "", ED = null, sujo = false, msg = "";

  /* ---------- regras puras ---------- */
  function meses(meta) {
    const L = []; if (!meta) return L;
    try { if (meta.json) L.push(JSON.parse(meta.json)); } catch (e) { }
    for (const v of Object.values(meta.meses || {})) try { L.push(JSON.parse(v)); } catch (e) { }
    L.sort((a, b) => String(a.inicio).localeCompare(b.inicio));
    return GMI.projetarEscalas ? GMI.projetarEscalas(L, isoD(new Date(Date.now() + 70 * 864e5))) : L;
  }
  const doMes = (L, iso) => (L || []).find(x => x.inicio <= iso && iso <= x.fim) || null;
  /* quem está de plantão num dia: equipe 24h, equipe 12h (com o turno "ECHO 1"…), reforçada */
  function doDia(D, iso) {
    const i = ((Math.round((dia(iso) - dia(D.inicio)) / 864e5) % 4) + 4) % 4, t24 = D.ciclo24[i], t12 = D.ciclo12[i];
    return { t24, t12, eq12: String(t12).split(" ")[0], ref: (D.reforcadaDias || []).includes(t24) };
  }
  /* guarnições do dia: inspetores da equipe 24h viram a Supervisão; os demais (sem COI, NIC e Assessoria) em duplas na ordem da lista
     (sobra um: vira trio); idem para a 12h e a reforçada. Afastados (lista de guardas ou afastados do mês) saem. */
  function guarnicoesDoDia(D, data, ctx) {
    const x = doDia(D, data), lista = [], fora = [], afMes = new Set((D.afastados || []).map(a => GMI.chaveNome ? GMI.chaveNome(a.n) : String(a.n).toLowerCase()));
    const chaveN = n => GMI.chaveNome ? GMI.chaveNome(n) : String(n).toLowerCase();
    const pega = (L, onde) => L.filter(m => !(m.desde && data < m.desde) && !(m.ate && data > m.ate)).filter(m => { if (m.afast || afMes.has(chaveN(m.n))) { fora.push(`${m.n} (${onde}): ${m.afast || "afastado no mês"}`); return false; }
      const a = ctx && ctx.afastado ? ctx.afastado(m.n, data) : null; if (a) { fora.push(`${m.n} (${onde}): ${a}`); return false; } return true; });
    const add = (id, tipo, equipe, funcao, ms) => { if (!ms.length) return; const n = ms.map(m => "GM " + m.n);
      lista.push({ id, doc: { tipo, vtr: "", placa: "", setor: "", motorista: n[0] || "", comandante: n[1] || "", patrulheiros: n.slice(2), data, origem: "escala", equipe, funcaoEscala: funcao } }); };
    const chave = (t, i) => `esc_${data}_${t}_${i}`;
    const duplas = (ms, eq, rot, tipo) => { const L = []; for (let i = 0; i < ms.length; i += 2) L.push(ms.slice(i, i + 2)); if (L.length > 1 && L[L.length - 1].length === 1) L[L.length - 2].push(L.pop()[0]);
      L.forEach((g, gi) => add(chave(eq, gi), tipo, eq, rot + " " + (gi + 1), g)); };
    const E = D.equipes || {}, eq24 = E[x.t24] || [];
    add(chave(x.t24, "insp"), "Supervisão", x.t24, "Inspetor " + x.t24, pega(eq24.filter(m => m.f === "insp"), x.t24 + " inspetor"));
    duplas(pega(eq24.filter(m => !m.f || m.f === "esp"), x.t24), x.t24, "GU", "Rádio Patrulha");
    duplas(pega((E[x.eq12] || []).filter(m => !m.f || m.f === "esp"), x.t12), x.eq12, "GU", "Rádio Patrulha");
    if (x.ref) duplas(pega((E.REFORCADA || []).filter(m => !m.f || m.f === "esp"), "Reforçada"), "REFORCADA", "Reforçada", "Reforçada");
    return { lista, fora, equipes: [x.t24 + " (08h)", x.t12 + " (07h)"].concat(x.ref ? ["REFORÇADA (13h)"] : []) };
  }
  function validar(D) {
    const erros = [], vistos = {};
    for (const e of ORDEM) for (const m of (D.equipes[e] || [])) { const k = String(m.n || "").trim().toLowerCase(); if (!k) { erros.push(nomeEq(e) + ": nome vazio."); continue; } if (vistos[k] && !((vistos[k].m.ate || vistos[k].m.desde) && (m.ate || m.desde))) erros.push(`${m.n} está em ${nomeEq(vistos[k].e)} e em ${nomeEq(e)}.`); else vistos[k] = { e, m }; }
    for (const e of EQ24) if (!(D.equipes[e] || []).some(m => m.f === "insp")) erros.push(nomeEq(e) + ": falta inspetor.");
    return erros;
  }

  /* ---------- Central ---------- */
  const podeEd = () => K && GMI.dirAdm && GMI.dirAdm(K.ME);
  function iniciar(k) {
    K = k;
    K.db.collection("config").doc("escalaDez").onSnapshot(d => { META = d.exists ? d.data() : null; MESES = meses(META); if (!sujo) carregaSel(); const t = document.querySelector("#t-cp"); if (t && !t.hidden && ativo()) render(); }, () => {});
  }
  const ativo = () => window.GMI && GMI.ESCALA_HIBRIDA === false;
  function carregaSel() {
    const hoje = isoD(new Date());
    if (!sel || !MESES.some(x => x.inicio.slice(0, 7) === sel)) { const prox = MESES.find(x => x.projetada && x.inicio > hoje) || doMes(MESES, hoje) || MESES[MESES.length - 1]; sel = prox ? prox.inicio.slice(0, 7) : ""; }
    const D = MESES.find(x => x.inicio.slice(0, 7) === sel); ED = D ? JSON.parse(JSON.stringify(D)) : null;
    if (ED) for (const e of ORDEM) ED.equipes[e] = ED.equipes[e] || [];
  }
  function opcoesNomes() {
    const P = window.GMI_GD && GMI_GD.pubs ? Object.values(GMI_GD.pubs() || {}) : [];
    const usados = new Set(ORDEM.flatMap(e => (ED.equipes[e] || []).map(m => String(m.n).toLowerCase())));
    return P.map(p => (p.nomeGuerra || p.nome || "").toUpperCase()).filter(n => n && !usados.has(n.toLowerCase())).sort((a, b) => a.localeCompare(b, "pt"));
  }
  function render() {
    const t = document.querySelector("#t-cp"); if (!t || !K) return;
    if (!ED) { t.innerHTML = `<div class="card"><h3 style="margin-top:0">Composição da escala</h3><p class="mut">Ainda não há escala do modelo de dezembro publicada (config/escalaDez). Publique em Minha escala › área do Diretor Administrativo.</p></div>`; return; }
    const ed = podeEd(), erros = validar(ED), nmes = MES[+sel.slice(5, 7) - 1] + " de " + sel.slice(0, 4), proj = !!ED.projetada;
    const livres = ed ? opcoesNomes() : [];
    const card = e => { const L = ED.equipes[e] || [], h = EQ24.includes(e) ? "24x72 • 08h às 08h (inspetores, COI e os marcados 07h)" : e === "REFORCADA" ? "13h à 01h • dias de " + (ED.reforcadaDias || []).join(" e ") : "12h • 07h às 19h • 2 dias sim, 2 não";
      return `<div class="card" style="margin:6px 0"><b>${esc(nomeEq(e))} <span class="badge">${esc(h)}</span></b> <span class="mut">${L.length} GM</span>
        ${L.map((m, i) => `<div style="display:flex;gap:6px;align-items:center;margin-top:5px;flex-wrap:wrap"><span style="flex:1;min-width:140px">${esc(m.n)}${m.ate ? ` <span class="badge" title="Troca de equipe no mês">até ${esc(m.ate.slice(8, 10) + "/" + m.ate.slice(5, 7))}</span>` : ""}${m.desde ? ` <span class="badge" title="Troca de equipe no mês">a partir de ${esc(m.desde.slice(8, 10) + "/" + m.desde.slice(5, 7))}</span>` : ""}</span>
          <select data-dzf="${e}|${i}" style="width:auto" ${ed ? "" : "disabled"}>${Object.entries(FUN).map(([k, v]) => `<option value="${k}"${(m.f || "") === k ? " selected" : ""}>${v}</option>`).join("")}</select>
          ${EQ24.includes(e) && m.f !== "insp" && m.f !== "coi" ? `<label style="display:inline-flex;gap:4px;align-items:center;margin:0;font-size:12.5px;white-space:nowrap" title="Entra às 07h (e sai às 07h do dia seguinte)"><input type="checkbox" data-dzh7="${e}|${i}" ${m.h7 ? "checked" : ""} ${ed ? "" : "disabled"} style="width:auto;min-height:0;margin:0"> 07h</label>` : ""}
          ${ed ? `<select data-dzmov="${e}|${i}" style="width:auto"><option value="">Mover para…</option>${ORDEM.filter(x => x !== e).map(x => `<option value="${x}">${esc(nomeEq(x))}</option>`).join("")}</select><button class="sm no" data-dzdel="${e}|${i}">Tirar</button>` : ""}</div>`).join("") || '<p class="mut">Ninguém.</p>'}
        ${ed ? `<div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap"><select data-dzadd="${e}" style="flex:1;min-width:160px"><option value="">+ Pôr guarda da lista…</option>${livres.map(n => `<option>${esc(n)}</option>`).join("")}</select><button class="sm" data-dzaddl="${e}">+ Nome fora da lista</button></div>` : ""}</div>`; };
    t.innerHTML = `<div class="card"><h3 style="margin-top:0">Composição da escala – modelo de dezembro</h3>
      <p class="mut">A escala híbrida não foi confirmada: vale o modelo de dezembro. ALPHA, BRAVO, CHARLIE e DELTA 24h a partir das 08h; ECHO e FOX 12h, 2 dias sim e 2 não; Reforçada. É o que a tropa vê em "Minha escala" e o que a aba Guarnições usa em "Montar pelo plantão".</p>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><label for="dzMes" style="margin:0">Mês</label><select id="dzMes" style="width:auto">${MESES.map(x => `<option value="${x.inicio.slice(0, 7)}"${x.inicio.slice(0, 7) === sel ? " selected" : ""}>${esc(MES[+x.inicio.slice(5, 7) - 1] + " de " + x.inicio.slice(0, 4))}${x.projetada ? " (continuação, não publicado)" : ""}</option>`).join("")}</select></div>
      ${proj ? `<p style="color:#fcd34d">${esc(nmes)} ainda não foi publicado: mostra a continuação do último mês (mesmas equipes). ${ed ? "Ajuste e publique para valer como a escala do mês." : ""}</p>` : ""}
      ${erros.length ? `<ul style="color:var(--no)">${erros.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p style="color:var(--ok)">✓ Composição sem conflitos.</p>`}
      ${ed ? `<div class="acts"><button class="pri" id="dzPub" ${erros.length ? "disabled" : ""}>Publicar ${esc(nmes)} em "Minha escala"</button>${sujo ? `<button id="dzDesf">Desfazer alterações</button>` : ""}</div>` : `<p class="mut">Só o Diretor Administrativo e o Adm alteram.</p>`}
      <p class="mut" id="dzMsg">${esc(msg)}</p></div>
      <h3>24x72</h3>${EQ24.map(card).join("")}<h3>12h</h3>${EQ12.map(card).join("")}<h3>Reforçada</h3>${card("REFORCADA")}`;
    t.onchange = mudanca; t.onclick = clique;
  }
  function muda(f) { f(); sujo = true; msg = ""; render(); }
  function mudanca(e) {
    const el = e.target;
    if (el.id === "dzMes") { if (sujo && !confirm("Descartar as alterações não publicadas?")) { el.value = sel; return; } sel = el.value; sujo = false; carregaSel(); render(); return; }
    if (el.dataset.dzf) { const [q, i] = el.dataset.dzf.split("|"); return muda(() => { const m = ED.equipes[q][+i]; if (el.value) m.f = el.value; else delete m.f; }); }
    if (el.dataset.dzh7) { const [q, i] = el.dataset.dzh7.split("|"); return muda(() => { const m = ED.equipes[q][+i]; if (el.checked) m.h7 = true; else delete m.h7; }); }
    if (el.dataset.dzmov && el.value) { const [q, i] = el.dataset.dzmov.split("|"), para = el.value; return muda(() => { const [m] = ED.equipes[q].splice(+i, 1); ED.equipes[para].push(m); }); }
    if (el.dataset.dzadd && el.value) { const q = el.dataset.dzadd, n = el.value; return muda(() => ED.equipes[q].push({ n })); }
  }
  async function clique(e) {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.dzdel) { const [q, i] = b.dataset.dzdel.split("|"); if (!confirm(`Tirar ${ED.equipes[q][+i].n} de ${nomeEq(q)}?`)) return; return muda(() => ED.equipes[q].splice(+i, 1)); }
    if (b.dataset.dzaddl) { const n = (prompt("Nome de guerra (como na escala):") || "").trim().toUpperCase(); if (n) muda(() => ED.equipes[b.dataset.dzaddl].push({ n })); return; }
    if (b.id === "dzDesf") { sujo = false; carregaSel(); render(); return; }
    if (b.id === "dzPub") return publicar();
  }
  async function publicar() {
    const nm = MES[+sel.slice(5, 7) - 1] + " de " + sel.slice(0, 4), erros = validar(ED); if (erros.length) return;
    if (!confirm(`Publicar a escala de ${nm} em "Minha escala"? Os GMs passam a ver esta composição no mês.`)) return;
    const x = JSON.parse(JSON.stringify(ED)); delete x.projetada; delete x.base;
    for (const e of Object.keys(x.equipes)) if (!x.equipes[e].length) delete x.equipes[e];
    x.descricao = x.descricao && !/dezembro/i.test(x.descricao) ? x.descricao : "Escala de serviço – " + nm;
    try {
      const upd = { atualizadoEm: Date.now(), atualizadoPor: K.ME.nome || "" };
      if (META && META.json && (() => { try { return JSON.parse(META.json).inicio.slice(0, 7) === sel; } catch (e) { return false; } })()) upd.json = JSON.stringify(x); else upd["meses." + sel] = JSON.stringify(x);
      await K.db.collection("config").doc("escalaDez").update(upd);
      sujo = false; msg = `Escala de ${nm} publicada.`; render();
    } catch (er) { msg = "Não foi possível publicar (" + (er.code || er.message) + ")."; render(); }
  }
  /* aba Guarnições */
  function guarnicoes(data, ctx) { const D = doMes(MESES, data); return D ? guarnicoesDoDia(D, data, ctx) : { lista: [], fora: [], equipes: [] }; }
  return { iniciar, render, ativo, guarnicoes, guarnicoesDoDia, doDia, validar, meses };
})();
