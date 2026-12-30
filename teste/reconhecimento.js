/* GMI – ROMU › Reconhecimento facial (ver RECONHECIMENTO.md). O Adm que é Diretor Operacional e os integrantes da ROMU que ele
   autorizar em Cadastros (GMI.pode(u, "reconhecimento"); autorizar: GMI.pode(u, "reconhecimentoAutorizar")).
   Tudo roda no próprio aparelho, com o SFace (OpenCV Zoo, Apache 2.0) e o detector YuNet (MIT) pelo onnxruntime-web (sface.js).
   As fotos não vão para nenhum serviço de fora.
   - Índice: para cada foto de rosto dos Abordados (frente, perfil e as fotos anteriores) o aparelho calcula a "assinatura" do rosto
     e guarda em biometria/{abordadoId} (só quem usa o reconhecimento lê e grava; as regras exigem).
   - Busca: 1 a 3 fotos do rosto da pessoa; cada foto passa por controle de qualidade (rosto grande, nítido, de frente, um rosto só);
     as assinaturas boas viram uma média e são comparadas com todas as referências. Mostra até 3 candidatos com o grau de semelhança.
   - O resultado é um indicativo: a identidade se confirma pelo documento. Cada busca fica registrada em reconhecimentoLog
     (só o Diretor Operacional lê). */
