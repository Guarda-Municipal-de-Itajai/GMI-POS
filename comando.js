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

  /* ---------------- Resumo semanal ---------------- */
  function resumoUI() {
    const de = addD(hoje(), -7), ate = addD(hoje(), -1);
    $("#t-res").innerHTML = `<h2>Resumo semanal</h2><p class="mut" style="margin-top:0">Para o Comando: o que aconteceu na semana, em números. Escolha o período e gere.</p>
    <div class="g2"><div><label for="rsDe">De</label><input id="rsDe" type="date" value="${de}"></div><div><label for="rsAte">Até</label><input id="rsAte" type="date" value="${ate}"></div></div>
    <div class="acts"><button class="pri" id="rsGerar">Gerar resumo</button><button id="rsImp" hidden>Imprimir / PDF</button></div><div class="err" id="rsErr"></div><div id="rsOut"></div>`;
    $("#rsGerar").onclick = gerarResumo; $("#rsImp").onclick = () => { const w = window.open("", "_blank"); w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Resumo semanal GMI</title><style>body{font-family:Arial,sans-serif;font-size:12.5px;margin:20px;color:#111}h2,h3{color:#001A67}table{border-collapse:collapse;width:100%;margin:6px 0 14px}td,th{border:1px solid #999;padding:4px 6px;text-align:left}th{background:#eee}.mut{color:#555}</style></head><body><h2>Guarda Municipal de Itajaí – Resumo semanal</h2>${$("#rsOut").innerHTML}<script>print()<\/script></body></html>`); w.document.close() };
  }
  async function gerarResumo() {
    const de = $("#rsDe").value, ate = $("#rsAte").value; if (!de || !ate || de > ate) { msg("#rsErr", "Confira as datas."); return }
    msg("#rsErr", "Gerando…"); $("#rsImp").hidden = true;
    const dias = []; for (let d = de; d <= ate; d = addD(d, 1)) dias.push(d);
    const get = async (col, campo) => { try { const q = await db.collection(col).where(campo, ">=", de).where(campo, "<=", ate).get(); return q.docs.map(x => x.data()) } catch (e) { return null } };
    const [tur, ev, dbo, avr, oco, emg] = await Promise.all([get("turnos", "data"), get("eventos", "data"), get("diarioBordo", "data"), get("avarias", "data"), get("ocorrencias", "data"), get("emergencias", "data")]);
    let o135 = []; try { o135 = (await Promise.all(dias.map(d => db.collection("roteiros").doc("os135|" + d).get()))).map((x, i) => [dias[i], x.exists ? x.data() : null]) } catch (e) { }
    const n = (L, f) => L ? L.filter(f).length : "—", L0 = x => x || [];
    const vtrs = {}; for (const t of L0(tur)) { const v = String(t.viatura || "—"); vtrs[v] = vtrs[v] || { turnos: 0, po: 0, ron: 0, par: 0 }; vtrs[v].turnos++ }
    for (const e of L0(ev)) { const v = String(e.viatura || "—"); if (!vtrs[v]) vtrs[v] = { turnos: 0, po: 0, ron: 0, par: 0 }; if (e.tipo === "po_fim") vtrs[v].po++; if (e.tipo === "ronda") vtrs[v].ron++; if (e.tipo === "parada_sem_po") vtrs[v].par++ }
    const ocB = {}; for (const x of L0(oco)) { const b = x.bairro || "sem bairro"; ocB[b] = (ocB[b] || 0) + 1 }
    const sem = semanaDe(de), sugN = SUG.filter(s => s.semana >= semanaDe(de) && s.semana <= semanaDe(ate)).length;
    const lin = (a, b) => `<tr><td>${esc(a)}</td><td><b>${esc(b)}</b></td></tr>`;
    $("#rsOut").innerHTML = `<p class="mut">Período: ${dBR(de)} a ${dBR(ate)} (${dias.length} dias).</p>
    <h3>Serviço</h3><table><tbody>${lin("Turnos registrados no app", L0(tur).length)}${lin("POs concluídos", n(ev, e => e.tipo === "po_fim"))}${lin("POs não realizados", n(ev, e => e.tipo === "po_nao"))}${lin("Rondas cadastradas", n(ev, e => e.tipo === "ronda"))}${lin("Paradas fora de PO (alerta do app)", n(ev, e => e.tipo === "parada_sem_po"))}${lin("Emergências acionadas pelo GM", emg ? emg.length : "—")}</tbody></table>
    <h3>Por viatura</h3><table><thead><tr><th>VTR</th><th>Turnos</th><th>POs</th><th>Rondas</th><th>Paradas fora de PO</th></tr></thead><tbody>${Object.entries(vtrs).sort((a, b) => a[0].localeCompare(b[0], "pt", { numeric: true })).map(([v, x]) => `<tr><td>${esc(v)}</td><td>${x.turnos}</td><td>${x.po}</td><td>${x.ron}</td><td>${x.par}</td></tr>`).join("") || `<tr><td colspan="5">Sem turnos no período.</td></tr>`}</tbody></table>
    <h3>Viaturas</h3><table><tbody>${lin("Diários de bordo (entradas)", n(dbo, d => d.tipo === "entrada"))}${lin("Diários de bordo (saídas)", n(dbo, d => d.tipo === "saida"))}${lin("Saídas pendentes fechadas automaticamente", n(dbo, d => d.auto))}${lin("Avarias registradas", avr ? avr.length : "—")}</tbody></table>
    <h3>OS 135 – opção por noite</h3><table><thead><tr><th>Noite</th><th>Centro</th><th>Cordeiros</th><th>São Vicente</th></tr></thead><tbody>${o135.map(([d, x]) => `<tr><td>${dBR(d)}</td>${["centro", "cordeiros", "saovicente"].map(k => `<td>${x && (x.setores || {})[k] ? "VTR " + esc(x.setores[k]) + " – " + esc((x.op || {})[k] || "A") : "—"}</td>`).join("")}</tr>`).join("")}</tbody></table>
    <h3>Furtos e roubos registrados</h3><table><tbody>${Object.keys(ocB).length ? Object.entries(ocB).sort((a, b) => b[1] - a[1]).map(([b, k]) => lin(b, k)).join("") : lin("Nenhum registro no período", 0)}</tbody></table>
    <h3>Pessoal</h3><table><tbody>${lin("Trocas de plantão pedidas", TRC.filter(t => (t.dataSol || "") >= de && (t.dataSol || "") <= ate).length)}${lin("Cursos vencendo nos próximos 30 dias", CUR.filter(c => c.validade && diasAte(c.validade) >= 0 && diasAte(c.validade) <= 30).length)}${lin("Cursos vencidos", CUR.filter(c => c.validade && diasAte(c.validade) < 0).length)}${lin("Sugestões recebidas (caixa anônima)", sugN)}</tbody></table>
    <p class="mut">Os pedidos de apoio psicológico não aparecem aqui: vão só para o e-mail da psicóloga.</p>`;
    msg("#rsErr", "Resumo gerado.", true); $("#rsImp").hidden = false;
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
    const el = $("#t-cur"); if (!el) return; const pode = da();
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
    el.innerHTML = `<h2>Mensagem da semana</h2><p class="mut" style="margin-top:0">Aparece para o guarda ao abrir o aplicativo, junto com o botão de apoio psicológico. Deixe mensagens programadas para as próximas semanas; sem mensagem, vale a padrão.</p>
    <label for="mgPad">Mensagem padrão</label><textarea id="mgPad" rows="2"></textarea>
    <div id="mgSem"></div><div class="acts"><button class="pri" id="mgSalvar">Salvar mensagens</button></div><div class="err" id="mgErr"></div>
    <p class="mut">O botão de apoio psicológico envia o pedido direto para o e-mail da psicóloga. Nada fica registrado no sistema.</p>`;
    const ref = db.collection("config").doc("mensagemSemana");
    ref.get().then(d => {
      const x = d.exists ? d.data() : {}, sem = x.semanas || {}; $("#mgPad").value = x.padrao || PADRAO;
      const segs = []; let s = hoje(); const dw = (new Date(s + "T12:00:00").getDay() + 6) % 7; s = addD(s, -dw); for (let i = 0; i < 6; i++)segs.push(addD(s, 7 * i));
      $("#mgSem").innerHTML = segs.map((g, i) => `<label for="mg_${g}">${i === 0 ? "Esta semana" : "Semana"} de ${dBR(g)} a ${dBR(addD(g, 6))}</label><textarea id="mg_${g}" data-mg="${g}" rows="2" placeholder="(vale a padrão)">${esc(sem[g] || "")}</textarea>`).join("");
    }).catch(e => msg("#mgErr", "Sem acesso: " + (e.code || e.message)));
    $("#mgSalvar").onclick = async () => { const semanas = {}; el.querySelectorAll("[data-mg]").forEach(t => { if (t.value.trim()) semanas[t.dataset.mg] = t.value.trim().slice(0, 300) });
      try { await ref.set({ padrao: ($("#mgPad").value.trim() || PADRAO).slice(0, 300), semanas, por: ME.nome, em: Date.now() }, { merge: false }); msg("#mgErr", "Mensagens salvas.", true) } catch (e) { msg("#mgErr", "Erro: " + (e.code || e.message)) } };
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
    if (del && da()) { if (confirm("Excluir este registro de curso?")) db.collection("cursosGM").doc(del.dataset.cudel).delete().catch(err => msg("#curErr", "Erro: " + (err.code || err.message))) }
  });
  return { iniciar, semanaDe };
})();
