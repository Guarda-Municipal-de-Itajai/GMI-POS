/* Ficha de avarias CS Brasil – desenho da ficha (A4, igual ao modelo da locadora), marcação de X sobre os carros,
   imagem PNG e PDF. Usado pelo app (guarnição registra) e pela Central (Supervisão confere e envia à locadora).
   Coordenadas em milímetros (A4 = 210 x 297). As marcas (X) ficam em fração da caixa dos carros: {x:0..1, y:0..1}. */
(function () {
  const IMG = { logo: "img/csbrasil_logo.png", c1: "img/avaria_carro1.png", c2: "img/avaria_carro2.png" };
  const CACHE = {};
  function carrega() {
    return Promise.all(Object.entries(IMG).map(([k, src]) => CACHE[k] ? CACHE[k] : (CACHE[k] = new Promise(res => {
      const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src + "?v=1";
    })))).then(L => ({ logo: L[0], c1: L[1], c2: L[2] }));
  }
  /* caixa dos carros: 53 x 74 mm; posições internas fixas (iguais na tela e na impressão) */
  const BOX = { w: 53, h: 74, c1: { x: 2, y: 8.5, w: 49 }, c2: { x: 2, y: 40, w: 49 } };
  const TINTA = "#0b2a8a";          // dados preenchidos em azul, como caneta
  const CINZA = "#222";

  function desenhaCaixaCarros(ctx, x0, y0, s, imgs, marcas, opt) {
    opt = opt || {};
    ctx.save();
    ctx.fillStyle = "#fff"; ctx.fillRect(x0, y0, BOX.w * s, BOX.h * s);
    ctx.fillStyle = CINZA; ctx.textAlign = "center";
    ctx.font = `700 ${2.3 * s}px Arial, Helvetica, sans-serif`; ctx.fillText("Veiculo Julio Simões/CS Brasil", x0 + BOX.w / 2 * s, y0 + 3 * s);
    ctx.font = `400 ${2.1 * s}px Arial, Helvetica, sans-serif`; ctx.fillText("Marcar a área afetada com circulo", x0 + BOX.w / 2 * s, y0 + 5.5 * s);
    for (const [k, b] of [["c1", BOX.c1], ["c2", BOX.c2]]) {
      const im = imgs && imgs[k]; if (!im) continue;
      const h = b.w * im.height / im.width; b.h = h;
      ctx.drawImage(im, x0 + b.x * s, y0 + b.y * s, b.w * s, h * s);
    }
    for (const m of marcas || []) {
      const cx = x0 + m.x * BOX.w * s, cy = y0 + m.y * BOX.h * s, r = (opt.raioX || 2.6) * s;
      ctx.strokeStyle = opt.corX || "#d40000"; ctx.lineWidth = Math.max(2, 0.75 * s); ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(cx - r, cy - r); ctx.lineTo(cx + r, cy + r); ctx.moveTo(cx + r, cy - r); ctx.lineTo(cx - r, cy + r); ctx.stroke();
    }
    ctx.restore();
  }

  function quebra(ctx, txt, larg) {
    const out = [];
    for (const par of String(txt || "").split(/\n/)) {
      let l = ""; for (const w of par.split(/\s+/)) { const t = l ? l + " " + w : w; if (ctx.measureText(t).width > larg && l) { out.push(l); l = w; } else l = t; }
      out.push(l);
    }
    return out;
  }
  const dataBR = iso => { if (!iso) return ""; const [a, m, d] = String(iso).split("-"); return d ? `${d}/${m}/${a}` : iso; };

  /* desenha a ficha inteira; s = pixels por mm */
  function desenhaFicha(ctx, av, imgs, s) {
    av = av || {};
    const W = 210, H = 297, X = v => v * s, F = (pt, peso, fam) => `${peso || 400} ${pt * 0.3528 * s}px ${fam || "Arial, Helvetica, sans-serif"}`;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, X(W), X(H));
    ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
    const linha = (x1, y1, x2, y2, lw, cor) => { ctx.strokeStyle = cor || "#333"; ctx.lineWidth = (lw || 0.25) * s; ctx.beginPath(); ctx.moveTo(X(x1), X(y1)); ctx.lineTo(X(x2), X(y2)); ctx.stroke(); };
    const txt = (t, x, y, pt, peso, cor, al, fam) => { ctx.font = F(pt, peso, fam); ctx.fillStyle = cor || CINZA; ctx.textAlign = al || "left"; ctx.fillText(t, X(x), X(y)); ctx.textAlign = "left"; };
    const dado = (t, x, y, larg, pt) => { if (!t) return; let p = pt || 10.5; ctx.font = F(p, 400); while (larg && ctx.measureText(String(t)).width > X(larg) && p > 6) { p -= 0.5; ctx.font = F(p, 400); } txt(String(t), x, y, p, 400, TINTA); };
    const marca = (v, x, y) => { txt("(", x, y, 10); txt(")", x + 4, y, 10); if (v) txt("X", x + 1.2, y, 10, 700, TINTA); };
    const L0 = 12, L1 = 199;
    /* cabeçalho */
    ctx.font = `italic 400 ${15.5 * 0.3528 * s}px Arial, Helvetica, sans-serif`; ctx.fillStyle = CINZA; ctx.fillText("FICHA DE AVARIAS CS BRASIL", X(L0 + 1), X(21));
    if (imgs && imgs.logo) { const lw = 22, lh = lw * imgs.logo.height / imgs.logo.width; ctx.drawImage(imgs.logo, X(L1 - lw - 2), X(22.5 - lh), X(lw), X(lh)); }
    ctx.fillStyle = "#9a9a9a"; ctx.fillRect(X(L0), X(23.6), X(L1 - L0 + 2), X(1.1)); linha(L0, 25.4, L1 + 2, 25.4, 0.2, "#777");
    /* dados da locação */
    txt("Dados da Locação", L0 + 1, 31.5, 12.5, 400); linha(L0, 33, L1, 33);
    txt("Placa:", L0 + 1, 38.5, 10); txt("Modelo:", 64, 38.5, 10); txt("Ano:", 130, 37.5, 10);
    linha(62.5, 33.5, 62.5, 40); linha(128.5, 33.5, 128.5, 39); linha(L0, 40, 62.5, 40); linha(62.5, 39.5, L1, 39.2);
    dado(av.placa, 24, 38.5, 37); dado(av.modelo, 79, 38.5, 48); dado(av.ano, 139, 37.5, 58);
    txt("Nome do cliente:", L0 + 1, 45.5, 10); linha(L0, 47, L1, 47); dado(av.cliente, 42, 45.5, 155);
    txt("Nome do condutor:", L0 + 1, 52, 10); txt("Habilitado", 141.5, 50.5, 10, 700); txt("Sim", 170, 51, 10); txt("Não", 189, 51, 10);
    marca(av.habilitado === "sim", 164, 51); marca(av.habilitado === "nao", 183, 51);
    linha(L0, 53.2, L1, 53.2); dado(av.condutor, 46, 52, 98);
    txt("Informações da Proteção (inclusa no contrato)", L0 + 1, 56.3, 7.5); linha(L0, 57.5, L1, 57.5); dado(av.protecao, 84, 56.3, 114, 8.5);
    /* dados da avaria */
    txt("Dados da Avaria", L0 + 1, 63.5, 12.5, 400); linha(L0, 65, L1, 65.4);
    txt("Data da ocorrência:", L0 + 1, 70.5, 10); txt("Hora:", 83, 69.5, 10); linha(81.5, 65.5, 81.5, 79); linha(L0, 72, L1, 72);
    dado(dataBR(av.data), 50, 70.5, 30); dado(av.hora, 94, 69.5, 100);
    txt("Local da avaria:", L0 + 1, 76.8, 10); txt("Bairro:", 83, 76.3, 10); linha(L0, 78.6, L1, 78.6);
    dado(av.local, 40, 76.8, 41); dado(av.bairro, 97, 76.3, 100);
    txt("Cidade:", L0 + 1, 83.2, 10); txt("Estado:", 74, 83.2, 10); linha(72, 79, 72, 85.4); linha(108, 79, 108, 85.4); linha(L0, 85.4, L1, 85.2);
    dado(av.cidade, 27, 83.2, 44); dado(av.estado, 88, 83.2, 19);
    if (av.km) txt("Km atual da viatura: " + Number(av.km).toLocaleString("pt-BR"), L0 + 1, 92, 10.5, 400, TINTA);
    linha(L0, 97.5, L1, 97.5);
    txt("Chaves devolvidas", 50, 101.5, 8, 700, CINZA, "center"); txt("Documentos devolvidos", 160, 100.8, 8.5, 700, CINZA, "center");
    marca(av.chaves === "sim", L0 + 1, 106.3); txt("sim", L0 + 8, 106.3, 8.5, 700);
    marca(av.chaves === "nao", 75, 106.5); txt("não", 81, 106.5, 8.5, 700);
    marca(av.documentos === "sim", 128, 106.3); txt("sim", 136, 106.3, 8.5, 700);
    marca(av.documentos === "nao", 170, 106); txt("não", 191, 106, 8, 700);
    linha(L0, 107.6, L1, 107.6); linha(L0, 111, L1, 111);
    /* descrição */
    txt("Descrição da avaria", 105, 117, 11.5, 400, CINZA, "center"); linha(L0, 119, L1, 119);
    const yl = []; for (let y = 124; y <= 185; y += 5.15) yl.push(y);
    yl.forEach(y => linha(L0, y, L1, y));
    ctx.font = F(10.5, 400); const desc = quebra(ctx, av.descricao, X(L1 - L0 - 4));
    desc.slice(0, yl.length).forEach((t, i) => txt(t, L0 + 2, yl[i] - 1.2, 10.5, 400, TINTA));
    /* caixas */
    const bx = 9, by = 187.5;
    ctx.strokeStyle = "#222"; ctx.lineWidth = 0.4 * s; ctx.strokeRect(X(bx), X(by), X(BOX.w), X(BOX.h));
    desenhaCaixaCarros(ctx, X(bx) + 1, X(by) + 1, s * (BOX.w - 0.4) / BOX.w, imgs, av.marcas, {});
    ctx.strokeStyle = "#222"; ctx.lineWidth = 0.4 * s; ctx.strokeRect(X(bx), X(by), X(BOX.w), X(BOX.h));
    ctx.lineWidth = 0.6 * s; ctx.strokeRect(X(bx + BOX.w + 1), X(by + 0.3), X(L1 - bx - BOX.w - 2), X(BOX.h - 1.2));
    if (av.obsCaixa) { ctx.font = F(10, 400); quebra(ctx, av.obsCaixa, X(L1 - bx - BOX.w - 8)).slice(0, 12).forEach((t, i) => txt(t, bx + BOX.w + 4, by + 7 + i * 5.2, 10, 400, TINTA)); }
    /* declaração */
    const decl = "Qualquer que seja a ocorrência o declaramente compromete-se entregar o Boletim de ocorrência dentro do prazo estabelecido no contrato. O abaixo assinado declara que as informações prestadas são exatas e por elas se responsabiliza nos termos do artigo 299 do código penal (falsa ideológica), e está pronto assistência e a prestar toda a apoiar para melhor solução do sinistro.";
    ctx.font = F(6.6, 400); quebra(ctx, decl, X(L1 - L0 + 2)).forEach((t, i) => txt(t, L0 - 1, 264.5 + i * 2.7, 6.6));
    linha(L0, 274, L1, 274);
    txt("Nome do declarante:", L0, 276.5, 8.5, 700); txt("Data:", 109, 278, 8.5, 700); txt("Assinatura:", 131, 278.5, 8.5, 700);
    linha(107.5, 274, 107.5, 283); linha(128.5, 274, 128.5, 283); linha(L0, 283, L1, 283);
    dado(av.declarante, L0 + 1, 281.5, 94, 9.5); dado(dataBR(av.dataDecl || av.data), 110, 282, 17, 9);
    if (av.assinaturaImg) ctx.drawImage(av.assinaturaImg, X(146), X(274.6), X(50), X(8));
  }

  async function canvasFicha(av, dpi) {
    const imgs = await carrega(), s = (dpi || 150) / 25.4, c = document.createElement("canvas");
    c.width = Math.round(210 * s); c.height = Math.round(297 * s);
    const a = Object.assign({}, av);
    if (av.assinatura) a.assinaturaImg = await new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = av.assinatura; });
    desenhaFicha(c.getContext("2d"), a, imgs, s);
    return c;
  }
  async function png(av, dpi) { return (await canvasFicha(av, dpi || 150)).toDataURL("image/png"); }
  async function jpg(av, dpi) { return (await canvasFicha(av, dpi || 150)).toDataURL("image/jpeg", 0.9); }
  /* PDF com jsPDF (carregado só quando precisa) */
  function jsPDFlib() {
    if (window.jspdf) return Promise.resolve(window.jspdf.jsPDF);
    return new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"; s.onload = () => res(window.jspdf.jsPDF); s.onerror = rej; document.head.appendChild(s); });
  }
  const nomeArq = av => `Ficha de avaria - VTR ${av.vtr || ""} - ${dataBR(av.data).replace(/\//g, "-")}`;
  async function pdfBlob(av) { const J = await jsPDFlib(), d = new J({ unit: "mm", format: "a4" }); d.addImage(await jpg(av, 200), "JPEG", 0, 0, 210, 297); return d.output("blob"); }
  async function baixarPDF(av) { const b = await pdfBlob(av), u = URL.createObjectURL(b), a = document.createElement("a"); a.href = u; a.download = nomeArq(av) + ".pdf"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
  async function imprimir(av) {
    const u = await png(av, 200), w = window.open("", "_blank"); if (!w) return false;
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${nomeArq(av)}</title><style>@page{size:A4;margin:0}html,body{margin:0}img{width:210mm;height:297mm;display:block}</style></head><body><img src="${u}" onload="setTimeout(()=>print(),200)"></body></html>`); w.document.close(); return true;
  }
  /* compartilhar (celular): PDF + fotos pelo menu do aparelho (WhatsApp, e-mail…) */
  async function compartilhar(av, fotos, texto) {
    const arqs = [new File([await pdfBlob(av)], nomeArq(av) + ".pdf", { type: "application/pdf" })];
    (fotos || []).forEach((f, i) => { const b = atob(f.split(",")[1]), u = new Uint8Array(b.length); for (let k = 0; k < b.length; k++)u[k] = b.charCodeAt(k); arqs.push(new File([u], `foto ${i + 1}.jpg`, { type: "image/jpeg" })); });
    if (navigator.canShare && navigator.canShare({ files: arqs })) { await navigator.share({ files: arqs, title: nomeArq(av), text: texto || "" }); return true; }
    return false;
  }

  /* marcador de X: canvas com os carros; tocar marca, tocar perto de um X tira */
  function marcador(el, marcas, aoMudar) {
    el.innerHTML = ""; const c = document.createElement("canvas"), s = 10; c.width = BOX.w * s; c.height = BOX.h * s;
    c.style.cssText = "width:100%;max-width:420px;border:1px solid #999;border-radius:6px;background:#fff;touch-action:manipulation;display:block;margin:0 auto";
    el.appendChild(c); let imgs = null;
    const red = () => { const ctx = c.getContext("2d"); ctx.clearRect(0, 0, c.width, c.height); desenhaCaixaCarros(ctx, 0, 0, s, imgs, marcas, { raioX: 2.6 }); };
    carrega().then(i => { imgs = i; red(); });
    c.addEventListener("click", e => {
      const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      if (y < 0.1) return;
      const i = marcas.findIndex(m => Math.hypot((m.x - x) * BOX.w, (m.y - y) * BOX.h) < 3.5);
      if (i >= 0) marcas.splice(i, 1); else marcas.push({ x: +x.toFixed(4), y: +y.toFixed(4) });
      red(); aoMudar && aoMudar(marcas);
    });
    return { redesenha: red };
  }
  /* foto: reduz para até 1280 px, JPEG ~0,7 (cabe no Firestore) */
  function reduzFoto(file, max) {
    max = max || 1280;
    return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => { const i = new Image(); i.onload = () => { const k = Math.min(1, max / Math.max(i.width, i.height)), c = document.createElement("canvas"); c.width = Math.round(i.width * k); c.height = Math.round(i.height * k); c.getContext("2d").drawImage(i, 0, 0, c.width, c.height); res(c.toDataURL("image/jpeg", 0.7)); }; i.onerror = rej; i.src = fr.result; }; fr.onerror = rej; fr.readAsDataURL(file); });
  }
  /* assinatura com o dedo */
  function assinatura(c) {
    const ctx = c.getContext("2d"); let des = false, ult = null, usado = false;
    ctx.lineWidth = 2.2; ctx.lineCap = "round"; ctx.strokeStyle = "#0b2a8a";
    const p = e => { const r = c.getBoundingClientRect(), t = e.touches ? e.touches[0] : e; return [(t.clientX - r.left) * c.width / r.width, (t.clientY - r.top) * c.height / r.height]; };
    const ini = e => { des = true; ult = p(e); e.preventDefault(); }, mov = e => { if (!des) return; const q = p(e); ctx.beginPath(); ctx.moveTo(ult[0], ult[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); ult = q; usado = true; e.preventDefault(); }, fim = () => { des = false; };
    c.addEventListener("mousedown", ini); c.addEventListener("mousemove", mov); window.addEventListener("mouseup", fim);
    c.addEventListener("touchstart", ini, { passive: false }); c.addEventListener("touchmove", mov, { passive: false }); c.addEventListener("touchend", fim);
    return { limpar() { ctx.clearRect(0, 0, c.width, c.height); usado = false; }, dado() { return usado ? c.toDataURL("image/png") : ""; } };
  }

  /* formulário da ficha (app e Central). av = dados iniciais; retorna {coletar, erro, marcas} */
  function formulario(el, av, opt) {
    opt = opt || {}; av = Object.assign({ cidade: "Itajaí", estado: "SC" }, av || {});
    const e = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const sn = (n, v) => `<span class="avsn"><label><input type="radio" name="${n}" value="sim"${v === "sim" ? " checked" : ""}> Sim</label><label><input type="radio" name="${n}" value="nao"${v === "nao" ? " checked" : ""}> Não</label></span>`;
    const vtrs = opt.viaturas || [];
    el.innerHTML = `<style>.avf label{display:block;margin:8px 0 2px;font-size:13px}.avf .g2{display:grid;grid-template-columns:1fr 1fr;gap:8px}.avf .avsn{display:flex;gap:16px}.avf .avsn label{display:flex;gap:6px;align-items:center;margin:4px 0;font-size:15px}.avf .avsn input{width:auto;min-height:0;height:auto}.avf h3{margin:14px 0 2px;font-size:15px}.avf .mut{font-size:12.5px}</style>
    <div class="avf">
    <h3>Dados da locação</h3>
    <label for="avVtr">Viatura</label><select id="avVtr">${vtrs.map(v => `<option value="${e(v.prefixo)}"${String(v.prefixo) === String(av.vtr) ? " selected" : ""}>VTR ${e(v.prefixo)}${v.placa ? " – " + e(v.placa) : ""}</option>`).join("")}</select>
    <div class="g2"><div><label for="avPlaca">Placa</label><input id="avPlaca" value="${e(av.placa)}"></div><div><label for="avAno">Ano</label><input id="avAno" value="${e(av.ano)}"></div></div>
    <label for="avModelo">Modelo</label><input id="avModelo" value="${e(av.modelo)}">
    <label for="avCliente">Nome do cliente</label><input id="avCliente" value="${e(av.cliente)}">
    <label for="avCond">Nome do condutor</label><input id="avCond" value="${e(av.condutor)}" list="${opt.listaNomes || ""}">
    <label>Condutor habilitado?</label>${sn("avHab", av.habilitado)}
    <label for="avProt">Informações da proteção (inclusa no contrato)</label><input id="avProt" value="${e(av.protecao)}">
    <h3>Dados da avaria</h3>
    <div class="g2"><div><label for="avData">Data da ocorrência</label><input id="avData" type="date" value="${e(av.data)}"></div><div><label for="avHora">Hora</label><input id="avHora" type="time" value="${e(av.hora)}"></div></div>
    <label for="avLocal">Local da avaria</label><input id="avLocal" value="${e(av.local)}" placeholder="Rua e número"><p class="mut" id="avLocMsg" style="margin:2px 0 0"></p>
    <label for="avBairro">Bairro</label><input id="avBairro" value="${e(av.bairro)}">
    <div class="g2"><div><label for="avCidade">Cidade</label><input id="avCidade" value="${e(av.cidade)}"></div><div><label for="avEstado">Estado</label><input id="avEstado" value="${e(av.estado)}" maxlength="2"></div></div>
    <label for="avKm">Km atual da viatura</label><input id="avKm" inputmode="numeric" value="${e(av.km)}" placeholder="Ex.: 45230">
    <div class="g2"><div><label>Chaves devolvidas?</label>${sn("avCh", av.chaves)}</div><div><label>Documentos devolvidos?</label>${sn("avDoc", av.documentos)}</div></div>
    <label for="avDesc">Descrição da avaria</label><textarea id="avDesc" rows="5" placeholder="O que aconteceu e quais partes foram danificadas">${e(av.descricao)}</textarea>
    <h3>Marque no carro onde foi a avaria</h3><p class="mut" style="margin:0 0 6px">Toque no desenho para marcar um X. Toque de novo no X para tirar.</p><div id="avCarro"></div>
    <label for="avObs">Quadro ao lado dos carros (opcional: croqui, terceiros envolvidos, testemunhas)</label><textarea id="avObs" rows="3">${e(av.obsCaixa)}</textarea>
    ${opt.fotos !== false ? `<h3>Fotos</h3><input id="avFotos" type="file" accept="image/*" multiple ${opt.camera ? 'capture="environment"' : ""}><div id="avFotosL" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"></div><p class="mut" style="margin:2px 0 0">Até 4 fotos. Vão junto para a Supervisão e para o e-mail da locadora.</p>` : ""}
    <h3>Declarante</h3>
    <div class="g2"><div><label for="avDecl">Nome do declarante</label><input id="avDecl" value="${e(av.declarante)}"></div><div><label for="avDataDecl">Data</label><input id="avDataDecl" type="date" value="${e(av.dataDecl || av.data)}"></div></div>
    <label>Assinatura (com o dedo; opcional)</label><canvas id="avAss" width="600" height="120" style="width:100%;max-width:420px;height:84px;background:#fff;border:1px solid #999;border-radius:6px;touch-action:none;display:block"></canvas>
    <div style="display:flex;gap:8px;margin-top:4px"><button type="button" id="avAssL" class="sm">Limpar assinatura</button>${av.assinatura ? '<span class="mut">Já assinada. Assine de novo só se quiser trocar.</span>' : ""}</div>
    </div>`;
    const $ = id => el.querySelector("#" + id), marcas = (av.marcas || []).map(m => ({ x: m.x, y: m.y }));
    marcador($("avCarro"), marcas);
    const ass = assinatura($("avAss")); $("avAssL").onclick = () => ass.limpar();
    const fotos = (opt.fotosIniciais || []).slice();
    const desenhaFotos = () => { const L = $("avFotosL"); if (!L) return; L.innerHTML = fotos.map((f, i) => `<div style="position:relative"><img src="${f}" style="width:84px;height:84px;object-fit:cover;border-radius:6px;border:1px solid #888"><button type="button" data-rf="${i}" style="position:absolute;top:2px;right:2px;min-height:0;padding:0 6px;font-size:12px">✕</button></div>`).join(""); };
    desenhaFotos();
    if ($("avFotos")) {
      $("avFotos").onchange = async ev => { for (const f of [...ev.target.files]) { if (fotos.length >= 4) break; try { fotos.push(await reduzFoto(f)); } catch (_) { } } ev.target.value = ""; desenhaFotos(); };
      $("avFotosL").onclick = ev => { const b = ev.target.closest("[data-rf]"); if (b) { fotos.splice(+b.dataset.rf, 1); desenhaFotos(); } };
    }
    const preenche = v => { if (!v) return; $("avPlaca").value = v.placa || ""; $("avModelo").value = [v.marca, v.modelo].filter(Boolean).join(" ") || ""; $("avAno").value = v.ano || ""; if (v.cliente) $("avCliente").value = v.cliente; if (v.protecao) $("avProt").value = v.protecao; if (v.km && !$("avKm").value) $("avKm").placeholder = "Último registrado: " + v.km; };
    $("avVtr").onchange = () => preenche(vtrs.find(v => String(v.prefixo) === $("avVtr").value));
    if (!av.placa) preenche(vtrs.find(v => String(v.prefixo) === String(av.vtr)) || vtrs.find(v => String(v.prefixo) === $("avVtr").value));
    const radio = n => (el.querySelector(`input[name=${n}]:checked`) || {}).value || "";
    return {
      marcas, fotos, preenche,
      local(rua, bairro, msg) { if (rua && !$("avLocal").value) $("avLocal").value = rua; if (bairro && !$("avBairro").value) $("avBairro").value = bairro; if (msg != null) $("avLocMsg").textContent = msg; },
      coletar() {
        const v = vtrs.find(x => String(x.prefixo) === $("avVtr").value) || {};
        return { vtr: $("avVtr").value, placa: $("avPlaca").value.trim(), modelo: $("avModelo").value.trim(), ano: $("avAno").value.trim(), cliente: $("avCliente").value.trim(),
          condutor: $("avCond").value.trim(), habilitado: radio("avHab"), protecao: $("avProt").value.trim(), data: $("avData").value, hora: $("avHora").value,
          local: $("avLocal").value.trim(), bairro: $("avBairro").value.trim(), cidade: $("avCidade").value.trim(), estado: $("avEstado").value.trim().toUpperCase(),
          km: $("avKm").value.replace(/\D/g, ""), chaves: radio("avCh"), documentos: radio("avDoc"), descricao: $("avDesc").value.trim(), obsCaixa: $("avObs").value.trim(),
          marcas: marcas.slice(), declarante: $("avDecl").value.trim(), dataDecl: $("avDataDecl").value, assinatura: ass.dado() || av.assinatura || "", locadora: v.locadora || av.locadora || "CS Brasil" };
      },
      erro(d) {
        if (!d.vtr) return "Escolha a viatura."; if (!d.data || !d.hora) return "Informe a data e a hora da ocorrência."; if (!d.local) return "Informe o local da avaria.";
        if (!d.km) return "Informe o km atual da viatura."; if (d.descricao.length < 10) return "Descreva a avaria (o que aconteceu e o que foi danificado).";
        if (!d.marcas.length) return "Marque no desenho do carro onde foi a avaria."; if (!d.condutor) return "Informe o nome do condutor."; if (!d.declarante) return "Informe o nome do declarante."; return "";
      }
    };
  }
  /* texto do e-mail / WhatsApp para a locadora */
  function textoLocadora(av) {
    return `Prezados,\n\nSolicitamos manutenção da viatura VTR ${av.vtr || ""}${av.placa ? " – placa " + av.placa : ""}${av.modelo ? " (" + av.modelo + ")" : ""}, locada à Guarda Municipal de Itajaí.\n\n` +
      `Ocorrência: ${dataBR(av.data)} às ${av.hora || ""}, ${[av.local, av.bairro, av.cidade].filter(Boolean).join(", ")}.\nKm atual: ${av.km || "-"}.\n\nDanos/avarias identificados:\n${av.descricao || "-"}\n\n` +
      `Segue em anexo a Ficha de Avarias preenchida${av.nFotos ? " e " + av.nFotos + " foto(s)" : ""}.\n\nAtenciosamente,\nSupervisão – Guarda Municipal de Itajaí`;
  }
  window.GMI_AVARIA = { carrega, desenhaFicha, canvasFicha, png, jpg, pdfBlob, baixarPDF, imprimir, compartilhar, marcador, reduzFoto, assinatura, nomeArq, dataBR, BOX, formulario, textoLocadora };
})();