(function () {
  "use strict";
  /* Modelos: YuNet (detector, MIT) + SFace (reconhecimento, Apache 2.0), do OpenCV Zoo, servidos pelo próprio site (pasta modelos/),
     rodando com onnxruntime-web. Conferido no banco público LFW (Actions do GMI-APP › "Teste dos modelos de reconhecimento facial"):
     o face-api antigo achava o rosto em 67% dos pares; o SFace em 100%, reconhecendo 97% da mesma pessoa sem confundir pessoas diferentes. */
  const ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/";
  const MOD = { yunet: "modelos/face_detection_yunet_2023mar.onnx", sface: "modelos/face_recognition_sface_2021dec.onnx" };
  const MODELO = "sface-2021dec-yunet-2023mar-espelho";   // mudou o modelo: o índice é refeito sozinho (as assinaturas antigas não servem)
  const COMPAT = new Set([MODELO]);
  /* "distância" = 1 − semelhança de cosseno (quanto menor, mais parecido). Cortes do teste no LFW (semelhança 0,363 = recomendação do
     OpenCV: 97% da mesma pessoa, nenhuma confusão): "alta" com semelhança ≥ 0,45 (distância ≤ 0,55), bem à frente do 2º e confirmada pela
     2ª foto; "parecido – confira" com semelhança ≥ 0,34 (distância ≤ 0,66); abaixo não aparece. */
  const FORTE = 0.55, POSSIVEL = 0.66, MARGEM = 0.06, MESMA_BUSCA = 0.75;
  const MIN_LADO = 60, MIN_SCORE = 0.75;        // controle de qualidade: rosto com pelo menos 60 px e detecção confiável
  /* rosto de lado (27/12/2026): "lado" = quanto o nariz sai do meio dos olhos (0 = de frente; 0,5 = nariz em cima de um olho).
     Teste no LFW (6000 pares): meio de lado (até 0,4) acerta como de frente; bem de lado (0,4 a 0,7) acerta 94% e confunde 1,4% no corte 0,34,
     0% no corte 0,45. Por isso, busca com rosto bem de lado só mostra "parecido" a partir de 0,40 e "alta" a partir de 0,55. Perfil total (> 0,7) não serve. */
  const DESTAQUE_MIN = 5, DESTAQUE_ALTA = 6;
  const LADO_MEIO = 0.4, LADO_MAX = 0.7, POSSIVEL_LADO = 0.60, FORTE_LADO = 0.45;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const FV = () => firebase.firestore.FieldValue;
  let carregando = null, IDX = null;

  /* ---------------- biblioteca e modelos (carregados só quando alguém abre a tela; ficam guardados no aparelho) ---------------- */
  function script(src) { return new Promise((ok, erro) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => erro(new Error("não carregou " + src)); document.head.appendChild(s); }); }
  async function bytes(url, msg, nome) {   // guarda o modelo no aparelho (Cache Storage): baixa uma vez só
    let c = null; try { c = await caches.open("gmi-modelos-v1"); const r = await c.match(url); if (r) return new Uint8Array(await r.arrayBuffer()); } catch (e) { c = null; }
    msg("Baixando " + nome + " (só na primeira vez)…"); const r = await fetch(url); if (!r.ok) throw new Error("não baixou " + nome);
    const b = await r.arrayBuffer(); try { if (c) await c.put(url, new Response(b.slice(0))); } catch (e) { } return new Uint8Array(b);
  }
  function carregar(msg) {
    if (carregando) return carregando;
    carregando = (async () => {
      if (!window.ort) { msg("Baixando o reconhecimento…"); await script(ORT + "ort.wasm.min.js"); }
      ort.env.wasm.wasmPaths = ORT; ort.env.wasm.numThreads = 1; try { ort.env.logLevel = "error"; } catch (e) { }
      if (!window.GMI_SFACE) await script("sface.js?v=20261227b");
      const [y, sf] = [await bytes(MOD.yunet, msg, "o detector de rosto"), await bytes(MOD.sface, msg, "o modelo de reconhecimento (cerca de 38 MB)")];
      msg("Carregando os modelos…");
      return await GMI_SFACE.carregar(ort, { yunet: y, sface: sf });
    })().catch(e => { carregando = null; throw e; });
    return carregando;
  }
  const img = src => new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error("imagem")); i.src = src; });
  const tela = el => { const w = el.naturalWidth || el.width, h = el.naturalHeight || el.height, c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(el, 0, 0); return c; };

  /* ---------------- qualidade de um rosto ---------------- */
  function qualidade(d, w, h, minLado) {
    const [x, y, bw, bh] = d.box;
    if (d.score < MIN_SCORE) return "detecção fraca (rosto pouco visível)";
    if (Math.min(bw, bh) < (minLado || MIN_LADO)) return "rosto pequeno na foto (chegue mais perto)";
    if (x < 2 || y < 2 || x + bw > w - 2 || y + bh > h - 2) return "rosto cortado na borda da foto";
    const [oe, od, nz] = d.kps, r = (nz[0] - oe[0]) / Math.max(1, Math.abs(od[0] - oe[0])) * Math.sign(od[0] - oe[0] || 1); d.lado = Math.abs(r - 0.5);
    if (d.lado > LADO_MAX) return "rosto de perfil demais (precisa aparecer os dois olhos)";
    if (Math.abs(Math.atan2(od[1] - oe[1], od[0] - oe[0])) > 0.7) return "cabeça muito inclinada"   // o alinhamento do SFace endireita a cabeça; só recusa acima de ~40°;
    return "";
  }
  /* nitidez: variação do laplaciano numa versão pequena do rosto (foto tremida dá número baixo) */
  function nitidez(el, b) {
    const c = document.createElement("canvas"), k = 96; c.width = k; c.height = k; const x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(el, b[0], b[1], b[2], b[3], 0, 0, k, k); const D = x.getImageData(0, 0, k, k).data, g = new Float32Array(k * k);
    for (let i = 0; i < k * k; i++) g[i] = D[i * 4] * .299 + D[i * 4 + 1] * .587 + D[i * 4 + 2] * .114;
    let s = 0, s2 = 0, n = 0; for (let y = 1; y < k - 1; y++) for (let xx = 1; xx < k - 1; xx++) { const i = y * k + xx, l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - k] - g[i + k]; s += l; s2 += l * l; n++; }
    return s2 / n - (s / n) ** 2;
  }
  async function assinatura(m, el, rigor) {
    const c = tela(el), w = c.width, h = c.height, ds = await GMI_SFACE.detectar(m, c);
    if (!ds.length) return { erro: "nenhum rosto encontrado" };
    if (rigor && ds.filter(d => d.score > 0.8).length > 1) return { erro: "mais de um rosto na foto" };
    const d = ds.sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3])[0], q = qualidade(d, w, h, rigor ? MIN_LADO : 40);
    const nit = nitidez(c, d.box);
    if (rigor) { if (q) return { erro: q }; if (nit < 25) return { erro: "foto tremida ou desfocada" }; }
    else if (q) return { erro: q, score: d.score };
    const v = Array.from(await GMI_SFACE.assinatura(m, c, d));
    /* nota do rosto (0 a 100): confiança, tamanho, de frente, cabeça reta e nitidez */
    const qR = 100 * d.score * Math.min(1, d.box[3] / 220) * GMI_SFACE.frontal(d) * Math.min(1, nit / 120);
    return { v, score: d.score, box: d.box, q: Math.round(qR), lado: Math.round((d.lado || 0) * 100) / 100, pequena: d.box[3] < 90 };
  }
  const dist = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return 1 - s; };   // 1 − cosseno (vetores de norma 1)
  const media = L => { const m = new Array(L[0].length).fill(0); L.forEach(v => v.forEach((x, i) => m[i] += x)); const n = Math.sqrt(m.reduce((s, x) => s + x * x, 0)) || 1; return m.map(x => x / n); };
  /* porcentagem só para leitura (a decisão usa a distância): semelhança 0,45 → 95%; 0,36 → 50%; 0,30 → 12% */
  const pct = d => Math.max(1, Math.min(99, Math.round(100 / (1 + Math.exp(((1 - d) - 0.36) / -0.03)))));

  /* ---------------- índice: assinaturas das fotos dos Abordados ---------------- */
  /* 1º: monta o índice com as assinaturas já guardadas (rápido) e avisa por "base" – a busca já pode ser feita;
     2º: prepara só as fotos novas, em segundo plano, e vai acrescentando ao índice */
  async function indexar(db, f, msg, base) {
    const [as, bs] = await Promise.all([db.collection("abordados").get(), db.collection("biometria").get()]);
    const B = {}; bs.docs.forEach(d => B[d.id] = d.data());
    IDX = []; let novos = 0, falhas = 0, i = 0, trocas = 0; const W = [];
    const poe = (a, x, z) => IDX.push({ id: a.id, nome: x.nome, alcunha: x.alcunha || "", frente: (x.fotos || {}).frente || "", fid: z.fid, tipo: z.tipo, lado: z.lado || 0, q: z.q == null ? 50 : z.q, v: z.v });
    for (const a of as.docs) {
      const x = a.data(), fotos = [...new Set([(x.fotos || {}).frente, (x.fotos || {}).perfil, ...(x.fotosAnteriores || [])].filter(Boolean))];
      const b = B[a.id] && COMPAT.has(B[a.id].modelo) ? B[a.id] : { descs: [], sem: [] };
      if (b.semV !== 2) b.sem = [];   // fotos recusadas antes só por estarem de lado: tenta de novo uma vez
      const feitos = new Set([...(b.descs || []).map(z => z.fid), ...(b.sem || [])]);
      (b.descs || []).forEach(z => poe(a, x, z));
      const falta = fotos.filter(fid => !feitos.has(fid)); if (falta.length) W.push({ a, x, b, falta });
    }
    if (base) base(W.length);
    for (const { a, x, b, falta } of W) {
      i++; msg(`Preparando fotos novas… ${i}/${W.length}`);
      for (const fid of falta) {
        try { const fd = await GMI.FOTOS.preencher((await a.ref.collection("fotos").doc(fid).get()).data()); if (!fd || !fd.img) continue;
          const r = await assinatura(f, await img(fd.img), false);   // só rosto de frente, com pelo menos 50 px (perfil fica de fora)
          if (r.v && r.score >= 0.7) { const z = { fid, tipo: fd.tipo, q: r.q || 0, lado: r.lado || 0, v: r.v.map(n => Math.round(n * 1e5) / 1e5) }; (b.descs = b.descs || []).push(z); poe(a, x, z); novos++; } else { (b.sem = b.sem || []).push(fid); falhas++; }
        } catch (e) { falhas++; }
      }
      try { await db.collection("biometria").doc(a.id).set({ descs: b.descs || [], sem: b.sem || [], semV: 2, modelo: MODELO, em: Date.now() }); } catch (e) { }
      /* melhor foto do rosto vira a principal só se a atual for bem pior (a da abordagem mais recente tem preferência; e nunca se foi escolhida à mão) */
      try { const best = (b.descs || []).filter(z => z.tipo !== "perfil" && z.q != null).sort((p, q) => q.q - p.q)[0], atual = (b.descs || []).find(z => z.fid === (x.fotos || {}).frente);
        if (best && !x.fotosPrincipalManual && best.fid !== (x.fotos || {}).frente && (!atual || best.q > (atual.q || 0) * 1.5 + 8)) {
          await a.ref.update({ "fotos.frente": best.fid, ...((x.fotos || {}).frente ? { fotosAnteriores: firebase.firestore.FieldValue.arrayUnion(x.fotos.frente) } : {}), atualizadoPor: firebase.auth().currentUser.uid, atualizadoEm: firebase.firestore.FieldValue.serverTimestamp() });
          trocas++; x.fotos = { ...(x.fotos || {}), frente: best.fid }; } } catch (e) { }
    }
    const dup = await duplicados(db, novos > 0 ? null : 0);
    return { pessoas: new Set(IDX.map(z => z.id)).size, refs: IDX.length, novos, falhas, dup, trocas };
  }
  /* rosto igual em cadastros diferentes: compara as referências de fichas diferentes; semelhança alta (≤ FORTE) vira aviso em
     abordadosAlertas/{a_b} (só quem usa o reconhecimento vê). Não refaz aviso já resolvido. */
  /* rosto igual em cadastros diferentes (27/12/2026, mais rigoroso: vinham muitos falsos). Só fotos boas (q ≥ DUP_Q), de frente ou meio de lado.
     Avisa se: semelhança ≥ 0,62 num par de fotos (distância ≤ DUP_FORTE), ou ≥ 0,55 (≤ DUP_D) confirmado por um segundo par com outras fotos (≤ DUP_D2). */
  const DUP_FORTE = 0.38, DUP_D = 0.45, DUP_D2 = 0.52, DUP_Q = 35;
  async function duplicados(db, pular) {
    if (pular === 0 || !IDX || IDX.length < 2) return 0;
    const G = {}, ok = IDX.filter(x => (x.lado || 0) <= LADO_MEIO && (x.q == null || x.q >= DUP_Q));
    for (let i = 0; i < ok.length; i++) for (let j = i + 1; j < ok.length; j++) { const x = ok[i], y = ok[j]; if (x.id === y.id) continue;
      const d = dist(x.v, y.v); if (d > DUP_D2) continue; const [a, b] = x.id < y.id ? [x, y] : [y, x], k = a.id + "_" + b.id;
      (G[k] = G[k] || { a, b, L: [] }).L.push({ d, fa: a.fid, fb: b.fid }); }
    const P = {};
    for (const [k, g] of Object.entries(G)) { const L = g.L.sort((p, q) => p.d - q.d), m = L[0];
      const seg = L.find(z => z.fa !== m.fa && z.fb !== m.fb);   // 2º par sem repetir as fotos do 1º
      if (m.d <= DUP_FORTE || (m.d <= DUP_D && seg && seg.d <= DUP_D2)) P[k] = { a: g.a.id, b: g.b.id, nomeA: g.a.nome, nomeB: g.b.nome, d: Math.round(m.d * 1000) / 1000, ...(seg ? { d2: Math.round(seg.d * 1000) / 1000 } : {}) }; }
    let n = 0;
    for (const [k, p] of Object.entries(P)) { try { const r = db.collection("abordadosAlertas").doc(k), s = await r.get(); if (s.exists) continue;
      await r.set({ ...p, status: "aberto", em: Date.now(), modelo: MODELO, criterio: 2 }); n++; } catch (e) { } }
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
    function desenha() { $("#rfFts").innerHTML = fotos.map((f, i) => `<div class="ft"><div class="im"><img src="${f.src}" alt=""></div><div class="mut" style="font-size:12px;min-height:30px">${f.q ? (f.q.erro ? '<span style="color:#b91c1c">' + esc(f.q.erro) + "</span>" : f.q.lado > LADO_MEIO ? '<span style="color:#b45309">aceita: rosto de lado</span>' : f.q.pequena ? '<span style="color:#b45309">aceita: rosto pequeno</span>' : '<span style="color:#15803d">boa</span>') : "conferindo…"}</div><button class="b" data-rx="${i}" style="min-height:30px;font-size:12px;width:100%">Remover</button></div>`).join(""); $("#rfGo").disabled = !pronto || !fotos.some(f => f.q && f.q.v); $("#rfGo").textContent = pronto ? "Procurar nos Abordados" : "Aguarde: preparando as fotos dos Abordados…"; }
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
      const okF = fotos.filter(f => f.q && f.q.v), boas = okF.map(f => f.q.v); if (!boas.length || !IDX) return;
      const deLado = okF.every(f => (f.q.lado || 0) > LADO_MEIO), POS = deLado ? POSSIVEL_LADO : POSSIVEL, FOR = deLado ? FORTE_LADO : FORTE;   // só fotos bem de lado: corte mais rigoroso
      if (!pronto) { $("#rfRes").innerHTML = '<div class="cd">Carregando o índice… tente em instantes.</div>'; return; }
      // fotos da busca precisam concordar entre si (evita misturar pessoas ou foto ruim)
      for (let i = 0; i < boas.length; i++) for (let j = i + 1; j < boas.length; j++) if (dist(boas[i], boas[j]) > MESMA_BUSCA) { $("#rfRes").innerHTML = '<div class="cd" style="color:#b91c1c">As fotos não parecem da mesma pessoa. Tire as fotos de novo.</div>'; return; }
      const q = media(boas), P = {};
      for (const r of IDX) { const d = dist(q, r.v); if (!P[r.id] || d < P[r.id].d) P[r.id] = { ...r, d }; }
      // segunda checagem: média das 2 melhores referências da pessoa (quando houver), para não depender de uma foto só
      for (const id in P) { const ds = IDX.filter(r => r.id === id).map(r => dist(q, r.v)).sort((a, b) => a - b); P[id].d2 = ds.length > 1 ? (ds[0] + ds[1]) / 2 : ds[0]; P[id].n = ds.length; }
      /* busca 1:N (27/12/2026): contra ~1000 fichas, a semelhança sozinha engana — no teste do LFW (galeria de 1500 pessoas),
         com o corte antigo (0,34) aparecia alguém errado em 89% das buscas de quem NÃO estava cadastrado. O que separa é o "destaque":
         quantos desvios-padrão o 1º fica acima das outras fichas para esta foto. Quem não está: no máximo 4,5; quem está: mediana 7,1.
         Regra: aparece com semelhança ≥ 0,40 (0,45 de lado) E destaque ≥ 5 → 92% achados e 0% de pessoa errada no teste.
         "Semelhança alta": ≥ 0,50, destaque ≥ 6 e 0,05 à frente do 2º. Galeria pequena (< 60 fichas): só semelhança ≥ 0,55. */
      const L = Object.values(P).sort((a, b) => a.d - b.d);
      const sims = L.slice(1).map(p => 1 - p.d), mu = sims.reduce((a, b) => a + b, 0) / Math.max(1, sims.length), sd = Math.sqrt(sims.reduce((a, b) => a + (b - mu) ** 2, 0) / Math.max(1, sims.length)) || 1;
      const destaque = p => L.length >= 60 ? ((1 - p.d) - mu) / sd : ((1 - p.d) >= 0.55 ? 99 : 0);
      const SMIN = deLado ? 0.45 : 0.40;
      const top = L.filter((p, i) => i === 0 && (1 - p.d) >= SMIN && destaque(p) >= DESTAQUE_MIN);   // só o 1º pode aparecer
      const margem = L.length > 1 ? L[1].d - L[0].d : 1;
      let html = "";
      if (!top.length) html = `<div class="cd"><b>Nenhum cadastro com rosto parecido o suficiente.</b><div class="mut">Mais próximo ficou abaixo do corte de segurança. Isso não garante que a pessoa não esteja cadastrada: ela pode estar sem foto de frente boa.</div>${L.length ? `<div class="mut" style="margin-top:4px">Mais próximo: semelhança ${(1 - L[0].d).toFixed(2)}, destaque ${destaque(L[0]) >= 99 ? "-" : destaque(L[0]).toFixed(1)} (para aparecer: semelhança ${SMIN.toFixed(2)} e destaque ${DESTAQUE_MIN}). ${IDX.length} foto(s) de referência no índice.</div>` : ""}</div>`;
      else html = top.map((p, i) => { const forte = (1 - p.d) >= 0.50 && destaque(p) >= DESTAQUE_ALTA && margem >= 0.05; return `<div class="cd" style="display:flex;gap:10px;align-items:center;border:2px solid ${forte ? "#15803d" : "#d97706"}">
          <div class="ft" style="width:84px"><div class="im" style="width:84px;height:104px" data-rfav="${esc(p.id)}|${esc(p.frente || p.fid)}">…</div></div>
          <div style="flex:1"><b>${esc(p.nome)}</b>${p.alcunha ? ` <span class="mut">“${esc(p.alcunha)}”</span>` : ""}
          <div style="font-weight:700;color:${forte ? "#15803d" : "#b45309"}">${forte ? "Semelhança alta" : "Parecido – confira pelo documento"}</div>
          <div class="mut" style="font-size:12px">semelhança ${(1 - p.d).toFixed(2)} · destaque ${destaque(p) >= 99 ? "-" : destaque(p).toFixed(1)}${p.n > 1 ? " · 2ª foto " + (1 - p.d2).toFixed(2) : ""} · ${p.n} foto(s) de referência${margem < 0.05 && L.length > 1 ? " · <b>muito perto do 2º: confira com cuidado</b>" : ""}</div>
          <button class="b" data-rff="${esc(p.id)}" style="margin-top:6px;min-height:34px">Abrir ficha</button> ${ctx.aoEscolher ? `<button class="b ok" data-rfl="${esc(p.id)}" data-rfnm="${esc(p.nome || "")}" style="margin-top:6px;min-height:34px">Ligar à abordagem</button>` : `<button class="b ok" data-rfn="${esc(p.id)}" style="margin-top:6px;min-height:34px">+ Nova abordagem</button>`}</div></div>`; }).join("");
      $("#rfRes").innerHTML = (deLado ? `<div class="mut" style="margin:0 0 6px;color:#b45309">Busca com rosto de lado: o corte fica mais rigoroso e o resultado é só indicativo. Se puder, tire também uma foto de frente.</div>` : "") + html;
      m.querySelectorAll("[data-rff]").forEach(b => b.onclick = () => GMI_ABORD.ficha(ctx, b.dataset.rff));
      m.querySelectorAll("[data-rfl]").forEach(b => b.onclick = () => { if (!confirm("Ligar esta ficha à abordagem? Confirme a identidade pelo documento.")) return; ctx.aoEscolher(b.dataset.rfl, b.dataset.rfnm); m.hidden = true; m.innerHTML = ""; });   // vindo do "Registrar abordagem" (abordagem.js)
      m.querySelectorAll("[data-rfn]").forEach(b => b.onclick = () => { if (!confirm("Registrar nova abordagem nesta ficha? Confirme a identidade pelo documento.")) return; GMI_ABORD.novo(ctx, b.dataset.rfn); });
      m.querySelectorAll("[data-rfav]").forEach(async el => { const [id, fid] = el.dataset.rfav.split("|"); try { const d = await GMI.FOTOS.preencher((await db.collection("abordados").doc(id).collection("fotos").doc(fid).get()).data()); el.innerHTML = `<img src="${d.img}" alt="" style="cursor:zoom-in">`; const im = el.querySelector("img"); im.onclick = () => GMI_ABORD.zoom && GMI_ABORD.zoom(d.img); } catch (e) { el.textContent = ""; } });
      try { db.collection("reconhecimentoLog").add({ uid: firebase.auth().currentUser.uid, em: FV().serverTimestamp(), fotos: boas.length, resultado: top.map(p => ({ id: p.id, d: Math.round(p.d * 1000) / 1000 })), modelo: MODELO }); } catch (e) { }
    };
  }
  /* verificação completa sob demanda (botão nos avisos) */
  async function verificarTodos(db, msg) { const F = await carregar(msg || (() => { })); await indexar(db, F, msg || (() => { })); return duplicados(db, null); }
  /* nota de uma foto para ser a principal: 0 sem rosto; senão a nota do rosto, pesando o tamanho do rosto na imagem
     (print de tela com a foto pequena num canto perde para a foto de verdade) */
  let FN = null;
  async function notaRosto(src) {
    try { FN = FN || await carregar(() => { }); const c = tela(await img(src)), w = c.width, h = c.height, ds = await GMI_SFACE.detectar(FN, c); if (!ds.length) return 0;
      const d = ds.sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3])[0], fr = (d.box[2] * d.box[3]) / Math.max(1, w * h);
      return Math.round(100 * d.score * Math.min(1, fr / 0.06) * Math.max(0.2, GMI_SFACE.frontal(d)) * Math.min(1, nitidez(c, d.box) / 120) * Math.min(1, d.box[3] / 120)) + 1;
    } catch (e) { return -1; }
  }
  window.GMI_RECON = { abrir, verificarTodos, notaRosto, _t: { dist, media, pct, FORTE, POSSIVEL, MODELO } };
})();
