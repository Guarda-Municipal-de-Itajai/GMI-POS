/* Grupo "Comando" da Central e alerta de emergência.
   - Resumo semanal, Caixa de sugestões, Trocas de plantão, Cursos obrigatórios e Mensagem da semana:
     Adm, Coordenação e Diretoria (GMI.pode(ME,"comandoArea")); a Central não vê.
   - Trocas de plantão: quem aprova é o Diretor Administrativo (users.funcao = "diretor_adm") ou o Adm (GMI.dirAdm).
   - Cursos obrigatórios: cadastrados pelo Diretor Administrativo (ou Adm); o GM vê os dele no app.
   - Sugestões: gravadas SEM nome, matrícula ou horário (só a semana). Ninguém sabe quem escreveu.
   - Emergência do GM: alerta com som, localização e áudio para a Central e a Supervisão (níveis 1 a 4).
   O apoio psicológico NÃO passa por aqui nem pelo Firestore: vai do celular do GM direto para o e-mail da psicóloga.
   Coleções: emergencias, sugestoes, trocasPlantao, cursosGM, config/mensagemSemana. */
window.GMI_CMD = (function () {
  const $ = s => document.querySelector(s), esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dl = d => { const x = new Date(d); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0") };
  const hoje = () => dl(Date.now()), dBR = s => s ? String(s).split("-").reverse().join("/") : "—", hm = t => t ? new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
  const addD = (s, n) => { const d = new Date(s + "T12:00:00"); d.setDate(d.getDate() + n); return dl(d) };
  const diasAte = s => Math.round((new Date(s + "T12:00:00") - new Date(hoje() + "T12:00:00")) / 864e5);
  let db, ME, ini = false, iniEm = false, TRC = [], CUR = [], SUG = [], NOMES = [];
  const ST_TRC = { pedida: "Aguardando o colega", aceita: "Aguardando o Diretor Administrativo", aprovada: "Aprovada", recusada: "Recusada pelo colega", negada: "Não aprovada", cancelada: "Cancelada" };
  const CAT_SUG = ["Escala e plantão", "Viaturas e equipamentos", "Uniformes e material", "Procedimentos e normas", "Aplicativo GMI", "Ambiente de trabalho", "Outro"];
  const ULT = {};   // última mensagem de cada área (as listas se redesenham a cada mudança no banco)
  const msg = (el, t, ok) => { ULT[el] = ok ? `<span class="okmsg">${esc(t)}</span>` : esc(t); const e = $(el); if (e) e.innerHTML = ULT[el] };
  const ult = el => ULT[el] || "";
  const pc = () => GMI.pode(ME, "comandoArea"), da = () => GMI.dirAdm(ME);

  function iniciar(o) {
    db = o.db; ME = o.ME;
    if (GMI.nivel(ME.role) <= 4) emergencias();
    const vis = pc();
    ["tabRes", "tabSug", "tabTrc", "tabCur", "tabMsg"].forEach(id => { const b = $("#" + id); if (b) b.hidden = !vis });
    if (!vis || ini) return; ini = true;
    db.collection("config").doc("nomesGM").get().then(d => { NOMES = d.exists ? (d.data().lista || []) : []; curRender() }).catch(() => { });
    resumoUI(); msgUI();
    db.collection("trocasPlantao").orderBy("criadoEm", "desc").limit(200).onSnapshot(q => { TRC = q.docs.map(d => ({ id: d.id, ...d.data() })); trcRender() }, e => msg("#trcErr", "Sem acesso: " + (e.code || e.message)));
    db.collection("cursosGM").onSnapshot(q => { CUR = q.docs.map(d => ({ id: d.id, ...d.data() })); curRender() }, e => msg("#curErr", "Sem acesso: " + (e.code || e.message)));
    db.collection("sugestoes").orderBy("semana", "desc").limit(300).onSnapshot(q => { SUG = q.docs.map(d => ({ id: d.id, ...d.data() })); sugRender() }, e => msg("#sugErr", "Sem acesso: " + (e.code || e.message)));
  }

  /* ---------------- Resumo semanal ----------------
     Mesmo visual das Estatísticas (estatisticas.js): cabeçalho com o brasão, indicadores comparados com a semana anterior,
     resumo escrito, cartões por assunto, tema claro e relatório em PDF com capa. */
  let RS = null;
  const ANT = () => RS && RS.mes ? "o mês anterior" : "a semana anterior", NA = () => RS && RS.mes ? "no mês" : "na semana", TIT = () => RS && RS.mes ? "Relatório mensal" : "Resumo semanal";
  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  function mesPassado() { const d = new Date(hoje() + "T12:00:00"); d.setDate(1); d.setMonth(d.getMonth() - 1); const de = d.toISOString().slice(0, 10), f = new Date(d.getFullYear(), d.getMonth() + 1, 0, 12); return [de, f.toISOString().slice(0, 10)]; }
  function nomeMes(de, ate) { const a = new Date(de + "T12:00:00"), b = new Date(ate + "T12:00:00"), f = new Date(a.getFullYear(), a.getMonth() + 1, 0, 12);
    return a.getDate() === 1 && b.toISOString().slice(0, 10) === f.toISOString().slice(0, 10) ? MESES[a.getMonth()] + " de " + a.getFullYear() : ""; }
  function resumoUI() {
    const de = addD(hoje(), -7), ate = addD(hoje(), -1);
    $("#t-res").innerHTML = `<h2>Resumo semanal e relatório mensal</h2><p class="mut" style="margin-top:0">Para o Comando: o que aconteceu no período, em números, comparado com o período anterior. No dia 1º chega o aviso do relatório do mês passado.</p>
    <div class="g2"><div><label for="rsDe">De</label><input id="rsDe" type="date" value="${de}"></div><div><label for="rsAte">Até</label><input id="rsAte" type="date" value="${ate}"></div></div>
    <div class="acts"><button class="pri" id="rsGerar">Gerar resumo</button><button id="rsMes">Relatório do mês passado</button></div><div class="err" id="rsErr"></div><div id="rsOut"></div>`;
    $("#rsGerar").onclick = gerarResumo;
    $("#rsMes").onclick = () => { const [a, b] = mesPassado(); $("#rsDe").value = a; $("#rsAte").value = b; gerarResumo(); };
    if (/[?&]relatorio=mes/.test(location.search)) setTimeout(() => { const b = $("#tabRes"); if (b && !b.hidden) b.click(); $("#rsMes").click(); }, 400);   // link do aviso do dia 1º
  }
  async function dadosResumo(de, ate) {
    const dias = []; for (let d = de; d <= ate; d = addD(d, 1)) dias.push(d);
    const get = async (col, campo) => { try { const q = await db.collection(col).where(campo, ">=", de).where(campo, "<=", ate).get(); return q.docs.map(x => x.data()) } catch (e) { return null } };
    const [tur, ev, dbo, avr, oco, emg] = await Promise.all([get("turnos", "data"), get("eventos", "data"), get("diarioBordo", "data"), get("avarias", "data"), get("ocorrencias", "data"), get("emergencias", "data")]);
    const T = (tur || []).filter(t => !t.teste), tst = new Set((tur || []).filter(t => t.teste).map(t => t.turnoId || "")), E = (ev || []).filter(e => !e.teste && !tst.has(e.turnoId));
    return { de, ate, dias, T, E, dbo, avr, oco, emg, n: f => E.filter(f).length,
      km: T.reduce((a, t) => a + (+t.km || 0), 0), po: E.filter(e => e.tipo === "po_fim").length, nao: E.filter(e => e.tipo === "po_nao").length,
      ron: E.filter(e => e.tipo === "ronda").length, abord: E.filter(e => e.tipo === "po_fim").reduce((a, e) => a + (+e.abord || 0), 0), par: E.filter(e => e.tipo === "parada_sem_po").length };
  }
  async function gerarResumo() {
    const de = $("#rsDe").value, ate = $("#rsAte").value; if (!de || !ate || de > ate) { msg("#rsErr", "Confira as datas."); return }
    msg("#rsErr", "Gerando…");
    const nd = Math.round((new Date(ate + "T12:00:00") - new Date(de + "T12:00:00")) / 864e5) + 1;
    const mes = nomeMes(de, ate);
    let pde = addD(de, -nd), pate = addD(de, -1);
    if (mes) { const d = new Date(de + "T12:00:00"); d.setMonth(d.getMonth() - 1); pde = d.toISOString().slice(0, 10); }   // mês inteiro: compara com o mês anterior inteiro
    const [A, P] = await Promise.all([dadosResumo(de, ate), dadosResumo(pde, pate)]);
    let o135 = []; try { o135 = (await Promise.all(A.dias.map(d => db.collection("roteiros").doc("os135|" + d).get()))).map((x, i) => [A.dias[i], x.exists ? x.data() : null]) } catch (e) { }
    RS = { A, P, o135, mes }; desenhaResumo(); msg("#rsErr", "", true);
  }
  function desenhaResumo() {
    if (!RS || !window.GMI_EST) return; GMI_EST.estilo();
    const { A, P } = RS, claro = GMI_EST.claro();
    $("#rsOut").innerHTML = `<div class="estv${claro ? " claro" : ""}">${cabResumo(A)}${corpoResumo(false)}</div>`;
    $("#rsTema").onclick = () => { GMI_EST.setClaro(!GMI_EST.claro()); desenhaResumo(); };
    $("#rsPdf").onclick = imprimeResumo;
  }
  const per = A => A.de === A.ate ? dBR(A.de) : `${dBR(A.de)} a ${dBR(A.ate)}`;
  function cabResumo(A) {
    return `<div class="evh"><img src="img/brasao_gm.png" alt="Brasão da Guarda Municipal de Itajaí"><div class="sp"><h2>${TIT()}</h2><p>Guarda Municipal de Itajaí • ${per(A)} • comparado com ${per(RS.P)}</p></div>
      <button id="rsTema">${GMI_EST.claro() ? "Tema escuro" : "Tema claro"}</button><button class="pri" id="rsPdf">Relatório PDF</button></div>`;
  }
  function dl2(a, b, pontos) {
    if (b == null || a == null) return `<i class="eeq">sem comparação</i>`;
    if (!b) return a ? `<i class="eup">▲ novo no período</i>` : `<i class="eeq">= ${ANT()}</i>`;
    const p = Math.round((a - b) / b * 100); return p === 0 ? `<i class="eeq">= ${ANT()}</i>` : `<i class="${p > 0 ? "eup" : "edn"}">${p > 0 ? "▲" : "▼"} ${Math.abs(p)}% sobre ${ANT()}</i>`;
  }
  const nf = v => Number(v || 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  function barras(rows, cor) { const mx = Math.max(1, ...rows.map(r => r[1])); return rows.map(([l, v, t]) => `<div class="br"><span>${l}</span><div class="bt"><i style="width:${v / mx * 100}%;background:${cor || "var(--e-acc)"}"></i></div><span>${t != null ? t : v}</span></div>`).join("") }
  function corpoResumo(imp) {
    const { A, P, o135 } = RS, vt = {};
    for (const t of A.T) { const v = String(t.viatura || "—"); vt[v] = vt[v] || { turnos: 0, km: 0, po: 0, ron: 0, par: 0 }; vt[v].turnos++; vt[v].km += +t.km || 0 }
    for (const e of A.E) { const v = String(e.viatura || "—"); if (!vt[v]) vt[v] = { turnos: 0, km: 0, po: 0, ron: 0, par: 0 }; if (e.tipo === "po_fim") vt[v].po++; if (e.tipo === "ronda") vt[v].ron++; if (e.tipo === "parada_sem_po") vt[v].par++ }
    const S = window.GMI_SETORES, ocB = {}, ocS = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const x of A.oco || []) { const b = x.bairro || "sem bairro"; ocB[b] = (ocB[b] || 0) + 1; if (S && x.lat != null) { const k = S.num(S.doPonto(x.lat, x.lon)); if (k) ocS[k]++ } }
    const emg = A.emg ? A.emg.length : 0, trc = TRC.filter(t => (t.dataSol || "") >= A.de && (t.dataSol || "") <= A.ate).length;
    const cv30 = CUR.filter(c => c.validade && diasAte(c.validade) >= 0 && diasAte(c.validade) <= 30).length, cvenc = CUR.filter(c => c.validade && diasAte(c.validade) < 0).length;
    const sugN = SUG.filter(s => s.semana >= semanaDe(A.de) && s.semana <= semanaDe(A.ate)).length, nOc = (A.oco || []).length;
    const vts = Object.keys(vt).filter(v => vt[v].turnos).length;
    let txt = `${RS.mes ? "Em " + RS.mes : "Na semana de " + per(A)}, ${vts} viatura${vts === 1 ? " fez" : "s fizeram"} ${A.T.length} turno${A.T.length === 1 ? "" : "s"}, ${vts === 1 ? "patrulhou" : "patrulharam"} ${nf(A.km)} km e ${vts === 1 ? "concluiu" : "concluíram"} ${A.po} PO${A.po === 1 ? "" : "s"}, com ${A.abord} abordage${A.abord === 1 ? "m" : "ns"} e ${A.ron} ronda${A.ron === 1 ? "" : "s"} cadastrada${A.ron === 1 ? "" : "s"}.`;
    if (P.po || P.km) { const d = P.po ? Math.round((A.po - P.po) / P.po * 100) : null; if (d) txt += ` São ${Math.abs(d)}% ${d > 0 ? "a mais" : "a menos"} POs que ${ANT()}.` }
    txt += emg ? ` Houve ${emg} acionamento${emg === 1 ? "" : "s"} do SOS.` : " Nenhum SOS foi acionado.";
    if (nOc) txt += ` Foram registrados ${nOc} furto${nOc === 1 ? "" : "s"} e roubo${nOc === 1 ? "" : "s"} no sistema.`;
    if (cvenc) txt += ` ${cvenc} curso${cvenc === 1 ? " obrigatório está vencido" : "s obrigatórios estão vencidos"}.`;
    const atn = [];
    if (emg) atn.push(["", `<b>${emg} SOS acionado${emg === 1 ? "" : "s"}</b> ${NA()}.`]);
    if (A.nao) atn.push(["w", `<b>${A.nao} PO${A.nao === 1 ? "" : "s"} não realizado${A.nao === 1 ? "" : "s"}</b>.`]);
    if (A.par) atn.push(["w", `<b>${A.par} alerta${A.par === 1 ? "" : "s"} de viatura parada fora de PO</b>.`]);
    if (cvenc) atn.push(["", `<b>${cvenc} curso${cvenc === 1 ? "" : "s"} obrigatório${cvenc === 1 ? "" : "s"} vencido${cvenc === 1 ? "" : "s"}</b>${cv30 ? ` e ${cv30} vencendo em 30 dias` : ""}.`]); else if (cv30) atn.push(["w", `<b>${cv30} curso${cv30 === 1 ? "" : "s"} vencendo nos próximos 30 dias</b>.`]);
    if (A.avr && A.avr.length) atn.push(["i", `<b>${A.avr.length} avaria${A.avr.length === 1 ? "" : "s"} de viatura registrada${A.avr.length === 1 ? "" : "s"}</b>.`]);
    if (sugN) atn.push(["i", `<b>${sugN} sugest${sugN === 1 ? "ão" : "ões"}</b> na caixa anônima.`]);
    const L = Object.entries(vt).sort((a, b) => a[0].localeCompare(b[0], "pt", { numeric: true }));
    const geral = `<div class="kp">
        <div><small>km patrulhados</small><b>${nf(A.km)}</b>${dl2(A.km, P.km)}</div>
        <div><small>POs concluídos</small><b>${A.po}</b>${dl2(A.po, P.po)}</div>
        <div><small>abordagens</small><b>${A.abord}</b>${dl2(A.abord, P.abord)}</div>
        <div><small>SOS acionados</small><b>${emg}</b>${dl2(emg, P.emg ? P.emg.length : 0)}</div></div>
      <div class="ch"><span><b>${A.T.length}</b> turnos</span><span><b>${vts}</b> viaturas</span><span><b>${A.ron}</b> rondas</span><span><b>${A.nao}</b> POs não realizados</span><span><b>${A.par}</b> paradas fora de PO</span><span><b>${nOc}</b> furtos e roubos registrados</span></div>
      <div class="cd"><h4>Resumo ${RS.mes ? "do mês" : "da semana"}</h4><p class="rs">${txt}</p></div>
      <div class="g2"><div class="cd"><h4>Por viatura</h4>${L.length ? `<table><thead><tr><th>VTR</th><th>Turnos</th><th>km</th><th>POs</th><th>Rondas</th><th>Paradas</th></tr></thead><tbody>${L.map(([v, x]) => `<tr><td><b>${esc(v)}</b></td><td>${x.turnos}</td><td>${nf(x.km)}</td><td>${x.po}</td><td>${x.ron}</td><td>${x.par}</td></tr>`).join("")}</tbody></table>` : `<p class="vazio">Sem turnos ${NA()}.</p>`}</div>
      <div class="cd"><h4>Pontos de atenção</h4>${atn.length ? atn.map(([c, t]) => `<div class="al ${c}">${t}</div>`).join("") : `<p class="vazio">Nada fora do normal ${NA()}.</p>`}</div></div>
      <div class="g2"><div class="cd"><h4>Furtos e roubos registrados</h4>${nOc ? (S ? `<p class="mut" style="margin:0 0 4px;font-size:12.5px">Por setor</p>` + barras([1, 2, 3, 4, 5].map(k => [`<span style="color:${S.COR[k]}">${k} · ${S.NOME[k]}</span>`, ocS[k]]), "#ef4444") : "") + `<p class="mut" style="margin:8px 0 4px;font-size:12.5px">Por bairro</p>` + barras(Object.entries(ocB).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([b, k]) => [esc(b), k]), "#f59e0b") : `<p class="vazio">Nenhum registro ${NA()}.</p>`}</div>
      <div class="cd"><h4>Viaturas e pessoal</h4><table><tbody>
        <tr><td>Diários de bordo: entradas / saídas</td><td><b>${A.dbo ? A.dbo.filter(d => d.tipo === "entrada").length : "—"} / ${A.dbo ? A.dbo.filter(d => d.tipo === "saida").length : "—"}</b></td></tr>
        <tr><td>Saídas fechadas automaticamente</td><td><b>${A.dbo ? A.dbo.filter(d => d.auto).length : "—"}</b></td></tr>
        <tr><td>Avarias registradas</td><td><b>${A.avr ? A.avr.length : "—"}</b></td></tr>
        <tr><td>Trocas de plantão pedidas</td><td><b>${trc}</b></td></tr>
        <tr><td>Cursos vencidos / vencendo em 30 dias</td><td><b>${cvenc} / ${cv30}</b></td></tr>
        <tr><td>Sugestões (caixa anônima)</td><td><b>${sugN}</b></td></tr></tbody></table></div></div>
      <div class="cd"><h4>OS 135 – opção por noite</h4><table><thead><tr><th>Noite</th><th>Centro</th><th>Cordeiros</th><th>São Vicente</th></tr></thead><tbody>${o135.map(([d, x]) => `<tr><td>${dBR(d)}</td>${["centro", "cordeiros", "saovicente"].map(k => `<td>${x && (x.setores || {})[k] ? "VTR " + esc(x.setores[k]) + " – opção " + esc((x.op || {})[k] || "A") : "—"}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      <p class="mut" style="font-size:12px">Os pedidos de apoio psicológico não aparecem aqui: vão só para o e-mail da psicóloga. Para mapas, setores e equipes, use as Estatísticas.</p>`;
    return geral;
  }
  async function imprimeResumo() {
    const w = window.open("", "_blank"); if (!w) { alert("Libere as janelas (pop-ups) deste site para gerar o relatório."); return }
    w.document.write('<p style="font-family:sans-serif;padding:20px">Montando o relatório…</p>');
    let ASS = null; try { ASS = window.GMI_EST && GMI_EST.assinaturas ? await GMI_EST.assinaturas(db) : null } catch (e) { }
    const br = new URL("img/brasao_gm.png", location.href).href, A = RS.A;
    w.document.open();
    w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${TIT()} – GMI – ${esc(per(A))}</title><style>@page{size:A4 portrait;margin:12mm}body{font:10.5pt Calibri,Carlito,Arial,sans-serif;margin:0;color:#0b1b3f;-webkit-print-color-adjust:exact;print-color-adjust:exact}${GMI_EST.css()}
      .estv{padding:0!important;background:#fff!important}.estv .cd,.estv .kp>div{break-inside:avoid}.estv .g2{grid-template-columns:1fr 1fr}table{width:100%;border-collapse:collapse;font-size:9.5pt}th,td{border:1px solid #dbe1ee;padding:3px 5px;text-align:left}th{background:#eef2f9}
      .topo{display:flex;align-items:center;gap:12px;border-bottom:3px solid #F2C200;padding-bottom:8px;margin-bottom:10px}.topo img{width:16mm}.topo h1{font-size:16pt;color:#001A67;margin:0}.topo p{margin:2px 0 0;color:#55627d}
      .ass{margin-top:18mm;display:flex;justify-content:space-around;text-align:center}.ass div{border-top:1px solid #0b1b3f;width:65mm;padding-top:2mm;font-size:9.5pt}</style></head><body>
      <div class="topo"><img src="${br}" alt=""><div><h1>Guarda Municipal de Itajaí – ${TIT()}</h1><p>${esc(per(A))} • comparado com ${esc(per(RS.P))} • gerado em ${new Date().toLocaleString("pt-BR")} por ${esc(ME.nome || "")}</p></div></div>
      <div class="estv claro">${corpoResumo(true)}${ASS ? GMI_EST.assHTML(ASS) : '<div class="ass"><div>Diretor Operacional</div><div>Comandante da Guarda Municipal</div></div>'}</div>
      <script>setTimeout(()=>print(),600)<\/script></body></html>`);
    w.document.close();
  }
  function semanaDe(s) { const d = new Date(s + "T12:00:00"), j = new Date(d); j.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7)); const a = new Date(j.getFullYear(), 0, 4); const w = 1 + Math.round(((j - a) / 864e5 - 3 + ((a.getDay() + 6) % 7)) / 7); return j.getFullYear() + "-S" + String(w).padStart(2, "0") }

  /* ---------------- Caixa de sugestões ---------------- */
  function sugRender() {
    const el = $("#t-sug"); if (!el) return; const f = (el.querySelector("#sugCat") || {}).value || "";
    const L = SUG.filter(s => !f || s.categoria === f);
    el.innerHTML = `<h2>Caixa de sugestões</h2><p class="mut" style="margin-top:0">As sugestões chegam <b>sem nome, sem matrícula e sem horário</b> – só a semana em que foram enviadas. Ninguém consegue saber quem escreveu, nem o Adm.</p>
    <label for="sugCat">Assunto</label><select id="sugCat"><option value="">Todos (${SUG.length})</option>${CAT_SUG.map(c => `<option${c === f ? " selected" : ""}>${esc(c)}</option>`).join("")}</select><div class="err" id="sugErr">${ult("#sugErr")}</div>
    ${L.length ? L.map(s => `<div class="card" style="margin:8px 0;padding:10px 12px"><div class="mut" style="font-size:12.5px">${esc(s.categoria || "Outro")} • semana ${esc(String(s.semana || "").replace("-S", " / "))}</div><div style="white-space:pre-wrap;margin-top:4px">${esc(s.texto)}</div></div>`).join("") : `<p class="mut">Nenhuma sugestão${f ? " neste assunto" : ""}.</p>`}`;
    el.querySelector("#sugCat").onchange = sugRender;
  }

  /* ---------------- Trocas de plantão ---------------- */
  function trcRender() {
    const el = $("#t-trc"); if (!el) return; const pode = da();
    const pend = TRC.filter(t => t.status === "aceita"), outras = TRC.filter(t => t.status !== "aceita");
    const linha = t => `<tr><td><b>${esc(t.solicitante)}</b> (${esc(t.solicitanteMat)})<br><span class="mut">plantão de ${dBR(t.dataSol)}${t.turnoSol ? " • " + esc(t.turnoSol) : ""}</span></td><td><b>${esc(t.colega)}</b> (${esc(t.colegaMat)})<br><span class="mut">${t.dataCol ? "plantão de " + dBR(t.dataCol) : "só cobre (sem devolver)"}</span></td><td>${esc(t.motivo || "")}</td><td>${esc(ST_TRC[t.status] || t.status)}${t.decididoPor ? `<br><span class="mut">${esc(t.decididoPor)}</span>` : ""}</td><td>${t.status === "aceita" && pode ? `<button class="ok sm" data-trok="${t.id}">Aprovar</button> <button class="no sm" data-trno="${t.id}">Não aprovar</button>` : ""}</td></tr>`;
    const tab = L => `<table><thead><tr><th>Pediu</th><th>Colega</th><th>Motivo</th><th>Situação</th><th></th></tr></thead><tbody>${L.map(linha).join("")}</tbody></table>`;
    el.innerHTML = `<h2>Trocas de plantão</h2><p class="mut" style="margin-top:0">O GM pede pelo app, o colega aceita e o <b>Diretor Administrativo</b> aprova. ${pode ? "Você pode aprovar." : "Só o Diretor Administrativo (ou o Adm) aprova; você só acompanha."}</p><div class="err" id="trcErr">${ult("#trcErr")}</div>
    <h3>Aguardando aprovação (${pend.length})</h3>${pend.length ? tab(pend) : `<p class="mut">Nenhuma troca aguardando.</p>`}
    <h3>Histórico</h3>${outras.length ? tab(outras.slice(0, 80)) : `<p class="mut">Nenhuma troca ainda.</p>`}`;
    const n = $("#nTrc"); if (n) n.textContent = pode && pend.length ? pend.length : "";
  }
  async function decideTroca(id, ok) {
    if (!da()) return; try { await db.collection("trocasPlantao").doc(id).update({ status: ok ? "aprovada" : "negada", decididoPor: ME.nome, decididoUid: ME.uid, decididoEm: Date.now() }); msg("#trcErr", ok ? "Troca aprovada. Os dois GMs veem no app." : "Troca não aprovada.", true) } catch (e) { msg("#trcErr", "Erro: " + (e.code || e.message)) }
  }

  /* ---------------- Cursos obrigatórios ---------------- */
  function curRender() {
    const el = $("#t-cur"); if (!el) return; const pode = da() || GMI.ensino(ME);   // 01/01/2027: também o Diretor Acadêmico de Ensino (CEFOR-GMI)
    const ord = CUR.slice().sort((a, b) => String(a.validade || "9").localeCompare(String(b.validade || "9")));
    const sit = c => { if (!c.validade) return ["sem validade", ""]; const d = diasAte(c.validade); return d < 0 ? [`vencido há ${-d} dia(s)`, "background:rgba(220,38,38,.16)"] : d <= 30 ? [`vence em ${d} dia(s)`, "background:rgba(245,158,11,.14)"] : ["em dia", ""] };
    const venc = CUR.filter(c => c.validade && diasAte(c.validade) <= 30).length;
    el.innerHTML = `<h2>Cursos obrigatórios</h2><p class="mut" style="margin-top:0">Cursos de cada GM e a validade. O GM vê os dele no app e é avisado 30 dias antes de vencer. ${pode ? "" : "Só o Diretor Administrativo (ou o Adm) cadastra."}</p><div class="err" id="curErr">${ult("#curErr")}</div>
    ${pode ? `<div class="card" style="padding:12px;margin-bottom:10px"><b>Novo registro</b><div class="g2"><div><label for="cuGm">GM</label><select id="cuGm"><option value="">Escolha…</option>${NOMES.map(x => `<option value="${esc(x.m || "")}|${esc(x.g)}">${esc(x.g)}${x.m ? " (" + esc(x.m) + ")" : ""}</option>`).join("")}</select></div><div><label for="cuCurso">Curso</label><input id="cuCurso" list="cuLista" placeholder="Ex.: Reciclagem anual de armamento"><datalist id="cuLista">${[...new Set(CUR.map(c => c.curso))].map(c => `<option value="${esc(c)}">`).join("")}</datalist></div></div>
    <div class="g2"><div><label for="cuFeito">Concluído em</label><input id="cuFeito" type="date"></div><div><label for="cuVal">Válido até</label><input id="cuVal" type="date"></div></div><div class="acts"><button class="pri" id="cuSalvar">Salvar</button></div></div>` : ""}
    <p><b>${venc}</b> vencido(s) ou vencendo em 30 dias.</p>
    <table><thead><tr><th>GM</th><th>Curso</th><th>Concluído</th><th>Validade</th><th>Situação</th>${pode ? "<th></th>" : ""}</tr></thead><tbody>${ord.map(c => { const [t, st] = sit(c); return `<tr style="${st}"><td>${esc(c.gmNome)} (${esc(c.gmMat)})</td><td>${esc(c.curso)}</td><td>${dBR(c.concluido)}</td><td>${dBR(c.validade)}</td><td>${t}</td>${pode ? `<td><button class="no sm" data-cudel="${c.id}">Excluir</button></td>` : ""}</tr>` }).join("") || `<tr><td colspan="6">Nenhum curso cadastrado.</td></tr>`}</tbody></table>`;
    const b = $("#cuSalvar"); if (b) b.onclick = async () => {
      const [mat, nome] = ($("#cuGm").value || "|").split("|"), curso = $("#cuCurso").value.trim(), val = $("#cuVal").value;
      if (!mat || !curso || !val) { msg("#curErr", "Escolha o GM (com matrícula), o curso e a validade."); return }
      try { await db.collection("cursosGM").add({ gmMat: mat, gmNome: nome, curso, concluido: $("#cuFeito").value || "", validade: val, por: ME.nome, em: Date.now() }); msg("#curErr", "Curso salvo.", true) } catch (e) { msg("#curErr", "Erro: " + (e.code || e.message)) }
    };
    const n = $("#nCur"); if (n) n.textContent = venc || "";
  }

  /* ---------------- Mensagem da semana (aparece para o GM ao abrir o app) ---------------- */
  const PADRAO = "Regra nº 1: voltar vivo para casa.";
  function msgUI() {
    const el = $("#t-msg"); if (!el) return;
    el.innerHTML = `<h2>Mensagem da semana</h2><p class="mut" style="margin-top:0">Escrita pela psicóloga, na página dela (psicologia.html). Aparece para o guarda ao abrir o aplicativo, junto com o botão de apoio psicológico. Aqui é só para acompanhar.</p><div id="mgVer" class="mut">Carregando…</div><div class="err" id="mgErr"></div>
    <p class="mut">O botão de apoio psicológico envia o pedido direto para o e-mail da psicóloga. Nada fica registrado no sistema.</p>`;
    db.collection("config").doc("mensagemSemana").get().then(d => {
      const x = d.exists ? d.data() : {}, sem = x.semanas || {};
      const segs = []; let s = hoje(); const dw = (new Date(s + "T12:00:00").getDay() + 6) % 7; s = addD(s, -dw); for (let i = 0; i < 6; i++)segs.push(addD(s, 7 * i));
      $("#mgVer").innerHTML = `<table><tbody><tr><td><b>Padrão</b></td><td>${esc(x.padrao || PADRAO)}</td></tr>${segs.map((g, i) => `<tr><td><b>${i === 0 ? "Esta semana" : "Semana de " + dBR(g)}</b></td><td>${sem[g] ? esc(sem[g]) : '<span class="mut">(vale a padrão)</span>'}</td></tr>`).join("")}</tbody></table>${x.em ? `<p class="mut">Última alteração: ${dBR(dl(x.em))}</p>` : ""}`;
    }).catch(e => msg("#mgErr", "Sem acesso: " + (e.code || e.message)));
  }

  /* ---------------- Emergência do GM (Central e Supervisão) ---------------- */
  let EMG = {}, somCtx = null, somTimer = null;
  function emergencias() {
    if (iniEm) return; iniEm = true;
    const box = document.createElement("div"); box.id = "emgBox"; box.setAttribute("role", "alertdialog"); box.setAttribute("aria-live", "assertive");
    box.style.cssText = "position:fixed;inset:auto 16px 16px auto;z-index:4000;width:min(440px,calc(100vw - 32px));display:none;flex-direction:column;gap:10px";
    document.body.appendChild(box);
    box.onclick = async e => {
      const at = e.target.closest("[data-emgat]"), mp = e.target.closest("[data-emgmap]"), sm = e.target.closest("[data-emgsom]");
      if (sm) { iniciaSom(true); return }
      if (mp) { const x = EMG[mp.dataset.emgmap]; if (x && x.lat != null && window.GMI_MAP) { window.GMI_MAP.setView([x.lat, x.lon], 17); if (window.L) { if (EMG._mk) window.GMI_MAP.removeLayer(EMG._mk); EMG._mk = L.circleMarker([x.lat, x.lon], { radius: 14, color: "#fff", weight: 3, fillColor: "#dc2626", fillOpacity: 1 }).bindTooltip("EMERGÊNCIA – " + esc(x.nome), { permanent: true }).addTo(window.GMI_MAP) } } return }
      if (at) { try { await db.collection("emergencias").doc(at.dataset.emgat).update({ status: "atendida", atendidaPor: ME.nome, atendidaEm: Date.now() }) } catch (err) { alert("Erro: " + (err.code || err.message)) } }
    };
    db.collection("emergencias").where("status", "==", "aberta").onSnapshot(q => {
      const novo = {}; q.docs.forEach(d => novo[d.id] = { id: d.id, ...d.data() }); const mk = EMG._mk; EMG = novo; EMG._mk = mk; desenhaEmg();
    }, () => { });
  }
  function desenhaEmg() {
    const box = $("#emgBox"), L = Object.values(EMG).filter(x => x && x.id).sort((a, b) => a.t - b.t);
    if (!L.length) { box.style.display = "none"; box.innerHTML = ""; paraSom(); return }
    box.style.display = "flex";
    box.innerHTML = L.map(x => `<div style="background:#7f1d1d;border:3px solid #fecaca;border-radius:16px;padding:14px 16px;color:#fff;box-shadow:0 10px 30px rgba(0,0,0,.5)">
      <div style="font-weight:900;font-size:19px;letter-spacing:.02em">EMERGÊNCIA – PEDIDO DE AJUDA</div>
      <div style="margin-top:6px;font-size:15px"><b>${esc(x.nome)}</b> (${esc(x.matricula || "")})${x.viatura ? ` • VTR ${esc(x.viatura)}` : ""}${x.setor ? ` • ${esc(x.setor)}` : ""}</div>
      <div style="font-size:13.5px;opacity:.9">Acionado às ${hm(x.t)}${x.posT ? ` • posição de ${hm(x.posT)}` : ""}${x.acc ? ` (±${Math.round(x.acc)} m)` : ""}${x.equipe ? ` • Equipe: ${esc(x.equipe)}` : ""}</div>
      ${x.audio ? `<audio controls src="${esc(x.audio)}" style="width:100%;margin-top:8px"></audio>` : `<div style="font-size:13px;margin-top:6px;opacity:.85">${x.semAudio ? "O GM não gravou áudio." : "Aguardando o áudio de 10 segundos…"}</div>`}
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px">${x.lat != null ? `<button data-emgmap="${x.id}" style="background:#fff;color:#7f1d1d;font-weight:800">Ver no mapa</button><a href="https://www.google.com/maps?q=${x.lat},${x.lon}" target="_blank" rel="noopener" style="color:#fff;align-self:center">Abrir no Google Maps</a>` : `<span>Sem localização</span>`}<button data-emgat="${x.id}" style="background:#16a34a;color:#fff;font-weight:800;margin-left:auto">Atendido / apoio a caminho</button></div>
      ${somCtx && somCtx.state !== "running" ? `<button data-emgsom="1" style="margin-top:8px;width:100%">Ligar o som do alarme</button>` : ""}</div>`).join("");
    iniciaSom(false);
  }
  function iniciaSom(forcar) {
    try { if (!somCtx) somCtx = new (window.AudioContext || window.webkitAudioContext)(); if (forcar || somCtx.state !== "running") somCtx.resume().catch(() => { }) } catch (e) { return }
    if (somTimer) return;
    const bip = () => { try { const o = somCtx.createOscillator(), g = somCtx.createGain(); o.type = "square"; o.frequency.value = 960; g.gain.value = .18; o.connect(g); g.connect(somCtx.destination); o.start(); o.frequency.setValueAtTime(640, somCtx.currentTime + .25); o.stop(somCtx.currentTime + .5) } catch (e) { } };
    bip(); somTimer = setInterval(bip, 1100);
  }
  function paraSom() { if (somTimer) { clearInterval(somTimer); somTimer = null } }

  document.addEventListener("click", e => {
    const ok = e.target.closest("[data-trok]"), no = e.target.closest("[data-trno]"), del = e.target.closest("[data-cudel]");
    if (ok) decideTroca(ok.dataset.trok, true); if (no) decideTroca(no.dataset.trno, false);
    if (del && (da() || GMI.ensino(ME))) { if (confirm("Excluir este registro de curso?")) db.collection("cursosGM").doc(del.dataset.cudel).delete().catch(err => msg("#curErr", "Erro: " + (err.code || err.message))) }
  });
  return { iniciar, semanaDe };
})();
