/* GMI – ROMU › Reconhecimento facial (ver RECONHECIMENTO.md). O Adm que é Diretor Operacional e os integrantes da ROMU que ele
   autorizar em Cadastros (GMI.pode(u, "reconhecimento"); autorizar: GMI.pode(u, "reconhecimentoAutorizar")).
   Tudo roda no próprio aparelho, com o face-api (@vladmandic/face-api 1.7.14, MIT; modelos SSD MobileNet v1 + 68 pontos + rede de
   reconhecimento de 128 números). As fotos não vão para nenhum serviço de fora.
   - Índice: para cada foto de rosto dos Abordados (frente, perfil e as fotos anteriores) o aparelho calcula a "assinatura" do rosto
     e guarda em biometria/{abordadoId} (só quem usa o reconhecimento lê e grava; as regras exigem).
   - Busca: 1 a 3 fotos do rosto da pessoa; cada foto passa por controle de qualidade (rosto grande, nítido, de frente, um rosto só);
     as assinaturas boas viram uma média e são comparadas com todas as referências. Mostra até 3 candidatos com o grau de semelhança.
   - O resultado é um indicativo: a identidade se confirma pelo documento. Cada busca fica registrada em reconhecimentoLog
     (só o Diretor Operacional lê). */
(function () {
  "use strict";
  const VER = "1.7.14", CDN = `https://cdn.jsdelivr.net/npm/@vladmandic/face-api@${VER}`;
  const MODELO = "faceapi-" + VER + "-ssd-r128-recorte-espelho-q";   // mudou o cálculo: o índice é refeito sozinho
  /* assinaturas do cálculo anterior ("-espelho") são as mesmas: só não têm a nota do rosto. Aceita sem refazer o índice */
  const COMPAT = new Set([MODELO, "faceapi-" + VER + "-ssd-r128-recorte-espelho"]);
  /* distância euclidiana entre assinaturas (quanto menor, mais parecido). Referência do face-api: abaixo de 0,6 = mesma pessoa.
     Calibrado com casos reais (26/12/2026): pessoas DIFERENTES chegaram a 0,45 e a MESMA pessoa ficou em 0,46 – nesse trecho o modelo
     não separa. Por isso: "alta" só até 0,38 (e bem à frente do 2º, e confirmada pela 2ª foto de referência); até 0,48 "parecido – confira";
     acima não aparece. A porcentagem é só para leitura e acompanha esse corte. */
  const FORTE = 0.38, POSSIVEL = 0.48, MARGEM = 0.06;
  const MIN_LADO = 110, MIN_SCORE = 0.85;        // controle de qualidade: rosto com pelo menos 110 px e detecção confiável
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const FV = () => firebase.firestore.FieldValue;
  let carregando = null, IDX = null;

  /* ---------------- biblioteca e modelos (carregados só quando o Diretor abre a tela) ---------------- */
  function script(src) { return new Promise((ok, erro) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => erro(new Error("não carregou " + src)); document.head.appendChild(s); }); }
  function carregar(msg) {
    if (carregando) return carregando;
    carregando = (async () => {
      if (!window.faceapi) { msg("Baixando o reconhecimento (só na primeira vez, cerca de 12 MB)…"); await script(CDN + "/dist/face-api.js"); }
      const f = window.faceapi; try { await f.tf.setBackend("webgl"); } catch (e) { } await f.tf.ready();
      msg("Carregando os modelos…");
      await Promise.all([f.nets.ssdMobilenetv1.loadFromUri(CDN + "/model"), f.nets.faceLandmark68Net.loadFromUri(CDN + "/model"), f.nets.faceRecognitionNet.loadFromUri(CDN + "/model")]);
      return f;
    })().catch(e => { carregando = null; throw e; });
    return carregando;
  }
  const img = src => new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error("imagem")); i.src = src; });

  /* ---------------- qualidade de um rosto ---------------- */
  function qualidade(f, d, w, h, minLado) {
    const b = d.detection.box, lm = d.landmarks, P = lm.positions;
    if (d.detection.score < MIN_SCORE) return "detecção fraca (rosto pouco visível)";
    if (Math.min(b.width, b.height) < (minLado || MIN_LADO)) return "rosto pequeno na foto (chegue mais perto)";
    if (b.x < 2 || b.y < 2 || b.x + b.width > w - 2 || b.y + b.height > h - 2) return "rosto cortado na borda da foto";
    // de frente: nariz no meio entre os olhos (perfil e rosto virado falham aqui)
    const oe = lm.getLeftEye(), od = lm.getRightEye(), nz = lm.getNose();
    const cx = a => a.reduce((s, p) => s + p.x, 0) / a.length, xe = cx(oe), xd = cx(od), xn = nz[3].x;
    const r = (xn - xe) / Math.max(1, xd - xe); if (r < 0.3 || r > 0.7) return "rosto virado (precisa estar de frente)";
    // inclinação da cabeça
    const ye = oe.reduce((s, p) => s + p.y, 0) / oe.length, yd = od.reduce((s, p) => s + p.y, 0) / od.length;
    if (Math.abs(Math.atan2(yd - ye, xd - xe)) > 0.35) return "cabeça muito inclinada";
    return "";
  }
  /* nitidez: variação do laplaciano numa versão pequena do rosto (foto tremida dá número baixo) */
  function nitidez(el, b) {
    const c = document.createElement("canvas"), k = 96; c.width = k; c.height = k; const x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(el, b.x, b.y, b.width, b.height, 0, 0, k, k); const D = x.getImageData(0, 0, k, k).data, g = new Float32Array(k * k);
    for (let i = 0; i < k * k; i++) g[i] = D[i * 4] * .299 + D[i * 4 + 1] * .587 + D[i * 4 + 2] * .114;
    let s = 0, s2 = 0, n = 0; for (let y = 1; y < k - 1; y++) for (let xx = 1; xx < k - 1; xx++) { const i = y * k + xx, l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - k] - g[i + k]; s += l; s2 += l * l; n++; }
    return s2 / n - (s / n) ** 2;
  }
  /* recorte do rosto (com margem) ampliado para ~320 px, normal e espelhado: o rosto pequeno numa foto de corpo inteiro
     passa a ser analisado no mesmo tamanho do rosto de perto, e a média das duas versões deixa a assinatura mais estável */
  function recorte(el, b, espelho) {
    const mg = 0.45, x0 = Math.max(0, b.x - b.width * mg), y0 = Math.max(0, b.y - b.height * mg);
    const w = el.naturalWidth || el.width, h = el.naturalHeight || el.height, cw = Math.min(w - x0, b.width * (1 + 2 * mg)), ch = Math.min(h - y0, b.height * (1 + 2 * mg));
    const k = Math.min(4, 320 / Math.max(1, b.height)), c = document.createElement("canvas"); c.width = Math.round(cw * Math.max(1, k)); c.height = Math.round(ch * Math.max(1, k));
    const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; if (espelho) { x.translate(c.width, 0); x.scale(-1, 1); }
    x.drawImage(el, x0, y0, cw, ch, 0, 0, c.width, c.height); return c;
  }
  const unit = v => { const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1; return v.map(x => x / n); };
  async function assinatura(f, el, rigor) {
    const w = el.naturalWidth || el.width, h = el.naturalHeight || el.height;
    const ds = await f.detectAllFaces(el, new f.SsdMobilenetv1Options({ minConfidence: 0.5 })).withFaceLandmarks();
    if (!ds.length) return { erro: "nenhum rosto encontrado" };
    if (rigor && ds.filter(d => d.detection.score > 0.7).length > 1) return { erro: "mais de um rosto na foto" };
    const d = ds.sort((a, b) => b.detection.box.area - a.detection.box.area)[0];
    const q = qualidade(f, d, w, h, rigor ? MIN_LADO : 50);
    if (rigor) { if (q) return { erro: q }; if (nitidez(el, d.detection.box) < 25) return { erro: "foto tremida ou desfocada" }; }
    else if (q) return { erro: q, score: d.detection.score };
    const vs = [];
    for (const esp of [false, true]) { const r = await f.detectSingleFace(recorte(el, d.detection.box, esp), new f.SsdMobilenetv1Options({ minConfidence: 0.4 })).withFaceLandmarks().withFaceDescriptor(); if (r) vs.push(Array.from(r.descriptor)); }
    if (!vs.length) vs.push(Array.from((await f.computeFaceDescriptor(recorte(el, d.detection.box, false)))));
    const m = new Array(128).fill(0); vs.forEach(v => v.forEach((x, i) => m[i] += x / vs.length));
    // a rede do face-api devolve vetores de norma ~1; a média é renormalizada para manter a escala das distâncias
    const n0 = Math.sqrt(vs[0].reduce((s, x) => s + x * x, 0));
    /* nota do rosto (0 a 100): confiança, tamanho, de frente, cabeça reta e nitidez */
    let qR = 0; try { const oe = d.landmarks.getLeftEye(), od = d.landmarks.getRightEye(), nz = d.landmarks.getNose(), cx = a => a.reduce((s, p) => s + p.x, 0) / a.length, xe = cx(oe), xd = cx(od), r = (nz[3].x - xe) / Math.max(1, xd - xe);
      const ye = oe.reduce((s, p) => s + p.y, 0) / oe.length, yd = od.reduce((s, p) => s + p.y, 0) / od.length, inc = Math.abs(Math.atan2(yd - ye, xd - xe));
      qR = 100 * d.detection.score * Math.min(1, d.detection.box.height / 220) * Math.max(0, 1 - Math.abs(r - 0.5) * 2.2) * Math.max(0, 1 - inc / 0.5) * Math.min(1, nitidez(el, d.detection.box) / 120); } catch (e) { }
    return { v: unit(m).map(x => x * n0), score: d.detection.score, box: d.detection.box, q: Math.round(qR) };
  }
  const dist = (a, b) => { let s = 0; for (let i = 0; i < 128; i++) { const t = a[i] - b[i]; s += t * t; } return Math.sqrt(s); };
  const media = L => { const m = new Array(128).fill(0); L.forEach(v => v.forEach((x, i) => m[i] += x / L.length)); return m; };
  /* índice de semelhança só para leitura (a decisão usa a distância): 0,35 → 98%, 0,45 → 88%, 0,55 → 50% (limite do "possível") */
  const pct = d => Math.max(1, Math.min(99, Math.round(100 / (1 + Math.exp((d - 0.43) / 0.025)))));   // 0,35 → 96%; 0,38 → 88%; 0,43 → 50%; 0,48 → 12%

  /* ---------------- índice: assinaturas das fotos dos Abordados ---------------- */
  /* 1º: monta o índice com as assinaturas já guardadas (rápido) e avisa por "base" – a busca já pode ser feita;
     2º: prepara só as fotos novas, em segundo plano, e vai acrescentando ao índice */
  async function indexar(db, f, msg, base) {
    const [as, bs] = await Promise.all([db.collection("abordados").get(), db.collection("biometria").get()]);
    const B = {}; bs.docs.forEach(d => B[d.id] = d.data());
    IDX = []; let novos = 0, falhas = 0, i = 0, trocas = 0; const W = [];
    const poe = (a, x, z) => IDX.push({ id: a.id, nome: x.nome, alcunha: x.alcunha || "", frente: (x.fotos || {}).frente || "", fid: z.fid, tipo: z.tipo, v: z.v });
    for (const a of as.docs) {
      const x = a.data(), fotos = [...new Set([(x.fotos || {}).frente, (x.fotos || {}).perfil, ...(x.fotosAnteriores || [])].filter(Boolean))];
      const b = B[a.id] && COMPAT.has(B[a.id].modelo) ? B[a.id] : { descs: [], sem: [] }, feitos = new Set([...(b.descs || []).map(z => z.fid), ...(b.sem || [])]);
      (b.descs || []).forEach(z => poe(a, x, z));
      const falta = fotos.filter(fid => !feitos.has(fid)); if (falta.length) W.push({ a, x, b, falta });
    }
    if (base) base(W.length);
    for (const { a, x, b, falta } of W) {
      i++; msg(`Preparando fotos novas… ${i}/${W.length}`);
      for (const fid of falta) {
        try { const fd = (await a.ref.collection("fotos").doc(fid).get()).data(); if (!fd || !fd.img) continue;
          const r = await assinatura(f, await img(fd.img), false);   // só rosto de frente, com pelo menos 50 px (perfil fica de fora)
          if (r.v && r.score >= 0.75) { const z = { fid, tipo: fd.tipo, q: r.q || 0, v: r.v.map(n => Math.round(n * 1e5) / 1e5) }; (b.descs = b.descs || []).push(z); poe(a, x, z); novos++; } else { (b.sem = b.sem || []).push(fid); falhas++; }
        } catch (e) { falhas++; }
      }
      try { await db.collection("biometria").doc(a.id).set({ descs: b.descs || [], sem: b.sem || [], modelo: MODELO, em: Date.now() }); } catch (e) { }
      /* melhor foto do rosto vira a principal (se a principal não foi escolhida à mão) */
      try { const best = (b.descs || []).filter(z => z.tipo !== "perfil" && z.q != null).sort((p, q) => q.q - p.q)[0], atual = (b.descs || []).find(z => z.fid === (x.fotos || {}).frente);
        if (best && !x.fotosPrincipalManual && best.fid !== (x.fotos || {}).frente && (!atual || best.q > (atual.q || 0) + 8)) {
          await a.ref.update({ "fotos.frente": best.fid, ...((x.fotos || {}).frente ? { fotosAnteriores: firebase.firestore.FieldValue.arrayUnion(x.fotos.frente) } : {}), atualizadoPor: firebase.auth().currentUser.uid, atualizadoEm: firebase.firestore.FieldValue.serverTimestamp() });
          trocas++; x.fotos = { ...(x.fotos || {}), frente: best.fid }; } } catch (e) { }
    }
    const dup = await duplicados(db, novos > 0 ? null : 0);
    return { pessoas: new Set(IDX.map(z => z.id)).size, refs: IDX.length, novos, falhas, dup, trocas };
  }
  /* rosto igual em cadastros diferentes: compara as referências de fichas diferentes; semelhança alta (≤ FORTE) vira aviso em
     abordadosAlertas/{a_b} (só quem usa o reconhecimento vê). Não refaz aviso já resolvido. */
  async function duplicados(db, pular) {
    if (pular === 0 || !IDX || IDX.length < 2) return 0;
    const P = {};
    for (let i = 0; i < IDX.length; i++) for (let j = i + 1; j < IDX.length; j++) { const x = IDX[i], y = IDX[j]; if (x.id === y.id) continue;
      const d = dist(x.v, y.v); if (d > FORTE) continue; const [a, b] = x.id < y.id ? [x, y] : [y, x], k = a.id + "_" + b.id;
      if (!P[k] || d < P[k].d) P[k] = { a: a.id, b: b.id, nomeA: a.nome, nomeB: b.nome, d: Math.round(d * 1000) / 1000 }; }
    let n = 0;
    for (const [k, p] of Object.entries(P)) { try { const r = db.collection("abordadosAlertas").doc(k), s = await r.get(); if (s.exists) continue;
      await r.set({ ...p, status: "aberto", em: Date.now(), modelo: MODELO }); n++; } catch (e) { } }
    return n;
  }

  /* ---------------- tela ---------------- */
  function abrir(ctx) {
    const { db, ME } = ctx; if (!GMI.pode(ME, "reconhecimento")) return;
    const m = GMI_ABORD.modal("rfM"); const fotos = [];
    m.innerHTML = `<div class="bx"><div class="top"><h2>Reconhecimento facial</h2><button class="b" id="rfX">Fechar</button></div>
      <div class="priv">Uso restrito: Diretor Operacional e quem ele autorizar. Roda neste aparelho; as fotos não saem dele. O resultado é um <b>indicativo</b>: confirme a identidade pelo documento antes de qualquer providência. Cada busca fica registrada.</div>
      <div class="mut" id="rfSt">Preparando…</div>
      <div class="cd"><b>Fotos do rosto da pessoa</b> <span class="mut">(1 a 3, de frente, perto e com boa luz; mais fotos = mais precisão)</span>
        <div class="fts" id="rfFts" style="margin-top:8px"></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><label class="b">Tirar foto<input type="file" id="rfIn" accept="image/*" capture="environment" hidden></label>
        <label class="b">Anexar foto<input type="file" id="rfAnx" accept="image/*" multiple hidden></label></div>
        <button class="b pri" id="rfGo" style="margin-top:8px" disabled>Procurar nos Abordados</button></div>
      <div id="rfRes"></div>${GMI.pode(ME, "reconhecimentoAutorizar") ? '<button class="b" id="rfLog" style="margin-top:10px">Registro das buscas</button><div id="rfLogL"></div>' : ""}</div>`;
    const $ = s => m.querySelector(s), st = t => { $("#rfSt").innerHTML = t; };
    $("#rfX").onclick = () => { m.hidden = true; m.innerHTML = ""; };
    if ($("#rfLog")) $("#rfLog").onclick = async () => {
      const el = $("#rfLogL"); el.innerHTML = '<div class="mut">Carregando…</div>';
      try {
        const q = await db.collection("reconhecimentoLog").orderBy("em", "desc").limit(100).get(), us = {}, ab = {};
        const nomeU = async uid => { if (!(uid in us)) { try { const d = (await db.collection("users").doc(uid).get()).data() || {}; us[uid] = d.nomeGuerra || d.nome || uid; } catch (e) { us[uid] = uid; } } return us[uid]; };
        const nomeA = async id => { if (!(id in ab)) { try { ab[id] = ((await db.collection("abordados").doc(id).get()).data() || {}).nome || id; } catch (e) { ab[id] = id; } } return ab[id]; };
        const L = [];
        for (const d of q.docs) { const x = d.data(), r = [];
          for (const c of (x.resultado || [])) r.push(esc(await nomeA(c.id)) + " (" + c.d + ")");
          const t = x.em && x.em.toDate ? x.em.toDate() : null;
          L.push(`<div style="padding:6px 0;border-top:1px solid #dfe5f2;font-size:13.5px"><b>${t ? esc(t.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })) : ""}</b> · ${esc(await nomeU(x.uid))} · ${x.fotos || 0} foto(s)<br><span class="mut">${r.length ? r.join(" · ") : "nenhum candidato"}</span></div>`); }
        el.innerHTML = L.join("") || '<div class="mut">Nenhuma busca registrada.</div>';
      } catch (e) { el.innerHTML = '<div class="err">Sem acesso: ' + esc(e.code || e.message) + "</div>"; }
    };
    let F = null, pronto = false;   // a busca só libera com o índice completo (antes, buscava só nas fichas já preparadas)
    (async () => {
      try { F = await carregar(t => st(esc(t)));
        const r = await indexar(db, F, t => st(esc(t) + " A busca já funciona com as fichas prontas."), nf => {
          pronto = true; $("#rfGo").textContent = "Procurar nos Abordados"; $("#rfGo").disabled = !fotos.some(f => f.q && f.q.v);
          st(nf ? `Índice pronto (${IDX.length} foto(s) de referência). Preparando ${nf} ficha(s) com fotos novas…` : `Índice pronto (${IDX.length} foto(s) de referência).`); });
        st(`Pronto. ${r.pessoas} pessoa(s) com rosto no índice (${r.refs} foto(s) de referência).` + (r.falhas ? ` ${r.falhas} foto(s) sem rosto utilizável ficaram de fora.` : "") + (r.dup ? ` <b style="color:#b45309">⚠ ${r.dup} aviso(s) novo(s) de rosto igual em cadastros diferentes (veja em Abordados).</b>` : "") + (r.trocas ? ` ${r.trocas} ficha(s) com a foto principal trocada por uma melhor.` : ""));
        $("#rfGo").textContent = "Procurar nos Abordados"; $("#rfGo").disabled = !fotos.some(f => f.q && f.q.v);
      } catch (e) { st('<span style="color:#b91c1c">Não foi possível preparar o reconhecimento: ' + esc(e.message) + "</span>"); }
    })();
    function desenha() { $("#rfFts").innerHTML = fotos.map((f, i) => `<div class="ft"><div class="im"><img src="${f.src}" alt=""></div><div class="mut" style="font-size:12px;min-height:30px">${f.q ? (f.q.erro ? '<span style="color:#b91c1c">' + esc(f.q.erro) + "</span>" : '<span style="color:#15803d">boa</span>') : "conferindo…"}</div><button class="b" data-rx="${i}" style="min-height:30px;font-size:12px;width:100%">Remover</button></div>`).join(""); $("#rfGo").disabled = !pronto || !fotos.some(f => f.q && f.q.v); $("#rfGo").textContent = pronto ? "Procurar nos Abordados" : "Aguarde: preparando as fotos dos Abordados…"; }
    m.addEventListener("click", e => { const x = e.target.closest("[data-rx]"); if (x) { fotos.splice(+x.dataset.rx, 1); desenha(); } });
    async function adiciona(fl) {
      if (!fl || fotos.length >= 3) return;
      const src = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(fl); });
      const f = { src, q: null }; fotos.push(f); desenha();
      try { const F2 = F || await carregar(() => { }); f.q = await assinatura(F2, await img(src), true); } catch (x) { f.q = { erro: "não deu para analisar" }; }
      desenha();
    }
    const recebe = async e => { const L = Array.from(e.target.files || []); e.target.value = ""; if (fotos.length + L.length > 3) alert("No máximo 3 fotos por busca: só as primeiras entram."); for (const fl of L) await adiciona(fl); };
    $("#rfIn").onchange = recebe; $("#rfAnx").onchange = recebe;
    $("#rfGo").onclick = async () => {
      const boas = fotos.filter(f => f.q && f.q.v).map(f => f.q.v); if (!boas.length || !IDX) return;
      if (!pronto) { $("#rfRes").innerHTML = '<div class="cd">Carregando o índice… tente em instantes.</div>'; return; }
      // fotos da busca precisam concordar entre si (evita misturar pessoas ou foto ruim)
      for (let i = 0; i < boas.length; i++) for (let j = i + 1; j < boas.length; j++) if (dist(boas[i], boas[j]) > 0.5) { $("#rfRes").innerHTML = '<div class="cd" style="color:#b91c1c">As fotos não parecem da mesma pessoa. Tire as fotos de novo.</div>'; return; }
      const q = media(boas), P = {};
      for (const r of IDX) { const d = dist(q, r.v); if (!P[r.id] || d < P[r.id].d) P[r.id] = { ...r, d }; }
      // segunda checagem: média das 2 melhores referências da pessoa (quando houver), para não depender de uma foto só
      for (const id in P) { const ds = IDX.filter(r => r.id === id).map(r => dist(q, r.v)).sort((a, b) => a - b); P[id].d2 = ds.length > 1 ? (ds[0] + ds[1]) / 2 : ds[0]; P[id].n = ds.length; }
      const L = Object.values(P).sort((a, b) => a.d - b.d), top = L.filter(p => p.d <= POSSIVEL).slice(0, 3);
      const margem = L.length > 1 ? L[1].d - L[0].d : 1;
      let html = "";
      if (!top.length) html = `<div class="cd"><b>Nenhum cadastro com rosto parecido o suficiente.</b><div class="mut">Mais próximo ficou abaixo do corte de segurança. Isso não garante que a pessoa não esteja cadastrada: ela pode estar sem foto de frente boa.</div>${L.length ? `<div class="mut" style="margin-top:4px">Mais próximo: ${pct(L[0].d)}% (o corte é ${pct(POSSIVEL)}%). ${IDX.length} foto(s) de referência no índice.</div>` : ""}</div>`;
      else html = top.map((p, i) => { const forte = p.d <= FORTE && i === 0 && margem >= MARGEM && (p.n < 2 || p.d2 <= FORTE + 0.04); return `<div class="cd" style="display:flex;gap:10px;align-items:center;border:2px solid ${forte ? "#15803d" : "#d97706"}">
          <div class="ft" style="width:84px"><div class="im" style="width:84px;height:104px" data-rfav="${esc(p.id)}|${esc(p.frente || p.fid)}">…</div></div>
          <div style="flex:1"><b>${esc(p.nome)}</b>${p.alcunha ? ` <span class="mut">“${esc(p.alcunha)}”</span>` : ""}
          <div style="font-weight:700;color:${forte ? "#15803d" : "#b45309"}">${forte ? "Semelhança alta" : "Parecido – confira pelo documento"} · ${pct(p.d)}%</div>
          <div class="mut" style="font-size:12px">distância ${p.d.toFixed(3)}${p.n > 1 ? " · média das 2 melhores " + p.d2.toFixed(3) : ""} · ${p.n} foto(s) de referência${i === 0 && margem < MARGEM && L.length > 1 ? " · <b>muito perto do 2º: confira com cuidado</b>" : ""}</div>
          <button class="b" data-rff="${esc(p.id)}" style="margin-top:6px;min-height:34px">Abrir ficha</button> <button class="b ok" data-rfn="${esc(p.id)}" style="margin-top:6px;min-height:34px">+ Nova abordagem</button></div></div>`; }).join("");
      $("#rfRes").innerHTML = html;
      m.querySelectorAll("[data-rff]").forEach(b => b.onclick = () => GMI_ABORD.ficha(ctx, b.dataset.rff));
      m.querySelectorAll("[data-rfn]").forEach(b => b.onclick = () => { if (!confirm("Registrar nova abordagem nesta ficha? Confirme a identidade pelo documento.")) return; GMI_ABORD.novo(ctx, b.dataset.rfn); });
      m.querySelectorAll("[data-rfav]").forEach(async el => { const [id, fid] = el.dataset.rfav.split("|"); try { const d = (await db.collection("abordados").doc(id).collection("fotos").doc(fid).get()).data(); el.innerHTML = `<img src="${d.img}" alt="">`; } catch (e) { el.textContent = ""; } });
      try { db.collection("reconhecimentoLog").add({ uid: firebase.auth().currentUser.uid, em: FV().serverTimestamp(), fotos: boas.length, resultado: top.map(p => ({ id: p.id, d: Math.round(p.d * 1000) / 1000 })), modelo: MODELO }); } catch (e) { }
    };
  }
  /* verificação completa sob demanda (botão nos avisos) */
  async function verificarTodos(db, msg) { const F = await carregar(msg || (() => { })); await indexar(db, F, msg || (() => { })); return duplicados(db, null); }
  /* nota de uma foto para ser a principal: 0 sem rosto; senão a nota do rosto, pesando o tamanho do rosto na imagem
     (print de tela com a foto pequena num canto perde para a foto de verdade) */
  let FN = null;
  async function notaRosto(src) {
    try { FN = FN || await carregar(() => { }); const el = await img(src), w = el.naturalWidth || el.width, h = el.naturalHeight || el.height;
      const ds = await FN.detectAllFaces(el, new FN.SsdMobilenetv1Options({ minConfidence: 0.5 })).withFaceLandmarks(); if (!ds.length) return 0;
      const d = ds.sort((a, b) => b.detection.box.area - a.detection.box.area)[0], fr = d.detection.box.area / Math.max(1, w * h);
      let r = 0.5; try { const oe = d.landmarks.getLeftEye(), od = d.landmarks.getRightEye(), nz = d.landmarks.getNose(), cx = a => a.reduce((s, p) => s + p.x, 0) / a.length; r = (nz[3].x - cx(oe)) / Math.max(1, cx(od) - cx(oe)); } catch (e) { }
      return Math.round(100 * d.detection.score * Math.min(1, fr / 0.06) * Math.max(0.2, 1 - Math.abs(r - 0.5) * 2.2) * Math.min(1, nitidez(el, d.detection.box) / 120) * Math.min(1, d.detection.box.height / 120)) + 1;
    } catch (e) { return -1; }
  }
  window.GMI_RECON = { abrir, verificarTodos, notaRosto, _t: { dist, media, pct, FORTE, POSSIVEL, MODELO } };
})();
