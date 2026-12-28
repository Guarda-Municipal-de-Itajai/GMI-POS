/* GMI – Gestão funcional (28/12/2026). Central › Pessoal › "Gestão funcional": a ficha funcional de cada guarda, gerida pelos diretores.
   Adm, Comandante e diretores (GMI.pode(ME,"gestaoFuncional")); as funcionalidades entram aos poucos, a pedido do comando.
   A lista de guardas vem de guardas/{matricula} (guardas.js) e os afastamentos de afastamentos/{id}: aqui só são mostrados.
   Firestore (só atrás do login; nada disto vai para o repositório – o repositório é público):
     fichaFuncional/{matricula}: { admissao:"AAAA-MM-DD", turma, escolaridade, lotacao, atualizadoPor, atualizadoUid, atualizadoEm }
     fichaFuncional/{matricula}/registros/{id}: { secao, data, titulo, numero, resultado, inicio, fim, carga, descricao,
         criadoPor, criadoUid, criadoEm, retirado:false }  – registro não se apaga nem se edita: "Retirar (erro)" marca retirado e guarda quem e por quê. */
(function () {
  "use strict";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const semAc = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const dBr = s => s ? String(s).slice(8, 10) + "/" + String(s).slice(5, 7) + "/" + String(s).slice(0, 4) : "";
  const hojeIso = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const dias = (a, b) => a && b ? Math.round((new Date(b + "T12:00") - new Date(a + "T12:00")) / 864e5) + 1 : 0;

  const COMPORT = ["Excelente", "Ótimo", "Muito bom", "Bom", "Regular", "Insuficiente"];
  const COR_C = { "Excelente": "#15803d", "Ótimo": "#15803d", "Muito bom": "#1d4ed8", "Bom": "#a16207", "Regular": "#c2410c", "Insuficiente": "#b91c1c" };
  const ESCOL = ["Ensino médio completo", "Ensino superior incompleto", "Ensino superior completo", "Pós-graduação", "Mestrado", "Doutorado"];
  /* seções da ficha: campos de cada registro. c = campos (data, titulo, numero, resultado, inicio, fim, carga, descricao); r = opções de resultado */
  const SEC = [
    { k: "comportamento", n: "Comportamento", ic: "👤", c: ["data", "resultado", "numero", "descricao"], r: COMPORT, rot: { resultado: "Classificação", numero: "Ato (nº)" } },
    { k: "formacao", n: "Formação", ic: "📖", c: ["titulo", "data", "carga", "descricao"], rot: { titulo: "Curso de formação / graduação", data: "Conclusão", descricao: "Instituição e observações" } },
    { k: "cursos", n: "Cursos", ic: "🎓", c: ["titulo", "data", "carga", "descricao"], rot: { titulo: "Curso", data: "Conclusão" } },
    { k: "qualificacoes", n: "Qualificações", ic: "🏅", c: ["titulo", "data", "fim", "descricao"], rot: { titulo: "Qualificação / habilitação", data: "Obtida em", fim: "Válida até" } },
    { k: "portarias", n: "Portarias", ic: "📄", c: ["numero", "data", "titulo", "descricao"], rot: { numero: "Portaria nº", titulo: "Assunto" } },
    { k: "toxicologico", n: "Toxicológico", ic: "🧪", c: ["data", "resultado", "descricao"], r: ["Negativo", "Positivo", "Pendente"], rot: { data: "Data do exame" } },
    { k: "psicologico", n: "Avaliação psicológica", ic: "🧠", c: ["data", "resultado", "descricao"], r: ["Apto", "Apto com restrição", "Inapto", "Pendente"], rot: { data: "Data da avaliação" } },
    { k: "taf", n: "Teste de aptidão física", ic: "🏃", c: ["data", "resultado", "descricao"], r: ["Apto", "Inapto", "Dispensado", "Pendente"], rot: { data: "Data do teste", descricao: "Índices e observações" } },
    { k: "afastamentos", n: "Afastamentos", ic: "🛏", leitura: true },
    { k: "designacao", n: "Atos de designação", ic: "📝", c: ["numero", "titulo", "inicio", "fim", "descricao"], rot: { numero: "Ato nº", titulo: "Função / designação", inicio: "A partir de", fim: "Até (se tiver)" } },
    { k: "elogios", n: "Elogios", ic: "👍", c: ["data", "titulo", "numero", "descricao"], rot: { titulo: "Elogio (quem concedeu)", numero: "Documento nº" } },
    { k: "punicao", n: "Punição", ic: "⚖", c: ["data", "resultado", "numero", "descricao"], r: ["Advertência", "Repreensão", "Suspensão", "Multa", "Outra"], rot: { resultado: "Tipo", numero: "Processo / portaria nº" } }
  ];
  const ROT = { data: "Data", titulo: "Título", numero: "Número", resultado: "Resultado", inicio: "Início", fim: "Término", carga: "Carga horária (h)", descricao: "Observações" };
  const AFAST = { ferias: "Férias", licenca_premio: "Licença prêmio", licenca_medica: "Licença médica / atestado", exonerado: "Exoneração" };

  const CSS = `.gf{color:#0b1b3f;background:#f4f6fb;border-radius:14px;padding:14px;font-size:14px}
.gf *{box-sizing:border-box}.gf h2{margin:0;font-size:20px;color:#001A67}.gf .mut{color:#5b6884}
.gf input,.gf select,.gf textarea{width:100%;padding:8px 10px;border:1px solid #c9d2e3;border-radius:8px;background:#fff;color:#0b1b3f;font:inherit}
.gf label{display:block;font-size:12px;font-weight:700;color:#5b6884;margin:8px 0 3px}
.gf button{font:inherit;font-weight:700;border:0;border-radius:8px;padding:8px 14px;background:#e6ebf5;color:#001A67;cursor:pointer;min-height:38px}
.gf button.pri{background:#001A67;color:#fff}.gf button.ouro{background:#F2C200;color:#001A67}.gf button.no{color:#b91c1c}
.gf .bar{display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin:10px 0}.gf .bar>div{flex:1;min-width:140px}
.gf .lay{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:14px;align-items:start}
@media(max-width:1000px){.gf .lay{grid-template-columns:1fr}}
.gf .cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px}
.gf .gcard{background:#fff;border:1px solid #dde3ef;border-radius:12px;padding:12px;cursor:pointer;display:flex;gap:10px;align-items:center;text-align:left;width:100%;min-height:0}
.gf .gcard.on{outline:3px solid #F2C200}.gf .gcard b{display:block;color:#001A67;line-height:1.2}
.gf .av{width:52px;height:52px;flex:none;border-radius:10px;background:#001A67;color:#F2C200;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:18px}
.gf .av.g{width:96px;height:110px;font-size:34px;border-radius:12px}
.gf .tag{display:inline-block;font-size:12px;font-weight:800;padding:2px 10px;border-radius:99px;color:#fff;margin-top:4px}
.gf .ficha{background:#fff;border:1px solid #dde3ef;border-radius:14px;padding:14px}
.gf .lista{position:sticky;top:8px;max-height:calc(100vh - 130px);overflow:auto;padding:3px}@media(max-width:1000px){.gf .lista{position:static;max-height:none}}
.gf .cab{display:flex;gap:14px;align-items:flex-start}.gf .info{display:grid;grid-template-columns:1fr 1fr;gap:6px 14px;flex:1}
.gf .info div span{display:block;font-size:12px;color:#5b6884}.gf .info div b{color:#0b1b3f}
.gf .res{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0 4px}.gf .res div{flex:1;min-width:130px;border-radius:10px;padding:8px 10px;background:#eef2fb}
.gf .res span{display:block;font-size:12px;color:#5b6884}
.gf details{border:1px solid #dde3ef;border-radius:10px;margin-top:8px;background:#fff}
.gf summary{cursor:pointer;padding:10px 12px;font-weight:800;color:#001A67;display:flex;gap:10px;align-items:center;list-style:none}
.gf summary::-webkit-details-marker{display:none}.gf summary .ic{width:32px;height:32px;border-radius:8px;background:#001A67;color:#fff;display:flex;align-items:center;justify-content:center;font-size:16px}
.gf summary .q{margin-left:auto;font-size:12px;color:#5b6884;font-weight:700}.gf details[open] summary{background:#001A67;color:#fff;border-radius:9px 9px 0 0}.gf details[open] summary .q{color:#c9d0e0}
.gf .sec{padding:10px 12px}.gf .reg{border-bottom:1px solid #eef1f7;padding:8px 0}.gf .reg:last-of-type{border-bottom:0}
.gf .g2{display:grid;grid-template-columns:1fr 1fr;gap:0 10px}.gf .err{color:#b91c1c;font-size:13px;min-height:0}
.gf .vazio{padding:30px;text-align:center;color:#5b6884}`;

  let C = null, G = [], FICHAS = {}, AFS = [], sel = null, REGS = [], unsubR = null, filtro = { q: "", comp: "", ord: "nome" }, ouvindo = false;
  const ini = n => String(n || "?").split(/\s+/).filter(Boolean).map(w => w[0]).filter((_, i, a) => i === 0 || i === a.length - 1).join("").toUpperCase();
  const tag = c => c ? `<span class="tag" style="background:${COR_C[c] || "#5b6884"}">${esc(c)}</span>` : `<span class="mut" style="font-size:12px">sem classificação</span>`;
  const ultimo = (regs, k) => regs.filter(r => r.secao === k && !r.retirado).sort((a, b) => String(b.data || b.inicio || "").localeCompare(String(a.data || a.inicio || "")) || (b.criadoEm || 0) - (a.criadoEm || 0))[0];
  const compDe = mat => (FICHAS[mat] || {}).comportamento || "";

  function ouvir() {
    if (ouvindo) return; ouvindo = true;
    C.db.collection("guardas").onSnapshot(s => { G = s.docs.map(d => ({ id: d.id, ...d.data() })); render(); }, e => { C.el.innerHTML = `<p class="err" style="padding:12px">Sem acesso à lista de guardas: ${esc(e.code || e.message)}</p>`; });
    C.db.collection("fichaFuncional").onSnapshot(s => { FICHAS = {}; s.forEach(d => FICHAS[d.id] = d.data()); render(); }, e => console.error("fichaFuncional: " + (e.code || e.message)));
    C.db.collection("afastamentos").onSnapshot(s => { AFS = s.docs.map(d => ({ id: d.id, ...d.data() })); renderCards(); if (sel) renderFicha(); }, () => { });
  }
  function lista() {
    const q = semAc(filtro.q).trim();
    const h = hojeIso();
    return G.filter(g => !AFS.some(a => a.matricula === g.id && a.tipo === "exonerado" && !a.cancelado && a.inicio && a.inicio <= h))
      .filter(g => !q || semAc(g.nome + " " + (g.nomeGuerra || "") + " " + g.id).includes(q))
      .filter(g => !filtro.comp || compDe(g.id) === filtro.comp)
      .sort((a, b) => filtro.ord === "admissao" ? String((FICHAS[a.id] || {}).admissao || "9").localeCompare(String((FICHAS[b.id] || {}).admissao || "9"))
        : filtro.ord === "matricula" ? String(a.id).localeCompare(String(b.id), "pt", { numeric: true }) : String(a.nome || "").localeCompare(String(b.nome || ""), "pt"));
  }
  function render() {
    if (!C) return;
    if (!C.el.querySelector(".gf")) {
      C.el.innerHTML = `<style>${CSS}</style><div class="gf"><div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><div style="flex:1"><h2>Gestão funcional</h2>
        <div class="mut">Ficha funcional de cada guarda. Só o comando e os diretores veem; os dados ficam só no sistema, atrás do login.</div></div></div>
        <div class="bar"><div style="flex:2"><label for="gfQ">Buscar</label><input id="gfQ" placeholder="Nome, nome de guerra ou matrícula"></div>
        <div><label for="gfOrd">Ordenar por</label><select id="gfOrd"><option value="nome">Nome</option><option value="matricula">Matrícula</option><option value="admissao">Data de admissão</option></select></div>
        <div><label for="gfComp">Comportamento</label><select id="gfComp"><option value="">Todos</option>${COMPORT.map(c => `<option>${c}</option>`).join("")}</select></div></div>
        <div class="lay"><div class="lista"><div class="mut" id="gfN" style="margin-bottom:6px"></div><div class="cards" id="gfCards"></div></div><div id="gfFicha"><div class="ficha vazio">Escolha um guarda para abrir a ficha funcional.</div></div></div></div>`;
      const q = C.el.querySelector("#gfQ"); q.oninput = () => { filtro.q = q.value; renderCards(); };
      C.el.querySelector("#gfOrd").onchange = e => { filtro.ord = e.target.value; renderCards(); };
      C.el.querySelector("#gfComp").onchange = e => { filtro.comp = e.target.value; renderCards(); };
    }
    renderCards(); if (sel) renderFicha();
  }
  function renderCards() {
    const L = lista(), box = C.el.querySelector("#gfCards"); if (!box) return;
    C.el.querySelector("#gfN").textContent = `${L.length} guarda(s)`;
    box.innerHTML = L.length ? L.map(g => { const f = FICHAS[g.id] || {}; return `<button type="button" class="gcard${sel === g.id ? " on" : ""}" data-gf="${esc(g.id)}"><div class="av">${esc(ini(g.nome))}</div>
      <div style="min-width:0"><b>${esc(g.nome || "")}</b><div class="mut" style="font-size:12px">Matrícula ${esc(g.id)}${f.admissao ? " · adm. " + dBr(f.admissao) : ""}</div>${tag(f.comportamento)}</div></button>`; }).join("")
      : `<div class="vazio">Nenhum guarda encontrado.</div>`;
    box.querySelectorAll("[data-gf]").forEach(b => b.onclick = () => abrir(b.dataset.gf));
  }
  function abrir(mat) {
    sel = mat; REGS = []; if (unsubR) unsubR();
    unsubR = C.db.collection("fichaFuncional").doc(mat).collection("registros").onSnapshot(s => { REGS = s.docs.map(d => ({ id: d.id, ...d.data() })); renderFicha(); },
      e => { const f = C.el.querySelector("#gfFicha"); if (f) f.innerHTML = `<div class="ficha err">Sem acesso à ficha: ${esc(e.code || e.message)}</div>`; });
    renderCards(); renderFicha();
    const f = C.el.querySelector("#gfFicha"); if (f && window.innerWidth < 1000) f.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  const abertas = new Set();
  function fichaHtml(g, f, impressao) {
    const tox = ultimo(REGS, "toxicologico"), psi = ultimo(REGS, "psicologico"), taf = ultimo(REGS, "taf");
    const afs = AFS.filter(a => a.matricula === g.id && !a.cancelado).sort((a, b) => String(b.inicio || "").localeCompare(String(a.inicio || "")));
    const secHtml = s => {
      if (s.leitura) return `${afs.length ? afs.map(a => `<div class="reg"><b>${esc(AFAST[a.tipo] || a.tipo)}</b><div class="mut">Início ${dBr(a.inicio)}${a.fim ? " · término " + dBr(a.fim) + " · " + dias(a.inicio, a.fim) + " dia(s)" : " · sem data de término"}${a.obs ? " · " + esc(a.obs) : ""}</div></div>`).join("") : '<p class="mut">Nenhum afastamento registrado.</p>'}
        ${impressao ? "" : '<p class="mut" style="font-size:12px;margin:6px 0 0">Os afastamentos são registrados em Pessoal › Guardas e afastamentos (pelo Diretor Administrativo).</p>'}`;
      const R = REGS.filter(r => r.secao === s.k && !r.retirado).sort((a, b) => String(b.data || b.inicio || "").localeCompare(String(a.data || a.inicio || "")));
      const rot = c => (s.rot && s.rot[c]) || ROT[c];
      return (R.length ? R.map(r => `<div class="reg"><div style="display:flex;gap:8px;align-items:baseline"><b style="flex:1">${esc(r.titulo || r.resultado || (r.numero ? rot("numero") + " " + r.numero : s.n))}</b><span class="mut" style="font-size:12px">${dBr(r.data || r.inicio)}</span></div>
        <div class="mut" style="font-size:13px">${[r.titulo && r.resultado ? rot("resultado") + ": " + esc(r.resultado) : "", r.numero && (r.titulo || r.resultado) ? rot("numero") + " " + esc(r.numero) : "", r.carga ? esc(r.carga) + " h" : "",
          r.inicio && r.data ? "" : "", r.fim ? rot("fim") + " " + dBr(r.fim) : "", r.inicio && r.fim ? dias(r.inicio, r.fim) + " dia(s)" : ""].filter(Boolean).join(" · ")}</div>
        ${r.descricao ? `<div style="font-size:13px;white-space:pre-wrap">${esc(r.descricao)}</div>` : ""}
        ${impressao ? "" : `<div class="mut" style="font-size:11.5px">lançado por ${esc(r.criadoPor || "")} em ${new Date(r.criadoEm || 0).toLocaleDateString("pt-BR")} <button type="button" class="no" data-gfret="${esc(r.id)}" style="min-height:26px;padding:2px 8px;font-size:11.5px;background:none">Retirar (erro)</button></div>`}</div>`).join("")
        : '<p class="mut">Nenhum registro.</p>')
        + (impressao ? "" : `<button type="button" data-gfadd="${s.k}" style="margin-top:6px">+ Adicionar</button><div data-gfform="${s.k}" hidden style="margin-top:6px;background:#f4f6fb;border-radius:10px;padding:8px 10px">
          <div class="g2">${s.c.map(c => `<div style="${c === "descricao" || c === "titulo" ? "grid-column:1/-1" : ""}"><label>${esc(rot(c))}</label>${c === "resultado" ? `<select data-c="resultado"><option value=""></option>${s.r.map(o => `<option>${esc(o)}</option>`).join("")}</select>`
            : c === "descricao" ? `<textarea data-c="descricao" rows="2" maxlength="1500"></textarea>` : `<input data-c="${c}" ${["data", "inicio", "fim"].includes(c) ? 'type="date"' : c === "carga" ? 'inputmode="numeric" maxlength="5"' : 'maxlength="200"'}>`}</div>`).join("")}</div>
          <div class="err" data-gferr></div><div style="display:flex;gap:6px;margin-top:6px"><button type="button" class="pri" data-gfsalva="${s.k}">Salvar</button><button type="button" data-gfcancela="${s.k}">Cancelar</button></div></div>`);
    };
    const nReg = s => s.leitura ? afs.length : REGS.filter(r => r.secao === s.k && !r.retirado).length;
    return `<div class="cab"><div class="av g">${esc(ini(g.nome))}</div><div style="flex:1;min-width:0"><h2 style="font-size:19px">${esc(g.nome || "")}</h2>
      <div class="mut" style="margin-bottom:8px">${g.nomeGuerra ? "GM " + esc(g.nomeGuerra) + " · " : ""}Matrícula ${esc(g.id)}${g.cargo ? " · " + esc(g.cargo) : ""}</div>
      <div class="info"><div><span>Admissão</span><b>${dBr(f.admissao) || "—"}</b></div><div><span>Turma</span><b>${esc(f.turma || "—")}</b></div>
      <div><span>Maior escolaridade</span><b>${esc(f.escolaridade || "—")}</b></div><div><span>Comportamento</span>${tag(f.comportamento)}</div>
      ${f.lotacao ? `<div><span>Lotação</span><b>${esc(f.lotacao)}</b></div>` : ""}</div></div></div>
      ${impressao ? "" : `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px"><button type="button" id="gfEd">✏ Editar dados</button><button type="button" class="pri" id="gfImp">🖨 Imprimir</button><button type="button" class="ouro" id="gfPdf">Exportar PDF</button></div>
      <div id="gfEdBox" hidden style="margin-top:8px;background:#f4f6fb;border-radius:10px;padding:8px 10px"><div class="g2">
        <div><label>Admissão</label><input type="date" id="gfAdm" value="${esc(f.admissao || "")}"></div><div><label>Turma</label><input id="gfTur" maxlength="40" value="${esc(f.turma || "")}"></div>
        <div><label>Maior escolaridade</label><select id="gfEsc"><option value=""></option>${ESCOL.map(e => `<option ${e === f.escolaridade ? "selected" : ""}>${e}</option>`).join("")}</select></div>
        <div><label>Lotação</label><input id="gfLot" maxlength="80" value="${esc(f.lotacao || "")}"></div></div>
        <p class="mut" style="font-size:12px;margin:6px 0 0">O comportamento vem do último registro na seção "Comportamento".</p>
        <div class="err" id="gfEdErr"></div><div style="display:flex;gap:6px;margin-top:6px"><button type="button" class="pri" id="gfEdS">Salvar</button><button type="button" id="gfEdC">Cancelar</button></div></div>`}
      <div class="res"><div><span>Toxicológico</span><b>${tox ? esc(tox.resultado || "—") + " · " + dBr(tox.data) : "—"}</b></div><div><span>Avaliação psicológica</span><b>${psi ? esc(psi.resultado || "—") + " · " + dBr(psi.data) : "—"}</b></div>
        <div><span>Aptidão física</span><b>${taf ? esc(taf.resultado || "—") + " · " + dBr(taf.data) : "—"}</b></div></div>
      ${SEC.map((s, i) => `<details data-gfsec="${s.k}" ${impressao || abertas.has(s.k) ? "open" : ""}><summary><span class="ic">${s.ic}</span>${i + 1}. ${esc(s.n.toUpperCase())}<span class="q">${nReg(s) || ""}</span></summary><div class="sec">${secHtml(s)}</div></details>`).join("")}`;
  }
  function renderFicha() {
    const box = C.el.querySelector("#gfFicha"), g = G.find(x => x.id === sel); if (!box) return;
    if (!g) { box.innerHTML = '<div class="ficha vazio">Escolha um guarda para abrir a ficha funcional.</div>'; return; }
    const f = FICHAS[g.id] || {}, ed = box.querySelector("#gfEdBox"), edAberto = ed && !ed.hidden;
    if (box.querySelector('[data-gfform]:not([hidden])')) return;   // não redesenha com um formulário aberto (perderia o que foi digitado)
    box.innerHTML = `<div class="ficha">${fichaHtml(g, f, false)}</div>`;
    const $ = s => box.querySelector(s);
    box.querySelectorAll("details").forEach(d => d.addEventListener("toggle", () => { if (d.open) abertas.add(d.dataset.gfsec); else abertas.delete(d.dataset.gfsec); }));
    if (edAberto) $("#gfEdBox").hidden = false;
    $("#gfEd").onclick = () => { $("#gfEdBox").hidden = !$("#gfEdBox").hidden; };
    $("#gfEdC").onclick = () => { $("#gfEdBox").hidden = true; };
    $("#gfEdS").onclick = async e => { e.target.disabled = true;
      try { await C.db.collection("fichaFuncional").doc(g.id).set({ admissao: $("#gfAdm").value, turma: $("#gfTur").value.trim(), escolaridade: $("#gfEsc").value, lotacao: $("#gfLot").value.trim(),
          atualizadoPor: C.ME.nome || "", atualizadoUid: C.ME.uid, atualizadoEm: Date.now() }, { merge: true }); $("#gfEdBox").hidden = true; renderFicha(); }
      catch (err) { $("#gfEdErr").textContent = "Não foi possível salvar: " + (err.code || err.message); e.target.disabled = false; } };
    $("#gfImp").onclick = () => imprimir(g, f); $("#gfPdf").onclick = () => imprimir(g, f, true);
    box.querySelectorAll("[data-gfadd]").forEach(b => b.onclick = () => { const fm = box.querySelector(`[data-gfform="${b.dataset.gfadd}"]`); fm.hidden = false; b.hidden = true; const i = fm.querySelector("input,select,textarea"); if (i) i.focus(); });
    box.querySelectorAll("[data-gfcancela]").forEach(b => b.onclick = () => { box.querySelector(`[data-gfform="${b.dataset.gfcancela}"]`).hidden = true; renderFicha(); });
    box.querySelectorAll("[data-gfsalva]").forEach(b => b.onclick = async () => {
      const k = b.dataset.gfsalva, s = SEC.find(x => x.k === k), fm = box.querySelector(`[data-gfform="${k}"]`), er = fm.querySelector("[data-gferr]"), v = {};
      fm.querySelectorAll("[data-c]").forEach(i => v[i.dataset.c] = String(i.value || "").trim());
      const quando = v.data || v.inicio;
      if (s.c.includes("data") && !v.data) { er.textContent = "Informe a data."; return; }
      if (s.c.includes("inicio") && !v.inicio) { er.textContent = "Informe a data de início."; return; }
      if (s.c.includes("resultado") && !v.resultado) { er.textContent = `Escolha: ${(s.rot && s.rot.resultado) || "resultado"}.`; return; }
      if (s.c.includes("titulo") && !v.titulo && !s.c.includes("resultado")) { er.textContent = `Preencha: ${(s.rot && s.rot.titulo) || "título"}.`; return; }
      if (quando && quando > hojeIso() && k !== "qualificacoes") { er.textContent = "A data não pode ser no futuro."; return; }
      if (v.fim && quando && v.fim < quando) { er.textContent = "O término não pode ser antes do início."; return; }
      b.disabled = true;
      try {
        await C.db.collection("fichaFuncional").doc(g.id).collection("registros").add({ secao: k, ...v, criadoPor: C.ME.nome || "", criadoUid: C.ME.uid, criadoEm: Date.now(), retirado: false });
        /* o comportamento do cabeçalho acompanha o registro mais recente da seção */
        if (k === "comportamento") { const ult = ultimo([...REGS, { secao: k, data: v.data, resultado: v.resultado, criadoEm: Date.now() }], k);
          await C.db.collection("fichaFuncional").doc(g.id).set({ comportamento: ult.resultado || "", atualizadoPor: C.ME.nome || "", atualizadoUid: C.ME.uid, atualizadoEm: Date.now() }, { merge: true }); }
        fm.hidden = true; renderFicha();
      } catch (err) { er.textContent = "Não foi possível salvar: " + (err.code || err.message); b.disabled = false; }
    });
    box.querySelectorAll("[data-gfret]").forEach(b => b.onclick = async () => {
      const r = REGS.find(x => x.id === b.dataset.gfret); if (!r) return;
      const mot = prompt("Retirar este registro da ficha? Ele não é apagado: fica guardado como retirado, com o seu nome.\n\nMotivo:"); if (mot == null) return;
      try { await C.db.collection("fichaFuncional").doc(g.id).collection("registros").doc(r.id).update({ retirado: true, retiradoPor: C.ME.nome || "", retiradoUid: C.ME.uid, retiradoEm: Date.now(), motivoRetirada: String(mot).trim().slice(0, 300) });
        if (r.secao === "comportamento") { const ult = ultimo(REGS.filter(x => x.id !== r.id), "comportamento");
          await C.db.collection("fichaFuncional").doc(g.id).set({ comportamento: ult ? ult.resultado || "" : "", atualizadoPor: C.ME.nome || "", atualizadoUid: C.ME.uid, atualizadoEm: Date.now() }, { merge: true }); } }
      catch (err) { alert("Não foi possível retirar: " + (err.code || err.message)); }
    });
  }
  /* Imprimir / PDF: abre a ficha numa janela própria, com todas as seções abertas; "Exportar PDF" é a mesma tela com "Salvar como PDF" na impressão */
  function imprimir(g, f, pdf) {
    const w = window.open("", "_blank"); if (!w) { alert("Libere as janelas (pop-ups) deste site para imprimir."); return; }
    w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Ficha funcional – matrícula ${esc(g.id)}</title><style>${CSS}
      body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#fff}.gf{background:#fff;padding:0}.gf .ficha{border:0;position:static;padding:0}
      .topo{background:#001A67;color:#fff;padding:14px 18px;border-bottom:4px solid #F2C200;display:flex;justify-content:space-between;align-items:center}.topo b{font-size:20px}.topo span{color:#F2C200;font-weight:700}
      .gf details{break-inside:avoid}.rod{margin-top:16px;border-top:1px solid #dde3ef;padding-top:6px;font-size:11px;color:#5b6884}
      @page{margin:12mm}@media print{.dica{display:none}}</style></head><body>
      <div class="topo"><div><b>Ficha Funcional</b><br><span>Guarda Municipal de Itajaí</span></div><div style="font-size:12px;text-align:right">Documento restrito<br>${new Date().toLocaleString("pt-BR")}</div></div>
      ${pdf ? '<p class="dica" style="background:#fff7d6;margin:10px 18px;padding:8px 12px;border-radius:8px;font-size:13px">Para o PDF: na janela de impressão, escolha <b>Salvar como PDF</b> no destino.</p>' : ""}
      <div class="gf" style="padding:14px 18px"><div class="ficha">${fichaHtml(g, f, true)}</div>
      <div class="rod">Emitido por ${esc(C.ME.nome || "")} pelo Sistema GMI. Contém dados pessoais e funcionais: uso restrito ao serviço.</div></div></body></html>`);
    w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (_) { } }, 400);
  }
  function central(ctx) { C = ctx; if (!C || !C.el) return null; ouvir(); render(); return { recarregar: render }; }
  window.GMI_GF = { central, SEC };
})();
