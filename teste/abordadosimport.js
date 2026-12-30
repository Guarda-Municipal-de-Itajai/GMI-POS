/* GMI – ROMU › Abordados › Importar do WhatsApp (ver ABORDADOS.md)
   O Diretor Operacional escolhe, no computador, o .zip exportado do grupo (com mídia). A página abre o arquivo NO PRÓPRIO
   COMPUTADOR (aos pedaços: funciona com arquivos de centenas de MB), lê as mensagens, liga as fotos às mensagens e monta uma
   lista para conferir. Nada é enviado a ninguém até ele aprovar; só os cadastros marcados são gravados no Firestore.
   Nenhum dado fica no repositório. Formatos aceitos: exportação do iPhone ("[10/3/26, 4:34:39 PM] Fulano: ...",
   "[03/10/2026, 16:34:39] ...") e do Android ("03/10/2026 16:34 - Fulano: ..."), com anexos "<anexado: arquivo>" ou
   "arquivo (arquivo anexado)". */
(function () {
  "use strict";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const semAc = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const busca = s => semAc(s).toUpperCase().replace(/\s+/g, " ").trim();
  const so = v => String(v || "").replace(/\D/g, "");
  const FV = () => firebase.firestore.FieldValue;
  const IMG = /\.(jpe?g|png|webp|heic)$/i;

  /* ---------------- ZIP lido aos pedaços (sem carregar o arquivo inteiro) ---------------- */
  async function buf(file, ini, fim) { return new DataView(await file.slice(ini, fim).arrayBuffer()); }
  async function abrirZip(file) {
    const n = file.size, cauda = Math.min(n, 65557), dv = await buf(file, n - cauda, n);
    let p = -1; for (let i = cauda - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) { p = i; break; }
    if (p < 0) throw new Error("Não parece um arquivo .zip.");
    let total = dv.getUint16(p + 10, true), tam = dv.getUint32(p + 12, true), off = dv.getUint32(p + 16, true);
    if (off === 0xFFFFFFFF || total === 0xFFFF) {   // zip64
      const loc = p - 20; if (loc >= 0 && dv.getUint32(loc, true) === 0x07064b50) {
        const eo = Number(dv.getBigUint64(loc + 8, true)), e = await buf(file, eo, eo + 56);
        total = Number(e.getBigUint64(32, true)); tam = Number(e.getBigUint64(40, true)); off = Number(e.getBigUint64(48, true)); } }
    const cd = await buf(file, off, off + tam), E = [], td = new TextDecoder("utf-8");
    for (let i = 0, q = 0; i < total && q + 46 <= cd.byteLength; i++) {
      if (cd.getUint32(q, true) !== 0x02014b50) break;
      const met = cd.getUint16(q + 10, true); let cs = cd.getUint32(q + 20, true), us = cd.getUint32(q + 24, true);
      const nl = cd.getUint16(q + 28, true), xl = cd.getUint16(q + 30, true), cl = cd.getUint16(q + 32, true); let lo = cd.getUint32(q + 42, true);
      const nome = td.decode(new Uint8Array(cd.buffer, cd.byteOffset + q + 46, nl));
      if (cs === 0xFFFFFFFF || us === 0xFFFFFFFF || lo === 0xFFFFFFFF) {   // campos zip64 no "extra"
        let x = q + 46 + nl; const fx = x + xl; while (x + 4 <= fx) { const id = cd.getUint16(x, true), sz = cd.getUint16(x + 2, true);
          if (id === 1) { let y = x + 4; if (us === 0xFFFFFFFF) { us = Number(cd.getBigUint64(y, true)); y += 8; } if (cs === 0xFFFFFFFF) { cs = Number(cd.getBigUint64(y, true)); y += 8; } if (lo === 0xFFFFFFFF) lo = Number(cd.getBigUint64(y, true)); }
          x += 4 + sz; } }
      E.push({ nome, base: nome.split("/").pop(), met, cs, us, lo }); q += 46 + nl + xl + cl;
    }
    async function blob(e, tipo) {
      const h = await buf(file, e.lo, e.lo + 30); if (h.getUint32(0, true) !== 0x04034b50) throw new Error("zip corrompido");
      const ini = e.lo + 30 + h.getUint16(26, true) + h.getUint16(28, true), b = file.slice(ini, ini + e.cs);
      if (e.met === 0) return new Blob([b], { type: tipo || "" });
      if (e.met === 8) return new Response(b.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob().then(x => new Blob([x], { type: tipo || "" }));
      throw new Error("compressão não suportada (" + e.met + ")");
    }
    return { entradas: E, blob };
  }

  /* ---------------- mensagens ---------------- */
  const RX = [
    /^\u200e?\[(\d{1,2})\/(\d{1,2})\/(\d{2,4}),? (\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp]\.?\s?[Mm]\.?)?\] ([^:]{1,60}): ?(.*)$/,   // iPhone
    /^\u200e?(\d{1,2})\/(\d{1,2})\/(\d{2,4}),? (\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp]\.?\s?[Mm]\.?)?\s*[-–] ([^:]{1,60}): ?(.*)$/  // Android
  ];
  function lerChat(txt) {
    const L = String(txt).replace(/\r/g, "").split("\n"), M = []; let cur = null, us = null;
    const cabs = L.map(l => { for (const r of RX) { const m = l.match(r); if (m) return m; } return null; });
    // dia/mês: se algum primeiro campo passa de 12 é dia/mês; se algum segundo passa de 12 é mês/dia (padrão do iPhone em inglês); AM/PM também indica mês/dia
    for (const m of cabs) if (m) { if (+m[1] > 12) { us = false; break; } if (+m[2] > 12) { us = true; break; } }
    if (us == null) us = cabs.some(m => m && m[7]);
    L.forEach((l, i) => { const m = cabs[i];
      if (m) { let [d, mo] = us ? [+m[2], +m[1]] : [+m[1], +m[2]], y = +m[3]; if (y < 100) y += 2000; let h = +m[4]; const ap = (m[7] || "").toLowerCase();
        if (ap.startsWith("p") && h < 12) h += 12; if (ap.startsWith("a") && h === 12) h = 0;
        cur = { t: new Date(y, mo - 1, d, h, +m[5], +(m[6] || 0)).getTime(), autor: m[8].replace(/^\u200e/, "").trim(), texto: m[9] || "", anexos: [] }; M.push(cur); }
      else if (cur) cur.texto += "\n" + l; });
    for (const x of M) {
      x.texto = x.texto.replace(/\u200e/g, "");
      x.texto = x.texto.replace(/<anexado: ([^>]+)>/gi, (a, f) => { x.anexos.push(f.trim()); return ""; });
      x.texto = x.texto.replace(/^(\S+\.(?:jpe?g|png|webp|heic|mp4|opus|pdf))\s*\((?:arquivo anexado|file attached)\)/gim, (a, f) => { x.anexos.push(f.trim()); return ""; });
      x.semMidia = /<(imagem|image|mídia|media) (ocultada|omitted)>/i.test(x.texto);
      x.texto = x.texto.replace(/<[^>]{3,40}>/g, "").trim();
    }
    return M;
  }

  /* ---------------- dados de uma mensagem ---------------- */
  function dados(texto) {
    const d = {}, t = String(texto || "");
    // qualificação copiada do sistema (rótulos sozinhos na linha: "CPF", "Filiações", "Data de Nascimento"…); texto livre usa só "Rótulo: valor" na mesma linha
    const sistema = /^\s*(CPF|RG|Filia[çc][õo]es|Data de Nascimento|Local de Nascimento|Sexo)\s*$/im.test(t);
    if (sistema && window.GMI_ABORD && GMI_ABORD.ler) Object.assign(d, GMI_ABORD.ler(t));
    const um = (re) => { const m = t.match(re); return m ? m[1].replace(/\s+/g, " ").trim() : ""; };
    if (!d.nome) { const n = um(/^[\s*•\-–]*(?:nome(?: completo)?\*?\s*[:\-]\s*\*?)([^\n*]+)/im); if (n) d.nome = n.toUpperCase(); }
    if (!d.nome && GMI_ABORD.nomeSolto) { const n = GMI_ABORD.nomeSolto(t); if (n) d.nome = n; }
    if (!d.nome && GMI_ABORD.pareceNome) { const l = t.split("\n").map(x => GMI_ABORD.pareceNome(x)).find(Boolean); if (l) d.nome = l; }
    if (d.nome && GMI_ABORD.limpaNome) d.nome = GMI_ABORD.limpaNome(d.nome) || d.nome;
    const mae = um(/(?:nome da m[ãa]e|m[ãa]e)\s*[:\-]\s*([^\n]+)/i); if (mae && !(d.filiacao || []).length) d.filiacao = [mae.toUpperCase()];
    const pai = um(/(?:nome do pai|pai)\s*[:\-]\s*([^\n]+)/i); if (pai) d.filiacao = (d.filiacao || []).concat(pai.toUpperCase());
    if (!d.nasc) { const n = um(/(?:data (?:de )?nascimento|nascimento|nasc\.?|dn)\s*[:\-]?\s*(\d{2}\/\d{2}\/\d{2,4})/i); if (n) d.nasc = n; }
    if (!d.localNasc) { const n = um(/natural(?:idade)?(?: de)?\s*[:\-]?\s*([^\n]+)/i); if (n) d.localNasc = n; }
    if (!d.cpf) { const c = so(um(/cpf\s*[:\-]?\s*([\d.\-\s]{11,16})/i)); if (c.length === 11) d.cpf = c; }
    if (!d.rg) { const r = um(/\brg\s*[:\-]?\s*([\dXx.\-\s]{5,16})/i); if (r) d.rg = r; }
    if (!d.alcunha) { const a = um(/(?:vulgo|alcunha|apelido)\s*[:\-]?\s*([^\n]+)/i); if (a && !/n[ãa]o informad/i.test(a)) d.alcunha = a; }
    const loc = um(/abordad[oa]s?\s+(?:(?:novamente|hoje|ontem|agora|aqui)\s+)?(?:no|na|nos|nas|em|ao|à|perto d[oa])\s+([^\n.]{3,80})/i); if (loc) d.local = loc;
    return d;
  }
  /* identificação de cada mensagem importada (data/hora + começo do texto): guardada na ficha (importWA) */
  const kwDe = c => "w" + c.t + "_" + String(c.texto || "").slice(0, 80).split("").reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7).toString(36);
  const NAO_PESSOA = /\b(VEICULO|APREENDID[OA]S?|MOTOCICLETA|CAMINHAO|BICICLETA|OCORRENCIA|BOLETIM|DROGAS?|ENTORPECENTES?|ARMA|FACA|DINHEIRO|CELULAR|APREENSAO|RECUPERAD[OA]|MANDADO|FLAGRANTE|DENUNCIA|AVISO|INFORME|ATENCAO|SEM NOME|NAO INFORMADO|DESCONHECIDO)\b/;
  const temDados = d => !!(d.nome && (d.cpf || d.nasc || (d.filiacao || []).length || d.rg || d.localNasc));

  /* ---------------- monta os candidatos ---------------- */
  function candidatos(M, fotosZip) {
    const C = [], usada = new Set();
    M.forEach((m, i) => {
      const d = dados(m.texto); if (!temDados(d)) return;
      // fotos: anexos da própria mensagem e das mensagens só com foto, do mesmo autor ou de qualquer um, até 3 min antes/depois
      const F = [];
      const pega = x => x.anexos.filter(a => IMG.test(a) && fotosZip.has(a) && !usada.has(a)).forEach(a => { F.push(a); usada.add(a); });
      pega(m);
      for (let j = i - 1; j >= 0 && m.t - M[j].t <= 180e3; j--) if (!M[j].texto.trim() || M[j].texto.length < 40) { if (temDados(dados(M[j].texto))) break; pega(M[j]); }
      for (let j = i + 1; j < M.length && M[j].t - m.t <= 180e3; j++) { if (temDados(dados(M[j].texto))) break; if (!M[j].texto.trim() || M[j].texto.length < 40) pega(M[j]); }
      /* "nome" que não é de pessoa (ex.: "VEÍCULO APREENDIDO", aviso, apreensão): fica desmarcado, para conferir */
      const naoPessoa = NAO_PESSOA.test(busca(d.nome)) || /\d/.test(d.nome || "") || busca(d.nome).split(" ").length < 2;
      C.push({ k: C.length, t: m.t, autor: m.autor, texto: m.texto.slice(0, 1200), d, fotos: F.slice(0, 6), semMidia: m.semMidia, ok: !naoPessoa, naoPessoa });
    });
    // junta repetidos dentro do arquivo (mesmo CPF ou mesmo nome no mesmo dia): fica o mais completo, com as fotos dos dois
    const chave = c => c.d.cpf ? "cpf:" + c.d.cpf : "nome:" + busca(c.d.nome) + "|" + new Date(c.t).toDateString(), V = {};
    for (const c of C) { const k = chave(c); if (!V[k]) { V[k] = c; continue; } const a = V[k];
      for (const [x, y] of Object.entries(c.d)) if (y && !(a.d[x] && (Array.isArray(a.d[x]) ? a.d[x].length : true))) a.d[x] = y;
      a.fotos = [...new Set(a.fotos.concat(c.fotos))].slice(0, 6); a.repetido = (a.repetido || 1) + 1; }
    return Object.values(V).sort((a, b) => a.t - b.t);
  }

  /* ---------------- tela ---------------- */
  async function reduzBlob(b, max, q) {
    const u = URL.createObjectURL(b); try { const i = await new Promise((ok, er) => { const im = new Image(); im.onload = () => ok(im); im.onerror = er; im.src = u; });
      const k = Math.min(1, max / Math.max(i.width, i.height)), c = document.createElement("canvas"); c.width = Math.round(i.width * k); c.height = Math.round(i.height * k);
      c.getContext("2d").drawImage(i, 0, 0, c.width, c.height); let s = c.toDataURL("image/jpeg", q); if (s.length > 900000) s = c.toDataURL("image/jpeg", .6); return s; } finally { URL.revokeObjectURL(u); }
  }
  const dh = t => new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

  function abrir(ctx) {
    const { db, ME } = ctx; const m = GMI_ABORD.modal("abImp"); let Z = null, C = [], pag = 0, filtro = "todos", T = {};
    const POR = 30;
    m.innerHTML = `<div class="bx" style="max-width:980px"><div class="top"><h2>Importar do WhatsApp</h2><button class="b" id="imX">Fechar</button></div>
      <div class="priv">O arquivo é aberto neste computador. Nada é gravado até você conferir e tocar em “Gravar os marcados”. Exporte o grupo no WhatsApp com “Anexar mídia” e escolha o .zip aqui.</div>
      <div class="cd"><input type="file" id="imArq" accept=".zip,application/zip"> <span class="mut" id="imSt"></span><div class="mut" id="imAuto" style="margin-top:4px"></div></div>
      <div id="imRes"></div></div>`;
    const $ = s => m.querySelector(s), st = t => { $("#imSt").innerHTML = t; };
    $("#imX").onclick = () => { if (C.some(c => c.gravado === false) && !confirm("Sair sem gravar?")) return; Object.values(T).forEach(u => URL.revokeObjectURL(u)); m.hidden = true; m.innerHTML = ""; };
    $("#imArq").onchange = async e => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      try {
        st("Abrindo o arquivo…"); Z = await abrirZip(f);
        const chat = Z.entradas.find(x => /\.txt$/i.test(x.base) && /(_chat|conversa|chat|whatsapp)/i.test(x.base)) || Z.entradas.find(x => /\.txt$/i.test(x.base));
        if (!chat) throw new Error("Não achei o texto da conversa (.txt) dentro do arquivo.");
        st("Lendo as mensagens…"); const txt = await (await Z.blob(chat)).text(), M = lerChat(txt);
        const fotos = new Map(Z.entradas.filter(x => IMG.test(x.base)).map(x => [x.base, x]));
        C = candidatos(M, fotos); C.forEach(c => c.gravado = false);
        st(`${M.length} mensagens, ${fotos.size} fotos no arquivo, <b>${C.length} cadastros encontrados</b>${M.some(x => x.semMidia) && !fotos.size ? " – <span style='color:#b45309'>o arquivo veio sem as fotos (exporte com “Anexar mídia”)</span>" : ""}.`);
        await marcarExistentes(); desenha(); escolherFotos();
        if (ULT) { const dt = new Date(ULT.t); $("#imSt").insertAdjacentHTML("beforeend", `<div style="margin-top:6px;color:#15803d"><b>${ULT.n} cadastro(s) deste arquivo já foram importados antes</b> e ficam fora da gravação. Última mensagem já importada: <b>${esc(dt.toLocaleDateString("pt-BR"))} ${esc(dt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }))}</b> – ${esc(ULT.nome)} (enviado por ${esc(ULT.autor)}). A lista mostra só os novos.</div>`); }
      } catch (er) { st('<span style="color:#b91c1c">' + esc(er.message) + "</span>"); }
    };
    async function marcarExistentes() {   // quem já está nos Abordados (pelo CPF ou pelo nome) entra como nova abordagem na mesma ficha
      try { const s = await db.collection("abordados").get(), porCpf = {}, porNome = {}, WA = new Set();
        s.docs.forEach(d => { const x = d.data(); if (x.cpf) porCpf[x.cpf] = d.id; if (x.nome) porNome[busca(x.nome)] = d.id; (x.importWA || []).forEach(k => WA.add(k)); });
        /* mensagem já importada antes (de qualquer arquivo): fica desmarcada e não é gravada de novo */
        C.forEach(c => { c.existe = (c.d.cpf && porCpf[c.d.cpf]) || porNome[busca(c.d.nome)] || ""; c.jaImportado = WA.has(kwDe(c)); if (c.jaImportado) c.ok = false; });
        const ja = C.filter(c => c.jaImportado).sort((a, b) => b.t - a.t);
        ULT = ja.length ? { t: ja[0].t, nome: ja[0].d.nome || "", autor: ja[0].autor || "", n: ja.length } : null;
        if (ja.length && filtro === "todos") filtro = "novos";
      } catch (e) { }
    }
    /* nota de cada foto: rosto (face-api, se disponível) ou nota da imagem; print de tela perde muito */
    const NOTA = {};
    async function notaArq(nome) {
      if (NOTA[nome] != null) return NOTA[nome];
      const u = await thumb(nome); if (!u) return (NOTA[nome] = -1);
      const tela = GMI_ABORD.pareceTela ? await GMI_ABORD.pareceTela(u) : false;
      let n = window.GMI_RECON && GMI_RECON.notaRosto ? await GMI_RECON.notaRosto(u) : -1;
      if (n < 0) n = GMI_ABORD.notaFoto ? await GMI_ABORD.notaFoto(u) : 0;
      return (NOTA[nome] = n - (tela ? 80 : 0));
    }
    let escolhendo = false;
    async function escolherFotos() {
      if (escolhendo) return; escolhendo = true;
      const L = C.filter(c => c.fotos.length > 1 && !c.escolheu && !c.auto); let i = 0, mud = 0;
      for (const c of L) {
        i++; if (!document.body.contains(m)) break;
        const ns = []; for (const f of c.fotos) ns.push([f, await notaArq(f)]);
        if (c.escolheu) continue;
        ns.sort((a, b) => b[1] - a[1]); const novo = ns.map(x => x[0]); if (novo[0] !== c.fotos[0]) mud++;
        c.fotos = novo; c.auto = true; c.notas = Object.fromEntries(ns);
        if (i % 15 === 0 || i === L.length) { const p = $("#imAuto"); if (p) p.textContent = `Escolhendo a melhor foto de cada cadastro… ${i}/${L.length}`; desenha(); }
      }
      const p = $("#imAuto"); if (p) p.textContent = L.length ? `Melhor foto escolhida em ${L.length} cadastro(s) com mais de uma foto (${mud} trocada(s)). Prints de tela ficam por último. Toque em outra foto para trocar.` : "";
      escolhendo = false;
    }
    let ULT = null;
    async function thumb(nome) { if (T[nome]) return T[nome]; const e = Z.entradas.find(x => x.base === nome); if (!e) return ""; T[nome] = URL.createObjectURL(await Z.blob(e, "image/jpeg")); return T[nome]; }
    function lista() { return C.filter(c => filtro === "todos" || (filtro === "novos" ? !c.jaImportado : filtro === "jaimp" ? c.jaImportado : filtro === "foto" ? c.fotos.length : filtro === "semfoto" ? !c.fotos.length : filtro === "existe" ? c.existe : filtro === "marcados" ? c.ok && !c.gravado : true)); }
    function desenha() {
      const L = lista(), np = Math.max(1, Math.ceil(L.length / POR)); pag = Math.min(pag, np - 1);
      const marc = C.filter(c => c.ok && !c.gravado).length, grav = C.filter(c => c.gravado).length;
      $("#imRes").innerHTML = `<div class="cd" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <select id="imFil">${[["todos", "Todos"], ["novos", "Só os novos (ainda não importados)"], ["jaimp", "Já importados antes"], ["foto", "Com foto"], ["semfoto", "Sem foto"], ["existe", "Já cadastrados"], ["marcados", "Marcados para gravar"]].map(([k, v]) => `<option value="${k}"${k === filtro ? " selected" : ""}>${v}</option>`).join("")}</select>
          <button class="b" id="imTodos">Marcar todos desta lista</button><button class="b" id="imNenhum">Desmarcar todos desta lista</button>
          <span class="mut">${marc} marcado(s) · ${grav} gravado(s)</span><button class="b ok" id="imGrav" ${marc ? "" : "disabled"}>Gravar os marcados (${marc})</button></div>
        <div id="imProg" class="mut"></div>
        ${L.slice(pag * POR, (pag + 1) * POR).map(c => `<div class="cd" style="display:flex;gap:10px;align-items:flex-start;${c.gravado ? "opacity:.55" : ""}">
          <input type="checkbox" data-imok="${c.k}" ${c.ok ? "checked" : ""} ${c.gravado || c.jaImportado ? "disabled" : ""} style="width:22px;height:22px;flex:none;margin-top:4px">
          <div style="display:flex;gap:4px;flex-wrap:wrap;width:160px;flex:none">${c.fotos.length ? c.fotos.map((f, i) => `<div data-imfoto="${c.k}|${i}" title="${i === 0 ? "Foto de frente (toque em outra para trocar)" : "Toque para usar como foto de frente"}" style="width:${i === 0 ? 96 : 46}px;height:${i === 0 ? 118 : 56}px;border-radius:8px;overflow:hidden;background:#dfe5f2;cursor:pointer;${i === 0 ? "outline:3px solid #15803d" : ""}"><img data-imth="${esc(f)}" alt="" style="width:100%;height:100%;object-fit:cover"></div>`).join("") : `<div class="mut" style="font-size:12px">sem foto${c.semMidia ? " (o arquivo veio sem a mídia)" : ""}</div>`}</div>
          <div style="flex:1;min-width:0">
            <div class="g2">
              <div><label>Nome</label><input type="text" data-imf="${c.k}|nome" value="${esc(c.d.nome || "")}"></div>
              <div><label>Alcunha</label><input type="text" data-imf="${c.k}|alcunha" value="${esc(c.d.alcunha || "")}"></div>
              <div><label>CPF</label><input type="text" data-imf="${c.k}|cpf" value="${esc(c.d.cpf || "")}"></div>
              <div><label>Nascimento</label><input type="text" data-imf="${c.k}|nasc" value="${esc(c.d.nasc || "")}"></div>
              <div><label>Filiação (separe com ;)</label><input type="text" data-imf="${c.k}|filiacao" value="${esc((c.d.filiacao || []).join("; "))}"></div>
              <div><label>Naturalidade</label><input type="text" data-imf="${c.k}|localNasc" value="${esc(c.d.localNasc || "")}"></div>
              <div><label>RG</label><input type="text" data-imf="${c.k}|rg" value="${esc(c.d.rg || "")}"></div>
              <div><label>Local da abordagem</label><input type="text" data-imf="${c.k}|local" value="${esc(c.d.local || "")}"></div>
            </div>
            <div class="mut" style="font-size:12px;margin-top:4px">${esc(dh(c.t))} · enviado por ${esc(c.autor)}${c.repetido ? ` · aparece ${c.repetido} vezes no arquivo (juntado)` : ""}${c.naoPessoa ? ` · <b style="color:#b91c1c">o nome não parece de pessoa: desmarcado, confira</b>` : ""}${c.jaImportado ? ` · <b style="color:#15803d">já importado antes (não grava de novo)</b>` : ""}${c.existe ? ` · <b style="color:#b45309">já está nos Abordados: entra como nova abordagem na mesma ficha</b>` : ""}${c.gravado ? " · <b style='color:#15803d'>gravado</b>" : ""}</div>
            <details><summary class="mut" style="cursor:pointer;font-size:12px">Ver a mensagem</summary><div style="white-space:pre-wrap;font-size:12.5px;background:#fff;border:1px solid #dfe5f2;border-radius:8px;padding:6px;margin-top:4px">${esc(c.texto)}</div></details>
          </div></div>`).join("")}
        <div style="display:flex;gap:8px;justify-content:center;align-items:center;margin-top:6px"><button class="b" id="imAnt" ${pag ? "" : "disabled"}>‹ Anterior</button><span class="mut">Página ${pag + 1} de ${np} · ${L.length} cadastro(s)</span><button class="b" id="imPro" ${pag < np - 1 ? "" : "disabled"}>Próxima ›</button></div>`;
      m.querySelectorAll("[data-imth]").forEach(async im => { const u = await thumb(im.dataset.imth); if (u && im.isConnected) im.src = u; });
      $("#imFil").onchange = e => { filtro = e.target.value; pag = 0; desenha(); };
      $("#imAnt").onclick = () => { pag--; desenha(); m.scrollTop = 0; }; $("#imPro").onclick = () => { pag++; desenha(); m.scrollTop = 0; };
      $("#imTodos").onclick = () => { lista().forEach(c => { if (!c.gravado) c.ok = true; }); desenha(); };
      $("#imNenhum").onclick = () => { lista().forEach(c => { if (!c.gravado) c.ok = false; }); desenha(); };
      $("#imGrav").onclick = gravar;
    }
    m.addEventListener("change", e => { const o = e.target.closest("[data-imok]"); if (o) { C[+o.dataset.imok].ok = o.checked; desenha(); } });
    m.addEventListener("input", e => { const f = e.target.closest("[data-imf]"); if (!f) return; const [k, campo] = f.dataset.imf.split("|"), c = C.find(x => x.k === +k);
      c.d[campo] = campo === "filiacao" ? f.value.split(";").map(x => x.trim()).filter(Boolean) : campo === "cpf" ? so(f.value) : f.value; });
    m.addEventListener("click", e => { const f = e.target.closest("[data-imfoto]"); if (!f) return; const [k, i] = f.dataset.imfoto.split("|").map(Number), c = C.find(x => x.k === k);
      if (i > 0) { const [x] = c.fotos.splice(i, 1); c.fotos.unshift(x); c.escolheu = true; desenha(); } });

    let gravando = false;   // uma gravação por vez: clicar de novo em "Gravar" enquanto grava criava a mesma ficha duas vezes (27/12/2026)
    async function gravar() {
      if (gravando) { alert("A gravação já está em andamento. Aguarde terminar."); return; }
      const L = C.filter(c => c.ok && !c.gravado && !c.gravandoAgora), uid = firebase.auth().currentUser.uid, quem = ME.nome || "";
      if (!L.length) return;
      if (!confirm(`Gravar ${L.length} cadastro(s) nos Abordados?`)) return;
      if (gravando) return; gravando = true;
      const bG = $("#imGrav"); if (bG) { bG.disabled = true; bG.textContent = "Gravando…"; }
      try { await gravarLista(L, uid, quem); } finally { gravando = false; L.forEach(c => delete c.gravandoAgora); }
    }
    async function gravarLista(L, uid, quem) {
      let n = 0, erros = 0, repet = 0, ultErro = "", semPermissao = false; const pr = () => $("#imProg") || { textContent: "", innerHTML: "" };
      const feitos = {};   // pessoas criadas nesta importação: a próxima menção vira nova abordagem na mesma ficha
      const chaveP = (cpf, nome, nasc) => cpf ? "c:" + cpf : "n:" + busca(nome) + (nasc ? "|" + nasc : "");
      for (const c of L) {
        if (c.gravado || c.gravandoAgora) continue; c.gravandoAgora = true;
        try {
          const nome = String(c.d.nome || "").replace(/\s+/g, " ").trim().toUpperCase(); if (!nome) { c.ok = false; continue; }
          const cpf = so(c.d.cpf).length === 11 ? so(c.d.cpf) : "";
          let ref = null, ant = null;
          if (cpf) { const q = await db.collection("abordados").where("cpf", "==", cpf).limit(1).get(); if (!q.empty) { ref = q.docs[0].ref; ant = q.docs[0].data(); } }
          const kp = chaveP(cpf, nome, c.d.nasc), kn = chaveP("", nome, ""), ja = feitos[kp] || (!cpf ? feitos[kn] : "");
          if (!ref && (ja || c.existe)) { ref = db.collection("abordados").doc(ja || c.existe); ant = (await ref.get()).data() || null; if (!ant) ref = null; }
          if (!ref) ref = db.collection("abordados").doc();
          /* mensagem já importada antes (rodar a importação de novo não duplica a abordagem) */
          const kw = kwDe(c);
          if (ant && (ant.importWA || []).includes(kw)) { c.gravado = true; c.existe = ref.id; repet++; feitos[kp] = ref.id; feitos[kn] = feitos[kn] || ref.id; continue; }
          const bt = db.batch(), ts = FV().serverTimestamp(), fotos = {}, imgs = [];
          for (let i = 0; i < c.fotos.length && i < 4; i++) {
            const e = Z.entradas.find(x => x.base === c.fotos[i]); if (!e) continue;
            const img = await reduzBlob(await Z.blob(e, "image/jpeg"), 1100, .8); if (!img) continue;
            imgs.push({ img, arq: c.fotos[i], nota: (GMI_ABORD.notaFoto ? await GMI_ABORD.notaFoto(img) : 0) - (GMI_ABORD.pareceTela && await GMI_ABORD.pareceTela(img) ? 80 : 0), escolhida: i === 0 && (c.escolheu || c.auto) });
          }
          /* principal: a que o Diretor escolheu na conferência; senão, a de melhor nota */
          imgs.sort((a, b) => (b.escolhida - a.escolhida) || (b.nota - a.nota));
          /* foto que a ficha já tem (mesma imagem reenviada) é descartada */
          const novas = GMI_ABORD.semRepetidas ? await GMI_ABORD.semRepetidas(ant && ant.fotoHashes, imgs) : imgs, hs = {};
          for (const [i, x] of novas.entries()) { const fr = ref.collection("fotos").doc(); if (x.hash) hs[fr.id] = x.hash; bt.set(fr, { uid, tipo: "frente", ...(await GMI.FOTOS.guardar(ref.id, fr.id, x.img)), nota: x.nota, em: Date.now(), origem: "whatsapp", arquivo: x.arq });
            if (i === 0) { fotos.frente = fr.id; fotos.nota = x.nota; } else (fotos.outras = fotos.outras || []).push(fr.id); }
          bt.set(ref.collection("abordagens").doc(), { em: ts, uid, gm: c.autor, vtr: "", lat: null, lon: null, local: c.d.local || "", origem: "whatsapp", quando: c.t, relato: c.texto.slice(0, 1000) });
          const base = { nome, nomeBusca: busca(nome + " " + (c.d.alcunha || (ant && ant.alcunha) || "") + " " + ((ant && ant.nomeSocial) || "")), cpf: cpf || (ant && ant.cpf) || "", sexo: c.d.sexo || (ant && ant.sexo) || "", nasc: c.d.nasc || (ant && ant.nasc) || "", localNasc: c.d.localNasc || (ant && ant.localNasc) || "",
            rg: c.d.rg || (ant && ant.rg) || "", alcunha: c.d.alcunha || (ant && ant.alcunha) || "", ...(c.d.obsExtra && !String((ant && ant.observacoes) || "").includes(c.d.obsExtra) ? { observacoes: [ant && ant.observacoes, c.d.obsExtra].filter(Boolean).join("\n") } : {}), filiacao: (c.d.filiacao || []).length ? c.d.filiacao : ((ant && ant.filiacao) || []),
            ultima: { em: c.t, local: c.d.local || "", lat: null, lon: null, vtr: "", gm: c.autor }, atualizadoPor: uid, atualizadoEm: ts };
          if (ant) {
            const f = { ...(ant.fotos || {}) }; const notaAnt = f.frente && GMI_ABORD.notaDe ? await GMI_ABORD.notaDe(db, ref.id, f.frente) : -1;
            if (fotos.frente && (!f.frente || (!ant.fotosPrincipalManual && fotos.nota >= 35 && c.t >= ((ant.ultima || {}).em || 0)))) { if (f.frente) (fotos.outras = fotos.outras || []).push(f.frente); f.frente = fotos.frente; }
            const anteriores = [fotos.frente, ...(fotos.outras || [])].filter(x => x && x !== f.frente);
            bt.update(ref, { ...base, ...Object.fromEntries(Object.entries(hs).map(([k, v]) => ["fotoHashes." + k, v])), importWA: FV().arrayUnion(kw), fotos: f, nAbordagens: FV().increment(1), ...(anteriores.length ? { fotosAnteriores: FV().arrayUnion(...anteriores) } : {}), ...(ant.ultima && ant.ultima.em > c.t ? { ultima: ant.ultima } : {}) });
          } else bt.set(ref, { ...base, fotos: { frente: fotos.frente || "" }, ...(fotos.outras ? { fotosAnteriores: fotos.outras } : {}), tatuagens: [], rosto: "", nAbordagens: 1, origem: "whatsapp", importWA: [kw], fotoHashes: hs, criadoPor: uid, criadoEm: ts, criadoNome: quem });
          await bt.commit(); c.gravado = true; c.existe = ref.id; n++; feitos[kp] = ref.id; feitos[kn] = feitos[kn] || ref.id;
        } catch (e) { erros++; ultErro = (e && (e.code || e.message)) || String(e); console.error("Importar do WhatsApp: " + ultErro);   // erros.js registra
          if (/permission|insufficient/i.test(ultErro)) { semPermissao = true; break; } }
        pr().textContent = `Gravando… ${n} de ${L.length}${erros ? ` (${erros} com erro)` : ""}`;
      }
      try { db.collection("abordadosAcessos").add({ uid, em: FV().serverTimestamp(), acao: "cadastro", id: "importacao:" + n }); } catch (e) { }
      desenha(); pr().innerHTML = `<b style="color:#15803d">${n} cadastro(s) gravado(s).</b>${repet ? ` ${repet} já tinham sido importados antes (não duplicados).` : ""}${erros ? ` ${erros} com erro (continuam marcados para tentar de novo). Motivo: ${esc(ultErro)}.` : ""}`
        + (semPermissao ? `<div style="color:#b91c1c;margin-top:6px"><b>O banco recusou a gravação (sem permissão).</b> No perfil Adm isso acontece quando o código das duas etapas venceu ou não foi confirmado neste aparelho: saia, entre de novo, confirme o código do autenticador e toque em Gravar outra vez. O que já foi gravado não duplica.</div>` : "");
    }
  }
  window.GMI_ABIMP = { abrir, abrirZip, lerChat, dados, candidatos };
})();
