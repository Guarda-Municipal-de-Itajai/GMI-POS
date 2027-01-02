/* Promoção e tempo de serviço (01/01/2027) – Gestão funcional › ficha do guarda.
   Regras da LC 274/2014 (redação da LC 310/2017):
   - art. 51 §3º: 3ª → 2ª Classe após 4 anos da posse na 3ª Classe; §4º: 2ª → 1ª após 6 anos na 2ª;
     §4º-A: 1ª → Inspetor Nível III após 8 anos na 1ª, com ensino superior; §4º-B e 4º-C: Inspetor III → II e II → I após 4 anos;
     sempre com disciplina exemplar, boa conduta e curso de capacitação/aperfeiçoamento (art. 8º, III e art. 52: 60 h);
     §7º: tempo em outro cargo do Município não conta para a promoção.
   - art. 58: Ficha de Conceito (Diretor Administrativo): 5 quesitos, Superior 5, Normal 3, Inferior 1; enviada à Comissão 30 dias úteis antes.
   - art. 59 §1º: promoções no aniversário do Município (15/06) e no Dia do Servidor Público (28/10); Comissão reúne 15 dias úteis antes.
   - art. 61: Formulário de Avaliação – tempo de serviço 2 pts/ano; tempo na classe 1 pt/ano (ano ou fração > 6 meses);
     curso de formação e de aperfeiçoamento 2 × a média; cursos adicionais (até 3, mínimo 100 h) 5 pts cada; comportamento excepcional 10,
     ótimo 5, bom 2,5; elogio 3 cada; punições nos últimos 3 anos: suspensão −4, advertência −3; falta não justificada −1.
   - art. 62 §1º: empate: o mais antigo; depois o de maior idade.  Art. 63: estável, efetivo exercício, deveres cumpridos.
   O resultado é uma PRÉVIA para o Diretor Administrativo: quem decide é a Comissão de Promoção (art. 59). Dados só no Firestore. */
