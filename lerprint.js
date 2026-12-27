/* GMI – Abordados › ler os dados de um print da consulta de pessoas (ver ABORDADOS.md, "Ler print").
   O print é lido NO PRÓPRIO APARELHO (Tesseract.js 5, licença Apache 2.0, pelo jsDelivr, com o português "best_int").
   Nada vai para serviço de fora e o print não é guardado: só os campos que o GM conferir entram no cadastro.
   - ler(arquivo, msg) → { dados: {nome, cpf, nasc, sexo, filiacao[], rg, ufMun}, foto: dataURL|null, texto }
   - montar(segmentos) é a parte pura (testável): recebe os pedaços de texto com posição e devolve os campos.
   Layout esperado: rótulo em cima e valor embaixo, em uma ou duas colunas (Nome, CPF, Data de Nascimento, Sexo, Filiação…). */
(function () {
  "use strict";
  const TJ = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/", CORE = "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1/",
    LANG = "https://cdn.jsdelivr.net/npm/@tesseract.js-data/por@1.0.0/4.0.0_best_int";
  const semAc = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9/? ]/g, " ").replace(/\s+/g, " ").trim();
  /* rótulos conhecidos → campo (null = rótulo de campo que não usamos) */
  const ROT = [
    [/^nome( completo| civil)?$/, "nome"], [/^nome (da )?mae$|^mae$/, "mae"], [/^nome (do )?pai$|^pai$/, "pai"], [/^cpf$/, "cpf"],
    [/^(data (de )?)?nascimento$|^data nasc/, "nasc"], [/^sexo$/, "sexo"], [/^filiacao( \d)?$/, "filiacao"], [/^(rg|identidade|documento)$/, "rg"],
    [/^uf ?\/ ?municipio$|^municipio$|^naturalidade$/, "ufMun"], [/^(alcunha|vulgo|apelido)$/, "alcunha"],
    [/^estrangeiro\??$|^profissao$|^situacao$|^data ultima( atualizacao)?$|^atualizacao$|^fonte\b|^restricoes$/, null]
  ];
  const PARCIAL = /^(data|data de|data ultima|nome da|nome do)$/;
  const campoDe = t => { const n = semAc(t); for (const [re, c] of ROT) if (re.test(n)) return { c }; return PARCIAL.test(n) ? { parcial: true } : null; };

  /* palavras do OCR → pedaços: mesma linha, separados quando o espaço entre palavras é grande (duas colunas) */
  function segmentos(linhas) {
    const S = [];
    for (const l of linhas) {
      const ws = (l.words || []).filter(w => w.text && w.text.trim() && (w.confidence == null || w.confidence > 20)).sort((a, b) => a.bbox.x0 - b.bbox.x0);
      let cur = null;
      for (const w of ws) {
        const h = w.bbox.y1 - w.bbox.y0;
        if (cur && w.bbox.x0 - cur.x1 < Math.max(18, h * 1.3)) { cur.text += " " + w.text; cur.x1 = w.bbox.x1; cur.y0 = Math.min(cur.y0, w.bbox.y0); cur.y1 = Math.max(cur.y1, w.bbox.y1); }
        else { if (cur) S.push(cur); cur = { text: w.text, x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1 }; }
      }
      if (cur) S.push(cur);
    }
    return S;
  }

  /* parte pura: pedaços com posição → campos */
  function montar(S) {
    S = S.map(s => ({ ...s, text: s.text.replace(/\s+/g, " ").trim(), h: s.y1 - s.y0 })).filter(s => s.text).sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
    const mesmaCol = (a, b) => Math.abs(a.x0 - b.x0) < Math.max(30, a.h * 1.2);
    const abaixo = s => S.filter(t => t !== s && t.y0 > s.y0 + s.h * 0.5 && mesmaCol(s, t)).sort((a, b) => a.y0 - b.y0);
    S.forEach(s => { const r = campoDe(s.text); s.rot = r; });
    // rótulo em duas linhas ("Data de" / "Nascimento")
    S.forEach(s => { if (!s.rot || !s.rot.parcial || s.usado) return; const b = abaixo(s)[0]; if (!b || b.y0 - s.y1 > s.h * 1.6) return; const r = campoDe(s.text + " " + b.text); if (r && !r.parcial) { s.rot = r; b.usado = true; s.y1 = b.y1; } });
    const D = { filiacao: [] };
    for (const s of S) {
      if (!s.rot || s.usado || s.rot.parcial) continue;
      const vs = []; let ult = s;
      for (const t of abaixo(s)) {
        if (t.usado && t !== s) { if (vs.length) break; else continue; }
        if (t.rot && !t.rot.parcial) break; if (t.rot && t.rot.parcial) break;
        if (t.y0 - ult.y1 > Math.max(s.h, t.h) * (vs.length ? 1.0 : 2.2)) break;
        vs.push(t.text); ult = t; if (s.rot.c !== "filiacao" && s.rot.c !== "nome" && s.rot.c !== "mae" && s.rot.c !== "pai" && s.rot.c !== "ufMun") break;
      }
      const v = vs.join(" ").trim(); if (!v || !s.rot.c) continue;
      if (s.rot.c === "filiacao" || s.rot.c === "mae" || s.rot.c === "pai") D.filiacao.push(v); else if (!D[s.rot.c]) D[s.rot.c] = v;
    }
    const tudo = S.map(s => s.text).join("\n");
    // limpeza e conferência
    const cpf = String(D.cpf || "").replace(/\D/g, ""); D.cpf = cpf.length === 11 ? cpf : ((tudo.replace(/[.\-]/g, "").match(/\b\d{11}\b/) || [])[0] || "");
    const dt = String(D.nasc || "").match(/(\d{2})\s*\/\s*(\d{2})\s*\/\s*(\d{4})/); D.nasc = dt ? `${dt[1]}/${dt[2]}/${dt[3]}` : "";
    D.sexo = /fem/i.test(D.sexo || "") ? "Feminino" : /masc/i.test(D.sexo || "") ? "Masculino" : "";
    const nomeOk = n => /^[A-Za-zÀ-ÿ' ]{5,}$/.test(n) && n.trim().split(/\s+/).length >= 2;
    if (!D.nome || !nomeOk(D.nome)) { const c = S.find(s => !s.rot && nomeOk(s.text) && s.y0 < (S.find(t => t.rot && t.rot.c === "nome") || { y0: 1e9 }).y0); D.nome = c ? c.text : (nomeOk(D.nome || "") ? D.nome : ""); }
    const up = s => String(s || "").replace(/\s+/g, " ").trim().toUpperCase();
    D.nome = up(D.nome); D.filiacao = D.filiacao.map(up).filter(f => f && !/^nao (informad|consta)/i.test(semAc(f))); if (D.alcunha) D.alcunha = up(D.alcunha);
    if (D.rg) D.rg = D.rg.replace(/[^\dXx./\- A-Za-z]/g, "").trim();
    Object.keys(D).forEach(k => { if (D[k] === "" || (Array.isArray(D[k]) && !D[k].length)) delete D[k]; });
    return D;
  }

  /* ---------------- leitura (aparelho) ---------------- */
  let worker = null;
  function script(src) { return new Promise((ok, erro) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => erro(new Error("não carregou " + src)); document.head.appendChild(s); }); }
  async function motor(msg) {
    if (worker) return worker;
    if (!window.Tesseract) { msg("Baixando o leitor de texto (só na primeira vez, cerca de 6 MB)…"); await script(TJ + "tesseract.min.js"); }
    msg("Preparando o leitor…");
    worker = await Tesseract.createWorker("por", 1, { workerPath: TJ + "worker.min.js", corePath: CORE, langPath: LANG, gzip: true });
    return worker;
  }
  const carregaImg = f => new Promise((ok, erro) => { const u = URL.createObjectURL(f), i = new Image(); i.onload = () => { ok(i); setTimeout(() => URL.revokeObjectURL(u), 1000); }; i.onerror = () => erro(new Error("imagem")); i.src = u; });

  /* foto da pessoa no print: o bloco "não branco" à esquerda da coluna dos rótulos, entre o nome e o "Fonte:" */
  function recortaFoto(img, S) {
    try {
      const nome = S.find(s => campoDe(s.text) && campoDe(s.text).c === "nome"); if (!nome) return null;
      const fonte = S.find(s => /^fonte/i.test(semAc(s.text)) && s.x1 < nome.x0);
      const W = img.naturalWidth, H = img.naturalHeight, x0 = 0, x1 = Math.max(0, nome.x0 - 12), y0 = Math.max(0, nome.y0 - 40), y1 = Math.min(H, fonte ? fonte.y0 - 4 : nome.y0 + W * 0.7);
      if (x1 - x0 < 120 || y1 - y0 < 120) return null;
      const c = document.createElement("canvas"); c.width = x1 - x0; c.height = y1 - y0; const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
      const D = g.getImageData(0, 0, c.width, c.height).data, fundo = [D[(c.width * 2 + c.width - 3) * 4], D[(c.width * 2 + c.width - 3) * 4 + 1], D[(c.width * 2 + c.width - 3) * 4 + 2]];
      const col = new Array(c.width).fill(0), lin = new Array(c.height).fill(0);
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const i = (y * c.width + x) * 4; if (Math.abs(D[i] - fundo[0]) + Math.abs(D[i + 1] - fundo[1]) + Math.abs(D[i + 2] - fundo[2]) > 30) { col[x]++; lin[y]++; } }
      const lim = (a, n) => { let i = 0, j = a.length - 1; while (i < j && a[i] < n) i++; while (j > i && a[j] < n) j--; return [i, j]; };
      const [cx0, cx1] = lim(col, c.height * 0.25), [cy0, cy1] = lim(lin, c.width * 0.25);
      const w = cx1 - cx0, h = cy1 - cy0; if (w < 120 || h < 140 || h / w > 2.2 || w / h > 1.6) return null;
      const o = document.createElement("canvas"), k = Math.min(1, 900 / h); o.width = Math.round(w * k); o.height = Math.round(h * k);
      o.getContext("2d").drawImage(c, cx0, cy0, w, h, 0, 0, o.width, o.height); return o.toDataURL("image/jpeg", 0.88);
    } catch (e) { return null; }
  }

  async function ler(arquivo, msg) {
    msg = msg || (() => { });
    const img = await carregaImg(arquivo), w = await motor(msg);
    msg("Lendo o print…");
    // print pequeno: amplia para o leitor
    let fonte = img; if (img.naturalWidth < 1000) { const c = document.createElement("canvas"), k = 1000 / img.naturalWidth; c.width = 1000; c.height = Math.round(img.naturalHeight * k); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); fonte = c; }
    const { data } = await w.recognize(fonte);
    const k = fonte === img ? 1 : img.naturalWidth / 1000, linhas = (data.lines || []).map(l => ({ words: (l.words || []).map(x => ({ text: x.text, confidence: x.confidence, bbox: { x0: x.bbox.x0 * k, y0: x.bbox.y0 * k, x1: x.bbox.x1 * k, y1: x.bbox.y1 * k } })) }));
    const S = segmentos(linhas);
    return { dados: montar(S.map(s => ({ ...s }))), foto: recortaFoto(img, S), texto: data.text || "" };
  }

  window.GMI_LERPRINT = { ler, montar, segmentos, campoDe };
})();
