/* GMI – Mandado de prisão em regime aberto (OS 139/2026 – DO)
   App: o guarda anexa o mandado (PDF do BNMP), cola os dados da pessoa copiados do sistema, confere,
   a pessoa assina na tela (ou foto do polegar) e o app gera o Termo de Compromisso de Comparecimento em PDF.
   Central: a Supervisão e o Comando (Adm, Coordenação, Diretoria) veem os termos, baixam o PDF e o mandado.
   Os dados da pessoa ficam só no Firestore (coleção termos139), atrás do login. Nada disso vai para o repositório. */
(function () {
  "use strict";
  const IMG = { itajai: "img/termo_itajai.png", gm: "img/termo_gm.png", canto: "img/termo_canto.png" };
  const PDFJS = new URL("lib/pdfjs/pdf.min.mjs", location.href).href;   // pdf.js 5.4.530 guardado no próprio site (não depende de CDN)
  const PDFJS_W = new URL("lib/pdfjs/pdf.worker.min.mjs", location.href).href;
  const MAX_ANEXO = 700 * 1024;   // mandado guardado junto do termo (limite do documento do Firestore)
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const p2 = n => String(n).padStart(2, "0");
  const isoL = d => d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
  const dBR = iso => iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4) : "";
  const hm = d => p2(d.getHours()) + ":" + p2(d.getMinutes());

  /* ---------------- datas: expediente forense do TJSC (seg a sex, 12h às 19h; recesso de 20/12 a 06/01) ---------------- */
  function pascoa(a) { const b = a % 19, c = Math.floor(a / 100), d = a % 100, e = Math.floor(c / 4), f = c % 4, g = Math.floor((c + 8) / 25), h = Math.floor((c - g + 1) / 3), i = (19 * b + c - e - h + 15) % 30, k = Math.floor(d / 4), l = d % 4, m = (32 + 2 * f + 2 * k - i - l) % 7, n = Math.floor((b + 11 * i + 22 * m) / 451), mes = Math.floor((i + m - 7 * n + 114) / 31), dia = ((i + m - 7 * n + 114) % 31) + 1; return new Date(a, mes - 1, dia, 12); }
  function feriado(d) {
    const md = p2(d.getMonth() + 1) + "-" + p2(d.getDate());
    if (["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-08", "12-25"].includes(md)) return true;
    const P = pascoa(d.getFullYear()), dias = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12) - P) / 864e5);
    return [-48, -47, -2, 60].includes(dias);   // carnaval (seg e ter), sexta-feira santa, Corpus Christi
  }
  const recesso = d => { const m = d.getMonth() + 1, x = d.getDate(); return (m === 12 && x >= 20) || (m === 1 && x <= 6); };
  const diaUtil = d => d.getDay() >= 1 && d.getDay() <= 5 && !feriado(d) && !recesso(d);
  const expediente = d => diaUtil(d) && d.getHours() >= 12 && d.getHours() < 19;
  function proximoDiaUtil(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12); for (let i = 0; i < 40; i++) { x.setDate(x.getDate() + 1); if (diaUtil(x)) return isoL(x); } return ""; }

  /* ---------------- leitura do mandado (PDF do BNMP) ---------------- */
  const UFS = { "ACRE": "AC", "ALAGOAS": "AL", "AMAPA": "AP", "AMAZONAS": "AM", "BAHIA": "BA", "CEARA": "CE", "DISTRITO FEDERAL": "DF", "ESPIRITO SANTO": "ES", "GOIAS": "GO", "MARANHAO": "MA", "MATO GROSSO DO SUL": "MS", "MATO GROSSO": "MT", "MINAS GERAIS": "MG", "PARA": "PA", "PARAIBA": "PB", "PARANA": "PR", "PERNAMBUCO": "PE", "PIAUI": "PI", "RIO DE JANEIRO": "RJ", "RIO GRANDE DO NORTE": "RN", "RIO GRANDE DO SUL": "RS", "RONDONIA": "RO", "RORAIMA": "RR", "SANTA CATARINA": "SC", "SAO PAULO": "SP", "SERGIPE": "SE", "TOCANTINS": "TO" };
  const semAc = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const ufDe = s => { const t = semAc(s).trim(); if (/^[A-Z]{2}$/.test(t) && Object.values(UFS).includes(t)) return t; for (const k of Object.keys(UFS)) if (t.includes(k)) return UFS[k]; return ""; };
  const vazio = v => !v || /^n[ãa]o\s+informad[oa]$/i.test(String(v).trim());
  const limpa = v => vazio(v) ? "" : String(v).replace(/\s+/g, " ").trim();
  const fmtCPF = v => { const d = String(v || "").replace(/\D/g, ""); return d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : limpa(v); };
  const fmtCEP = v => { const d = String(v || "").replace(/\D/g, ""); return d.length === 8 ? d.replace(/(\d{5})(\d{3})/, "$1-$2") : limpa(v); };
  const CAB = /^(Tribunal de Justi[çc]a|Vara |Juizado |e-mail:|Documento assinado|Para confirmar|Documento criado|P[áa]gina \d)/i;

  function lerMandadoTexto(txt) {
    const s = String(txt || "").replace(/\u00a0/g, " ").replace(/\r/g, "");
    const g = (re, i = 1) => { const m = s.match(re); return m ? m[i] : ""; };
    const r = { campos: {}, avisos: [] }, c = r.campos;
    c.mandado = limpa(g(/N[°ºo.]*\s*do\s+Mandado:\s*([\d.\-]+)/i));
    r.validade = g(/Data de validade:\s*(\d{2}\/\d{2}\/\d{4})/i);
    const np = s.match(/Nome da Pessoa:\s*(.+?)\s+CPF:\s*([\d.\-]+|N[ãa]o Informado)/i);
    if (np) { c.nome = limpa(np[1]); c.cpf = fmtCPF(np[2]); } else c.nome = limpa(g(/Nome da Pessoa:\s*([^\n]+)/i));
    const fl = s.match(/Filia[çc][ãa]o:\s*([\s\S]+?)\s*\(m[ãa]e\)/i); if (fl) c.mae = limpa(fl[1]);
    c.nasc = g(/Data de Nascimento:\s*(\d{2}\/\d{2}\/\d{4})/i);
    const rg = limpa(g(/\bRG:\s*([^\n]+)/)); if (rg) c.doc = "RG " + rg;
    const en = s.match(/Endere[çc]os?\s*\n\s*([^\n]+)/i);
    if (en) Object.assign(c, endereco(en[1]));
    const org = limpa(g(/[ÓO]rg[ãa]o Judicial:\s*([^\n]+)/i)) || (s.split("\n").map(x => x.trim()).find(x => /^(Vara|Juizado|Ju[íi]zo)\b/i.test(x)) || "");
    if (org) {
      const sig = (org.match(/[-–]\s*TJ([A-Z]{2})\s*$/) || [])[1];
      c.juizo = org.replace(/\s*[-–]\s*TJ[A-Z]{2}\s*$/, "").trim();
      const com = (c.juizo.match(/Comarca d[eao]s?\s+(.+?)\s*$/i) || [])[1] || "";
      const uf = sig || ufDe(g(/Tribunal de Justi[çc]a do Estado d[eao]s?\s+([^\n]+)/i)) || "";
      r.comarca = com; r.uf = uf; c.comarca = com ? com + (uf ? "/" + uf : "") : (uf || "");
    }
    r.regime = limpa(g(/Regime Prisional:\s*([^\n]+)/i));
    r.especie = limpa(g(/Esp[ée]cie de pris[ãa]o:\s*([^\n]+)/i));
    r.processo = limpa(g(/N[ºo°]\s*do processo:\s*([\d.\-]+)/i));
    /* síntese da decisão (lida pelo GM: há ordem expressa de recolhimento?) */
    const i0 = s.search(/S[íi]ntese da decis[ãa]o:/i);
    if (i0 >= 0) {
      const linhas = s.slice(i0).split("\n").slice(1), out = [];
      for (const l of linhas) { const t = l.trim(); if (/^(Advert[êe]ncias e Determina|Informa[çc][õo]es Processuais|Identifica[çc][ãa]o biom|Endere[çc]os?$|Observa[çc][ãa]o:)/i.test(t)) break; if (!t || CAB.test(t)) continue; out.push(t); }
      r.sintese = out.join(" ").replace(/\s+/g, " ").trim();
    }
    if (!c.mandado && !c.nome) r.avisos.push("Não reconheci este PDF como mandado do BNMP. Preencha os campos à mão.");
    return r;
  }
  function endereco(l) {
    const t = String(l || "").trim(), o = {};
    const cep = t.match(/CEP\s*([\d.\-]+)/i); if (cep) o.cep = fmtCEP(cep[1]);
    const mu = t.match(/,\s*([^,]+?)\s*[-–]\s*([A-Z]{2})\s*$/); if (mu) o.mun = mu[1].trim().replace(/^Itajai$/i, "Itajaí") + "/" + mu[2];
    const partes = t.replace(/,?\s*CEP\s*[\d.\-]+/i, "").replace(/,\s*[^,]+?\s*[-–]\s*[A-Z]{2}\s*$/, "").split(",").map(x => x.trim()).filter(Boolean);
    if (partes.length >= 3) { o.bairro = partes.pop(); o.end = partes.join(", "); } else o.end = partes.join(", ");
    return o;
  }

  /* ---------------- dados copiados do sistema (rótulo numa linha, valor na seguinte) ---------------- */
  const ROT = { "nome": "nome", "nome completo": "nome", "sexo": "", "data de nascimento": "nasc", "nascimento": "nasc", "local de nascimento": "", "filiacoes": "fil", "filiacao": "fil", "nome da mae": "mae", "mae": "mae", "pai": "", "rg": "rg", "cpf": "cpf", "alcunha / nome falso": "", "alcunha": "", "nome falso": "", "endereco": "end", "telefone": "tel", "celular": "tel" };
  function lerColado(txt) {
    const L = String(txt || "").replace(/\u00a0/g, " ").split(/\r?\n/).map(x => x.trim()).filter(Boolean), V = {}; let cur = null;
    for (const l of L) {
      const k = semAc(l).toLowerCase().replace(/:$/, "").replace(/\s+/g, " ");
      if (k in ROT) { cur = k; V[cur] = V[cur] || []; continue; }
      const m = l.match(/^([^:]{2,30}):\s*(.+)$/); if (m) { const k2 = semAc(m[1]).toLowerCase().trim(); if (k2 in ROT) { V[k2] = [m[2].trim()]; cur = k2; continue; } }
      if (cur) V[cur].push(l);
    }
    const c = {}, um = k => limpa((V[k] || []).join(" "));
    if (um("nome")) c.nome = um("nome"); if (um("nome completo")) c.nome = um("nome completo");
    const nas = um("data de nascimento") || um("nascimento"); if (/\d{2}\/\d{2}\/\d{4}/.test(nas)) c.nasc = nas.match(/\d{2}\/\d{2}\/\d{4}/)[0];
    const mae = um("nome da mae") || um("mae") || limpa((V["filiacoes"] || V["filiacao"] || [])[0]); if (mae) c.mae = mae;
    const cpf = um("cpf"); if (cpf) c.cpf = fmtCPF(cpf);
    const rg = um("rg"); if (rg) { const m = rg.match(/^(.+?)\s*\((.+)\)\s*$/); c.doc = "RG " + (m ? m[1] + " " + (ufDe(m[2]) || m[2]) : rg); }
    const en = um("endereco"); if (en) Object.assign(c, endereco(en));
    const tel = um("telefone") || um("celular"); if (tel) c.tel = tel;
    return c;
  }

  /* ---------------- PDF: lê o texto com o pdf.js (carregado só quando precisa) ---------------- */
  let pdfjsP = null;
  function pdfjs() { if (!pdfjsP) pdfjsP = import(PDFJS).then(m => { m.GlobalWorkerOptions.workerSrc = PDFJS_W; return m; }); return pdfjsP; }
  async function textoPDF(buf) {
    const lib = await pdfjs(), doc = await lib.getDocument({ data: new Uint8Array(buf.slice(0)), isEvalSupported: false }).promise; let s = "";
    for (let p = 1; p <= Math.min(doc.numPages, 6); p++) { const tc = await (await doc.getPage(p)).getTextContent(); for (const it of tc.items) s += it.str + (it.hasEOL ? "\n" : ""); s += "\n"; }
    return s;
  }

  /* ---------------- situação pela OS 139 (art. 2º a 5º) ---------------- */
  function situacao(r, quando, ufMand, comarca) {
    const out = { hip: "", bloq: "", aviso: [] };
    const reg = (r && r.regime) || "";
    if (reg && !/aberto/i.test(reg)) { out.bloq = `Regime ${reg}: não é caso desta OS. Procedimento ordinário: encaminhar ao Complexo Penitenciário do Vale do Itajaí (art. 2º, parágrafo único).`; return out; }
    if (r && r.validade) { const [d, m, a] = r.validade.split("/").map(Number); if (new Date(a, m - 1, d, 23, 59) < quando) out.aviso.push(`A validade do mandado (${r.validade}) já passou. Confirme no BNMP pela Central.`); }
    const exp = expediente(quando), itj = /itaja/i.test(semAc(comarca || "")) && (!ufMand || ufMand === "SC");
    if (itj && exp) { out.bloq = "Mandado da Comarca de Itajaí durante o expediente forense (seg a sex, 12h às 19h): conduzir a pessoa à unidade judiciária indicada no mandado, no Fórum de Itajaí, para a audiência admonitória (art. 3º). Não é caso de termo."; return out; }
    out.hip = ufMand && ufMand !== "SC" ? "estado" : !exp ? "fora" : "outra";
    return out;
  }
  const HIP = { outra: "outra comarca de SC, no expediente forense", fora: "fora do expediente forense", estado: "outro estado da Federação" };

  /* ---------------- desenho do termo (modelo do Anexo II, A4) ---------------- */
  const imgCache = {};
  const carrega = src => imgCache[src] || (imgCache[src] = new Promise(r => { if (!src) return r(null); const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; }));
  const AZ = "#1f3a8a", TX = "#111", FONTE = "Carlito, Calibri, 'Segoe UI', Roboto, Arial, sans-serif";
  async function canvasTermo(t, via) {
    const K = 2, W = 827, H = 1170, c = document.createElement("canvas"); c.width = W * K; c.height = H * K;
    const x = c.getContext("2d"); x.scale(K, K); x.fillStyle = "#fff"; x.fillRect(0, 0, W, H); x.textBaseline = "alphabetic";
    const [iI, iG, iC, iA, iP, iF] = await Promise.all([carrega(IMG.itajai), carrega(IMG.gm), carrega(IMG.canto), carrega(t.assinatura), carrega(t.polegar), carrega(t.foto)]);
    if (iI) x.drawImage(iI, 24, 25, 406, 63); if (iG) x.drawImage(iG, 714, 16, 67, 80);
    if (iC) { x.save(); x.beginPath(); x.rect(0, 0, W, H); x.clip(); x.drawImage(iC, 695, 1038, 132, 132); x.restore(); }
    const f = (sz, b) => x.font = (b ? "bold " : "") + sz + "px " + FONTE;
    const tx = (s, X, Y, sz = 12, b = false, cor = TX, al = "left") => { f(sz, b); x.fillStyle = cor; x.textAlign = al; x.fillText(s, X, Y); x.textAlign = "left"; };
    const ln = (x1, x2, y, cor = "#555", w = .8) => { x.strokeStyle = cor; x.lineWidth = w; x.beginPath(); x.moveTo(x1, y + .5); x.lineTo(x2, y + .5); x.stroke(); };
    const campo = (rot, x1, xl, x2, y, val) => { tx(rot, x1, y, 12); ln(xl, x2, y + 2); const v = String(val || ""); if (!v) return; let sz = 12.5; f(sz); while (x.measureText(v).width > x2 - xl - 6 && sz > 7.5) { sz -= .5; f(sz); } tx(v, xl + 3, y - 1, sz, false, "#0b2a6f"); };
    const barra = (y, s) => { x.fillStyle = "#dbe4f3"; x.fillRect(79, y, 668, 20); tx(s, 87, y + 15, 12, true, AZ); };
    const caixa = (X, Y, mark) => { x.strokeStyle = "#333"; x.lineWidth = .9; x.strokeRect(X + .5, Y + .5, 11, 11); if (mark) { x.strokeStyle = "#0b2a6f"; x.lineWidth = 1.8; x.beginPath(); x.moveTo(X + 2.5, Y + 6.5); x.lineTo(X + 5, Y + 9.5); x.lineTo(X + 10, Y + 2.5); x.stroke(); } };
    tx("TERMO DE COMPROMISSO DE COMPARECIMENTO", 413, 121, 15, true, AZ, "center");
    tx("Mandado de prisão para cumprimento de pena em regime aberto", 413, 139, 10.5, false, TX, "center");
    tx("Ordem de Serviço nº 139/2026 – DO  •  Resolução Conjunta Interinstitucional nº 3/2026 (DJE de 10/12/2026)", 413, 154, 10.5, false, TX, "center");
    const d = t.dados || {};
    campo("Relatório/ocorrência nº", 79, 210, 326, 186, d.ocorr); campo("Data:", 340, 372, 458, 186, dBR(d.data)); campo("Hora:", 472, 505, 557, 186, d.hora); campo("Viatura:", 569, 618, 747, 186, d.vtr);
    campo("Local da abordagem:", 79, 194, 747, 214, d.local);
    barra(229, "1. DADOS DA PESSOA");
    /* foto atualizada da pessoa (3x4) à direita dos dados */
    x.strokeStyle = "#555"; x.lineWidth = .8; x.strokeRect(655.5, 256.5, 91, 114);
    if (iF) { const r = Math.max(90 / iF.width, 113 / iF.height), w = iF.width * r, h = iF.height * r; x.save(); x.beginPath(); x.rect(656, 257, 90, 113); x.clip(); x.drawImage(iF, 701 - w / 2, 313.5 - h / 2, w, h); x.restore(); }
    else { tx("Foto", 701, 310, 10, false, "#777", "center"); tx("(3x4)", 701, 323, 9, false, "#777", "center"); }
    campo("Nome completo:", 79, 175, 643, 273, d.nome);
    campo("Nome da mãe:", 79, 162, 452, 301, d.mae); campo("Nascimento:", 462, 527, 643, 301, d.nasc);
    campo("Documento (tipo e nº):", 79, 207, 400, 329, d.doc); campo("CPF:", 410, 438, 643, 329, d.cpf);
    campo("Endereço atualizado (rua e nº):", 79, 249, 643, 357, d.end);
    campo("Bairro:", 79, 117, 318, 384, d.bairro); campo("Município/UF:", 333, 413, 582, 384, d.mun); campo("CEP:", 597, 625, 747, 384, d.cep);
    campo("Ponto de referência:", 79, 193, 747, 412, d.ref);
    campo("Telefone para contato:", 79, 205, 458, 439, d.tel); campo("Outro telefone:", 471, 560, 747, 439, d.tel2);
    barra(454, "2. DADOS DO MANDADO");
    campo("Nº do mandado (BNMP):", 79, 217, 747, 498, d.mandado);
    campo("Juízo/Vara que expediu:", 79, 213, 528, 526, d.juizo); campo("Comarca/UF:", 541, 613, 747, 526, d.comarca);
    campo("Confirmado no BNMP pela Central em (hora):", 79, 328, 458, 554, d.confHora); campo("Operador:", 471, 533, 747, 554, d.operador);
    tx("Hipótese:", 79, 582, 12, true); caixa(145, 572, d.hip === "outra"); tx(HIP.outra, 162, 582, 11.5); caixa(427, 572, d.hip === "fora"); tx(HIP.fora, 443, 582, 11.5); caixa(600, 572, d.hip === "estado"); tx(HIP.estado, 617, 582, 11.5);
    barra(596, "3. COMPROMISSO");
    /* parágrafo justificado com trechos em negrito */
    const par = (runs, X, Y, w, lh, ultimaJust) => {
      /* palavras com trechos em negrito; pontuação gruda na palavra anterior */
      const pal = []; for (const [s, b] of runs) for (const p of s.split(/(\s+)/)) { if (!p) continue; if (/^\s+$/.test(p)) { pal.sep = true; continue; } if (pal.length && !pal.sep && /^[,.;:)]/.test(p)) pal[pal.length - 1].push([p, b]); else pal.push([[p, b]]); pal.sep = false; }
      const larg = W0 => W0.reduce((a, [p, b]) => { f(12, b); return a + x.measureText(p).width; }, 0), esp = (f(12), x.measureText(" ").width);
      const desenha = (W0, xx, yy) => { for (const [p, b] of W0) { tx(p, xx, yy, 12, b); f(12, b); xx += x.measureText(p).width; } };
      const rec0 = par.recuo || 0; let linha = [], lw = 0, y = Y; const linhas = [];
      for (const w0 of pal) { const lw0 = larg(w0); if (linha.length && lw + esp + lw0 > w - (linhas.length ? 0 : rec0)) { linhas.push(linha); linha = []; lw = 0; } lw += (linha.length ? esp : 0) + lw0; linha.push(w0); }
      if (linha.length) linhas.push(linha);
      linhas.forEach((L, i) => { const tot = L.reduce((a, w0) => a + larg(w0), 0), just = (i < linhas.length - 1 || ultimaJust) && L.length > 1, gap = just ? (w - (i === 0 ? rec0 : 0) - tot) / (L.length - 1) : esp; let xx = X + (i === 0 ? rec0 : 0); for (const w0 of L) { desenha(w0, xx, y); xx += larg(w0) + gap; } y += lh; });
      par.recuo = 0; return y;
    };
    let y = par([["Eu, acima qualificado(a), declaro que fui cientificado(a) da existência do mandado de prisão acima identificado, expedido para cumprimento de pena em ", false], ["regime aberto", true], [", e que as informações que prestei são verdadeiras. Assumo o compromisso de:", false]], 79, 639, 668, 17);
    const dc = d.compData ? dBR(d.compData) : "____/____/________";
    y = par([["a) ", false], ["comparecer ao Fórum da comarca do meu domicílio no primeiro dia útil seguinte", true], [" a esta abordagem, em " + dc + ", para a realização da audiência admonitória;", false]], 96, y + 8, 651, 17);
    y = par([["b) cumprir as condições estabelecidas no mandado;", false]], 96, y + 1, 651, 17);
    y = par([["c) quando a abordagem ocorrer fora do expediente forense, ", false], ["deslocar-me imediatamente para a minha residência", true], [".", false]], 96, y + 1, 651, 17);
    x.fillStyle = "#f2f2f2"; x.fillRect(79, 762, 668, 61); x.strokeStyle = AZ; x.lineWidth = 1; x.strokeRect(79.5, 762.5, 668, 61);
    par([["ADVERTÊNCIA:", true], [" fui advertido(a) expressamente do dever de comparecer ao fórum na data acima e de que o descumprimento deste compromisso poderá acarretar as medidas judiciais cabíveis, nos termos da Lei de Execução Penal.", false]], 87, 780, 652, 17);
    /* assinatura e polegar */
    if (iA && !t.recusa) { const r = Math.min(400 / iA.width, 62 / iA.height); x.drawImage(iA, 90, 895 - iA.height * r, iA.width * r, iA.height * r); }
    ln(79, 495, 897, "#222", 1); tx("Assinatura do(a) compromissado(a)", 79, 914, 11.5);
    x.strokeStyle = "#555"; x.lineWidth = .8; x.strokeRect(643.5, 847.5, 104, 68);
    if (iP && !t.recusa) { const r = Math.min(100 / iP.width, 64 / iP.height), w = iP.width * r, h = iP.height * r; x.drawImage(iP, 695 - w / 2, 881 - h / 2, w, h); }
    else { tx("Polegar direito", 695, 894, 9.5, false, TX, "center"); tx("(se não puder assinar)", 695, 907, 9.5, false, TX, "center"); }
    const gms = t.gms || [];
    [[79, 402], [424, 747]].forEach(([a, b], i) => { const g = gms[i]; if (g && g.nome) tx(g.nome + (g.mat ? " – mat. " + g.mat : ""), a + 4, 958, 12, false, "#0b2a6f"); ln(a, b, 963, "#222", 1); tx("Guarda Municipal – nome, matrícula e assinatura", a, 979, 11.5); });
    caixa(79, 990, !!t.recusa);
    par.recuo = 17; par([["Recusa:", true], [" a pessoa recusou-se a prestar o compromisso ou a fornecer os dados solicitados e foi encaminhada ao ", false], ["Complexo Penitenciário do Vale do Itajaí", true], [" (art. 5º da OS nº 139/2026).", false]], 79, 1001, 668, 17);
    tx(via === 2 ? "2ª VIA – COMPROMISSADO(A)" : "1ª VIA – GUARDA MUNICIPAL (anexar ao relatório da ocorrência)", 413, 1036, 11.5, true, AZ, "center");
    tx("Guarda Municipal de Itajaí", 68, 1081, 13, false, AZ); tx("Endereço: Rua Blumenau 1500 barra do rio Itajaí  | E-mail: coordenadorgmi@itajai.sc.gov.br", 68, 1099, 13, false, AZ); tx("Telefone: (47) 3249 -5800", 68, 1117, 13, false, AZ);
    if (t.id) tx("Gerado no aplicativo GMI • " + t.id + (t.criadoEm ? " • " + new Date(t.criadoEm).toLocaleString("pt-BR") : ""), 413, 1160, 8, false, "#888", "center");
    return c;
  }

  /* ---------------- PDF mínimo com as páginas em JPEG (sem biblioteca externa) ---------------- */
  function pdfDeJPEGs(jpgs) {
    const enc = new TextEncoder(), partes = [], offs = []; let tam = 0;
    const put = b => { const u = typeof b === "string" ? enc.encode(b) : b; partes.push(u); tam += u.length; };
    const obj = (n, corpo, bin) => { offs[n] = tam; put(n + " 0 obj\n"); put(corpo); if (bin) { put(bin); put("\nendstream"); } put("\nendobj\n"); };
    put("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
    const n = jpgs.length, pg = i => 3 + i * 3; const kids = jpgs.map((_, i) => pg(i) + " 0 R").join(" ");
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>"); obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${n} >>`);
    jpgs.forEach((j, i) => {
      const b = atob(j.dataURL.split(",")[1]), u = new Uint8Array(b.length); for (let k = 0; k < b.length; k++) u[k] = b.charCodeAt(k);
      const cs = `q 595.28 0 0 841.89 0 0 cm /Im0 Do Q`;
      obj(pg(i), `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 ${pg(i) + 2} 0 R >> >> /Contents ${pg(i) + 1} 0 R >>`);
      obj(pg(i) + 1, `<< /Length ${cs.length} >>\nstream\n`, enc.encode(cs));
      obj(pg(i) + 2, `<< /Type /XObject /Subtype /Image /Width ${j.w} /Height ${j.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${u.length} >>\nstream\n`, u);
    });
    const xref = tam, tot = 3 + n * 3; let xr = `xref\n0 ${tot}\n0000000000 65535 f \n`; for (let i = 1; i < tot; i++) xr += String(offs[i]).padStart(10, "0") + " 00000 n \n";
    put(xr); put(`trailer\n<< /Size ${tot} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    return new Blob(partes, { type: "application/pdf" });
  }
  async function pdfTermo(t) {
    const pgs = []; for (const v of [1, 2]) { const c = await canvasTermo(t, v); pgs.push({ dataURL: c.toDataURL("image/jpeg", 0.88), w: c.width, h: c.height }); }
    return pdfDeJPEGs(pgs);
  }
  const nomeArq = t => `Termo OS 139 - ${((t.dados || {}).nome || "sem nome").split(" ")[0]} - ${dBR((t.dados || {}).data).replace(/\//g, "-")}.pdf`;
  function baixar(blob, nome) { const u = URL.createObjectURL(blob), a = document.createElement("a"); a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 8000); }
  async function compartilhar(blob, nome) {
    try { const f = new File([blob], nome, { type: blob.type }); if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: nome }); return true; } } catch (e) { if (e && e.name === "AbortError") return true; }
    baixar(blob, nome); return false;
  }
  const b64 = buf => { let s = ""; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
  const blobDeB64 = (b, tipo) => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new Blob([u], { type: tipo || "application/pdf" }); };

  /* ---------------- LGPD: registro de acessos, CPF mascarado e prazo de guarda ---------------- */
  /* Todo acesso aos dados de uma pessoa abordada (lista, PDF, mandado) fica em termos139Acessos, que ninguém altera nem apaga. */
  function acesso(db, quem, acao, ids) {
    try { ids = [].concat(ids || []).filter(Boolean).slice(0, 300); if (!ids.length || !quem || !quem.uid) return;
      db.collection("termos139Acessos").add({ acao, ids, termoId: ids.length === 1 ? ids[0] : "", uid: quem.uid, nome: quem.nome || "", role: quem.role || "", t: Date.now(), em: firebase.firestore.FieldValue.serverTimestamp() }).catch(() => { }); } catch (e) { }
  }
  const mascCPF = c => { const d = String(c || "").replace(/\D/g, ""); return d.length === 11 ? "***." + d.slice(3, 6) + "." + d.slice(6, 9) + "-**" : (c ? "***" : ""); };
  const PRIV = "Proteção de dados (LGPD, Lei 13.709/2018): os dados desta pessoa são tratados só para cumprir o mandado e a OS 139/2026 (art. 7º, II e III, e art. 23 da LGPD). Ficam no sistema da Guarda, com acesso restrito à Supervisão e ao Comando, e cada acesso fica registrado. Não copie, fotografe a tela nem repasse por WhatsApp ou outros meios.";
  const ACESSO = { lista: "viu na lista", pdf: "baixou o PDF", mandado: "baixou o mandado", compartilhar: "compartilhou o PDF", criou: "preencheu o termo" };

  /* ---------------- formulário no app ---------------- */
  const CAMPOS = [
    ["sec", "Abordagem"], ["ocorr", "Relatório/ocorrência nº"], ["data", "Data", "date"], ["hora", "Hora", "time"], ["vtr", "Viatura"], ["local", "Local da abordagem"],
    ["sec", "1. Dados da pessoa"], ["nome", "Nome completo"], ["mae", "Nome da mãe"], ["nasc", "Nascimento (dd/mm/aaaa)"], ["doc", "Documento (tipo e nº)"], ["cpf", "CPF", "cpf"],
    ["end", "Endereço atualizado (rua e nº) – pergunte à pessoa"], ["bairro", "Bairro"], ["mun", "Município/UF"], ["cep", "CEP"], ["ref", "Ponto de referência"], ["tel", "Telefone para contato", "tel"], ["tel2", "Outro telefone", "tel"],
    ["sec", "2. Dados do mandado"], ["mandado", "Nº do mandado (BNMP)"], ["juizo", "Juízo/Vara que expediu"], ["comarca", "Comarca/UF"], ["confHora", "Confirmado no BNMP pela Central em (hora) – opcional", "time"], ["operador", "Operador da Central – opcional"]
  ];
  const OBRIG = ["data", "hora", "local", "nome", "end", "mun", "tel", "mandado", "juizo", "comarca"];   // confirmação pela Central é opcional
  let F = null;   // estado do formulário aberto

  function abrir(ctx) {
    const { db, U, S, toast, NOMESGM, lastFix, ruaBairro } = ctx;
    let m = document.getElementById("mT139"); if (!m) { m = document.createElement("div"); m.className = "modal"; m.id = "mT139"; document.body.appendChild(m); }
    const ag = new Date();
    F = { ctx, dados: { data: isoL(ag), hora: hm(ag), vtr: (S && !S.fim && S.viatura) || "" }, leitura: null, mandadoBuf: null, mandadoNome: "", sit: null, recusa: false, polegar: "", assinou: false };
    const g = (S && S.gu) || {}, eu = String(U.nome || ""), equipe = [g.comandante, g.motorista, ...(g.patrulheiros || [])].filter(Boolean);
    const achaMat = nm => { const p = (NOMESGM || []).find(x => x.g === nm || x.n === nm); return p ? String(p.m || "") : ""; };
    const meu = (NOMESGM || []).find(x => String(x.m) === String(U.matricula || "")), meuG = meu ? meu.g : "";
    const outros = equipe.filter(n => n !== meuG && n !== eu);
    m.innerHTML = `<div class="box" style="max-width:720px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h2 style="margin:0">Mandado em regime aberto</h2><button class="sec" id="t9X" style="width:auto">Fechar</button></div>
      <p class="mut" style="margin:4px 0 10px;font-size:13.5px">OS 139/2026 – DO. Antes de tudo: confirme a identidade da pessoa e o mandado (regime, juízo e se há ordem expressa de recolhimento) e avise a Supervisão.</p>
      <p style="font-size:12.5px;margin:0 0 8px;padding:8px 10px;border-radius:10px;background:#EEF1F7;color:#3b4660">${esc(PRIV)}</p>
      <div class="card" style="padding:12px;margin:8px 0;background:#F4F7FD">
        <b>1. Anexe o mandado (PDF)</b><input type="file" id="t9Arq" accept="application/pdf,.pdf" style="margin-top:6px">
        <div id="t9ArqMsg" class="mut" style="font-size:13px;margin-top:4px"></div>
        <b style="display:block;margin-top:10px">2. Cole os dados da pessoa copiados do sistema</b>
        <textarea id="t9Col" rows="4" placeholder="Nome&#10;FULANO DE TAL&#10;Data de Nascimento&#10;01/01/1990&#10;Filiações&#10;…&#10;CPF&#10;…"></textarea>
        <button class="sec" id="t9ColOk" style="margin-top:6px">Ler os dados colados</button><div id="t9ColMsg" class="mut" style="font-size:13px;margin-top:4px"></div>
      </div>
      <div class="card" style="padding:12px;margin:8px 0;background:#F4F7FD;display:flex;gap:12px;align-items:center">
        <div id="t9FotoV" style="width:72px;height:90px;border:1px dashed #98A2B8;border-radius:10px;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;flex:none;font-size:11px;color:#777">sem foto</div>
        <div><b>3. Foto atualizada da pessoa *</b><div class="mut" style="font-size:12.5px">De frente, rosto inteiro. Vai no termo.</div>
        <label class="sec" style="display:inline-flex;align-items:center;margin:6px 0 0;padding:10px 14px;border-radius:14px;background:#1f3a8a;color:#fff;font-size:14px;cursor:pointer">Tirar foto<input type="file" id="t9Foto" accept="image/*" capture="environment" style="display:none"></label></div>
      </div>
      <div id="t9Sit"></div><div id="t9Sint"></div>
      <div id="t9Form"></div>
      <label>Hipótese</label><div id="t9Hip"></div>
      <label for="t9Comp">Comparecer ao fórum em (primeiro dia útil seguinte)</label><input type="date" id="t9Comp">
      <label>Guardas Municipais</label>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><input id="t9G1" value="${esc(meuG || eu)}"><input id="t9M1" value="${esc(U.matricula || "")}" placeholder="matrícula" inputmode="numeric"></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:6px"><input id="t9G2" list="t9GL" value="${esc(outros[0] || "")}" placeholder="2º GM"><input id="t9M2" value="${esc(achaMat(outros[0] || ""))}" placeholder="matrícula" inputmode="numeric"></div>
      <datalist id="t9GL">${(NOMESGM || []).map(x => `<option value="${esc(x.g)}">`).join("")}</datalist>
      <div class="card" style="padding:12px;margin:12px 0;border:2px solid #C9D1E3">
        <b>Assinatura da pessoa</b><span class="mut" style="font-size:12.5px"> – com o dedo, na área branca</span>
        <canvas id="t9Ass" style="display:block;width:100%;height:170px;background:#fff;border:1px dashed #98A2B8;border-radius:12px;margin-top:6px;touch-action:none"></canvas>
        <div style="display:flex;gap:8px;margin-top:6px;flex-wrap:wrap"><button class="sec" id="t9Limpa" style="width:auto">Limpar</button>
        <label class="sec" style="display:inline-flex;align-items:center;gap:6px;margin:0;padding:10px 14px;border-radius:14px;background:#EEF1F7;color:var(--ink);font-size:14px;cursor:pointer">Não pode assinar: foto do polegar<input type="file" id="t9Pol" accept="image/*" capture="environment" style="display:none"></label></div>
        <div id="t9PolV" class="mut" style="font-size:13px;margin-top:4px"></div>
      </div>
      <label style="display:flex;gap:8px;align-items:flex-start;font-size:14px;color:var(--ink);font-weight:500"><input type="checkbox" id="t9Rec" style="width:22px;height:22px;flex:none;margin-top:1px"> <span><b>Recusa:</b> a pessoa recusou o compromisso ou os dados. Será encaminhada ao Complexo Penitenciário do Vale do Itajaí (art. 5º).</span></label>
      <div class="err" id="t9Err"></div>
      <div class="row" style="margin-top:10px"><button class="pri" id="t9Ok">Salvar e gerar o PDF</button></div>
    </div>`;
    m.classList.add("on");
    const $ = s => m.querySelector(s);
    $("#t9X").onclick = () => { m.classList.remove("on"); F = null; };
    $("#t9Form").innerHTML = CAMPOS.map(([k, r, tp]) => k === "sec" ? `<h3 style="margin:14px 0 2px;font-size:15px;color:#1f3a8a">${esc(r)}</h3>` : `<label for="t9_${k}">${esc(r)}${OBRIG.includes(k) ? " *" : ""}</label><input id="t9_${k}" ${tp === "date" ? 'type="date"' : tp === "time" ? 'type="time"' : ""} ${tp === "tel" || tp === "cpf" ? 'inputmode="numeric"' : ""}>`).join("");
    const preenche = (o, sobrescreve) => { for (const [k, v] of Object.entries(o || {})) { const e = $("#t9_" + k); if (e && v && (sobrescreve || !e.value)) { e.value = v; e.style.background = "#FFF8DB"; } } };
    preenche(F.dados, true); CAMPOS.forEach(([k]) => { const e = $("#t9_" + k); if (e) e.style.background = ""; });
    /* a pessoa pode não ter telefone */
    { const tel = $("#t9_tel"), l = document.createElement("label"); l.style.cssText = "display:flex;gap:8px;align-items:center;margin:6px 0 0;font-size:14px;color:var(--ink);font-weight:500"; l.innerHTML = '<input type="checkbox" id="t9SemTel" style="width:20px;height:20px;flex:none"> A pessoa não possui telefone'; tel.after(l);
      $("#t9SemTel").onchange = e => { const on = e.target.checked; ["#t9_tel", "#t9_tel2"].forEach(s => { const x = $(s); x.disabled = on; if (on) x.value = ""; x.style.opacity = on ? ".5" : ""; }); }; }
    $("#t9G2").onchange = () => { const v = achaMat($("#t9G2").value); if (v) $("#t9M2").value = v; };
    if (lastFix && ruaBairro) ruaBairro(+lastFix[0].toFixed(6), +lastFix[1].toFixed(6)).then(r => { const e = $("#t9_local"); if (r && (r.rua || r.bairro) && e && !e.value) { e.value = [r.rua, r.bairro].filter(Boolean).join(", ") + " – Itajaí/SC"; e.style.background = "#FFF8DB"; } }).catch(() => { });
    const hipUI = sel => { $("#t9Hip").innerHTML = Object.entries(HIP).map(([k, r]) => `<label style="display:flex;gap:8px;align-items:center;margin:6px 0;font-size:14px;color:var(--ink);font-weight:500"><input type="radio" name="t9Hip" value="${k}" ${sel === k ? "checked" : ""} style="width:auto"> ${esc(r)}</label>`).join(""); };
    const quando = () => { const d = $("#t9_data").value, h = $("#t9_hora").value || "00:00"; return d ? new Date(d + "T" + h + ":00") : new Date(); };
    const recalcula = () => {
      const q = quando(), com = $("#t9_comarca").value, uf = (com.match(/\/\s*([A-Z]{2})\s*$/) || [])[1] || (F.leitura && F.leitura.uf) || "";
      const comN = com.replace(/\/\s*[A-Z]{2}\s*$/, "");
      F.sit = situacao(F.leitura, q, uf, comN);
      $("#t9Sit").innerHTML = (F.sit.bloq ? `<div class="card" style="padding:12px;margin:8px 0;background:#FDECEC;border:2px solid #C62828"><b style="color:#8E1B1B">Atenção:</b> ${esc(F.sit.bloq)}</div>` : "") + F.sit.aviso.map(a => `<div class="card" style="padding:10px;margin:6px 0;background:#FFF4D6;border:1px solid #E0A800">${esc(a)}</div>`).join("") + (!F.sit.bloq && (F.leitura || com) ? `<div class="mut" style="font-size:13px;margin:4px 0">Expediente forense do TJSC: seg a sex, 12h às 19h (recesso de 20/12 a 06/01). Agora: <b>${expediente(q) ? "no expediente" : "fora do expediente"}</b>. A hipótese foi marcada pelo app; confira.</div>` : "");
      const atual = (m.querySelector('input[name="t9Hip"]:checked') || {}).value; hipUI(F.sit.hip || atual || ""); 
      if (!$("#t9Comp").dataset.mexeu) $("#t9Comp").value = proximoDiaUtil(q);
    };
    hipUI(""); recalcula();
    ["#t9_data", "#t9_hora", "#t9_comarca"].forEach(s => $(s).addEventListener("change", recalcula));
    $("#t9Comp").onchange = () => $("#t9Comp").dataset.mexeu = "1";
    /* mandado */
    $("#t9Arq").onchange = async e => {
      const fl = e.target.files && e.target.files[0]; if (!fl) return; const msg = $("#t9ArqMsg"); msg.textContent = "Lendo o mandado…";
      try {
        const buf = await fl.arrayBuffer(); F.mandadoBuf = buf; F.mandadoNome = fl.name || "mandado.pdf";
        const r = lerMandadoTexto(await textoPDF(buf)); F.leitura = r; preenche(r.campos, true);
        const lidos = Object.values(r.campos).filter(Boolean).length;
        msg.innerHTML = r.avisos.length ? `<span style="color:#8E1B1B">${esc(r.avisos.join(" "))}</span>` : `Mandado lido: ${lidos} campos preenchidos (em amarelo). Regime: <b>${esc(r.regime || "?")}</b>${r.validade ? ` • validade ${esc(r.validade)}` : ""}${r.especie ? ` • ${esc(r.especie)}` : ""}. O endereço do mandado pode estar desatualizado: <b>pergunte à pessoa</b>.${buf.byteLength > MAX_ANEXO ? " O arquivo é grande demais para ficar guardado com o termo; guarde-o à parte." : ""}`;
        $("#t9Sint").innerHTML = r.sintese ? `<details class="card" style="padding:10px 12px;margin:8px 0" open><summary><b>Síntese da decisão</b> – leia: há ordem expressa de recolhimento?</summary><p style="font-size:13.5px;margin:8px 0 0">${esc(r.sintese)}</p></details>` : "";
        confereCPF(); recalcula();
      } catch (err) { msg.innerHTML = `<span style="color:#8E1B1B">Não foi possível ler o PDF (${esc(err.message || err)}). Preencha à mão.</span>`; }
    };
    let colado = null;
    const confereCPF = () => { const a = F.leitura && F.leitura.campos.cpf, b = colado && colado.cpf; const el = $("#t9ColMsg"); if (a && b && a.replace(/\D/g, "") !== b.replace(/\D/g, "")) el.innerHTML = `<span style="color:#8E1B1B"><b>O CPF do sistema (${esc(b)}) é diferente do mandado (${esc(a)}).</b> Confirme a identidade antes de continuar.</span>`; };
    $("#t9ColOk").onclick = () => {
      colado = lerColado($("#t9Col").value); const n = Object.keys(colado).length;
      if (!n) { $("#t9ColMsg").textContent = "Não reconheci os dados. Confira se copiou com os rótulos (Nome, Data de Nascimento, Filiações, RG, CPF…)."; return; }
      preenche(colado, false); $("#t9ColMsg").textContent = `${n} dado(s) lido(s); os campos vazios foram preenchidos (em amarelo).`; confereCPF();
    };
    /* assinatura */
    const cv = $("#t9Ass"), cx = cv.getContext("2d"); const ajusta = () => { const r = cv.getBoundingClientRect(), k = window.devicePixelRatio || 1; cv.width = Math.max(300, r.width * k); cv.height = r.height * k; cx.setTransform(k, 0, 0, k, 0, 0); cx.lineWidth = 2.6; cx.lineCap = "round"; cx.lineJoin = "round"; cx.strokeStyle = "#0b2a6f"; };
    setTimeout(ajusta, 30);
    let des = false, ult = null; const pt = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener("pointerdown", e => { des = true; ult = pt(e); cv.setPointerCapture(e.pointerId); e.preventDefault(); });
    cv.addEventListener("pointermove", e => { if (!des) return; const p = pt(e); cx.beginPath(); cx.moveTo(ult[0], ult[1]); cx.lineTo(p[0], p[1]); cx.stroke(); ult = p; F.assinou = true; e.preventDefault(); });
    const fim = () => { des = false; }; cv.addEventListener("pointerup", fim); cv.addEventListener("pointercancel", fim);
    $("#t9Limpa").onclick = () => { cx.clearRect(0, 0, cv.width, cv.height); F.assinou = false; };
    $("#t9Pol").onchange = async e => { const fl = e.target.files && e.target.files[0]; if (!fl) return; F.polegar = await reduz(fl, 500, .75); $("#t9PolV").innerHTML = `<img src="${F.polegar}" style="height:70px;border-radius:8px;vertical-align:middle"> foto do polegar anexada <button class="sec" id="t9PolX" style="width:auto;padding:4px 10px">tirar</button>`; $("#t9PolX").onclick = () => { F.polegar = ""; $("#t9PolV").textContent = ""; }; };
    $("#t9Rec").onchange = () => F.recusa = $("#t9Rec").checked;
    $("#t9Foto").onchange = async e => { const fl = e.target.files && e.target.files[0]; if (!fl) return; F.foto = await reduz(fl, 640, .78); $("#t9FotoV").innerHTML = F.foto ? `<img src="${F.foto}" style="width:100%;height:100%;object-fit:cover">` : "sem foto"; };
    $("#t9Ok").onclick = async () => {
      const err = $("#t9Err"); err.textContent = "";
      const d = {}; CAMPOS.forEach(([k]) => { const e = $("#t9_" + k); if (e) d[k] = e.value.trim(); });
      d.hip = (m.querySelector('input[name="t9Hip"]:checked') || {}).value || ""; d.compData = $("#t9Comp").value;
      const rec = $("#t9Rec").checked, semTel = $("#t9SemTel").checked;
      if (semTel) { d.tel = "Não possui"; d.tel2 = ""; d.semTel = true; }
      if (F.sit && F.sit.bloq && !rec) { err.textContent = "Pela OS 139 este caso não é de termo (veja o aviso em vermelho). Se mesmo assim precisar registrar, fale com a Supervisão."; return; }
      if (!rec) {
        const falta = OBRIG.filter(k => !d[k]).map(k => (CAMPOS.find(c => c[0] === k) || [])[1]);
        if (falta.length) { err.textContent = "Preencha: " + falta.join(", ") + "."; return; }
        if (!d.hip) { err.textContent = "Marque a hipótese."; return; }
        if (!d.compData) { err.textContent = "Informe a data de comparecimento ao fórum."; return; }
        if (!F.foto) { err.textContent = "Tire a foto atualizada da pessoa."; return; }
        if (!F.assinou && !F.polegar) { err.textContent = "Falta a assinatura da pessoa (ou a foto do polegar, se ela não puder assinar)."; return; }
      } else if (!d.nome) { err.textContent = "Mesmo na recusa, informe ao menos o nome."; return; }
      const b = $("#t9Ok"); b.disabled = true; err.textContent = "Salvando…";
      try {
        const ass = F.assinou && !rec ? recorta(cv) : "";
        const t = {
          uid: U.uid, gmNome: U.nome || "", gmMat: String(U.matricula || ""), turnoId: (S && !S.fim && S.turnoId) || "", criadoEm: Date.now(),
          data: d.data, dados: d, recusa: rec, assinatura: ass, polegar: rec ? "" : (F.polegar || ""), foto: F.foto || "",
          gms: [{ nome: $("#t9G1").value.trim(), mat: $("#t9M1").value.trim() }, { nome: $("#t9G2").value.trim(), mat: $("#t9M2").value.trim() }].filter(x => x.nome),
          mandadoLido: F.leitura ? { regime: F.leitura.regime || "", validade: F.leitura.validade || "", especie: F.leitura.especie || "", processo: F.leitura.processo || "", sintese: (F.leitura.sintese || "").slice(0, 3000) } : null,
          temMandado: !!(F.mandadoBuf && F.mandadoBuf.byteLength <= MAX_ANEXO), mandadoNome: F.mandadoNome || "", status: rec ? "recusa" : "compromisso"
        };
        const ref = db.collection("termos139").doc(); t.id = ref.id;
        /* sem internet: fica guardado no celular e vai sozinho quando o sinal voltar (não espera o servidor) */
        let falha = null; const envio = ref.set(t).catch(e => { falha = e; });
        if (t.temMandado) ref.collection("anexos").doc("mandado").set({ uid: U.uid, nome: F.mandadoNome, tipo: "application/pdf", b64: b64(F.mandadoBuf), em: Date.now() }).catch(() => ref.update({ temMandado: false }).catch(() => { }));
        const chegou = await Promise.race([envio.then(() => !falha), new Promise(r => setTimeout(() => r(null), 6000))]);
        if (falha) throw falha;
        t.offline = chegou === null;
        const blob = await pdfTermo(t);
        err.innerHTML = "";
        m.querySelector(".box").innerHTML = `<h2 style="margin:0 0 6px">Termo salvo</h2><p>${rec ? "Recusa registrada. Encaminhe a pessoa ao Complexo Penitenciário do Vale do Itajaí (art. 5º)." : "Termo de compromisso salvo. Libere a pessoa no local e avise a Supervisão."} ${t.offline ? '<b style="color:#b91c1c">Sem internet agora:</b> o termo ficou guardado neste celular e vai para a Central sozinho quando houver sinal. Não desinstale o app nem saia da conta até o aviso “Aguardando internet” sumir.' : "A Supervisão e o Diretor Operacional já conseguem ver o termo na Central."}</p>
          <p class="mut" style="font-size:13.5px">Registre no relatório: nº do mandado, juízo, horário da abordagem e a providência adotada (art. 8º).</p>
          <div class="row"><button class="sec" id="t9Bx">Baixar o PDF</button><button class="pri" id="t9Sh">Compartilhar o PDF</button></div><div class="row" style="margin-top:8px"><button class="sec" id="t9Fe">Fechar</button></div>`;
        acesso(db, U, "criou", t.id);
        m.querySelector("#t9Bx").onclick = () => { acesso(db, U, "pdf", t.id); baixar(blob, nomeArq(t)); }; m.querySelector("#t9Sh").onclick = () => { acesso(db, U, "compartilhar", t.id); compartilhar(blob, nomeArq(t)); }; m.querySelector("#t9Fe").onclick = () => { m.classList.remove("on"); F = null; };
        toast && toast("Termo da OS 139 salvo.");
      } catch (e2) { b.disabled = false; err.textContent = "Não foi possível salvar: " + (e2.code || e2.message || e2); }
    };
  }
  function recorta(cv) {   // assinatura sem as bordas vazias, PNG pequeno
    const w = cv.width, h = cv.height, d = cv.getContext("2d").getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (d[(y * w + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 <= x0) return ""; const pd = 6; x0 = Math.max(0, x0 - pd); y0 = Math.max(0, y0 - pd); x1 = Math.min(w, x1 + pd); y1 = Math.min(h, y1 + pd);
    const k = Math.min(1, 700 / (x1 - x0)), c = document.createElement("canvas"); c.width = Math.round((x1 - x0) * k); c.height = Math.round((y1 - y0) * k);
    c.getContext("2d").drawImage(cv, x0, y0, x1 - x0, y1 - y0, 0, 0, c.width, c.height); return c.toDataURL("image/png");
  }
  function reduz(file, max, q) { return new Promise(res => { const u = URL.createObjectURL(file), i = new Image(); i.onload = () => { const k = Math.min(1, max / Math.max(i.width, i.height)), c = document.createElement("canvas"); c.width = Math.round(i.width * k); c.height = Math.round(i.height * k); const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u); res(c.toDataURL("image/jpeg", q)); }; i.onerror = () => res(""); i.src = u; }); }

  /* ---------------- Central: lista dos termos (Supervisão e Comando) ---------------- */
  function central(cx) {
    const { db, ME, el } = cx; if (!el) return; let L = [], dias = 30, PRAZO = 0;
    const verAc = ["comando", "coordenacao", "diretoria"].includes(ME.role);   // quem vê o registro de acessos: Adm, Coordenação e Diretoria
    const venceu = t => PRAZO && t.criadoEm && Date.now() - t.criadoEm > PRAZO * 365.25 * 864e5;
    const prazoV = t => venceu(t) ? ' • <span style="color:#fcd34d">prazo de guarda vencido</span>' : "";
    db.collection("config").doc("lgpd").get().then(d => { PRAZO = d.exists ? +(d.data().termos139Anos || 0) : 0; render(); }).catch(() => { });
    const enc = !!(window.GMI && (GMI.dirAdm(ME) || GMI.funcao(ME) === "diretor_op" || ME.role === "comando"));
    const render = () => {
      el.innerHTML = `<h2>Termos de compromisso – OS 139 (mandado em regime aberto)</h2>
        <p class="mut" style="margin-top:0">Preenchidos pelas guarnições no aplicativo. A Supervisão encaminha o relatório e o termo ao Diretor Operacional, que remete ao juízo (art. 6º). Só a Supervisão, a Coordenação, a Diretoria e o Adm veem esta lista.</p>
        <div class="row" style="gap:8px;align-items:center"><label style="margin:0">Período</label><select id="t9Dias" style="width:auto">${[7, 30, 90, 365].map(n => `<option value="${n}" ${n === dias ? "selected" : ""}>últimos ${n} dias</option>`).join("")}</select></div>
        <p class="mut" style="font-size:12.5px;margin:8px 0 0">${esc(PRIV)} O CPF aparece mascarado aqui e completo só no PDF.</p>
        <div class="mut" style="font-size:12.5px;margin-top:6px">Prazo de guarda dos termos: <b>${PRAZO ? PRAZO + " ano(s)" : "a definir pelo Comando"}</b>${ME.role === "comando" ? ` <button class="sec" id="t9Prazo" style="width:auto;padding:3px 10px">definir</button>` : ""}${PRAZO && L.some(t => venceu(t)) ? ` • <b style="color:#fcd34d">${L.filter(venceu).length} termo(s) com o prazo vencido</b> (decisão do Comando: arquivar ou eliminar)` : ""}</div>
        <div id="t9Lista" style="margin-top:10px">${L.length ? "" : '<p class="mut">Nenhum termo no período.</p>'}</div>`;
      const bp = el.querySelector("#t9Prazo"); if (bp) bp.onclick = async () => { const v = prompt("Prazo de guarda dos termos da OS 139, em anos (0 = a definir):", PRAZO || ""); if (v === null) return; const n = Math.max(0, Math.min(50, parseInt(v, 10) || 0)); try { await db.collection("config").doc("lgpd").set({ termos139Anos: n, por: ME.nome || "", em: Date.now() }, { merge: true }); PRAZO = n; render(); } catch (er) { alert("Não foi possível salvar: " + (er.code || er.message)); } };
      el.querySelector("#t9Dias").onchange = e => { dias = +e.target.value; carregar(); };
      if (!L.length) return;
      el.querySelector("#t9Lista").innerHTML = L.map(t => { const d = t.dados || {}; return `<div class="card" style="padding:12px 14px;margin:8px 0">
        <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><div><b style="font-size:15px">${esc(d.nome || "")}</b><div class="mut" style="font-size:12.5px">CPF ${esc(mascCPF(d.cpf))}${prazoV(t)}</div></div>
        ${t.recusa ? '<span class="badge" style="background:#C62828">Recusa</span>' : '<span class="badge" style="background:#1f6f4a">Compromisso</span>'}</div>
        <div style="font-size:13px;margin-top:6px">${esc(dBR(d.data))} às ${esc(d.hora || "")} • VTR ${esc(d.vtr || "-")} • ${esc(d.local || "")}</div>
        <div class="mut" style="font-size:12.5px;margin-top:2px">Mandado ${esc(d.mandado || "")} – ${esc(d.juizo || "")} (${esc(d.comarca || "")})</div>
        <div class="mut" style="font-size:12.5px;margin-top:2px">${t.recusa ? "Encaminhada ao Complexo Penitenciário" : "Fórum em " + esc(dBR(d.compData)) + " • " + esc(HIP[d.hip] || "")} • ${esc((t.gms || []).map(g => g.nome).join(", ") || t.gmNome || "")}</div>
        ${t.encaminhadoEm ? `<div style="font-size:12.5px;margin-top:4px;color:#a9ecc6">Enviado ao juízo em ${esc(new Date(t.encaminhadoEm).toLocaleDateString("pt-BR"))}${t.encaminhadoPor ? " por " + esc(t.encaminhadoPor) : ""}</div>` : ""}
        <div id="t9Ac_${t.id}"></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="sec" data-pdf="${t.id}" style="width:auto">Termo em PDF</button>${verAc ? `<button class="sec" data-acs="${t.id}" style="width:auto">Quem acessou</button>` : ""}${t.temMandado ? `<button class="sec" data-man="${t.id}" style="width:auto">Mandado</button>` : ""}${enc && !t.encaminhadoEm ? `<button class="sec" data-enc="${t.id}" style="width:auto">Marcar enviado ao juízo</button>` : ""}</div></div>`; }).join("");
    };
    const carregar = () => {
      const de = isoL(new Date(Date.now() - dias * 864e5));
      db.collection("termos139").where("data", ">=", de).get().then(q => { L = q.docs.map(x => ({ id: x.id, ...x.data() })).sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0)); render(); acesso(db, ME, "lista", L.map(t => t.id)); }).catch(e => { el.innerHTML = `<h2>Termos – OS 139</h2><p class="err">Sem acesso: ${esc(e.code || e.message)}</p>`; });
    };
    el.addEventListener("click", async e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.acs) { const id = b.dataset.acs, box = el.querySelector("#t9Ac_" + id); if (box.innerHTML) { box.innerHTML = ""; return; } box.innerHTML = '<p class="mut" style="font-size:12.5px">Carregando…</p>';
        try { const [a1, a2] = await Promise.all([db.collection("termos139Acessos").where("termoId", "==", id).get(), db.collection("termos139Acessos").where("ids", "array-contains", id).get()]);
          const M = {}; [...a1.docs, ...a2.docs].forEach(d => M[d.id] = d.data()); const A = Object.values(M).sort((x, y) => (y.t || 0) - (x.t || 0));
          box.innerHTML = `<div style="font-size:12.5px;margin-top:8px;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.05)"><b>Quem acessou (${A.length})</b>${A.map(a => `<div>${esc(new Date(a.t).toLocaleString("pt-BR"))} – ${esc(a.nome || a.uid)}${a.role ? " (" + esc(a.role) + ")" : ""}: ${esc(ACESSO[a.acao] || a.acao)}</div>`).join("")}</div>`;
        } catch (er) { box.innerHTML = `<p class="err">Sem acesso: ${esc(er.code || er.message)}</p>`; } return; }
      if (b.dataset.pdf) acesso(db, ME, "pdf", b.dataset.pdf);
      if (b.dataset.man) acesso(db, ME, "mandado", b.dataset.man);
      if (b.dataset.pdf) { const t = L.find(x => x.id === b.dataset.pdf); if (t) { b.disabled = true; try { baixar(await pdfTermo(t), nomeArq(t)); } finally { b.disabled = false; } } }
      if (b.dataset.man) { b.disabled = true; try { const x = await db.collection("termos139").doc(b.dataset.man).collection("anexos").doc("mandado").get(); if (x.exists) baixar(blobDeB64(x.data().b64, x.data().tipo), x.data().nome || "mandado.pdf"); } catch (er) { alert("Não foi possível baixar: " + (er.code || er.message)); } b.disabled = false; }
      if (b.dataset.enc) { if (!confirm("Marcar como encaminhado ao juízo hoje?")) return; try { await db.collection("termos139").doc(b.dataset.enc).update({ encaminhadoEm: Date.now(), encaminhadoPor: ME.nome || "" }); carregar(); } catch (er) { alert("Não foi possível salvar: " + (er.code || er.message)); } }
    });
    carregar();
    return { recarregar: carregar };
  }

  window.GMI_TERMO = { abrir, central, lerMandadoTexto, lerColado, situacao, expediente, proximoDiaUtil, canvasTermo, pdfTermo, pdfDeJPEGs };
})();
