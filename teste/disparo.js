/* Relatório de Disparo de Arma de Fogo (01/01/2027) – mesmo modelo da ficha em papel da GMI.
   App: o GM preenche (local pelo GPS, dados dele lembrados só no aparelho, arma cautelada puxada da cautela, marcação dos ferimentos
   no desenho do corpo, assinatura) e envia para a coleção "disparos". Se a arma for da cautela dele, registra também o uso (armUsos).
   Central: aba Reserva de armamento › Disparos (Supervisão, Coordenação, Diretoria e Adm): lista, ficha, PDF, imprimir e conferido.
   ATENÇÃO: arquivo público. Nenhum dado de guarda, arma ou vítima fica aqui: só o desenho da ficha. Coordenadas em mm (A4 210 x 297). */
(function () {
  const TINTA = "#0b2a8a", PRETO = "#111";
  const ARMAS = [["th380", "Pistola TH380"], ["g17", "Pistola Glock G17"], ["g19", "Pistola Glock G19"], ["c12", "Espingarda calibre 12 GA"], ["carab", "Carabina Taurus 9mm"]];
  const DE_CAUT = { "Calibre 12": "c12", "Carabina": "carab", "Glock G17": "g17", "Glock G19": "g19", "TH380": "th380" };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dataBR = d => { const m = String(d || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(d || ""); };
  const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

  /* ---------- desenho do corpo (contorno genérico, 100 x 240 unidades, simétrico) ---------- */
  const MEIO = [[50, 122], [46, 150], [44, 190], [45, 222], [46, 231], [37, 231], [36, 222], [36, 188], [34, 150], [33, 120], [31, 104], [32, 84], [30, 62], [27, 74], [24, 100], [21, 124], [19, 134], [14, 139], [10, 134], [12, 124], [15, 98], [18, 70], [21, 48], [29, 40], [42, 36], [44, 31]];
  function contorno() { const d = MEIO.concat(MEIO.slice().reverse().map(([x, y]) => [100 - x, y])); return d; }
  function corpo(ctx, x0, y0, k, costas) {   // k = mm por unidade
    const P = contorno().map(([x, y]) => [x0 + x * k, y0 + y * k]);
    ctx.save(); ctx.strokeStyle = PRETO; ctx.lineWidth = Math.max(1, 0.55 * k); ctx.lineJoin = "round"; ctx.lineCap = "round";
    ctx.beginPath(); const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; let p = m(P[P.length - 1], P[0]); ctx.moveTo(p[0], p[1]);
    for (let i = 0; i < P.length; i++) { const q = m(P[i], P[(i + 1) % P.length]); ctx.quadraticCurveTo(P[i][0], P[i][1], q[0], q[1]); }
    ctx.stroke();
    ctx.beginPath(); ctx.ellipse(x0 + 50 * k, y0 + 17 * k, 11 * k, 14 * k, 0, 0, Math.PI * 2); ctx.stroke();   // cabeça
    if (costas) { ctx.setLineDash([1.2 * k, 2.2 * k]); ctx.beginPath(); ctx.moveTo(x0 + 50 * k, y0 + 40 * k); ctx.lineTo(x0 + 50 * k, y0 + 110 * k); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(x0 + 43 * k, y0 + 116 * k); ctx.quadraticCurveTo(x0 + 50 * k, y0 + 112 * k, x0 + 57 * k, y0 + 116 * k); ctx.stroke(); }
    else { ctx.beginPath(); ctx.arc(x0 + 46 * k, y0 + 15 * k, 0.9 * k, 0, 7); ctx.arc(x0 + 54 * k, y0 + 15 * k, 0.9 * k, 0, 7); ctx.fillStyle = PRETO; ctx.fill();
      ctx.beginPath(); ctx.moveTo(x0 + 46 * k, y0 + 23 * k); ctx.quadraticCurveTo(x0 + 50 * k, y0 + 21.5 * k, x0 + 54 * k, y0 + 23 * k); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x0 + 38 * k, y0 + 60 * k); ctx.quadraticCurveTo(x0 + 50 * k, y0 + 66 * k, x0 + 62 * k, y0 + 60 * k); ctx.stroke();
      ctx.beginPath(); ctx.arc(x0 + 50 * k, y0 + 96 * k, 0.8 * k, 0, 7); ctx.fill(); }
    ctx.restore();
  }
  /* caixa com os dois corpos (costas | frente), usada na ficha e no marcador. w x h em unidades da caixa: 100 x 130 */
  const CX = { w: 100, h: 130, f: { c: [3, 4, 44, 122], f: [53, 4, 44, 122] } };
  function caixaCorpos(ctx, x0, y0, s, marcas, opt) {   // s = px por unidade
    opt = opt || {};
    for (const v of ["c", "f"]) { const [bx, by, bw, bh] = CX.f[v]; ctx.save(); ctx.strokeStyle = PRETO; ctx.lineWidth = Math.max(1, 0.35 * s);
      const r = 4 * s, X = x0 + bx * s, Y = y0 + by * s, W = bw * s, H = bh * s; ctx.beginPath(); ctx.moveTo(X + r, Y); ctx.arcTo(X + W, Y, X + W, Y + H, r); ctx.arcTo(X + W, Y + H, X, Y + H, r); ctx.arcTo(X, Y + H, X, Y, r); ctx.arcTo(X, Y, X + W, Y, r); ctx.closePath(); ctx.stroke(); ctx.restore();
      const k = Math.min((bw - 4) / 100, (bh - 8) / 240) * s; corpo(ctx, X + (W - 100 * k) / 2, Y + 3 * s, k, v === "c");
      if (opt.rotulo) { ctx.fillStyle = "#555"; ctx.font = `700 ${3.6 * s}px Arial, sans-serif`; ctx.textAlign = "center"; ctx.fillText(v === "c" ? "COSTAS" : "FRENTE", X + W / 2, Y + H - 2 * s); ctx.textAlign = "left"; } }
    for (const m of marcas || []) { const [bx, by, bw, bh] = CX.f[m.v] || CX.f.f, cx = x0 + (bx + m.x * bw) * s, cy = y0 + (by + m.y * bh) * s, r = (opt.raio || 2.6) * s;
      ctx.save(); ctx.strokeStyle = "#c81e1e"; ctx.lineWidth = Math.max(1.5, 0.7 * s); ctx.beginPath(); ctx.moveTo(cx - r, cy - r); ctx.lineTo(cx + r, cy + r); ctx.moveTo(cx + r, cy - r); ctx.lineTo(cx - r, cy + r); ctx.stroke(); ctx.restore(); }
  }

  /* ---------- a ficha (A4) ---------- */
  function quebra(ctx, txt, larg) { const out = []; for (const par of String(txt || "").split(/\n/)) { let l = ""; for (const w of par.split(/\s+/)) { const t = l ? l + " " + w : w; if (ctx.measureText(t).width > larg && l) { out.push(l); l = w; } else l = t; } out.push(l); } return out; }
  function desenha(ctx, d, s) {
    const X = v => v * s, F = (pt, w) => `${w || 400} ${pt * 0.3528 * s}px Arial, Helvetica, sans-serif`;
    const txt = (t, x, y, pt, w, cor, al) => { ctx.font = F(pt, w); ctx.fillStyle = cor || PRETO; ctx.textAlign = al || "left"; ctx.fillText(String(t == null ? "" : t), X(x), X(y)); ctx.textAlign = "left"; };
    const lin = (x1, y1, x2, y2, lw) => { ctx.strokeStyle = PRETO; ctx.lineWidth = (lw || 0.25) * s; ctx.beginPath(); ctx.moveTo(X(x1), X(y1)); ctx.lineTo(X(x2), X(y2)); ctx.stroke(); };
    const campo = (rot, x, y, x2, val, pt) => { txt(rot, x, y, 9, 400); ctx.font = F(9); const w = ctx.measureText(rot).width / s; lin(x + w + 0.8, y + 0.6, x2, y + 0.6); if (val != null && val !== "") { ctx.font = F(pt || 10.5); let v = String(val); while (ctx.measureText(v).width / s > x2 - x - w - 2 && v.length > 1) v = v.slice(0, -1); txt(v, x + w + 1.5, y - 0.4, pt || 10.5, 400, TINTA); } return x + w; };
    const caixa = (x, y, w, h) => { const r = 4; ctx.strokeStyle = PRETO; ctx.lineWidth = 0.55 * s; ctx.beginPath(); ctx.moveTo(X(x + r), X(y)); ctx.arcTo(X(x + w), X(y), X(x + w), X(y + h), X(r)); ctx.arcTo(X(x + w), X(y + h), X(x), X(y + h), X(r)); ctx.arcTo(X(x), X(y + h), X(x), X(y), X(r)); ctx.arcTo(X(x), X(y), X(x + w), X(y), X(r)); ctx.closePath(); ctx.stroke(); };
    const op = (marcado, rot, x, y) => { txt("(", x, y, 9); txt(")", x + 3.4, y, 9); if (marcado) txt("X", x + 0.9, y, 9.5, 700, TINTA); txt(rot, x + 5, y, 9); ctx.font = F(9); return x + 5 + ctx.measureText(rot).width / s + 2.5; };
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, X(210), X(297));
    const L0 = 16, L1 = 194;
    txt("RELATÓRIO DE DISPARO DE ARMA DE FOGO", 105, 20, 15, 700, PRETO, "center");
    campo("LOCAL:", L0, 29, L1, d.local, 10);
    campo("DATA:", 104, 36.5, 140, dataBR(d.data)); campo("HORÁRIO:", 145, 36.5, L1, d.hora);
    /* guarda municipal */
    caixa(L0 - 2, 40, L1 - L0 + 4, 31);
    txt("GUARDA MUNICIPAL", L0, 46, 9.5, 700);
    campo("NOME:", L0, 52.5, 118, d.gmNome); campo("RG:", 121, 52.5, 158, d.rg); campo("ORG:", 161, 52.5, L1 - 1, d.org);
    let x = (() => { txt("CLASSE:", L0, 59.5, 9); ctx.font = F(9); return L0 + ctx.measureText("CLASSE:").width / s + 1.5; })();
    x = op(d.classe === "3", "3ª", x, 59.5); x = op(d.classe === "2", "2ª", x, 59.5); x = op(d.classe === "1", "1ª", x, 59.5);
    campo("MATRÍCULA:", x + 1, 59.5, L1 - 1, d.matricula);
    campo("CPF:", L0, 66.5, 82, d.cpf); campo("PORTE Nº:", 85, 66.5, 138, d.porte); campo("VALIDADE:", 141, 66.5, L1 - 1, dataBR(d.validade));
    /* arma de fogo */
    caixa(L0 - 2, 74, L1 - L0 + 4, 46.5);
    txt("ARMA DE FOGO", L0, 80, 9.5, 700);
    x = (() => { txt("TIPO:", L0, 86.5, 9); return L0 + 9; })();
    for (const [k, r] of ARMAS.slice(0, 4)) x = op(d.arma === k, r, x, 86.5);
    op(d.arma === "carab", ARMAS[4][1], L0, 92.5);
    campo("Nº de série:", L0, 99, 100, d.serie); campo("Nº do registro:", 103, 99, L1 - 1, d.registro);
    campo("Qnt. carregadores retirados:", L0, 105, 100, d.carregadores); campo("Qnt. munições retiradas:", 103, 105, L1 - 1, d.municoes);
    campo("Nº de disparos realizados:", L0, 111, 90, d.disparos);
    x = (() => { txt("Houve recuperação das cápsulas:", 93, 111, 9); ctx.font = F(9); return 93 + ctx.measureText("Houve recuperação das cápsulas:").width / s + 2; })();
    x = op(d.capsulas === "sim", "Sim", x, 111); op(d.capsulas === "nao", "Não", x, 111);
    campo("Fabricante:", L0, 116.5, 66, d.fabricante); campo("Tipo:", 68, 116.5, 104, d.tipoMun);
    x = (() => { txt("Possui lote:", 107, 116.5, 9); return 107 + 18; })();
    x = op(d.lote === "nao", "Não", x, 116.5); x = op(d.lote === "sim", "Sim", x, 116.5); campo("Qual:", x, 116.5, L1 - 1, d.lote === "sim" ? d.loteQual : "");
    /* vítima */
    caixa(L0 - 2, 123, L1 - L0 + 4, 160);
    txt("VÍTIMA", L0, 128.5, 9.5, 700);
    campo("Nº DE VÍTIMA(S) ALVEJADA(S):", L0, 133.5, 80, d.vitimas);
    campo("DADOS DA(S) VÍTIMA(S):", L0, 138.5, L1 - 1, "");
    ctx.font = F(10); const dv = quebra(ctx, d.dadosVitima, X(L1 - L0 - 44)); const ydv = [138.5, 144.5, 150.5, 156.5];
    [144.5, 150.5, 156.5].forEach(y => lin(L0, y + 0.6, L1 - 1, y + 0.6));
    dv.slice(0, 4).forEach((t, i) => txt(t, i ? L0 + 1 : L0 + 42, ydv[i] - 0.4, 10, 400, TINTA));
    x = (() => { txt("LOCAL FOI PERICIADO?", L0, 164, 9); ctx.font = F(9); return L0 + ctx.measureText("LOCAL FOI PERICIADO?").width / s + 2; })();
    x = op(d.pericia === "nao", "NÃO", x, 164); op(d.pericia === "sim", "SIM", x, 164);
    x = (() => { txt("ÓRGÃO:", 104, 164, 9); return 104 + 14; })(); x = op(d.orgao === "pc", "POLÍCIA CIVIL", x, 164); op(d.orgao === "igp", "IGP", x, 164);
    /* coluna da esquerda */
    const CL = 98;
    txt("APOIO À(S) VÍTIMA(S) PRESTADO POR:", L0, 172, 9);
    const ya = [178, 184, 190, 196]; ya.forEach(y => lin(L0, y + 0.6, CL, y + 0.6)); ctx.font = F(10); quebra(ctx, d.apoio, X(CL - L0 - 2)).slice(0, 4).forEach((t, i) => txt(t, L0 + 1, ya[i] - 0.4, 10, 400, TINTA));
    const saude = (y, q) => { x = (() => { txt("EQUIPE DE SAÚDE:", L0, y, 9); ctx.font = F(9); return L0 + ctx.measureText("EQUIPE DE SAÚDE:").width / s + 2; })();
      x = op((q || {}).tipo === "bombeiro", "BOMBEIRO", x, y); op((q || {}).tipo === "samu", "SAMU", x, y); campo("Nº DA VTR:", L0, y + 6, CL, (q || {}).vtr); };
    saude(205, d.saude1); saude(222, d.saude2);
    txt("OBS.:", L0, 240, 9); const yo = []; for (let y = 240; y <= 280; y += 5.6) yo.push(y); yo.forEach(y => lin(y === 240 ? L0 + 9 : L0, y + 0.6, CL, y + 0.6));
    ctx.font = F(10); quebra(ctx, d.obs, X(CL - L0 - 12)).slice(0, yo.length).forEach((t, i) => txt(t, i ? L0 + 1 : L0 + 10, yo[i] - 0.4, 10, 400, TINTA));
    /* corpos */
    const bx = 101, by = 168, bs = Math.min((L1 - 1 - bx) / CX.w, 113 / CX.h); caixaCorpos(ctx, X(bx), X(by), bs * s, d.marcas, { raio: 2.6 });
    /* assinatura e rodapé */
    lin(120, 292, L1, 292); txt("Assinatura do Guarda Municipal", 157, 295.3, 7.5, 400, "#333", "center");
    if (d.assinaturaImg) ctx.drawImage(d.assinaturaImg, X(128), X(284.2), X(58), X(7.6));
    if (d.registradoEm) txt("Registrado no aplicativo GMI em " + new Date(d.registradoEm).toLocaleString("pt-BR"), L0, 292, 7, 400, "#555");
  }
  async function canvasFicha(d, dpi) {
    const s = (dpi || 150) / 25.4, c = document.createElement("canvas"); c.width = Math.round(210 * s); c.height = Math.round(297 * s);
    const a = Object.assign({}, d); if (d.assinatura) a.assinaturaImg = await new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = d.assinatura; });
    desenha(c.getContext("2d"), a, s); return c;
  }
  const png = async (d, dpi) => (await canvasFicha(d, dpi || 150)).toDataURL("image/png");
  const jpg = async (d, dpi) => (await canvasFicha(d, dpi || 150)).toDataURL("image/jpeg", 0.9);
  function jsPDFlib() { if (window.jspdf) return Promise.resolve(window.jspdf.jsPDF); return new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"; s.onload = () => res(window.jspdf.jsPDF); s.onerror = rej; document.head.appendChild(s); }); }
  const nomeArq = d => `Relatorio de disparo - ${dataBR(d.data).replace(/\//g, "-")} ${String(d.hora || "").replace(":", "h")}`;
  async function pdfBlob(d) { const J = await jsPDFlib(), p = new J({ unit: "mm", format: "a4" }); p.addImage(await jpg(d, 200), "JPEG", 0, 0, 210, 297); return p.output("blob"); }
  async function baixarPDF(d) { const b = await pdfBlob(d), u = URL.createObjectURL(b), a = document.createElement("a"); a.href = u; a.download = nomeArq(d) + ".pdf"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
  async function compartilhar(d) { const f = new File([await pdfBlob(d)], nomeArq(d) + ".pdf", { type: "application/pdf" }); if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: nomeArq(d) }); return true; } await baixarPDF(d); return false; }
  async function imprimir(d) { const u = await png(d, 200), w = window.open("", "_blank"); if (!w) return false; w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(nomeArq(d))}</title><style>@page{size:A4;margin:0}html,body{margin:0}img{width:210mm;height:297mm;display:block}</style></head><body><img src="${u}" onload="setTimeout(()=>print(),200)"></body></html>`); w.document.close(); return true; }

  /* ---------- marcador dos ferimentos (toque marca X, toque no X tira) ---------- */
  function marcador(el, marcas) {
    el.innerHTML = ""; const c = document.createElement("canvas"), s = 6; c.width = CX.w * s; c.height = CX.h * s;
    c.style.cssText = "width:100%;max-width:420px;border:1px solid #999;border-radius:6px;background:#fff;touch-action:manipulation;display:block;margin:0 auto"; el.appendChild(c);
    const red = () => { const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); caixaCorpos(ctx, 0, 0, s, marcas, { rotulo: true, raio: 2.4 }); };
    c.addEventListener("click", e => { const r = c.getBoundingClientRect(), ux = (e.clientX - r.left) / r.width * CX.w, uy = (e.clientY - r.top) / r.height * CX.h;
      const v = Object.keys(CX.f).find(k => { const [bx, by, bw, bh] = CX.f[k]; return ux >= bx && ux <= bx + bw && uy >= by && uy <= by + bh; }); if (!v) return;
      const [bx, by, bw, bh] = CX.f[v], x = (ux - bx) / bw, y = (uy - by) / bh;
      const i = marcas.findIndex(m => m.v === v && Math.hypot((m.x - x) * bw, (m.y - y) * bh) < 3.5);
      if (i >= 0) marcas.splice(i, 1); else marcas.push({ v, x: +x.toFixed(4), y: +y.toFixed(4) }); red(); });
    red(); return { red };
  }
  function assinatura(c) {
    const ctx = c.getContext("2d"); let des = false, ult = null, usado = false; ctx.lineWidth = 2.2; ctx.lineCap = "round"; ctx.strokeStyle = TINTA;
    const p = e => { const r = c.getBoundingClientRect(), t = e.touches ? e.touches[0] : e; return [(t.clientX - r.left) * c.width / r.width, (t.clientY - r.top) * c.height / r.height]; };
    const ini = e => { des = true; ult = p(e); e.preventDefault(); }, mov = e => { if (!des) return; const q = p(e); ctx.beginPath(); ctx.moveTo(ult[0], ult[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); ult = q; usado = true; e.preventDefault(); }, fim = () => { des = false; };
    c.addEventListener("mousedown", ini); c.addEventListener("mousemove", mov); window.addEventListener("mouseup", fim);
    c.addEventListener("touchstart", ini, { passive: false }); c.addEventListener("touchmove", mov, { passive: false }); c.addEventListener("touchend", fim);
    return { limpar() { ctx.clearRect(0, 0, c.width, c.height); usado = false; }, dado() { return usado ? c.toDataURL("image/png") : ""; } };
  }

  /* ---------- app: formulário ---------- */
  const LS = "gmi_disp_gm";   // classe, RG, órgão, CPF, porte e validade: só neste aparelho (escolha do Diretor Operacional)
  let ctx = null, M = null, F = null;
  function modal() {
    let m = document.getElementById("mDisp"); if (m) return m;
    m = document.createElement("div"); m.className = "modal"; m.id = "mDisp";
    m.innerHTML = `<div class="box" style="max-height:94vh;overflow:auto"><h2 style="margin:0 0 2px">Relatório de disparo de arma de fogo</h2>
      <p class="mut" style="margin:0 0 6px">Mesmo modelo da ficha em papel. Vai para a Supervisão, Coordenação, Diretoria e Comando.</p>
      <div id="dpForm"></div><p class="err" id="dpErr" style="color:#B42318;font-weight:700"></p>
      <div class="row"><button class="sec" id="dpVer">Ver a ficha</button><button class="ok" id="dpGo">Enviar relatório</button></div>
      <div class="row" style="margin-top:6px"><button class="sec" id="dpX">Fechar</button></div></div>`;
    document.body.appendChild(m);
    let v = document.createElement("div"); v.className = "modal"; v.id = "mDispVer"; v.style.zIndex = "9990";
    v.innerHTML = `<div class="box" style="max-width:860px;max-height:94vh;overflow:auto"><img id="dpImg" alt="Relatório de disparo" style="width:100%;background:#fff;border:1px solid #888">
      <div class="row" style="margin-top:8px"><button class="sec" id="dpPdf">Baixar / compartilhar PDF</button><button class="sec" id="dpVerX">Fechar</button></div></div>`;
    document.body.appendChild(v);
    document.getElementById("dpX").onclick = () => m.classList.remove("on");
    document.getElementById("dpVerX").onclick = () => v.classList.remove("on");
    document.getElementById("dpVer").onclick = async () => { if (!F) return; const d = F.coletar(); VER = d; document.getElementById("dpImg").src = await png(d, 110); v.classList.add("on"); };
    document.getElementById("dpPdf").onclick = async () => { if (!VER) return; try { await compartilhar(VER); } catch (e) { if (e && e.name !== "AbortError") ctx.toast("Não foi possível gerar o PDF: " + (e.message || e)); } };
    document.getElementById("dpGo").onclick = enviar;
    return m;
  }
  let VER = null;
  function abrir(o) {
    ctx = o; const m = modal(); document.getElementById("dpErr").textContent = "";
    let g = {}; try { g = JSON.parse(localStorage.getItem(LS) || "{}"); } catch (_) { }
    const ag = new Date(), U = o.U, caut = [];
    for (const c of Object.values(o.ARMC || {})) if (c && c.status === "aberta") for (const a of c.armas || []) if (DE_CAUT[a.tipo]) caut.push({ cautelaId: c.id, id: a.id, tipo: a.tipo, numero: a.numero, vtr: c.vtr || "" });
    const d0 = { data: hojeISO(), hora: String(ag.getHours()).padStart(2, "0") + ":" + String(ag.getMinutes()).padStart(2, "0"), gmNome: U.nome || "", matricula: U.matricula || "", ...g };
    F = formulario(document.getElementById("dpForm"), d0, caut);
    if (o.lastFix && o.ruaBairro) { F.msgLocal("Buscando o endereço pelo GPS…"); o.ruaBairro(+o.lastFix[0].toFixed(6), +o.lastFix[1].toFixed(6)).then(r => { if (!F) return; if (r && (r.rua || r.bairro)) { F.local([r.rua, r.bairro].filter(Boolean).join(", ")); F.msgLocal("Endereço sugerido pelo GPS. Confira."); } else F.msgLocal("Não foi possível buscar o endereço. Digite o local."); }).catch(() => F && F.msgLocal("")); }
    m.classList.add("on");
  }
  function formulario(el, d, caut) {
    const e = esc, rad = (n, L, v) => `<span class="dpsn">${L.map(([k, r]) => `<label><input type="radio" name="${n}" value="${k}"${v === k ? " checked" : ""}> ${r}</label>`).join("")}</span>`;
    el.innerHTML = `<style>.dpf label{display:block;margin:8px 0 2px;font-size:13px}.dpf .g2{display:grid;grid-template-columns:1fr 1fr;gap:8px}.dpf .g3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px}.dpf .dpsn{display:flex;gap:14px;flex-wrap:wrap}.dpf .dpsn label{display:flex;gap:6px;align-items:center;margin:4px 0;font-size:15px}.dpf .dpsn input{width:auto;min-height:0;height:auto}.dpf h3{margin:14px 0 2px;font-size:15px}.dpf .mut{font-size:12.5px}.dpf .chip{display:block;width:100%;text-align:left;margin:4px 0}</style>
    <div class="dpf">
    <label for="dpLocal">Local</label><input id="dpLocal" value="${e(d.local)}" placeholder="Rua, número e bairro"><p class="mut" id="dpLocMsg" style="margin:2px 0 0"></p>
    <div class="g2"><div><label for="dpData">Data</label><input id="dpData" type="date" value="${e(d.data)}"></div><div><label for="dpHora">Horário</label><input id="dpHora" type="time" value="${e(d.hora)}"></div></div>
    <h3>Guarda municipal</h3>
    <label for="dpNome">Nome</label><input id="dpNome" value="${e(d.gmNome)}">
    <div class="g2"><div><label for="dpMat">Matrícula</label><input id="dpMat" value="${e(d.matricula)}"></div><div><label>Classe</label>${rad("dpCl", [["3", "3ª"], ["2", "2ª"], ["1", "1ª"]], d.classe)}</div></div>
    <div class="g2"><div><label for="dpRg">RG</label><input id="dpRg" value="${e(d.rg)}"></div><div><label for="dpOrg">Órgão expedidor</label><input id="dpOrg" value="${e(d.org)}" placeholder="SSP/SC"></div></div>
    <label for="dpCpf">CPF</label><input id="dpCpf" inputmode="numeric" value="${e(d.cpf)}">
    <div class="g2"><div><label for="dpPorte">Porte nº</label><input id="dpPorte" value="${e(d.porte)}"></div><div><label for="dpVal">Validade do porte</label><input id="dpVal" type="date" value="${e(d.validade)}"></div></div>
    <p class="mut" style="margin:4px 0 0">Classe, RG, CPF e porte ficam guardados só neste celular, para a próxima vez.</p>
    <h3>Arma de fogo</h3>
    ${caut.length ? `<p class="mut" style="margin:2px 0">Arma cautelada no seu nome (toque para usar; o uso vai para a Supervisão conferir na descautela):</p>${caut.map((a, i) => `<button type="button" class="sec chip" data-dpc="${i}">${e(a.tipo)} nº <b>${e(a.numero)}</b></button>`).join("")}<p class="mut" id="dpCautMsg" style="margin:2px 0 0"></p>` : ""}
    <label>Tipo</label>${rad("dpArma", ARMAS, d.arma)}
    <div class="g2"><div><label for="dpSerie">Nº de série</label><input id="dpSerie" value="${e(d.serie)}"></div><div><label for="dpReg">Nº do registro</label><input id="dpReg" value="${e(d.registro)}"></div></div>
    <div class="g3"><div><label for="dpCar">Carregadores retirados</label><input id="dpCar" inputmode="numeric" value="${e(d.carregadores)}"></div><div><label for="dpMun">Munições retiradas</label><input id="dpMun" inputmode="numeric" value="${e(d.municoes)}"></div><div><label for="dpDisp">Disparos realizados</label><input id="dpDisp" inputmode="numeric" value="${e(d.disparos)}"></div></div>
    <label>Houve recuperação das cápsulas?</label>${rad("dpCap", [["sim", "Sim"], ["nao", "Não"]], d.capsulas)}
    <div class="g2"><div><label for="dpFab">Fabricante (munição)</label><input id="dpFab" value="${e(d.fabricante)}"></div><div><label for="dpTipo">Tipo (munição)</label><input id="dpTipo" value="${e(d.tipoMun)}"></div></div>
    <label>Possui lote?</label>${rad("dpLote", [["nao", "Não"], ["sim", "Sim"]], d.lote)}<input id="dpLoteQ" value="${e(d.loteQual)}" placeholder="Qual lote" style="margin-top:4px">
    <h3>Vítima</h3>
    <div class="g2"><div><label for="dpVit">Nº de vítima(s) alvejada(s)</label><input id="dpVit" inputmode="numeric" value="${e(d.vitimas)}"></div><div></div></div>
    <label for="dpDados">Dados da(s) vítima(s)</label><textarea id="dpDados" rows="3" placeholder="Nome, documento, ou &quot;não qualificado&quot;">${e(d.dadosVitima)}</textarea>
    <div class="g2"><div><label>Local foi periciado?</label>${rad("dpPer", [["nao", "Não"], ["sim", "Sim"]], d.pericia)}</div><div><label>Órgão</label>${rad("dpOrgao", [["pc", "Polícia Civil"], ["igp", "IGP"]], d.orgao)}</div></div>
    <label for="dpApoio">Apoio à(s) vítima(s) prestado por</label><textarea id="dpApoio" rows="2">${e(d.apoio)}</textarea>
    <div class="g2"><div><label>Equipe de saúde</label>${rad("dpS1", [["bombeiro", "Bombeiro"], ["samu", "SAMU"]], (d.saude1 || {}).tipo)}<input id="dpS1v" placeholder="Nº da VTR" value="${e((d.saude1 || {}).vtr)}"></div>
    <div><label>Outra equipe de saúde</label>${rad("dpS2", [["bombeiro", "Bombeiro"], ["samu", "SAMU"]], (d.saude2 || {}).tipo)}<input id="dpS2v" placeholder="Nº da VTR" value="${e((d.saude2 || {}).vtr)}"></div></div>
    <h3>Onde a vítima foi atingida</h3><p class="mut" style="margin:0 0 6px">Toque no desenho (costas ou frente) para marcar um X. Toque de novo no X para tirar.</p><div id="dpCorpo"></div>
    <label for="dpObs">Observações</label><textarea id="dpObs" rows="3" placeholder="Ex.: vide relatório de ocorrência nº …">${e(d.obs)}</textarea>
    <label>Assinatura (com o dedo)</label><canvas id="dpAss" width="600" height="120" style="width:100%;max-width:420px;height:84px;background:#fff;border:1px solid #999;border-radius:6px;touch-action:none;display:block"></canvas>
    <button type="button" id="dpAssL" class="sec" style="margin-top:4px">Limpar assinatura</button>
    </div>`;
    const $ = id => el.querySelector("#" + id), radio = n => (el.querySelector(`input[name=${n}]:checked`) || {}).value || "";
    const marcas = (d.marcas || []).slice(); marcador($("dpCorpo"), marcas);
    const ass = assinatura($("dpAss")); $("dpAssL").onclick = () => ass.limpar();
    let sel = null;
    el.querySelectorAll("[data-dpc]").forEach(b => b.onclick = () => { const a = caut[+b.dataset.dpc]; sel = a; el.querySelectorAll("[data-dpc]").forEach(x => x.classList.toggle("pri", x === b));
      const r = el.querySelector(`input[name=dpArma][value=${DE_CAUT[a.tipo]}]`); if (r) r.checked = true; $("dpSerie").value = a.numero || ""; $("dpCautMsg").textContent = "Vai registrar o uso desta arma na sua cautela."; });
    const num = id => $(id).value.replace(/\D/g, "");
    return {
      local(v) { if (v && !$("dpLocal").value) $("dpLocal").value = v; }, msgLocal(t) { $("dpLocMsg").textContent = t || ""; },
      cautela() { return sel && sel.numero === $("dpSerie").value.trim() ? sel : null; },
      coletar() {
        return { local: $("dpLocal").value.trim(), data: $("dpData").value, hora: $("dpHora").value, gmNome: $("dpNome").value.trim(), matricula: $("dpMat").value.trim(), classe: radio("dpCl"),
          rg: $("dpRg").value.trim(), org: $("dpOrg").value.trim().toUpperCase(), cpf: $("dpCpf").value.trim(), porte: $("dpPorte").value.trim(), validade: $("dpVal").value,
          arma: radio("dpArma"), serie: $("dpSerie").value.trim().toUpperCase(), registro: $("dpReg").value.trim(), carregadores: num("dpCar"), municoes: num("dpMun"), disparos: num("dpDisp"),
          capsulas: radio("dpCap"), fabricante: $("dpFab").value.trim(), tipoMun: $("dpTipo").value.trim().toUpperCase(), lote: radio("dpLote"), loteQual: $("dpLoteQ").value.trim(),
          vitimas: num("dpVit"), dadosVitima: $("dpDados").value.trim(), pericia: radio("dpPer"), orgao: radio("dpOrgao"), apoio: $("dpApoio").value.trim(),
          saude1: { tipo: radio("dpS1"), vtr: $("dpS1v").value.trim() }, saude2: { tipo: radio("dpS2"), vtr: $("dpS2v").value.trim() },
          marcas: marcas.slice(), obs: $("dpObs").value.trim(), assinatura: ass.dado() };
      }
    };
  }
  function erro(d) {
    if (!d.local) return "Informe o local."; if (!d.data || !d.hora) return "Informe a data e o horário."; if (!d.gmNome) return "Informe o nome do guarda.";
    if (!d.arma) return "Marque o tipo de arma."; if (!d.disparos || +d.disparos < 1) return "Informe o número de disparos realizados.";
    if (!d.capsulas) return "Informe se houve recuperação das cápsulas."; if (d.vitimas === "") return "Informe o número de vítimas alvejadas (0 se nenhuma).";
    if (+d.vitimas > 0 && !d.marcas.length && !confirm("Nenhuma marcação no desenho do corpo. Enviar assim mesmo?")) return "Marque no desenho onde a vítima foi atingida.";
    return "";
  }
  async function enviar() {
    if (!F || !ctx) return; const d = F.coletar(), er = erro(d), msg = document.getElementById("dpErr"); if (er) { msg.textContent = er; return; }
    try { localStorage.setItem(LS, JSON.stringify({ classe: d.classe, rg: d.rg, org: d.org, cpf: d.cpf, porte: d.porte, validade: d.validade })); } catch (_) { }
    const b = document.getElementById("dpGo"); b.disabled = true; msg.textContent = "Enviando…";
    const { db, U, S } = ctx, uid = (window.firebase && firebase.auth().currentUser || {}).uid || U.uid, ref = db.collection("disparos").doc(), t = Date.now(), c = F.cautela();
    const doc = { ...d, uid, nome: U.nome || "", nomeGuerra: ctx.nomeGuerra || "", turnoId: (S && !S.fim && S.turnoId) || null, vtr: (S && !S.fim && String(S.viatura || "")) || "", lat: ctx.lastFix ? +ctx.lastFix[0].toFixed(6) : null, lon: ctx.lastFix ? +ctx.lastFix[1].toFixed(6) : null,
      cautelaId: c ? c.cautelaId : null, armaId: c ? c.id : null, status: "novo", t, em: firebase.firestore.FieldValue.serverTimestamp() };
    try {
      const bt = db.batch(); bt.set(ref, doc);
      if (c && ctx.armLog) { const obs = `Relatório de disparo: ${d.disparos} disparo(s) em ${d.local}` + (+d.vitimas ? `, ${d.vitimas} vítima(s)` : ""), lg = ctx.armLog(bt, "uso", { cautelaId: c.cautelaId, gm: ctx.nomeGuerra || "", vtr: c.vtr, armas: [{ id: c.id, tipo: c.tipo, numero: c.numero }], obs });
        bt.set(db.collection("armUsos").doc(), { cautelaId: c.cautelaId, armaId: c.id, tipo: c.tipo, numero: c.numero, vtr: c.vtr, t, uid, nome: ctx.nomeGuerra || "", obs, disparoId: ref.id, _log: lg });
        try { const k = "gmi_auso_" + c.cautelaId, L = JSON.parse(localStorage.getItem(k) || "[]"); if (!L.includes(c.id)) L.push(c.id); localStorage.setItem(k, JSON.stringify(L)); } catch (_) { } }
      const p = bt.commit(); let ok = false; p.then(() => { ok = true; }).catch(e => ctx.toast("O relatório de disparo não foi enviado: " + (e.code || e.message)));
      await Promise.race([p, new Promise(r => setTimeout(r, 5000))]);
      VER = { ...d, registradoEm: t }; document.getElementById("mDisp").classList.remove("on"); F = null;
      ctx.toast(ok ? "Relatório de disparo enviado à Supervisão." : "Sem internet: o relatório sai sozinho quando o sinal voltar.");
      if (ctx.confirmar) setTimeout(() => ctx.confirmar("Quer baixar ou compartilhar o PDF do relatório agora?", () => compartilhar(VER).catch(() => { })), 400);
    } catch (e) { msg.textContent = "Erro: " + (e.code || e.message); } finally { b.disabled = false; }
  }

  /* ---------- Central: Reserva de armamento › Disparos ---------- */
  let cdb = null, CME = null, LST = [], sub = null, aoNovos = null;
  const quando = x => x.t ? new Date(x.t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
  const armaNome = k => (ARMAS.find(a => a[0] === k) || [, k || "-"])[1];
  function central(el, o) {
    cdb = o.db; CME = o.ME; aoNovos = o.aoNovos || null; if (!el || sub) return;
    el.innerHTML = `<p class="mut" style="margin-top:4px">Relatórios de disparo de arma de fogo enviados pelo aplicativo (mesmo modelo da ficha em papel). Confira, baixe o PDF ou imprima e marque como conferido. Ninguém apaga.</p>
      <div class="acts"><select id="dpF" style="width:auto"><option value="">Todos</option><option value="novo">Só os não conferidos</option></select><input id="dpB" placeholder="GM, local ou nº de série" style="width:220px"></div><div id="dpL"></div>`;
    el.querySelector("#dpF").onchange = lista; el.querySelector("#dpB").oninput = lista;
    el.querySelector("#dpL").onclick = async e => { const b = e.target.closest("[data-dpv],[data-dpp],[data-dpi],[data-dpk]"); if (!b) return; const x = LST.find(y => y.id === (b.dataset.dpv || b.dataset.dpp || b.dataset.dpi || b.dataset.dpk)); if (!x) return;
      const d = { ...x, registradoEm: x.t };
      if (b.dataset.dpv) { modal(); VER = d; document.getElementById("dpImg").src = await png(d, 110); document.getElementById("mDispVer").classList.add("on"); }
      else if (b.dataset.dpp) { try { await baixarPDF(d); } catch (er) { alert("Não foi possível gerar o PDF: " + (er.message || er)); } }
      else if (b.dataset.dpi) { if (!(await imprimir(d))) alert("Libere as janelas (pop-up) para imprimir."); }
      else if (b.dataset.dpk) { const obs = prompt("Conferido. Observação da Supervisão (opcional):", ""); if (obs == null) return;
        try { await cdb.collection("disparos").doc(x.id).update({ status: "conferido", conferidoPor: CME.nome || "", conferidoUid: (window.firebase && firebase.auth().currentUser || {}).uid || CME.uid || "", conferidoEm: Date.now(), obsSup: obs.trim().slice(0, 600) }); } catch (er) { alert("Erro: " + (er.code || er.message)); } } };
    sub = cdb.collection("disparos").orderBy("t", "desc").limit(300).onSnapshot(q => { LST = q.docs.map(d => ({ id: d.id, ...d.data() })); lista(); if (aoNovos) aoNovos(LST.filter(x => x.status === "novo").length); }, e => { el.querySelector("#dpL").innerHTML = `<p class="err">Não foi possível carregar: ${esc(e.code || e.message)}</p>`; });
    function lista() {
      const f = el.querySelector("#dpF").value, q = el.querySelector("#dpB").value.trim().toLowerCase();
      const L = LST.filter(x => (!f || x.status === f) && (!q || [x.gmNome, x.nomeGuerra, x.local, x.serie, x.vtr].join(" ").toLowerCase().includes(q)));
      el.querySelector("#dpL").innerHTML = L.length ? `<table><thead><tr><th>Data</th><th>GM</th><th>Local</th><th>Arma</th><th>Disparos</th><th>Vítimas</th><th>Situação</th><th></th></tr></thead><tbody>${L.map(x => `<tr${x.status === "novo" ? ' style="background:#fff7e0"' : ""}>
        <td>${esc(dataBR(x.data))} ${esc(x.hora || "")}</td><td>${esc(x.nomeGuerra || x.gmNome || "")}${x.vtr ? `<div class="mut">VTR ${esc(x.vtr)}</div>` : ""}</td><td>${esc(x.local || "")}</td><td>${esc(armaNome(x.arma))}${x.serie ? `<div class="mut">nº ${esc(x.serie)}</div>` : ""}</td>
        <td>${esc(x.disparos || "")}</td><td>${esc(x.vitimas || "0")}</td><td>${x.status === "conferido" ? `Conferido${x.conferidoPor ? " por " + esc(x.conferidoPor) : ""}${x.obsSup ? `<div class="mut">${esc(x.obsSup)}</div>` : ""}` : "<b>Não conferido</b>"}</td>
        <td style="white-space:nowrap"><button class="sm" data-dpv="${x.id}">Ver ficha</button> <button class="sm" data-dpp="${x.id}">PDF</button> <button class="sm" data-dpi="${x.id}">Imprimir</button>${x.status === "novo" ? ` <button class="sm pri" data-dpk="${x.id}">Conferido</button>` : ""}</td></tr>`).join("")}</tbody></table>` : `<p class="mut">Nenhum relatório de disparo${f || q ? " com esse filtro" : ""}.</p>`;
    }
  }

  window.GMI_DISPARO = { abrir, central, desenha, canvasFicha, png, baixarPDF, imprimir, compartilhar, ARMAS };
})();