(function () {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dBr = s => { const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const hoje = () => iso(new Date());
  const D = s => new Date(s + "T12:00:00");
  const maisAnos = (s, n) => { const d = D(s); d.setFullYear(d.getFullYear() + n); return iso(d); };
  const CLASSES = ["3ª Classe", "2ª Classe", "1ª Classe", "Inspetor Nível III", "Inspetor Nível II", "Inspetor Nível I"];
  const INTERST = { "3ª Classe": 4, "2ª Classe": 6, "1ª Classe": 8, "Inspetor Nível III": 4, "Inspetor Nível II": 4 };
  const ART = { "3ª Classe": "art. 51, §3º", "2ª Classe": "art. 51, §4º", "1ª Classe": "art. 51, §4º-A", "Inspetor Nível III": "art. 51, §4º-B", "Inspetor Nível II": "art. 51, §4º-C" };
  const QUESITOS = [["cap", "Capacidade de trabalho"], ["con", "Conhecimento geral"], ["cul", "Cultura profissional"], ["zi", "Zelo individual"], ["zp", "Zelo profissional"]];
  const CONC = { S: ["Superior", 5], N: ["Normal", 3], I: ["Inferior", 1] };
  const SUPERIOR = ["Ensino superior completo", "Pós-graduação", "Mestrado", "Doutorado"];
  const COMP = { "Excelente": [10, "excepcional"], "Excepcional": [10, "excepcional"], "Ótimo": [5, "ótimo"], "Muito bom": [2.5, "bom"], "Bom": [2.5, "bom"] };

  /* tempo entre duas datas, descontando dias (licença não remunerada): {a, m, d, dias} */
  function tempo(de, ate, desconto) {
    if (!de) return null; let dias = Math.round((D(ate) - D(de)) / 864e5) + 1 - (desconto || 0); if (dias < 0) dias = 0;
    const a = Math.floor(dias / 365.25), r = dias - Math.round(a * 365.25), m = Math.floor(r / 30.4375), d = Math.max(0, Math.round(r - m * 30.4375));
    return { a, m, d, dias };
  }
  const txtT = t => !t ? "—" : [t.a ? t.a + (t.a > 1 ? " anos" : " ano") : "", t.m ? t.m + (t.m > 1 ? " meses" : " mês") : "", t.d || (!t.a && !t.m) ? t.d + (t.d === 1 ? " dia" : " dias") : ""].filter(Boolean).join(", ");
  const anosPts = t => !t ? 0 : t.a + ((t.dias - Math.round(t.a * 365.25)) > 182 ? 1 : 0);   // ano ou fração superior a 6 meses
  function diasLNR(afs, de, ate) { let n = 0; for (const a of afs) { if (a.cancelado || a.tipo !== "licenca_nao_remunerada") continue; const i = a.inicio > de ? a.inicio : de, f = (a.fim || ate) < ate ? (a.fim || ate) : ate; if (f >= i) n += Math.round((D(f) - D(i)) / 864e5) + 1; } return n; }
  function uteisAntes(s, n) { const d = D(s); let k = 0; while (k < n) { d.setDate(d.getDate() - 1); const w = d.getDay(); if (w !== 0 && w !== 6) k++; } return iso(d); }
  function proximaData() { const h = hoje(), y = +h.slice(0, 4); return [`${y}-06-15`, `${y}-10-28`, `${y + 1}-06-15`, `${y + 1}-10-28`].find(x => x > h); }

  function calcular(g, f, regs, afs, faltas) {
    const h = hoje(), adm = f.admissao || "", cl = CLASSES.includes(f.classe) ? f.classe : "", desde = f.classeDesde || (cl === "3ª Classe" ? adm : "");
    const R = regs.filter(r => !r.retirado);
    const ts = adm ? tempo(adm, h, diasLNR(afs, adm, h)) : null, tc = desde ? tempo(desde, h, diasLNR(afs, desde, h)) : null;
    const prox = cl ? CLASSES[CLASSES.indexOf(cl) + 1] || "" : "", anosMin = INTERST[cl] || 0;
    const aptoEm = desde && anosMin ? maisAnos(desde, anosMin) : "";
    const tres = maisAnos(h, -3), pun = R.filter(r => r.secao === "punicao" && (r.data || "") >= tres);
    const susp = pun.filter(r => r.resultado === "Suspensão").length, adv = pun.filter(r => r.resultado === "Advertência").length;
    const fnj = (faltas || []).filter(x => x.status === "faltaFicha").length;
    const elog = R.filter(r => r.secao === "elogios").length;
    const cursos60 = R.filter(r => ["cursos", "qualificacoes", "formacao"].includes(r.secao) && +r.carga >= 60 && (!desde || (r.data || "") >= desde));
    const adic = R.filter(r => ["cursos", "qualificacoes"].includes(r.secao) && +r.carga >= 100).slice(0, 3);
    const comp = COMP[f.comportamento] || [0, f.comportamento ? "sem pontos" : "não informado"];
    const nf = +String(f.notaFormacao || "").replace(",", ".") || 0, na = +String(f.notaAperf || "").replace(",", ".") || 0;
    const pts = [
      ["Tempo de serviço como GM (2 por ano)", 2 * anosPts(ts)],
      ["Tempo na classe (1 por ano)", anosPts(tc)],
      ["Curso de formação (2 × média " + (nf ? String(nf).replace(".", ",") : "—") + ")", 2 * nf],
      ["Curso de aperfeiçoamento (2 × média " + (na ? String(na).replace(".", ",") : "—") + ")", 2 * na],
      [`Cursos adicionais de 100 h ou mais (${adic.length} de até 3, 5 cada)`, 5 * adic.length],
      [`Comportamento (${comp[1]})`, comp[0]],
      [`Elogios (${elog}, 3 cada)`, 3 * elog],
      [`Punições nos últimos 3 anos (${susp} suspensão, ${adv} advertência)`, -(4 * susp + 3 * adv)],
      [`Faltas não justificadas (${fnj}, −1 cada)`, -fnj]];
    const total = pts.reduce((a, x) => a + x[1], 0);
    const afastHoje = afs.find(a => !a.cancelado && a.inicio <= h && (!a.fim || a.fim >= h));
    const req = [
      ["Estável (3 anos de efetivo exercício)", ts ? ts.dias >= 1096 : null, ts ? (ts.dias >= 1096 ? "sim" : "estável em " + dBr(maisAnos(adm, 3))) : "informe a admissão"],
      [`Tempo mínimo na classe (${anosMin || "—"} anos, ${ART[cl] || "—"})`, aptoEm ? aptoEm <= h : null, aptoEm ? (aptoEm <= h ? "cumprido em " + dBr(aptoEm) : "cumpre em " + dBr(aptoEm)) : cl ? "informe desde quando está na classe" : "informe a classe"],
      ["Curso de capacitação de 60 h ou mais na classe (art. 8º, III)", cursos60.length ? true : false, cursos60.length ? cursos60.map(r => r.titulo || "curso").slice(0, 2).join("; ") : "nenhum lançado na ficha com carga de 60 h"],
      ["Disciplina: sem punição nos últimos 3 anos", pun.length ? false : true, pun.length ? pun.length + " punição(ões)" : "sim"],
      ["Em efetivo exercício hoje (art. 63, II)", afastHoje ? false : true, afastHoje ? "afastado até " + (dBr(afastHoje.fim) || "sem data") : "sim"]];
    if (cl === "1ª Classe") req.push(["Ensino superior reconhecido pelo MEC (art. 51, §4º-A)", SUPERIOR.includes(f.escolaridade), f.escolaridade || "não informado"]);
    const c = f.conceito || {}, cq = QUESITOS.map(([k]) => CONC[c[k]] ? CONC[c[k]][1] : 0), cOk = cq.every(Boolean), cSoma = cq.reduce((a, b) => a + b, 0);
    const pd = proximaData();
    return { cl, desde, prox, aptoEm, ts, tc, pts, total, req, conceito: { c, ok: cOk, soma: cSoma, media: cOk ? cSoma / 5 : 0 }, data: pd, prazoConceito: uteisAntes(pd, 30), prazoComissao: uteisAntes(pd, 15) };
  }

  const FALTAS = {};
  function bloco(g, f, regs, afs, impressao) {
    const P = calcular(g, f, regs, afs, FALTAS[g.id]), ok = v => v === true ? "✅" : v === false ? "❌" : "•";
    const apto = P.req.every(r => r[1] === true) && P.conceito.ok;
    return `<details data-gfsec="promo" ${impressao || bloco.aberto ? "open" : ""}><summary><span class="ic">📈</span>PROMOÇÃO E TEMPO DE SERVIÇO<span class="q">${P.cl ? esc(P.cl) : ""}</span></summary><div class="sec">
      <div class="info" style="margin-bottom:8px"><div><span>Tempo de serviço como GM</span><b>${esc(txtT(P.ts))}</b></div><div><span>Classe atual</span><b>${esc(P.cl || "—")}</b></div>
        <div><span>Na classe desde</span><b>${dBr(P.desde) || "—"}</b></div><div><span>Tempo na classe</span><b>${esc(txtT(P.tc))}</b></div>
        <div><span>Próxima classe</span><b>${esc(P.prox || "—")}</b></div><div><span>Tempo mínimo cumprido em</span><b>${dBr(P.aptoEm) || "—"}</b></div></div>
      ${impressao ? "" : `<button type="button" id="prEd">✏ Classe, notas dos cursos e Ficha de Conceito</button>
      <div id="prBox" data-gfform="promo" hidden style="margin-top:8px;background:#f4f6fb;border-radius:10px;padding:8px 10px"><div class="g2">
        <div><label>Classe atual</label><select id="prCl"><option value=""></option>${CLASSES.map(c => `<option ${c === f.classe ? "selected" : ""}>${c}</option>`).join("")}</select></div>
        <div><label>Na classe desde (posse ou portaria)</label><input type="date" id="prDesde" value="${esc(f.classeDesde || "")}"></div>
        <div><label>Média final do curso de formação</label><input id="prNf" inputmode="decimal" maxlength="5" value="${esc(f.notaFormacao || "")}" placeholder="ex.: 8,5"></div>
        <div><label>Média final do curso de aperfeiçoamento</label><input id="prNa" inputmode="decimal" maxlength="5" value="${esc(f.notaAperf || "")}"></div></div>
        <p style="margin:10px 0 4px"><b>Ficha de Conceito (art. 58)</b> <span class="mut" style="font-size:12px">– emitida pelo Diretor Administrativo a partir da ficha funcional e da observação diária</span></p>
        <div class="g2">${QUESITOS.map(([k, n]) => `<div><label>${n}</label><select data-prc="${k}"><option value=""></option>${Object.entries(CONC).map(([v, [t, p]]) => `<option value="${v}" ${(f.conceito || {})[k] === v ? "selected" : ""}>${t} (${p})</option>`).join("")}</select></div>`).join("")}</div>
        <div class="err" id="prErr"></div><div style="display:flex;gap:6px;margin-top:6px"><button type="button" class="pri" id="prS">Salvar</button><button type="button" id="prC">Cancelar</button></div></div>`}
      <p style="margin:12px 0 4px"><b>Requisitos para a ${esc(P.prox || "próxima classe")}</b></p>
      ${P.req.map(r => `<div style="font-size:13.5px;margin:2px 0">${ok(r[1])} ${esc(r[0])}: <span class="mut">${esc(r[2])}</span></div>`).join("")}
      <div style="font-size:13.5px;margin:2px 0">${ok(P.conceito.ok ? true : null)} Ficha de Conceito: <span class="mut">${P.conceito.ok ? `${P.conceito.soma} pontos · média ${String(P.conceito.media.toFixed(1)).replace(".", ",")}` + (P.conceito.c.por ? ` · ${esc(P.conceito.c.por)}, ${dBr(P.conceito.c.data)}` : "") : "não preenchida"}</span></div>
      <p style="margin:12px 0 4px"><b>Formulário de Avaliação (art. 61) – prévia</b></p>
      <table style="width:100%;border-collapse:collapse;font-size:13px">${P.pts.map(([t, v]) => `<tr><td style="padding:2px 4px;border-bottom:1px solid #e3e8f2">${esc(t)}</td><td style="padding:2px 4px;border-bottom:1px solid #e3e8f2;text-align:right;white-space:nowrap">${String(v).replace(".", ",")}</td></tr>`).join("")}
        <tr><td style="padding:4px;font-weight:700">Total</td><td style="padding:4px;text-align:right;font-weight:700">${String(P.total).replace(".", ",")}</td></tr></table>
      <p class="mut" style="font-size:12px;margin:8px 0 0">Próxima data de promoção: <b>${dBr(P.data)}</b> (${P.data.slice(5) === "06-15" ? "aniversário do Município" : "Dia do Servidor Público"}). Ficha de Conceito à Comissão até <b>${dBr(P.prazoConceito)}</b> (30 dias úteis antes); a Comissão se reúne até ${dBr(P.prazoComissao)} (15 dias úteis antes). Feriados não descontados.
        ${apto ? '<br><b style="color:#15803d">Cumpre os requisitos lançados no sistema.</b>' : ""} Prévia para o Diretor Administrativo: quem decide é a Comissão de Promoção (art. 59); prova escrita, títulos e exame médico (art. 64) ficam fora do sistema.</p>
      ${impressao ? "" : '<div style="margin-top:8px"><button type="button" id="prImp">🖨 Ficha de promoção (imprimir ou PDF)</button></div>'}
    </div></details>`;
  }
  function ligar(box, g, f, C, regs, afs, redesenha) {
    const $ = s => box.querySelector(s); const det = box.querySelector('[data-gfsec="promo"]'); if (!det) return;
    det.addEventListener("toggle", () => { bloco.aberto = det.open; });
    if (!FALTAS[g.id]) { FALTAS[g.id] = []; C.db.collection("faltas").where("matricula", "==", String(g.id)).get().then(s => { FALTAS[g.id] = s.docs.map(d => d.data()); redesenha(); }).catch(() => { }); }
    if ($("#prEd")) $("#prEd").onclick = () => { $("#prBox").hidden = !$("#prBox").hidden; };
    if ($("#prC")) $("#prC").onclick = () => { $("#prBox").hidden = true; redesenha(); };
    if ($("#prS")) $("#prS").onclick = async e => {
      const nota = v => { v = String(v || "").trim().replace(",", "."); return v === "" ? "" : (isFinite(+v) && +v >= 0 && +v <= 10 ? String(+v) : null); };
      const nf = nota($("#prNf").value), na = nota($("#prNa").value); if (nf === null || na === null) { $("#prErr").textContent = "As médias vão de 0 a 10."; return; }
      const desde = $("#prDesde").value; if (desde && desde > hoje()) { $("#prErr").textContent = "A data da classe não pode ser no futuro."; return; }
      const conceito = { data: hoje(), por: C.ME.nome || "" }; box.querySelectorAll("[data-prc]").forEach(s => { if (s.value) conceito[s.dataset.prc] = s.value; });
      e.target.disabled = true;
      try { await C.db.collection("fichaFuncional").doc(g.id).set({ classe: $("#prCl").value, classeDesde: desde, notaFormacao: nf, notaAperf: na, conceito, atualizadoPor: C.ME.nome || "", atualizadoUid: C.ME.uid, atualizadoEm: Date.now() }, { merge: true }); $("#prBox").hidden = true; redesenha(); }
      catch (err) { $("#prErr").textContent = "Não foi possível salvar: " + (err.code || err.message); e.target.disabled = false; }
    };
    if ($("#prImp")) $("#prImp").onclick = () => imprimir(g, f, C, regs, afs);
  }
  function imprimir(g, f, C, regs, afs) {
    const w = window.open("", "_blank"); if (!w) { alert("Libere as janelas (pop-ups) deste site para imprimir."); return; }
    const P = calcular(g, f, regs, afs, FALTAS[g.id]);
    w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Ficha de promoção – matrícula ${esc(g.id)}</title><style>
      body{font:10.5pt Arial,Helvetica,sans-serif;color:#111;margin:0}h1{font-size:14pt;margin:4px 0}h2{font-size:11pt;color:#0b2a5b;border-bottom:1px solid #ccd;margin:14px 0 6px}
      table{width:100%;border-collapse:collapse}td,th{border:1px solid #bbb;padding:3px 6px;text-align:left;vertical-align:top}th{background:#eef1f7}.n{text-align:right;white-space:nowrap}
      .ass{display:flex;gap:40px;margin-top:40px}.ass div{flex:1;border-top:1px solid #333;text-align:center;padding-top:4px;font-size:9pt}@page{size:A4;margin:14mm}</style></head><body>
      ${GMI.timbre("Diretoria Administrativa")}
      <h1>Ficha de Promoção – prévia para a Comissão de Promoção</h1>
      <p><b>${esc(g.nome || "")}</b>${g.nomeGuerra ? " (GM " + esc(g.nomeGuerra) + ")" : ""} · Matrícula ${esc(g.id)} · Admissão ${dBr(f.admissao) || "—"}</p>
      <table><tr><th>Tempo de serviço como GM</th><th>Classe atual</th><th>Na classe desde</th><th>Tempo na classe</th><th>Próxima classe</th><th>Tempo mínimo cumprido em</th></tr>
        <tr><td>${esc(txtT(P.ts))}</td><td>${esc(P.cl || "—")}</td><td>${dBr(P.desde) || "—"}</td><td>${esc(txtT(P.tc))}</td><td>${esc(P.prox || "—")}</td><td>${dBr(P.aptoEm) || "—"}</td></tr></table>
      <h2>Requisitos (LC 274/2014, arts. 8º, 51 e 63)</h2><table>${P.req.map(r => `<tr><td>${esc(r[0])}</td><td style="width:32%">${r[1] === true ? "Cumpre" : r[1] === false ? "Não cumpre" : "—"}: ${esc(r[2])}</td></tr>`).join("")}</table>
      <h2>Ficha de Conceito (art. 58)</h2><table>${QUESITOS.map(([k, n]) => `<tr><td>${n}</td><td style="width:32%">${CONC[P.conceito.c[k]] ? CONC[P.conceito.c[k]][0] + " (" + CONC[P.conceito.c[k]][1] + ")" : "—"}</td></tr>`).join("")}
        <tr><th>Total / média</th><th>${P.conceito.ok ? P.conceito.soma + " / " + String(P.conceito.media.toFixed(1)).replace(".", ",") : "não preenchida"}</th></tr></table>
      <h2>Formulário de Avaliação de Reconhecimento Pessoal e Profissional (art. 61)</h2><table>${P.pts.map(([t, v]) => `<tr><td>${esc(t)}</td><td class="n">${String(v).replace(".", ",")}</td></tr>`).join("")}<tr><th>Total</th><th class="n">${String(P.total).replace(".", ",")}</th></tr></table>
      <p style="font-size:9pt;color:#444">Data de promoção: ${dBr(P.data)}. Envio da Ficha de Conceito à Comissão até ${dBr(P.prazoConceito)} (art. 58, §2º). Prova escrita, títulos e exame médico-ocupacional (art. 64) não constam deste documento. Tempo de serviço calculado a partir da admissão, descontadas licenças não remuneradas (art. 51, §7º: não conta tempo de outro cargo).</p>
      <div class="ass"><div>Diretor Administrativo<br>(membro secretário da Comissão)</div><div>Guarda Municipal</div></div>
      ${GMI.rodapeDoc(C.ME.nome || "")}</body></html>`);
    w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (_) { } }, 400);
  }
  window.GMI_PROMO = { bloco, ligar, calcular, CLASSES, tempo, txtT };
})();
