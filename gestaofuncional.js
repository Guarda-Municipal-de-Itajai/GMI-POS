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
    { k: "cursos", n: "Cursos", ic: "🎓", c: ["titulo", "data", "fim", "carga", "descricao"], rot: { titulo: "Curso", data: "Conclusão", fim: "Válido até (se tiver)" } },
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
  /* ---------- Vencimentos (29/12): toxicológico, psicológico e TAF valem 12 meses a partir do exame; qualificação até a "Válida até".
     O resumo fica em fichaFuncional/{mat}.venc, recalculado a cada lançamento ou retirada, para a lista mostrar tudo sem abrir ficha por ficha. */
  const VALIDADE_MESES = { toxicologico: 12, psicologico: 12, taf: 12 }, AVISO_DIAS = 60;
  const NOME_V = { curso: "Curso",  toxicologico: "Toxicológico", psicologico: "Avaliação psicológica", taf: "Teste de aptidão física", qualificacao: "Qualificação / curso" };
  const maisMeses = (iso, m) => { const d = new Date(iso + "T12:00"); d.setMonth(d.getMonth() + m); return d.toISOString().slice(0, 10); };
  function calcVenc(regs) { const v = {}, ok = regs.filter(r => !r.retirado);
    Object.keys(VALIDADE_MESES).forEach(k => { const u = ok.filter(r => r.secao === k && r.data).sort((a, b) => String(b.data).localeCompare(String(a.data)))[0]; if (u) v[k] = maisMeses(u.data, VALIDADE_MESES[k]); });
    const q = ok.filter(r => (r.secao === "qualificacoes" || r.secao === "cursos") && r.fim).sort((a, b) => String(a.fim).localeCompare(String(b.fim)));
    const prox = q.find(r => r.fim >= hojeIso()) || q[q.length - 1]; if (prox) v.qualificacao = { data: prox.fim, titulo: String(prox.titulo || "").slice(0, 80) };
    return v; }
  const dataV = x => typeof x === "string" ? x : x && x.data;
  function alertasVenc(f) { const h = hojeIso(), lim = new Date(Date.now() + AVISO_DIAS * 864e5).toISOString().slice(0, 10), L = [];
    Object.entries((f && f.venc) || {}).forEach(([k, x]) => { const d = dataV(x); if (d && d <= lim) L.push({ k, d, vencido: d < h, titulo: x && x.titulo }); });
    return L.sort((a, b) => a.d.localeCompare(b.d)); }
  async function salvarVenc(mat, regs) { try { await C.db.collection("fichaFuncional").doc(mat).set({ venc: calcVenc(regs), atualizadoPor: C.ME.nome || "", atualizadoUid: C.ME.uid, atualizadoEm: Date.now() }, { merge: true }); } catch (e) { console.error("vencimentos: " + (e.code || e.message)); } }
  /* ---------- Anexos (PDF de portaria, laudo…): em pedaços em registros/{id}/partes, como nos Documentos ---------- */
  const PARTE = 700000, MAX_ANEXO = 4 * 1024 * 1024;
  const lerB64 = arq => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = rej; r.readAsDataURL(arq); });
  async function abrirAnexo(mat, r, b) { const w = window.open("", "_blank"); if (b) b.disabled = true;
    try { const sn = await C.db.collection("fichaFuncional").doc(mat).collection("registros").doc(r.id).collection("partes").get(); const b64 = sn.docs.sort((a, c) => a.id.localeCompare(c.id)).map(d => d.data().b64).join("");
      const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([u8], { type: "application/pdf" })); if (w) w.location = url; else location.href = url; }
    catch (e) { if (w) w.close(); alert("Não foi possível abrir o anexo: " + (e.code || e.message)); } finally { if (b) b.disabled = false; } }
  /* ---------- Foto do guarda: reduzida no computador (320 px, JPEG) e guardada na ficha ---------- */
  function reduzirFoto(arq) { return new Promise((res, rej) => { const im = new Image(); im.onload = () => { const L = 320, k = Math.min(1, L / Math.max(im.width, im.height)), c = document.createElement("canvas");
    c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(im.src); res(c.toDataURL("image/jpeg", 0.82)); }; im.onerror = rej; im.src = URL.createObjectURL(arq); }); }
  const avatar = (g, f, cls) => f && f.foto ? `<img class="av ${cls || ""}" src="${esc(f.foto)}" alt="Foto de ${esc(g.nome || "")}" style="object-fit:cover;padding:0">` : `<div class="av ${cls || ""}">${esc(ini(g.nome))}</div>`;
  const AFAST = { ferias: "Férias", licenca_premio: "Licença prêmio", licenca_medica: "Licença médica / atestado", licenca_maternidade: "Licença maternidade",
    licenca_paternidade: "Licença paternidade", licenca_luto: "Licença luto (nojo)", licenca_matrimonio: "Licença matrimônio (gala)", licenca_nao_remunerada: "Licença não remunerada", exonerado: "Exoneração" };

  const CSS = `.gf{color:#0b1b3f;background:#f4f6fb;border-radius:14px;padding:14px;font-size:14px}
.gf *{box-sizing:border-box}.gf h2{margin:0;font-size:20px;color:#001A67}.gf .mut{color:#5b6884}
.gf input,.gf select,.gf textarea{width:100%;padding:8px 10px;border:1px solid #c9d2e3;border-radius:8px;background:#fff;color:#0b1b3f;font:inherit}
.gf label{display:block;font-size:12px;font-weight:700;color:#5b6884;margin:8px 0 3px}
.gf button{font:inherit;font-weight:700;border:0;border-radius:8px;padding:8px 14px;background:#e6ebf5;color:#001A67;cursor:pointer;min-height:38px}
.gf button.pri{background:#001A67;color:#fff}.gf button.ouro{background:#F2C200;color:#001A67}.gf button.no{color:#b91c1c}
.gf .bar{display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin:10px 0;height:auto;overflow:visible;background:none;border-radius:0}.gf .bar>div{flex:1;min-width:140px}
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
.gf .info div span:not(.tag){display:block;font-size:12px;color:#5b6884}.gf .info div .tag{display:inline-block;color:#fff;font-size:12px}.gf .info div b{color:#0b1b3f}
.gf .res{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0 4px}.gf .res div{flex:1;min-width:130px;border-radius:10px;padding:8px 10px;background:#eef2fb}
.gf .res span{display:block;font-size:12px;color:#5b6884}
.gf details{border:1px solid #dde3ef;border-radius:10px;margin-top:8px;background:#fff}
.gf summary{cursor:pointer;padding:10px 12px;font-weight:800;color:#001A67;display:flex;gap:10px;align-items:center;list-style:none}
.gf summary::-webkit-details-marker{display:none}.gf summary .ic{width:32px;height:32px;border-radius:8px;background:#001A67;color:#fff;display:flex;align-items:center;justify-content:center;font-size:16px}
.gf summary .q{margin-left:auto;font-size:12px;color:#5b6884;font-weight:700}.gf details[open] summary{background:#001A67;color:#fff;border-radius:9px 9px 0 0}.gf details[open] summary .q{color:#c9d0e0}
.gf .sec{padding:10px 12px}.gf .reg{border-bottom:1px solid #eef1f7;padding:8px 0}.gf .reg:last-of-type{border-bottom:0}
.gf .g2{display:grid;grid-template-columns:1fr 1fr;gap:0 10px}.gf .err{color:#b91c1c;font-size:13px;min-height:0}
.gf .vazio{padding:30px;text-align:center;color:#5b6884}`;

  let CURG = [], PES = null, ANT = { lista: {} }, antPrev = null, C = null, G = [], FICHAS = {}, AFS = [], sel = null, REGS = [], unsubR = null, filtro = { q: "", comp: "", ord: "nome", exo: false }, ouvindo = false;
  const ini = n => String(n || "?").split(/\s+/).filter(Boolean).map(w => w[0]).filter((_, i, a) => i === 0 || i === a.length - 1).join("").toUpperCase();
  const tag = c => c ? `<span class="tag" style="background:${COR_C[c] || "#5b6884"}">${esc(c)}</span>` : `<span class="mut" style="font-size:12px">sem classificação</span>`;
  const ultimo = (regs, k) => regs.filter(r => r.secao === k && !r.retirado).sort((a, b) => String(b.data || b.inicio || "").localeCompare(String(a.data || a.inicio || "")) || (b.criadoEm || 0) - (a.criadoEm || 0))[0];
  const compDe = mat => (FICHAS[mat] || {}).comportamento || "";

  function ouvir() {
    if (ouvindo) return; ouvindo = true;
    C.db.collection("guardas").onSnapshot(s => { G = s.docs.map(d => ({ id: d.id, ...d.data() })); gOk = true; sincAnt(); render(); }, e => { C.el.innerHTML = `<p class="err" style="padding:12px">Sem acesso à lista de guardas: ${esc(e.code || e.message)}</p>`; });
    C.db.collection("fichaFuncional").onSnapshot(s => { FICHAS = {}; s.forEach(d => FICHAS[d.id] = d.data()); render(); }, e => console.error("fichaFuncional: " + (e.code || e.message)));
    C.db.collection("config").doc("antiguidade").onSnapshot(d => { ANT = d.exists ? d.data() : { lista: {} }; if (!ANT.lista) ANT.lista = {}; antOk = true; sincAnt(); renderCards(); if (sel) renderFicha(); renderAnt(); }, () => { });
    C.db.collection("afastamentos").onSnapshot(s => { AFS = s.docs.map(d => ({ id: d.id, ...d.data() })); afsOk = true; sincAnt(); renderCards(); if (sel) renderFicha(); }, () => { });
  }
  const ehExo = (mat, h) => AFS.some(a => a.matricula === mat && a.tipo === "exonerado" && !a.cancelado && a.inicio && a.inicio <= (h || hojeIso()));
  function lista() {
    const q = semAc(filtro.q).trim();
    const h = hojeIso();
    return G.filter(g => ehExo(g.id, h) === !!filtro.exo)   // exonerados: lista à parte
      .filter(g => !q || semAc(g.nome + " " + (g.nomeGuerra || "") + " " + g.id).includes(q))
      .filter(g => !filtro.comp || (filtro.comp === "__venc" ? alertasVenc(FICHAS[g.id]).length > 0 : compDe(g.id) === filtro.comp))
      .sort((a, b) => filtro.ord === "antiguidade" ? (antPos(a.id) || 9999) - (antPos(b.id) || 9999) : filtro.ord === "admissao" ? String((FICHAS[a.id] || {}).admissao || "9").localeCompare(String((FICHAS[b.id] || {}).admissao || "9"))
        : filtro.ord === "matricula" ? String(a.id).localeCompare(String(b.id), "pt", { numeric: true }) : String(a.nome || "").localeCompare(String(b.nome || ""), "pt"));
  }
  /* ---------- Lista de antiguidade (29/12/2026): a posição de cada guarda pela matrícula, em config/antiguidade { lista: {matrícula: posição} }.
     Importada aqui do PDF ou do texto da planilha; os nomes do arquivo só aparecem na conferência e não são gravados.
     Usada no desempate das horas extras contingenciais (horasextras.js). */
  const antPos = mat => +(ANT.lista || {})[String(mat).replace(/\D/g, "")] || 0;
  /* numeração sem buracos (29/12/2026): exonerados e quem não está na lista de guardas ficam fora, e os demais são
     renumerados de 1 até o último, na ordem da lista importada. "original" guarda a posição do PDF para refazer a conta
     quando alguém for exonerado depois (ou a exoneração for cancelada). */
  let afsOk = false, gOk = false, antOk = false, antGravando = false;
  function renumerar(orig) {
    const ids = new Set(G.map(g => String(g.id))), h = hojeIso(), out = {};
    Object.entries(orig || {}).filter(([m]) => ids.has(m) && !ehExo(m, h)).sort((a, b) => a[1] - b[1]).forEach(([m], i) => { out[m] = i + 1; });
    return out;
  }
  const mesma = (a, b) => { const ka = Object.keys(a || {}), kb = Object.keys(b || {}); return ka.length === kb.length && ka.every(k => +a[k] === +b[k]); };
  function sincAnt() {
    if (!afsOk || !gOk || !antOk || antGravando || !C || !G.length || !GMI.pode(C.ME, "gestaoFuncional")) return;
    const base = ANT.original || ANT.lista; if (!base || !Object.keys(base).length) return;
    const nova = renumerar(base); if (mesma(nova, ANT.lista) && ANT.original) return;
    antGravando = true;
    C.db.collection("config").doc("antiguidade").set({ lista: nova, original: base, total: Object.keys(nova).length, em: Date.now(), por: C.ME.nome || "", porUid: C.ME.uid })
      .catch(() => { }).finally(() => { antGravando = false; });
  }
  const PDFJS = new URL("lib/pdfjs/pdf.min.mjs", location.href).href, PDFJS_W = new URL("lib/pdfjs/pdf.worker.min.mjs", location.href).href;
  let pdfjsP = null;
  const pdfjs = () => pdfjsP || (pdfjsP = import(PDFJS).then(m => { m.GlobalWorkerOptions.workerSrc = PDFJS_W; return m; }));
  async function textoPDF(buf) { const lib = await pdfjs(), doc = await lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise; let t = "";
    for (let p = 1; p <= Math.min(doc.numPages, 20); p++) { const tc = await (await doc.getPage(p)).getTextContent(); for (const it of tc.items) t += it.str + (it.hasEOL ? "\n" : " "); t += "\n"; } return t; }
  /* cada linha: posição, nome e matrícula (6 a 8 dígitos); a posição é o primeiro número da linha */
  function lerAnt(txt) { const out = [], vistos = new Set();
    String(txt || "").split(/\n+/).forEach(l => { const m = l.trim().match(/^(\d{1,3})\s+(.+?)\s+(\d{6,8})(?:\s|$)/); if (!m) return; const pos = +m[1], mat = m[3];
      if (!pos || vistos.has(mat)) return; vistos.add(mat); out.push({ pos, nome: m[2].replace(/\s+/g, " ").trim(), mat }); });
    return out.sort((a, b) => a.pos - b.pos); }
  function renderAnt() {
    const box = C && C.el.querySelector("#gfAnt"); if (!box || box.hidden) return;
    const n = Object.keys(ANT.lista || {}).length, conhecidos = new Set(G.map(g => String(g.id)));
    let h = `<h2 style="font-size:17px">Lista de antiguidade</h2><p class="mut" style="margin:2px 0 10px">${n ? `${n} guardas na lista (numerados de 1 a ${n}, sem os exonerados), atualizada em ${new Date(ANT.em || 0).toLocaleDateString("pt-BR")}${ANT.por ? " por " + esc(ANT.por) : ""}.` : "Nenhuma lista cadastrada ainda."} Usada no desempate das horas extras contingenciais. Ficam gravadas só a matrícula e a posição.</p>
      ${n ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin:0 0 10px"><button type="button" class="pri" id="gfAntV">Ver e imprimir a lista atual (1 a ${n})</button></div>` : ""}
      <div class="bar" style="margin:0"><div><label for="gfAntF">Arquivo (PDF da planilha)</label><input id="gfAntF" type="file" accept="application/pdf,.pdf"></div><div style="flex:2"><label for="gfAntT">ou cole o texto (posição, nome e matrícula por linha)</label><textarea id="gfAntT" rows="2"></textarea></div><button type="button" class="pri" id="gfAntL">Ler</button></div><div class="err" id="gfAntE"></div>`;
    if (antPrev) { const fora = antPrev.filter(x => !conhecidos.has(x.mat)), nv = (() => { const o = {}; antPrev.forEach(x => o[x.mat] = x.pos); return renumerar(o); })(), nExo = antPrev.filter(x => conhecidos.has(x.mat) && ehExo(x.mat)).length;
      h += `<p style="margin:10px 0 6px"><b>${antPrev.length} guardas lidos.</b> ${fora.length ? `<span style="color:#b45309">${fora.length} matrícula(s) não estão na lista de guardas (confira):</span>` : "Todas as matrículas estão na lista de guardas."} ${nExo ? `${nExo} exonerado(s) ficam fora.` : ""} <b>A numeração fica de 1 a ${Object.keys(nv).length}, sem pular.</b></p>
        <div style="max-height:320px;overflow:auto;border:1px solid #dde3ef;border-radius:10px"><table style="width:100%;border-collapse:collapse;font-size:13px">${antPrev.map(x => `<tr style="border-bottom:1px solid #eef1f7${conhecidos.has(x.mat) ? "" : ";background:#fff7e6"}"><td style="padding:5px 8px;width:50px"><b>${nv[x.mat] ? nv[x.mat] + "º" : "—"}</b></td><td style="padding:5px 8px">${esc(x.nome)}</td><td style="padding:5px 8px">${esc(x.mat)}</td><td style="padding:5px 8px;color:#5b6884">${nv[x.mat] ? "" : ehExo(x.mat) ? "exonerado: fica fora" : "fora da lista de guardas"}</td></tr>`).join("")}</table></div>
        <div style="display:flex;gap:6px;margin-top:10px"><button type="button" class="pri" id="gfAntS">Salvar esta lista</button><button type="button" id="gfAntC">Cancelar</button></div>`; }
    box.innerHTML = h;
    const $ = q => box.querySelector(q);
    $("#gfAntL").onclick = async () => { $("#gfAntE").textContent = "Lendo…";
      try { const f = $("#gfAntF").files[0]; const txt = (f ? await textoPDF(await f.arrayBuffer()) : "") + "\n" + $("#gfAntT").value; const L = lerAnt(txt);
        if (!L.length) { $("#gfAntE").textContent = "Não achei linhas com posição, nome e matrícula."; return; } antPrev = L; renderAnt(); }
      catch (e) { $("#gfAntE").textContent = "Não foi possível ler: " + (e.message || e); } };
    if ($("#gfAntV")) $("#gfAntV").onclick = imprimirAnt;
    if ($("#gfAntC")) $("#gfAntC").onclick = () => { antPrev = null; renderAnt(); };
    if ($("#gfAntS")) $("#gfAntS").onclick = async e => { e.target.disabled = true; const original = {}; antPrev.forEach(x => original[x.mat] = x.pos); const lista = renumerar(original);
      try { await C.db.collection("config").doc("antiguidade").set({ lista, original, total: Object.keys(lista).length, em: Date.now(), por: C.ME.nome || "", porUid: C.ME.uid });
        antPrev = null; renderAnt(); } catch (err) { $("#gfAntE").textContent = "Não foi possível salvar: " + (err.code || err.message); e.target.disabled = false; } };
  }
  function render() {
    if (!C) return;
    if (!C.el.querySelector(".gf")) {
      C.el.innerHTML = `<style>${CSS}</style><div class="gf"><div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><div style="flex:1"><h2>Gestão funcional</h2>
        <div class="mut">Ficha funcional de cada guarda. Só o comando e os diretores veem; os dados ficam só no sistema, atrás do login.</div></div><button type="button" id="gfAntB">Lista de antiguidade</button><button type="button" id="gfExB">Lançar exames em lote</button>${C.ME.role === "comando" ? `<label style="margin:0;display:inline-flex;align-items:center;gap:6px;cursor:pointer;border:1px solid #dde3ef;border-radius:10px;padding:8px 12px;font-weight:700">📥 Importar planilha (.json)<input type="file" id="gfImpPl" accept=".json,application/json" style="display:none"></label>` : ""}</div><div id="gfImpOut" class="mut" style="margin-top:6px"></div>
        <div id="gfEx" hidden style="background:#fff;border:1px solid #dde3ef;border-radius:14px;padding:14px;margin-top:10px"></div><div id="gfAnt" hidden style="background:#fff;border:1px solid #dde3ef;border-radius:14px;padding:14px;margin-top:10px"></div>
        <div class="bar"><div style="flex:2"><label for="gfQ">Buscar</label><input id="gfQ" placeholder="Nome, nome de guerra ou matrícula"></div>
        <div><label for="gfOrd">Ordenar por</label><select id="gfOrd"><option value="nome">Nome</option><option value="matricula">Matrícula</option><option value="admissao">Data de admissão</option><option value="antiguidade">Antiguidade</option></select></div>
        <div><label for="gfComp">Comportamento</label><select id="gfComp"><option value="">Todos</option><option value="__venc">Com vencimento (60 dias)</option>${COMPORT.map(c => `<option>${c}</option>`).join("")}</select></div></div>
        <div class="lay"><div class="lista"><div class="mut" id="gfN" style="margin-bottom:6px"></div><div class="cards" id="gfCards"></div></div><div id="gfFicha"><div class="ficha vazio">Escolha um guarda para abrir a ficha funcional.</div></div></div></div>`;
      const q = C.el.querySelector("#gfQ"); q.oninput = () => { filtro.q = q.value; renderCards(); };
      C.el.querySelector("#gfOrd").onchange = e => { filtro.ord = e.target.value; renderCards(); };
      C.el.querySelector("#gfComp").onchange = e => { filtro.comp = e.target.value; renderCards(); };
      { const ip = C.el.querySelector("#gfImpPl"); if (ip) ip.onchange = () => { const a = ip.files[0]; ip.value = ""; if (a) importarPlanilha(a, C.el.querySelector("#gfImpOut")); }; }
      C.el.querySelector("#gfExB").onclick = () => { const b = C.el.querySelector("#gfEx"); b.hidden = !b.hidden; if (!b.hidden) renderExames(); };
      C.el.querySelector("#gfAntB").onclick = () => { const b = C.el.querySelector("#gfAnt"); b.hidden = !b.hidden; renderAnt(); };
    }
    renderCards(); if (sel) renderFicha();
  }
  function renderCards() {
    const L = lista(), box = C.el.querySelector("#gfCards"); if (!box) return;
    const GA = G.filter(g => !ehExo(g.id)), nV = GA.filter(g => alertasVenc(FICHAS[g.id]).length).length, nX = GA.filter(g => alertasVenc(FICHAS[g.id]).some(x => x.vencido)).length;
    C.el.querySelector("#gfN").innerHTML = `${L.length} guarda(s)${nV ? ` · <a href="#" id="gfVencL" style="color:${nX ? "#b91c1c" : "#b45309"};font-weight:700">${nV} com vencimento${nX ? ` (${nX} vencido${nX > 1 ? "s" : ""})` : ""}</a>` : ""}`;
    const nE = G.filter(g => ehExo(g.id)).length;
    if (nE || filtro.exo) { const a = document.createElement("a"); a.href = "#"; a.id = "gfExoL"; a.style.cssText = "margin-left:8px;font-weight:700;color:#5b6884";
      a.textContent = filtro.exo ? "← voltar para a lista principal" : `${nE} exonerado(s) em lista à parte`; a.onclick = e => { e.preventDefault(); filtro.exo = !filtro.exo; renderCards(); };
      const n = C.el.querySelector("#gfN"); if (filtro.exo) n.innerHTML = `<b>Exonerados</b> · ${L.length} guarda(s) `; n.appendChild(a); }
    const vl = C.el.querySelector("#gfVencL"); if (vl) vl.onclick = e => { e.preventDefault(); filtro.comp = "__venc"; C.el.querySelector("#gfComp").value = "__venc"; renderCards(); };
    const tb = document.querySelector('#tabGf .n'); if (tb) { tb.textContent = nV || ""; tb.classList.toggle("r", !!nX); }   // o contador da aba vai para o Agora
    box.innerHTML = L.length ? L.map(g => { const f = FICHAS[g.id] || {}; return `<button type="button" class="gcard${sel === g.id ? " on" : ""}" data-gf="${esc(g.id)}">${avatar(g, f)}
      <div style="min-width:0"><b>${esc(g.nome || "")}</b><div class="mut" style="font-size:12px">Matrícula ${esc(g.id)}${antPos(g.id) ? " · " + antPos(g.id) + "º na antiguidade" : ""}${f.admissao ? " · adm. " + dBr(f.admissao) : ""}</div>${tag(f.comportamento)}${(() => { const a = alertasVenc(f); return a.length ? ` <span class="tag" style="background:${a.some(x => x.vencido) ? "#b91c1c" : "#b45309"}">${a.some(x => x.vencido) ? "vencido" : "vence em breve"}</span>` : ""; })()}</div></button>`; }).join("")
      : `<div class="vazio">Nenhum guarda encontrado.</div>`;
    box.querySelectorAll("[data-gf]").forEach(b => b.onclick = () => abrir(b.dataset.gf));
  }
  function abrir(mat) {
    sel = mat; REGS = []; PES = null; CURG = []; if (unsubR) unsubR();
    /* 30/12/2026: cursos lançados em Comando › Cursos obrigatórios (cursosGM, pela matrícula) aparecem na seção Cursos da ficha */
    C.db.collection("cursosGM").where("gmMat", "==", String(mat)).get().then(s => { if (sel === mat) { CURG = s.docs.map(d => ({ id: d.id, ...d.data() })); renderFicha(); } }).catch(() => { });
    C.db.collection("fichaFuncional").doc(mat).collection("pessoal").doc("dados").get().then(d => { if (sel === mat) { PES = d.exists ? d.data() : {}; renderFicha(); } }).catch(() => { if (sel === mat) { PES = { _erro: 1 }; renderFicha(); } });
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
      const CURX = CURG.filter(c => !c.reg);
      const obrig = s.k === "cursos" && CURX.length ? `<div style="margin-bottom:6px"><div class="mut" style="font-size:12px;font-weight:700;letter-spacing:.03em">CURSOS OBRIGATÓRIOS${impressao ? "" : " (lançados em Comando › Cursos obrigatórios)"}</div>${CURX.slice().sort((a, b) => String(b.concluido || "").localeCompare(String(a.concluido || ""))).map(c => { const v = c.validade, venc = v && v < hojeIso(), perto = v && !venc && v <= new Date(Date.now() + AVISO_DIAS * 864e5).toISOString().slice(0, 10);
        return `<div class="reg"><div style="display:flex;gap:8px;align-items:baseline"><b style="flex:1">${esc(c.curso || "Curso")}</b><span class="mut" style="font-size:12px">${c.concluido ? "concluído " + dBr(c.concluido) : "não concluído"}</span></div>${v ? `<div style="font-size:13px;color:${venc ? "#b91c1c" : perto ? "#b45309" : "inherit"}">Válido até ${dBr(v)}${venc ? " – vencido" : perto ? " – vence em breve" : ""}</div>` : ""}</div>`; }).join("")}</div>` : "";
      return obrig + (R.length ? R.map(r => `<div class="reg"><div style="display:flex;gap:8px;align-items:baseline"><b style="flex:1">${esc(r.titulo || r.resultado || (r.numero ? rot("numero") + " " + r.numero : s.n))}</b><span class="mut" style="font-size:12px">${dBr(r.data || r.inicio)}</span></div>
        <div class="mut" style="font-size:13px">${[r.titulo && r.resultado ? rot("resultado") + ": " + esc(r.resultado) : "", r.numero && (r.titulo || r.resultado) ? rot("numero") + " " + esc(r.numero) : "", r.carga ? esc(r.carga) + " h" : "",
          r.inicio && r.data ? "" : "", r.fim ? rot("fim") + " " + dBr(r.fim) : "", r.inicio && r.fim ? dias(r.inicio, r.fim) + " dia(s)" : ""].filter(Boolean).join(" · ")}</div>
        ${r.descricao ? `<div style="font-size:13px;white-space:pre-wrap">${esc(r.descricao)}</div>` : ""}
        ${r.anexo && !impressao ? `<button type="button" data-gfanx="${esc(r.id)}" style="min-height:30px;padding:2px 10px;font-size:12.5px;margin-top:4px">📎 ${esc(r.anexo.nome || "Anexo")}</button>` : r.anexo ? `<div class="mut" style="font-size:12px">Anexo: ${esc(r.anexo.nome || "PDF")}</div>` : ""}
        ${impressao ? "" : `<div class="mut" style="font-size:11.5px">lançado por ${esc(r.criadoPor || "")} em ${new Date(r.criadoEm || 0).toLocaleDateString("pt-BR")} <button type="button" class="no" data-gfret="${esc(r.id)}" style="min-height:26px;padding:2px 8px;font-size:11.5px;background:none">Retirar (erro)</button></div>`}</div>`).join("")
        : (obrig ? "" : '<p class="mut">Nenhum registro.</p>'))
        + (impressao ? "" : `<button type="button" data-gfadd="${s.k}" style="margin-top:6px">+ Adicionar</button><div data-gfform="${s.k}" hidden style="margin-top:6px;background:#f4f6fb;border-radius:10px;padding:8px 10px">
          <div class="g2">${s.c.map(c => `<div style="${c === "descricao" || c === "titulo" ? "grid-column:1/-1" : ""}"><label>${esc(rot(c))}</label>${c === "resultado" ? `<select data-c="resultado"><option value=""></option>${s.r.map(o => `<option>${esc(o)}</option>`).join("")}</select>`
            : c === "descricao" ? `<textarea data-c="descricao" rows="2" maxlength="1500"></textarea>` : `<input data-c="${c}" ${["data", "inicio", "fim"].includes(c) ? 'type="date"' : c === "carga" ? 'inputmode="numeric" maxlength="5"' : 'maxlength="200"'}>`}</div>`).join("")}</div>
          <label>Anexo em PDF (opcional, até 4 MB: portaria, laudo, certificado)</label><input type="file" data-gfarq accept="application/pdf,.pdf">
          <div class="err" data-gferr></div><div style="display:flex;gap:6px;margin-top:6px"><button type="button" class="pri" data-gfsalva="${s.k}">Salvar</button><button type="button" data-gfcancela="${s.k}">Cancelar</button></div></div>`);
    };
    const nReg = s => s.leitura ? afs.length : REGS.filter(r => r.secao === s.k && !r.retirado).length + (s.k === "cursos" ? CURG.filter(c => !c.reg).length : 0);
    const av = alertasVenc(f).concat(CURG.filter(c => !c.reg && c.validade && c.validade <= new Date(Date.now() + AVISO_DIAS * 864e5).toISOString().slice(0, 10)).map(c => ({ k: "curso", d: c.validade, vencido: c.validade < hojeIso(), titulo: c.curso })));
    return `<div class="cab">${avatar(g, f, "g")}<div style="flex:1;min-width:0"><h2 style="font-size:19px">${esc(g.nome || "")}</h2>
      <div class="mut" style="margin-bottom:8px">${g.nomeGuerra ? "GM " + esc(g.nomeGuerra) + " · " : ""}Matrícula ${esc(g.id)}${g.cargo ? " · " + esc(g.cargo) : ""}</div>
      <div class="info"><div><span>Antiguidade</span><b>${antPos(g.id) ? antPos(g.id) + "º" : "—"}</b></div><div><span>Admissão</span><b>${dBr(f.admissao) || "—"}</b></div><div><span>Turma</span><b>${esc(f.turma || "—")}</b></div>
      <div><span>Maior escolaridade</span><b>${esc(f.escolaridade || "—")}</b></div><div><span>Comportamento</span>${tag(f.comportamento)}</div>
      ${f.lotacao ? `<div><span>Lotação</span><b>${esc(f.lotacao)}</b></div>` : ""}</div></div></div>
      ${impressao ? "" : `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px"><button type="button" id="gfEd">✏ Editar dados</button><button type="button" class="pri" id="gfImp">🖨 Imprimir</button><button type="button" class="ouro" id="gfPdf">Exportar PDF</button></div>
      <div id="gfEdBox" hidden style="margin-top:8px;background:#f4f6fb;border-radius:10px;padding:8px 10px"><div class="g2">
        <div><label>Admissão</label><input type="date" id="gfAdm" value="${esc(f.admissao || "")}"></div><div><label>Turma</label><input id="gfTur" maxlength="40" value="${esc(f.turma || "")}"></div>
        <div><label>Maior escolaridade</label><select id="gfEsc"><option value=""></option>${ESCOL.map(e => `<option ${e === f.escolaridade ? "selected" : ""}>${e}</option>`).join("")}</select></div>
        <div><label>Lotação</label><input id="gfLot" maxlength="80" value="${esc(f.lotacao || "")}"></div>
        <div style="grid-column:1/-1"><label>Foto (JPG ou PNG; o sistema reduz)</label><input type="file" id="gfFoto" accept="image/*">${f.foto ? ' <button type="button" class="no" id="gfFotoX" style="margin-top:6px">Tirar a foto</button>' : ""}</div></div>
        <p class="mut" style="font-size:12px;margin:6px 0 0">O comportamento vem do último registro na seção "Comportamento".</p>
        <div class="err" id="gfEdErr"></div><div style="display:flex;gap:6px;margin-top:6px"><button type="button" class="pri" id="gfEdS">Salvar</button><button type="button" id="gfEdC">Cancelar</button></div></div>`}
      ${impressao ? "" : pessoalHtml()}
      ${av.length ? `<div style="margin:12px 0 0;padding:10px 12px;border-radius:10px;background:${av.some(x => x.vencido) ? "#fde8e8" : "#fff4e0"}"><b style="color:${av.some(x => x.vencido) ? "#b91c1c" : "#b45309"}">Vencimentos</b>${av.map(x => `<div style="font-size:13.5px">${esc(NOME_V[x.k])}${x.titulo ? " – " + esc(x.titulo) : ""}: ${x.vencido ? "<b>vencido</b> desde" : "vence em"} ${dBr(x.d)}</div>`).join("")}</div>` : ""}
      <div class="res"><div><span>Toxicológico</span><b>${tox ? esc(tox.resultado || "—") + " · " + dBr(tox.data) : "—"}</b></div><div><span>Avaliação psicológica</span><b>${psi ? esc(psi.resultado || "—") + " · " + dBr(psi.data) : "—"}</b></div>
        <div><span>Aptidão física</span><b>${taf ? esc(taf.resultado || "—") + " · " + dBr(taf.data) : "—"}</b></div></div>
      ${window.GMI_PROMO ? GMI_PROMO.bloco(g, f, REGS, afs, impressao) : ""}
      ${SEC.map((s, i) => `<details data-gfsec="${s.k}" ${impressao || abertas.has(s.k) ? "open" : ""}><summary><span class="ic">${s.ic}</span>${i + 1}. ${esc(s.n.toUpperCase())}<span class="q">${nReg(s) || ""}</span></summary><div class="sec">${secHtml(s)}</div></details>`).join("")}`;
  }
  /* ---------- Dados pessoais (30/12/2026): fichaFuncional/{mat}/pessoal/dados – CPF, RG, nascimento, porte, CNH, filiação, endereço,
     telefone particular. Só a Gestão funcional (regras: gfVer). Não entram na impressão nem no PDF da ficha. ---------- */
  const PCAMPOS = [["nomeCompleto", "Nome completo", "w"], ["nascimento", "Nascimento", "d"], ["cpf", "CPF"], ["rg", "RG"], ["porte", "Nº do porte"], ["telFuncional", "Telefone funcional"],
    ["telParticular", "Telefone particular"], ["tipoSanguineo", "Tipo sanguíneo"], ["cnhRegistro", "CNH – registro"], ["cnhNumero", "CNH – nº do espelho"], ["cnhCategoria", "CNH – categoria"],
    ["cnhValidade", "CNH – validade", "d"], ["etsp", "ETSP"], ["filiacao", "Filiação", "w"], ["endereco", "Endereço", "w"], ["motivoBaixa", "Motivo da baixa (desligado)", "w"]];
  const idade = iso => { if (!iso) return ""; const n = new Date(iso + "T12:00"), h = new Date(); let a = h.getFullYear() - n.getFullYear(); if (h < new Date(h.getFullYear(), n.getMonth(), n.getDate())) a--; return a > 0 && a < 100 ? a + " anos" : ""; };
  let pesEd = false;
  function pessoalHtml() {
    const P = PES; if (!P) return `<details class="pes" style="margin-top:12px"><summary>🔒 DADOS PESSOAIS <span class="mut" style="font-weight:400">carregando…</span></summary></details>`;
    if (P._erro) return `<div class="mut" style="margin-top:12px">🔒 Dados pessoais: sem acesso.</div>`;
    const v = (k, tp) => { const x = P[k]; if (!x) return "—"; if (tp === "d") return esc(dBr(x)) + (k === "nascimento" && idade(x) ? ` <span class="mut">(${idade(x)})</span>` : k === "cnhValidade" && x < hojeIso() ? ' <b style="color:#b91c1c">vencida</b>' : k === "cnhValidade" && x < new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10) ? ' <b style="color:#b45309">vence em breve</b>' : ""); return esc(x); };
    const tem = Object.keys(P).some(k => PCAMPOS.some(c => c[0] === k && P[k]));
    return `<details class="pes" style="margin-top:12px" ${pesEd || abertas.has("pes") ? "open" : ""} data-gfsec="pes"><summary>🔒 DADOS PESSOAIS <span class="mut" style="font-weight:400;font-size:12px">só o comando e os diretores · não sai na impressão</span></summary><div class="sec">
      ${pesEd ? `<div class="g2">${PCAMPOS.map(([k, n, tp]) => `<div style="${tp === "w" ? "grid-column:1/-1" : ""}"><label>${esc(n)}</label><input data-pes="${k}" ${tp === "d" ? 'type="date"' : 'maxlength="200"'} value="${esc(P[k] || "")}"></div>`).join("")}</div>
        <div class="err" id="gfPesE"></div><div style="display:flex;gap:6px;margin-top:6px"><button type="button" class="pri" id="gfPesS">Salvar</button><button type="button" id="gfPesC">Cancelar</button></div>`
      : `${tem ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:6px 14px">${PCAMPOS.filter(([k]) => k !== "motivoBaixa" || P[k]).map(([k, n, tp]) => `<div style="${tp === "w" ? "grid-column:1/-1" : ""}"><span class="mut" style="font-size:11.5px;display:block">${esc(n)}</span><b style="font-weight:600">${v(k, tp)}</b></div>`).join("")}</div>
        <div class="mut" style="font-size:11.5px;margin-top:6px">${P.fonte ? esc(P.fonte) + " · " : ""}atualizado por ${esc(P.atualizadoPor || "—")} em ${new Date(P.atualizadoEm || 0).toLocaleDateString("pt-BR")}</div>` : '<p class="mut">Nenhum dado pessoal lançado.</p>'}
        <button type="button" id="gfPesEd" style="margin-top:6px">✏ Editar dados pessoais</button>`}</div></details>`;
  }
  function ligarPessoal(box, g) {
    const $ = s => box.querySelector(s);
    if ($("#gfPesEd")) $("#gfPesEd").onclick = () => { pesEd = true; renderFicha(); };
    if ($("#gfPesC")) $("#gfPesC").onclick = () => { pesEd = false; renderFicha(); };
    if ($("#gfPesS")) $("#gfPesS").onclick = async () => { const d = {}; box.querySelectorAll("[data-pes]").forEach(i => d[i.dataset.pes] = i.value.trim());
      try { await C.db.collection("fichaFuncional").doc(g.id).collection("pessoal").doc("dados").set({ ...d, atualizadoPor: C.ME.nome || "", atualizadoUid: C.ME.uid, atualizadoEm: Date.now() }, { merge: true });
        PES = { ...PES, ...d, atualizadoPor: C.ME.nome || "", atualizadoEm: Date.now() }; pesEd = false; renderFicha(); }
      catch (e) { $("#gfPesE").textContent = "Não foi possível salvar: " + (e.code || e.message); } };
  }
  /* Importar a planilha dos guardas (só o Adm): arquivo .json preparado FORA do repositório (nunca vai para o GitHub). Grava turma e
     escolaridade na ficha, os dados pessoais e, para os ativos, telefone funcional, tipo sanguíneo, CNH e ETSP no quadro de guardas
     (nome e nome de guerra só se estiverem vazios). Desligados: só os dados pessoais, com o motivo da baixa. */
  const ESC_MAP = { "Ensino médio": "Ensino médio completo", "Graduação": "Ensino superior completo", "Pós-graduação": "Pós-graduação", "Mestrado": "Mestrado", "Doutorado": "Doutorado" };
  async function importarPlanilha(arq, out) {
    let L; try { L = JSON.parse(await arq.text()); if (!Array.isArray(L) || !L.length || !L[0].m) throw 0; } catch (_) { out.innerHTML = '<span style="color:#b91c1c">Arquivo inválido.</span>'; return; }
    const at = L.filter(p => p.t !== "desligado"), novos = at.filter(p => !G.some(g => g.id === String(p.m)));
    if (!confirm(`Importar ${L.length} guardas (${at.length} ativos, ${L.length - at.length} desligados)?${novos.length ? `\n${novos.length} ativo(s) ainda não estão no quadro de guardas e serão incluídos.` : ""}\nNome e nome de guerra já cadastrados não mudam.`)) return;
    let n = 0, er = 0; const agora = Date.now(), quem = { atualizadoPor: "Importação da planilha 2026 (" + (C.ME.nome || "") + ")", atualizadoUid: C.ME.uid, atualizadoEm: agora };
    for (const p of L) { const m = String(p.m).replace(/\D/g, ""), ativo = p.t !== "desligado", g = G.find(x => x.id === m), esc2 = ESC_MAP[p.es] || "";
      out.textContent = `Gravando ${++n} de ${L.length}…`;
      try {
        const pe = { nomeCompleto: p.n, nascimento: p.dn, cpf: p.cpf, rg: p.rg, porte: p.po, telFuncional: p.tf, telParticular: p.tp, cnhRegistro: p.cr, cnhNumero: p.cn, cnhCategoria: p.cc, cnhValidade: p.cv,
          filiacao: p.fi, endereco: p.en, tipoSanguineo: p.ts, etsp: p.et, motivoBaixa: p.mo, situacao: ativo ? "ativo" : "desligado", fonte: "Planilha Dados Guardas Municipais 2026" };
        Object.keys(pe).forEach(k => { if (!pe[k]) delete pe[k]; });
        await C.db.collection("fichaFuncional").doc(m).collection("pessoal").doc("dados").set({ ...pe, ...quem }, { merge: true });
        const fi = { ...quem }; if (ativo) fi.turma = p.t === "2ª turma" ? "2ª turma" : "1ª turma"; if (esc2) fi.escolaridade = esc2;
        await C.db.collection("fichaFuncional").doc(m).set(fi, { merge: true });
        if (ativo) { const fun = {}; if (p.tf) fun.telFuncional = p.tf; if (p.ts) fun.tipoSanguineo = p.ts; if (p.cc) fun.cnhCategoria = p.cc; if (p.et) fun.etsp = p.et;
          if (!g) { fun.matricula = m; fun.nome = p.n; fun.nomeGuerra = String(p.g || "").toUpperCase(); } else { if (!g.nome) fun.nome = p.n; if (!g.nomeGuerra && p.g) fun.nomeGuerra = String(p.g).toUpperCase(); }
          if (Object.keys(fun).length) { await C.db.collection("guardas").doc(m).set(fun, { merge: true });
            const pub = {}; ["matricula", "nome", "nomeGuerra", "telFuncional", "tipoSanguineo"].forEach(k => { if (fun[k]) pub[k] = fun[k]; }); if (Object.keys(pub).length) await C.db.collection("guardas_pub").doc(m).set(pub, { merge: true }); } }
      } catch (e) { er++; console.error("importar " + m.slice(-3) + ": " + (e.code || e.message)); }
    }
    out.innerHTML = `<b style="color:${er ? "#b45309" : "#15803d"}">Importação concluída: ${L.length - er} gravado(s)${er ? `, ${er} com erro` : ""}.</b> ${novos.length ? novos.length + " incluído(s) no quadro de guardas." : ""} Apague o arquivo do computador.`;
    if (sel) abrir(sel);
  }
  /* ---------- Exames em lote (30/12/2026): toxicológico, avaliação psicológica ou TAF de vários guardas de uma vez.
     Cola-se a lista (uma linha por guarda: matrícula ou nome; resultado; data; código), confere-se e grava-se na ficha de cada um. ---------- */
  let exPrev = null;
  function renderExames() {
    const box = C.el.querySelector("#gfEx"), S3 = SEC.filter(s => ["toxicologico", "psicologico", "taf"].includes(s.k));
    box.innerHTML = `<h3 style="margin:0 0 6px">Lançar exames em lote</h3>
      <p class="mut" style="margin:0 0 8px;font-size:13px">Uma linha por guarda, separando por ponto e vírgula ou tabulação (dá para colar direto da planilha): <b>matrícula ou nome; resultado; data; código</b>. Só a primeira coluna é obrigatória; o que faltar usa os padrões abaixo. Com a data, o sistema conta a validade de 12 meses e avisa 60 dias antes.</p>
      <div class="g2"><div><label>Exame</label><select id="gfExS">${S3.map(s => `<option value="${s.k}">${esc(s.n)}</option>`).join("")}</select></div>
        <div><label>Resultado padrão</label><input id="gfExR" value="Negativo" maxlength="40"></div>
        <div><label>Data padrão do exame</label><input type="date" id="gfExD"></div>
        <div><label>Observação (vai em todos)</label><input id="gfExO" maxlength="200" placeholder="Ex.: exame anual 2027"></div></div>
      <label>Lista</label><textarea id="gfExL" rows="8" placeholder="2271301; Negativo; 2027-01-15; CN308794584&#10;Fulano de Tal; Apto"></textarea>
      <div style="display:flex;gap:6px;margin-top:6px"><button type="button" class="pri" id="gfExC">Conferir</button><button type="button" id="gfExX">Fechar</button></div><div id="gfExP" style="margin-top:8px"></div>`;
    box.querySelector("#gfExX").onclick = () => { box.hidden = true; };
    box.querySelector("#gfExC").onclick = conferirExames;
  }
  const normN = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
  const dataIso = s => { s = String(s || "").trim(); let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/), r = "";
    if (m) r = s; else { m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/); if (m) r = `${m[3].length === 2 ? "20" + m[3] : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; }
    return r && new Date(r + "T12:00").toISOString().slice(0, 10) === r ? r : ""; };
  function conferirExames() {
    const box = C.el.querySelector("#gfEx"), q = s => box.querySelector(s), sec = q("#gfExS").value, rp = q("#gfExR").value.trim(), dp = q("#gfExD").value, ob = q("#gfExO").value.trim();
    const linhas = q("#gfExL").value.split(/\n/).map(l => l.trim()).filter(Boolean), ok = [], er = [];
    for (const l of linhas) { const c = l.split(/\t|;/).map(x => x.trim()); const id = c[0], dig = id.replace(/\D/g, "");
      let g = dig && /^[\d.\-\s]+$/.test(id) ? G.find(x => x.id === dig) : null;
      if (!g) { const n = normN(id); g = G.find(x => normN(x.nome) === n) || G.find(x => normN(x.nomeGuerra) === n); }
      if (!g) { const L = G.map(x => normN(x.nome)), i = window.GMI && GMI.nomeProximo ? GMI.nomeProximo(L, normN(id)) : -1; if (i >= 0) g = G[i]; }
      if (!g) { er.push(`${id}: não encontrado`); continue; }
      const d = dataIso(c[2]) || dp; if (c[2] && !dataIso(c[2])) { er.push(`${id}: data "${c[2]}" não reconhecida`); continue; }
      ok.push({ mat: g.id, nome: g.nome, resultado: c[1] || rp, data: d, numero: c[3] || "", descricao: ob }); }
    exPrev = { sec, ok };
    q("#gfExP").innerHTML = `<b>${ok.length} para lançar</b>${er.length ? ` · <span style="color:#b91c1c">${er.length} com problema</span>` : ""}
      <div style="max-height:220px;overflow:auto;font-size:13px;margin:4px 0">${ok.map(x => `<div>• ${esc(x.nome)} (${esc(x.mat)}) – ${esc(x.resultado)}${x.data ? " · " + dBr(x.data) : " · <span style='color:#b45309'>sem data</span>"}${x.numero ? " · " + esc(x.numero) : ""}</div>`).join("")}${er.map(x => `<div style="color:#b91c1c">• ${esc(x)}</div>`).join("")}</div>
      ${ok.length ? `<button type="button" class="pri" id="gfExG">Lançar ${ok.length} na ficha</button>` : ""}<div id="gfExM" class="mut"></div>`;
    const bg = q("#gfExG"); if (bg) bg.onclick = gravarExames;
  }
  async function gravarExames() {
    const box = C.el.querySelector("#gfEx"), m = box.querySelector("#gfExM"), b = box.querySelector("#gfExG"); if (!exPrev) return; b.disabled = true;
    let n = 0, e = 0;
    for (const x of exPrev.ok) { m.textContent = `Lançando ${n + e + 1} de ${exPrev.ok.length}…`;
      try { const ref = C.db.collection("fichaFuncional").doc(x.mat).collection("registros");
        await ref.add({ secao: exPrev.sec, data: x.data || "", resultado: x.resultado, numero: x.numero, descricao: x.descricao, criadoPor: C.ME.nome || "", criadoUid: C.ME.uid, criadoEm: Date.now(), retirado: false });
        if (x.data) { const s = await ref.get(); await salvarVenc(x.mat, s.docs.map(d => ({ id: d.id, ...d.data() }))); }
        n++; } catch (err) { e++; console.error("exame " + x.mat.slice(-3) + ": " + (err.code || err.message)); } }
    m.innerHTML = `<b style="color:${e ? "#b45309" : "#15803d"}">${n} lançado(s)${e ? `, ${e} com erro` : ""}.</b>`; exPrev = null;
    if (sel) abrir(sel);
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
    ligarPessoal(box, g);
    if (window.GMI_PROMO) GMI_PROMO.ligar(box, g, f, C, REGS, AFS.filter(a => a.matricula === g.id), renderFicha);   // promoção e tempo de serviço (promocao.js, 01/01/2027)
    let fotoNova = null;
    $("#gfFoto").onchange = async e => { const a = e.target.files[0]; if (!a) return; try { fotoNova = await reduzirFoto(a); if (fotoNova.length > 200000) { fotoNova = null; $("#gfEdErr").textContent = "Foto grande demais mesmo reduzida."; } } catch (_) { $("#gfEdErr").textContent = "Não deu para ler a imagem."; } };
    if ($("#gfFotoX")) $("#gfFotoX").onclick = () => { fotoNova = ""; $("#gfFotoX").textContent = "A foto sai ao salvar"; };
    $("#gfEdS").onclick = async e => { e.target.disabled = true;
      try { await C.db.collection("fichaFuncional").doc(g.id).set({ admissao: $("#gfAdm").value, turma: $("#gfTur").value.trim(), escolaridade: $("#gfEsc").value, lotacao: $("#gfLot").value.trim(),
          ...(fotoNova !== null ? { foto: fotoNova } : {}), atualizadoPor: C.ME.nome || "", atualizadoUid: C.ME.uid, atualizadoEm: Date.now() }, { merge: true }); $("#gfEdBox").hidden = true; renderFicha(); }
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
      const arq = (fm.querySelector("[data-gfarq]").files || [])[0];
      if (arq && arq.size > MAX_ANEXO) { er.textContent = "O anexo passa de 4 MB."; return; }
      b.disabled = true;
      try {
        const ref = C.db.collection("fichaFuncional").doc(g.id).collection("registros").doc(); let anexo = null;
        if (arq) { const b64 = await lerB64(arq), n = Math.ceil(b64.length / PARTE);
          for (let i = 0; i < n; i++) await ref.collection("partes").doc(String(i).padStart(3, "0")).set({ b64: b64.slice(i * PARTE, (i + 1) * PARTE) });
          anexo = { nome: String(arq.name).slice(0, 120), partes: n, tam: arq.size }; }
        const novo = { secao: k, ...v, ...(anexo ? { anexo } : {}), criadoPor: C.ME.nome || "", criadoUid: C.ME.uid, criadoEm: Date.now(), retirado: false };
        await ref.set(novo);
        if (["toxicologico", "psicologico", "taf", "qualificacoes", "cursos"].includes(k)) await salvarVenc(g.id, [...REGS, novo]);
        /* 30/12/2026: curso lançado na ficha também vai para "Meus cursos" do GM no app (cursosGM, com aviso antes de vencer) */
        if (k === "cursos" && v.titulo) await C.db.collection("cursosGM").doc("ff_" + ref.id).set({ gmMat: String(g.id), gmNome: g.nome || "", curso: v.titulo, concluido: v.data || "", validade: v.fim || "", por: C.ME.nome || "", em: Date.now(), reg: ref.id }).catch(e => console.error("cursosGM: " + (e.code || e.message)));
        /* o comportamento do cabeçalho acompanha o registro mais recente da seção */
        if (k === "comportamento") { const ult = ultimo([...REGS, { secao: k, data: v.data, resultado: v.resultado, criadoEm: Date.now() }], k);
          await C.db.collection("fichaFuncional").doc(g.id).set({ comportamento: ult.resultado || "", atualizadoPor: C.ME.nome || "", atualizadoUid: C.ME.uid, atualizadoEm: Date.now() }, { merge: true }); }
        fm.hidden = true; renderFicha();
      } catch (err) { er.textContent = "Não foi possível salvar: " + (err.code || err.message); b.disabled = false; }
    });
    box.querySelectorAll("[data-gfanx]").forEach(b => b.onclick = () => { const r = REGS.find(x => x.id === b.dataset.gfanx); if (r) abrirAnexo(g.id, r, b); });
    box.querySelectorAll("[data-gfret]").forEach(b => b.onclick = async () => {
      const r = REGS.find(x => x.id === b.dataset.gfret); if (!r) return;
      const mot = prompt("Retirar este registro da ficha? Ele não é apagado: fica guardado como retirado, com o seu nome.\n\nMotivo:"); if (mot == null) return;
      try { await C.db.collection("fichaFuncional").doc(g.id).collection("registros").doc(r.id).update({ retirado: true, retiradoPor: C.ME.nome || "", retiradoUid: C.ME.uid, retiradoEm: Date.now(), motivoRetirada: String(mot).trim().slice(0, 300) });
        if (["toxicologico", "psicologico", "taf", "qualificacoes", "cursos"].includes(r.secao)) await salvarVenc(g.id, REGS.filter(x => x.id !== r.id));
        if (r.secao === "cursos") await C.db.collection("cursosGM").doc("ff_" + r.id).delete().catch(() => { });
        if (r.secao === "comportamento") { const ult = ultimo(REGS.filter(x => x.id !== r.id), "comportamento");
          await C.db.collection("fichaFuncional").doc(g.id).set({ comportamento: ult ? ult.resultado || "" : "", atualizadoPor: C.ME.nome || "", atualizadoUid: C.ME.uid, atualizadoEm: Date.now() }, { merge: true }); } }
      catch (err) { alert("Não foi possível retirar: " + (err.code || err.message)); }
    });
  }
  /* Imprimir / PDF: abre a ficha numa janela própria, com todas as seções abertas; "Exportar PDF" é a mesma tela com "Salvar como PDF" na impressão */
  /* lista de antiguidade atual (numeração de 1 a N, sem exonerados), com nome, nome de guerra e matrícula, para conferir e imprimir */
  function imprimirAnt() {
    const w = window.open("", "_blank"); if (!w) { alert("Libere as janelas (pop-ups) deste site para imprimir."); return; }
    const gm = new Map(G.map(g => [String(g.id), g])), L = Object.entries(ANT.lista || {}).sort((a, b) => a[1] - b[1]);
    w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Lista de antiguidade · Guarda Municipal de Itajaí</title><style>
      body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#0b1b3f}.topo{background:#001A67;color:#fff;padding:14px 18px;border-bottom:4px solid #F2C200;display:flex;justify-content:space-between;align-items:center}
      .topo b{font-size:20px}.topo span{color:#F2C200;font-weight:700}table{border-collapse:collapse;width:calc(100% - 36px);margin:14px 18px;font-size:13px}th,td{border-bottom:1px solid #dde3ef;padding:6px 8px;text-align:left}
      th{background:#eef2fa}td:first-child{font-weight:800;width:48px}.rod{margin:0 18px 14px;font-size:11px;color:#5b6884}@page{margin:12mm}</style></head><body>
      <div class="topo"><div style="display:flex;align-items:center;gap:12px"><img src="${GMI.brasaoUrl()}" alt="" style="width:54px;height:54px;object-fit:contain;flex:none"><div><b>Lista de antiguidade</b><br><span>Guarda Municipal de Itajaí</span><br><small style="color:#cdd6ee;font-size:11px">Prefeitura de Itajaí · Secretaria Municipal de Segurança Pública</small></div></div><div style="font-size:12px;text-align:right">Documento restrito<br>${new Date().toLocaleString("pt-BR")}</div></div>
      <table><thead><tr><th>Nº</th><th>Nome</th><th>Nome de guerra</th><th>Matrícula</th></tr></thead><tbody>
      ${L.map(([m, p]) => { const g = gm.get(m) || {}; return `<tr><td>${p}º</td><td>${esc(g.nome || "")}</td><td>${esc(g.nomeGuerra || "")}</td><td>${esc(m)}</td></tr>`; }).join("")}</tbody></table>
      <div class="rod">${L.length} guardas, numerados de 1 a ${L.length}; exonerados e quem não está na lista de guardas ficam fora. Emitido por ${esc(C.ME.nome || "")} pelo sistema da Guarda Municipal de Itajaí. Uso restrito ao serviço.</div></body></html>`);
    w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (_) { } }, 400);
  }
  function imprimir(g, f, pdf) {
    const w = window.open("", "_blank"); if (!w) { alert("Libere as janelas (pop-ups) deste site para imprimir."); return; }
    w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Ficha funcional – matrícula ${esc(g.id)}</title><style>${CSS}
      body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#fff}.gf{background:#fff;padding:0}.gf .ficha{border:0;position:static;padding:0}
      .topo{background:#001A67;color:#fff;padding:14px 18px;border-bottom:4px solid #F2C200;display:flex;justify-content:space-between;align-items:center}.topo b{font-size:20px}.topo span{color:#F2C200;font-weight:700}
      .gf details{break-inside:avoid}.rod{margin-top:16px;border-top:1px solid #dde3ef;padding-top:6px;font-size:11px;color:#5b6884}
      @page{margin:12mm}@media print{.dica{display:none}}</style></head><body>
      <div class="topo"><div style="display:flex;align-items:center;gap:12px"><img src="${GMI.brasaoUrl()}" alt="" style="width:54px;height:54px;object-fit:contain;flex:none"><div><b>Ficha Funcional</b><br><span>Guarda Municipal de Itajaí</span><br><small style="color:#cdd6ee;font-size:11px">Prefeitura de Itajaí · Secretaria Municipal de Segurança Pública</small></div></div><div style="font-size:12px;text-align:right">Documento restrito<br>${new Date().toLocaleString("pt-BR")}</div></div>
      ${pdf ? '<p class="dica" style="background:#fff7d6;margin:10px 18px;padding:8px 12px;border-radius:8px;font-size:13px">Para o PDF: na janela de impressão, escolha <b>Salvar como PDF</b> no destino.</p>' : ""}
      <div class="gf" style="padding:14px 18px"><div class="ficha">${fichaHtml(g, f, true)}</div>
      <div class="rod">Emitido por ${esc(C.ME.nome || "")} pelo sistema da Guarda Municipal de Itajaí. Contém dados pessoais e funcionais: uso restrito ao serviço.</div></div></body></html>`);
    w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch (_) { } }, 400);
  }
  function central(ctx) { C = ctx; if (!C || !C.el) return null; ouvir(); render(); return { recarregar: render }; }
  window.GMI_GF = { central, SEC, abrir: mat => { if (C) abrir(String(mat)); } };
})();
