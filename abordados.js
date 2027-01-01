/* GMI – ROMU › Abordados (ver ABORDADOS.md)
   App da viatura: o GM cola os dados da pessoa copiados do sistema, tira as fotos (frente, perfil e tatuagens), o GPS marca o
   local, a descrição automática (função abordadoDescrever, Gemini na região de São Paulo) sugere o texto das tatuagens e do rosto
   para retrato falado, o GM confere, corrige e dá o OK. Só então o cadastro é gravado.
   Central (aba ROMU): lista, busca por nome, alcunha, CPF ou tatuagem, ficha com fotos e abordagens, correção das descrições.
   Quem usa: Adm, Coordenação, Diretoria, Supervisão, NIC e os GMs marcados como ROMU (GMI.pode(u, "abordados")).
   Os dados ficam só no Firestore (abordados, abordados/{id}/fotos, abordados/{id}/abordagens, abordadosAcessos), atrás do
   login e das regras. Nada disso vai para o repositório: nem nomes, nem fotos, nem exemplos reais. */
(function () {
  "use strict";
  const REGIAO = "southamerica-east1";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const semAc = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const busca = s => semAc(s).toUpperCase().replace(/\s+/g, " ").trim();
  const vazio = v => !v || /^n[ãa]o\s+informad[oa]s?$/i.test(String(v).trim());
  const limpa = v => vazio(v) ? "" : String(v).replace(/\s+/g, " ").trim();
  const so = v => String(v || "").replace(/\D/g, "");
  const fmtCPF = v => { const d = so(v); return d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : limpa(v); };
  const p2 = n => String(n).padStart(2, "0");
  const dh = t => { if (!t) return ""; const d = t.toDate ? t.toDate() : new Date(t); return p2(d.getDate()) + "/" + p2(d.getMonth() + 1) + "/" + d.getFullYear() + " " + p2(d.getHours()) + ":" + p2(d.getMinutes()); };
  const idade = nasc => { const m = String(nasc || "").match(/(\d{2})\/(\d{2})\/(\d{4})/); if (!m) return ""; const h = new Date(), n = new Date(+m[3], +m[2] - 1, +m[1]); let a = h.getFullYear() - n.getFullYear(); if (h < new Date(h.getFullYear(), n.getMonth(), n.getDate())) a--; return a >= 0 && a < 120 ? a + " anos" : ""; };
  const FV = () => firebase.firestore.FieldValue;

  /* ---------------- leitura dos dados colados do sistema ---------------- */
  const ROT = { "nome": "nome", "nome completo": "nome", "sexo": "sexo", "data de nascimento": "nasc", "nascimento": "nasc", "local de nascimento": "localNasc", "naturalidade": "localNasc",
    "filiacoes": "filiacao", "filiacao": "filiacao", "nome da mae": "mae", "mae": "mae", "nome do pai": "pai", "pai": "pai", "rg": "rg", "cpf": "cpf",
    "alcunha / nome falso": "alcunha", "alcunha/nome falso": "alcunha", "alcunha": "alcunha", "nome falso": "alcunha", "apelido": "alcunha", "nome social": "nomeSocial" };
  /* nome solto, sem o rótulo "Nome:" (ex.: a primeira linha da ficha copiada do sistema). Aceita MAIÚSCULAS ou Iniciais Maiúsculas,
     2 a 8 palavras, sem números; conectivos (de, da, do, dos, das, e) podem ser minúsculos. */
  const CONECT = new Set(["de", "da", "do", "dos", "das", "e", "d'"]);
  function pareceNome(l, folga) {
    const x = String(l || "").replace(/^[*_~\s]+|[*_~\s.]+$/g, "").replace(/\s+/g, " ").trim();
    if (!/^[A-Za-zÀ-ÖØ-öø-ÿ' -]{5,80}$/.test(x)) return "";
    const p = x.split(" "); if (p.length < 2 || p.length > 8) return "";
    if (ROT[semAc(x).toLowerCase()]) return "";
    if (/^(abordad|sem registro|nome|cpf|rg|sexo|masculino|feminino|filia|data|local|natural|vulgo|alcunha|obs|preso|conduzid|foragid|mandado|procurad|ver |foto)/i.test(semAc(x))) return "";
    const maius = x === x.toUpperCase(), titulo = p.every(w => CONECT.has(w.toLowerCase()) ? true : /^[A-ZÀ-ÖØ-Þ]/.test(w));
    const minus = p.filter(w => !CONECT.has(w.toLowerCase()) && !/^[A-ZÀ-ÖØ-Þ]/.test(w)).length;
    if (!maius && !titulo && !(folga && /^[A-ZÀ-ÖØ-Þ]/.test(p[0]) && minus === 1 && p.length >= 3)) return "";
    if (p.filter(w => !CONECT.has(w.toLowerCase()) && w.length >= 2).length < 2) return "";
    return x.toUpperCase();
  }
  /* tira do nome o que veio grudado na mesma linha (Sexo, Masculino, CPF, RG, data…) */
  const limpaNome = n => String(n || "").toUpperCase().replace(/\s+/g, " ").replace(/\s*[,;:\-–(]*\s*\b(SEXO|MASCULINO|FEMININO|CPF|RG|DATA DE NASCIMENTO|NASCIMENTO|FILIA[ÇC][ÕO]ES|NATURAL)\b.*$/, "").replace(/[\d.\/\-–:,;(]+$/, "").trim();
  function nomeSolto(txt) {
    const L = String(txt || "").replace(/\u00a0/g, " ").split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    const iRot = L.findIndex(l => ROT[semAc(l).toLowerCase().replace(/:$/, "").replace(/\s+/g, " ").trim()] || /^([^:]{2,30}):/.test(l) && ROT[semAc(l.split(":")[0]).toLowerCase().trim()]);
    for (const l of (iRot > 0 ? L.slice(0, iRot) : L.slice(0, 3))) { const n = pareceNome(l, true); if (n) return n; }
    return "";
  }
  /* rótulos do sistema de consulta que às vezes vêm grudados no valor de outro campo (ex.: "Masculino Estado Civil Solteiro") */
  const GRUDA = ["Estado Civil", "Grau de Instrução", "Profissão", "Religião", "Tipo de Sangue", "Fator RH", "Nacionalidade", "Naturalidade", "Cor da Pele", "Cútis", "Endereço", "Telefone",
    "Situação", "Nome Social", "Nome da Mãe", "Nome do Pai", "Mãe", "Pai", "CPF", "RG", "Data de Nascimento", "Local de Nascimento", "Sexo", "Filiação", "Alcunha", "Vulgo", "Documentos", "Observações",
    "Data da Primeira Entrada", "Data de Ingresso", "Data de Entrada", "Data da Prisão", "Data de Saída", "Unidade Prisional", "Regime", "Situação Prisional", "Prontuário", "Matrícula", "Escolaridade"];
  function corta(v, proprio) {
    const s = String(v || ""), n = semAc(s).toLowerCase(); let pos = -1;
    for (const r of GRUDA) { const k = semAc(r).toLowerCase(); if ((proprio || []).includes(k)) continue;
      const m = new RegExp("(^|\\s)" + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(\\s|:|$)").exec(n); if (m && m.index > 0 && (pos < 0 || m.index < pos)) pos = m.index; }
    return pos > 0 ? s.slice(0, pos).trim().replace(/[,;:\-–]+$/, "").trim() : s.trim();
  }
  /* alcunha: só o apelido de verdade (1º trecho curto); o resto (informação da abordagem) vai para as Observações */
  const ALC_PLACE = /^(ABORDAGE[MN]S?|ABORDAGENS|ABORDAD[OA]|NAO INFORMAD[OA]|NAO CONSTA|NAO TEM|NAO POSSUI|SEM ALCUNHA|SEM APELIDO|NENHUM[A]?|NO|N A|NA|NOME FALSO|ALCUNHA|NI|NAO|SEM|X|-)$/;
  const ALC_FRASE = /\b(ABORDAGE[MN]S?|ABORDAGENS|ABORDAD[OA]S?|PASSAGE[MN]S?|PASSAGENS|SEM PASSAGEM|TRAFICO|FURTO|ROUBO|RUA|AVENIDA|AV|BAIRRO|CAMPO|BASE|PRESO|PRESA|MANDADO|COM|JUNTO|ESTAVA|FOI|DIA|HORAS|VTR|ART|BO|OCORRENCIA|USUARI[OA]|DROGAS?|MULTIPLOS|C)\b/;
  function limpaAlcunha(v) {
    let s = String(v || "").replace(/\s+/g, " ").trim(); if (!s) return "";
    s = s.replace(/^[\/\-–•*\s]+/, "").replace(/\b(n[ãa]o informad[oa])\b/gi, " ").replace(/\bnome falso\b/gi, " ").replace(/\s+/g, " ").trim();
    let t = s.split(/\s*[*•|;]\s*|\s+[\/–-]\s+|\.\s/)[0].trim(); t = t.replace(/^(NO\s+)+/i, "").trim();
    const b = busca(t); if (!b || ALC_PLACE.test(b)) return "";
    const pal = b.split(" "), i = pal.findIndex(w => ALC_FRASE.test(w)), ap = (i >= 0 ? pal.slice(0, i) : pal).join(" ").trim();
    if (!ap || ALC_PLACE.test(ap) || ap.split(" ").length > 3 || ap.length > 28 || /\d{3,}/.test(ap)) return "";
    return t.split(/\s+/).slice(0, ap.split(" ").length).join(" ").toUpperCase();
  }
  function ler(txt) {
    const L = String(txt || "").replace(/\u00a0/g, " ").split(/\r?\n/).map(x => x.trim().replace(/^[*•\-–]+\s*/, "").replace(/^\*([^*]+)\*/, "$1").trim()).filter(Boolean), V = {}; let cur = null;
    for (const l of L) {
      const k = semAc(l).toLowerCase().replace(/:$/, "").replace(/\s+/g, " ").trim();
      if (ROT[k]) { cur = ROT[k]; V[cur] = V[cur] || []; continue; }
      const m = l.match(/^([^:]{2,30}):\s*(.+)$/); if (m) { const k2 = semAc(m[1]).toLowerCase().replace(/\s+/g, " ").trim(); if (ROT[k2]) { cur = ROT[k2]; V[cur] = [m[2].trim()]; continue; } }
      if (cur) V[cur].push(l);
    }
    const um = k => limpa((V[k] || []).join(" ")), d = {};
    if (um("nome")) d.nome = corta(limpaNome(um("nome")), ["nome"]); else { const n = nomeSolto(txt); if (n) d.nome = n; }
    if (um("sexo")) { const x = um("sexo"); d.sexo = /fem/i.test(x) ? "Feminino" : /masc/i.test(x) ? "Masculino" : corta(x, ["sexo"]); }
    const n = um("nasc").match(/\d{2}\/\d{2}\/\d{4}/); if (n) d.nasc = n[0];
    if (um("localNasc")) d.localNasc = corta(um("localNasc"), ["local de nascimento", "naturalidade"]);
    const cf = v => corta(v, ["mae", "pai", "filiacao", "nome da mae", "nome do pai"]);
    const fil = (V.filiacao || []).map(limpa).map(cf).filter(Boolean); if (um("mae")) fil.unshift(cf(um("mae"))); if (um("pai")) fil.push(cf(um("pai"))); if (fil.length) d.filiacao = fil;
    if (um("rg")) d.rg = corta(um("rg"), ["rg"]);
    if (so(um("cpf")).length >= 11) d.cpf = so(um("cpf")).slice(0, 11);
    if (um("alcunha")) { const o = corta(um("alcunha"), ["alcunha", "vulgo"]); d.alcunha = limpaAlcunha(o); if (busca(o).length > busca(d.alcunha).length + 3) d.obsExtra = "Da importação (campo alcunha): " + o; }
    if (um("nomeSocial")) d.nomeSocial = corta(um("nomeSocial"), ["nome social"]);
    return d;
  }

  /* ---------------- fotos ---------------- */
  function reduz(file, max, q) {
    return new Promise(res => { const u = URL.createObjectURL(file), i = new Image();
      i.onload = () => { const k = Math.min(1, max / Math.max(i.width, i.height)), c = document.createElement("canvas"); c.width = Math.round(i.width * k); c.height = Math.round(i.height * k);
        c.getContext("2d").drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u); let s = c.toDataURL("image/jpeg", q); if (s.length > 900000) s = c.toDataURL("image/jpeg", .6); res(s); };
      i.onerror = () => { URL.revokeObjectURL(u); res(""); }; i.src = u; });
  }
  /* nota da foto (0 a 100), sem biblioteca: nitidez (variação do laplaciano no centro), luz (média perto do meio), contraste e
     resolução. Serve para escolher a foto principal; a nota do rosto (reconhecimento.js) é mais precisa e tem preferência. */
  function notaFoto(src) {
    return new Promise(res => { const i = new Image(); i.onload = () => { try {
      const k = Math.min(1, 320 / Math.max(i.width, i.height)), w = Math.max(8, Math.round(i.width * k)), h = Math.max(8, Math.round(i.height * k)), c = document.createElement("canvas"); c.width = w; c.height = h;
      const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(i, 0, 0, w, h); const D = x.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
      for (let p = 0; p < w * h; p++) g[p] = D[p * 4] * .299 + D[p * 4 + 1] * .587 + D[p * 4 + 2] * .114;
      let s = 0, s2 = 0, n = 0, l = 0, l2 = 0; const x0 = Math.floor(w * .2), x1 = Math.ceil(w * .8), y0 = Math.floor(h * .15), y1 = Math.ceil(h * .75);
      for (let y = Math.max(1, y0); y < Math.min(h - 1, y1); y++) for (let xx = Math.max(1, x0); xx < Math.min(w - 1, x1); xx++) { const p = y * w + xx, v = g[p], lap = 4 * v - g[p - 1] - g[p + 1] - g[p - w] - g[p + w]; s += v; s2 += v * v; l += lap; l2 += lap * lap; n++; }
      const m = s / n, dp = Math.sqrt(Math.max(0, s2 / n - m * m)), lv = l2 / n - (l / n) ** 2, r = Math.min(1, Math.min(i.width, i.height) / 600);
      res(Math.round(40 * Math.min(1, lv / 300) + 25 * (1 - Math.min(1, Math.abs(m - 128) / 128)) + 20 * Math.min(1, dp / 55) + 15 * r));
    } catch (e) { res(0); } }; i.onerror = () => res(0); i.src = src; });
  }
  function pareceTela(src) {
    return new Promise(res => { const i = new Image(); i.onload = () => { try {
      const k = Math.min(1, 240 / Math.max(i.width, i.height)), w = Math.max(8, Math.round(i.width * k)), h = Math.max(8, Math.round(i.height * k)), c = document.createElement("canvas"); c.width = w; c.height = h;
      const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(i, 0, 0, w, h); const D = x.getImageData(0, 0, w, h).data;
      let liso = 0, n = 0, branco = 0;
      for (let y = 1; y < h - 1; y++) for (let xx = 1; xx < w - 1; xx++) { const p = (y * w + xx) * 4, q = p + 4, r = p + w * 4;
        const d = Math.abs(D[p] - D[q]) + Math.abs(D[p + 1] - D[q + 1]) + Math.abs(D[p + 2] - D[q + 2]) + Math.abs(D[p] - D[r]) + Math.abs(D[p + 1] - D[r + 1]) + Math.abs(D[p + 2] - D[r + 2]);
        if (d <= 3) liso++; if (D[p] > 235 && D[p + 1] > 235 && D[p + 2] > 235) branco++; n++; }
      res((liso / n > 0.45) || (branco / n > 0.35));
    } catch (e) { res(false); } }; i.onerror = () => res(false); i.src = src; });
  }
  /* "impressão digital" da imagem (dHash 8x8): a mesma foto recomprimida ou reenviada dá quase o mesmo valor */
  function hashFoto(src) {
    return new Promise(res => { const i = new Image(); i.onload = () => { try { const c = document.createElement("canvas"); c.width = 9; c.height = 8; const x = c.getContext("2d", { willReadFrequently: true });
      x.imageSmoothingQuality = "high"; x.drawImage(i, 0, 0, 9, 8); const D = x.getImageData(0, 0, 9, 8).data; let bits = "";
      for (let y = 0; y < 8; y++) for (let xx = 0; xx < 8; xx++) { const p = (y * 9 + xx) * 4, q = p + 4; bits += (D[p] * .299 + D[p + 1] * .587 + D[p + 2] * .114) > (D[q] * .299 + D[q + 1] * .587 + D[q + 2] * .114) ? "1" : "0"; }
      let h = ""; for (let k = 0; k < 64; k += 4) h += parseInt(bits.slice(k, k + 4), 2).toString(16); res(h); } catch (e) { res(""); } }; i.onerror = () => res(""); i.src = src; });
  }
  const hamming = (a, b) => { if (!a || !b || a.length !== b.length) return 99; let n = 0; for (let k = 0; k < a.length; k++) { let v = parseInt(a[k], 16) ^ parseInt(b[k], 16); while (v) { n += v & 1; v >>= 1; } } return n; };
  /* tira da lista as imagens que a ficha já tem (ou repetidas entre si). Devolve [{img, hash, ...}] só com as novas */
  async function semRepetidas(existentes, lista) {
    const ja = Object.values(existentes || {}).filter(Boolean), out = [];
    for (const it of lista) { if (!it || !it.img) continue; const h = await hashFoto(it.img); if (h && (ja.some(z => hamming(z, h) <= 4) || out.some(z => hamming(z.hash, h) <= 4))) continue; out.push({ ...it, hash: h }); }
    return out;
  }
  /* nota guardada de uma foto (ou calculada na hora) */
  async function notaDe(db, id, fid) { if (!fid) return -1; try { const d = (await db.collection("abordados").doc(id).collection("fotos").doc(fid).get()).data(); if (!d) return -1; if (d.qRosto != null) return 100 + d.qRosto; if (d.nota != null) return d.nota; await GMI.FOTOS.preencher(d); return await notaFoto(d.img); } catch (e) { return -1; } }
  async function chamar(nome, data) {
    const u = firebase.auth().currentUser; if (!u) throw new Error("Entre de novo no aplicativo.");
    const pid = (window.GMI_FIREBASE || (firebase.app().options || {})).projectId;
    const r = await fetch(`https://${REGIAO}-${pid}.cloudfunctions.net/${nome}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + await u.getIdToken() }, body: JSON.stringify({ data }) });
    let j = {}; try { j = await r.json(); } catch (e) { }
    if (!r.ok || j.error) throw new Error((j.error && j.error.message) || ("sem resposta (" + r.status + ")"));
    return j.result || {};
  }
  function registra(db, acao, id) { try { db.collection("abordadosAcessos").add({ uid: firebase.auth().currentUser.uid, em: FV().serverTimestamp(), acao, id: id || "" }).catch(() => { }); } catch (e) { } }

  /* ---------------- visual próprio (serve no app e na Central) ---------------- */
  function estilo() {
    if (document.getElementById("abCss")) return;
    const s = document.createElement("style"); s.id = "abCss";
    s.textContent = `.abM[hidden]{display:none!important}.abM{position:fixed;inset:0;background:rgba(0,10,40,.72);z-index:9000;overflow:auto;padding:14px;display:flex;justify-content:center;align-items:flex-start}
.abM .bx{background:#fff;color:#0b1b3f;border-radius:16px;max-width:760px;width:100%;padding:16px 16px 20px;box-shadow:0 10px 40px rgba(0,0,0,.35);font:15px/1.45 system-ui,sans-serif}
.abM h2{margin:0;font-size:20px;color:#001A67}.abM h3{margin:14px 0 6px;font-size:15.5px;color:#001A67}
.abM .top{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px}
.abM .cd{background:#F4F7FD;border:1px solid #dfe5f2;border-radius:12px;padding:12px;margin:8px 0}
.abM label{display:block;font-size:12.5px;color:#5b6884;margin:8px 0 2px;font-weight:600}
.abM input[type=text],.abM textarea,.abM select{width:100%;box-sizing:border-box;font:15px system-ui,sans-serif;padding:9px 10px;border:1.5px solid #c9d2e6;border-radius:10px;background:#fff;color:#0b1b3f}
.abM textarea{min-height:70px;resize:vertical}
.abM .b{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:42px;padding:8px 14px;border-radius:11px;border:0;font-weight:700;font-size:14.5px;cursor:pointer;background:#e8edf7;color:#001A67}
.abM .b.pri{background:#001A67;color:#fff}.abM .b.ok{background:#15803d;color:#fff}.abM .b:disabled{opacity:.55}
.abM .mut{color:#5b6884;font-size:13px}.abM .err{color:#b91c1c;font-size:14px;min-height:18px}
.abM .g2{display:grid;grid-template-columns:1fr 1fr;gap:0 10px}@media(max-width:560px){.abM .g2{grid-template-columns:1fr}}
.abM .fts{display:flex;gap:10px;flex-wrap:wrap}.abM .abPr{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0 8px}.abM .abPr .b{margin:0}.abM #abPrFt{margin:0 0 8px;padding:8px;border:1px solid #bbf7d0;background:#f0fdf4;border-radius:10px;align-items:center;gap:10px}.abM #abPrFt img{width:84px;height:104px;object-fit:cover;border-radius:8px}.abM .abBt{display:flex;flex-direction:column;gap:5px;margin-top:6px}.abM .abBt .b{width:100%;box-sizing:border-box;min-height:38px;font-size:13px;padding:6px 4px;margin:0}.abM .abModo{display:flex;gap:6px;flex-wrap:wrap}.abM .abModo .b{flex:1;min-width:140px}.abM .abModo .b.on{background:#0b1b3f;color:#fff;border-color:#0b1b3f}.abM .ft{width:108px}.abM .ft .im{width:108px;height:132px;border:1.5px dashed #98A2B8;border-radius:10px;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;font-size:12px;color:#778}
.abM .ft img{width:100%;height:100%;object-fit:cover}.abM .tat{display:flex;gap:10px;align-items:flex-start;border-top:1px solid #dfe5f2;padding-top:10px;margin-top:10px}
.abM .tat .im{width:96px;height:96px;flex:none;border-radius:10px;overflow:hidden;background:#fff;border:1px solid #c9d2e6}.abM .tat .im img{width:100%;height:100%;object-fit:cover}
.abM .priv{font-size:12.5px;padding:8px 10px;border-radius:10px;background:#EEF1F7;color:#3b4660;margin:6px 0 4px}
.abM .ia{font-size:12px;color:#7c3aed;font-weight:700}
.abL{font:14px/1.4 system-ui,sans-serif}.abL .row{display:flex;gap:10px;align-items:center;padding:9px 8px;border-radius:10px;cursor:pointer;border-bottom:1px solid rgba(127,141,179,.25)}
.abL .row:hover{background:rgba(127,141,179,.14)}.abL .av{width:46px;height:56px;border-radius:8px;background:#c9d2e6;flex:none;overflow:hidden}.abL .av img{width:100%;height:100%;object-fit:cover}
.abL .nm{font-weight:700}.abL .mt{opacity:.75;font-size:12.5px}.abL input{width:100%;box-sizing:border-box;padding:9px 10px;border-radius:10px;border:1.5px solid #c9d2e6;font-size:14.5px;margin:6px 0 8px}`;
    document.head.appendChild(s);
  }
  function modal(id) { estilo(); let m = document.getElementById(id); if (!m) { m = document.createElement("div"); m.id = id; m.className = "abM"; } document.body.appendChild(m); m.hidden = false; return m; }
  const PRIV = "Dados pessoais e fotos da pessoa abordada ficam só no sistema, atrás do login. Não fotografe a tela, não envie por WhatsApp e não use fora do serviço.";

  /* ---------------- abordados juntos ----------------
     29/12/2026: o vínculo automático (60 min e 300 m) ligava pessoas abordadas na mesma rua sem estarem juntas. Agora o app só
     SUGERE quem foi abordado perto (até JUNTO_MIN min e JUNTO_M m) e o GM marca quem estava junto; nada é ligado sem confirmação.
     O vínculo fica nas duas fichas (campo junto[]: id, nome, em, local, lat, lon, vtr, manual). Vínculo errado sai pela ficha. */
  const JUNTO_MIN = 20, JUNTO_M = 100;
  const metros = (a, b, c, d) => { const R = 6371000, r = x => x * Math.PI / 180, dl = r(c - a), dg = r(d - b), h = Math.sin(dl / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(dg / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
  async function sugereJuntos(db, id, u) {   // quem foi abordado perto e em horário próximo (só sugestão)
    if (!u || !u.em) return [];
    try {
      const q = await db.collection("abordados").where("ultima.em", ">=", u.em - JUNTO_MIN * 60e3).where("ultima.em", "<=", u.em + JUNTO_MIN * 60e3).limit(50).get();
      return q.docs.filter(d => d.id !== id).map(d => ({ id: d.id, ...d.data() })).filter(x => { const o = x.ultima || {};
        if (x.retirado) return false;
        const perto = (u.lat != null && o.lat != null) ? metros(u.lat, u.lon, o.lat, o.lon) <= JUNTO_M : (u.local && o.local && busca(u.local) === busca(o.local));
        return perto && !(x.junto || []).some(j => j.id === id && Math.abs((j.em || 0) - u.em) < JUNTO_MIN * 60e3); }).slice(0, 8);
    } catch (e) { console.warn("abordados juntos", e); return []; }
  }
  async function ligaPar(db, id, nome, u, o, extra) {   // vínculo confirmado, nas duas fichas
    const uid = firebase.auth().currentUser.uid, ts = FV().serverTimestamp(), ou = o.ultima || {};
    await db.collection("abordados").doc(id).update({ junto: FV().arrayUnion({ id: o.id, nome: o.nome || "", em: u.em, local: u.local || ou.local || "", lat: u.lat == null ? null : u.lat, lon: u.lon == null ? null : u.lon, vtr: u.vtr || "", manual: true, ...(extra || {}) }), atualizadoPor: uid, atualizadoEm: ts });
    await db.collection("abordados").doc(o.id).update({ junto: FV().arrayUnion({ id, nome, em: u.em, local: u.local || ou.local || "", lat: u.lat == null ? null : u.lat, lon: u.lon == null ? null : u.lon, vtr: u.vtr || "", manual: true, ...(extra || {}) }), atualizadoPor: uid, atualizadoEm: ts });
  }
  /* pergunta ao GM quem estava junto (nada marcado de início) */
  function perguntaJuntos(db, id, nome, u, C) {
    return new Promise(res => {
      if (!C.length) return res(0);
      const m = modal("abJuntoM");
      m.innerHTML = `<div class="bx"><h2 style="margin:0 0 4px">Estavam juntos?</h2><div class="mut" style="margin-bottom:8px">Estas pessoas foram abordadas perto daqui, em horário próximo. Marque só quem estava <b>junto</b> com ${esc(nome)} nesta abordagem.</div>
        ${C.map(x => `<label class="cd" style="display:flex;gap:10px;align-items:center;padding:8px 10px;margin:4px 0"><input type="checkbox" data-jc="${esc(x.id)}" style="width:22px;height:22px"><span><b>${esc(x.nome || "")}</b><br><span class="mut">${esc(dh((x.ultima || {}).em))}${(x.ultima || {}).local ? " · " + esc(x.ultima.local) : ""}${(x.ultima || {}).vtr ? " · VTR " + esc(x.ultima.vtr) : ""}</span></span></label>`).join("")}
        <div style="display:flex;gap:8px;margin-top:10px"><button class="b" id="abJcN" style="flex:1">Ninguém estava junto</button><button class="b pri" id="abJcS" style="flex:1">Ligar marcados</button></div></div>`;
      m.hidden = false;
      m.querySelector("#abJcN").onclick = () => { m.hidden = true; m.innerHTML = ""; res(0); };
      m.querySelector("#abJcS").onclick = async () => { const ids = [...m.querySelectorAll("[data-jc]:checked")].map(x => x.dataset.jc); m.hidden = true; m.innerHTML = "";
        let n = 0; for (const oid of ids) { const o = C.find(x => x.id === oid); try { await ligaPar(db, id, nome, u, o); n++; } catch (_) { } } res(n); };
    });
  }
  /* desfaz um vínculo errado (nas duas fichas) */
  async function desfazJunto(db, id, origs) {
    const uid = firebase.auth().currentUser.uid, ts = FV().serverTimestamp();
    for (const j of origs) {
      await db.collection("abordados").doc(id).update({ junto: FV().arrayRemove(j), atualizadoPor: uid, atualizadoEm: ts });
      const o = (await db.collection("abordados").doc(j.id).get()).data() || {};
      const lado = (o.junto || []).filter(k => k.id === id && Math.abs((k.em || 0) - (j.em || 0)) <= 3 * 3600e3);
      if (lado.length) await db.collection("abordados").doc(j.id).update({ junto: FV().arrayRemove(...lado), atualizadoPor: uid, atualizadoEm: ts });
    }
  }

  /* ---------------- App: novo cadastro ---------------- */
  function novo(ctx, pessoaId) {
    const { db, S, toast, posAgora, ruaBairro } = ctx, U = ctx.U || ctx.ME || {}, CEN = !!ctx.central || /central\.html$/.test(location.pathname);   // CEN: cadastro pela Central (local e data digitados, sem GPS)
    const F = { d: {}, frente: "", perfil: "", tats: [], pos: null, local: "", ia: null };
    const m = modal("abNovo");
    m.innerHTML = `<div class="bx">
      <div class="top"><h2>${pessoaId ? "Nova abordagem" : "Novo abordado"}</h2><button class="b" id="abX">Fechar</button></div>
      <div class="priv">${esc(PRIV)}</div>
      <div class="cd"><b>1. Cole os dados da pessoa copiados do sistema</b> <span class="mut">ou leia de um print</span>
        <div class="abPr"><label class="b">📄 Ler de um print da consulta<input type="file" id="abPrint" accept="image/*" hidden></label><span class="mut" id="abPrMsg">O print é lido no próprio aparelho e não é guardado.</span></div>
        <div id="abPrFt" style="display:none"></div>
        <textarea id="abCol" rows="5" placeholder="Nome&#10;FULANO DE TAL&#10;Sexo&#10;…&#10;Data de Nascimento&#10;…&#10;Filiações&#10;…&#10;RG&#10;…&#10;CPF&#10;…&#10;Alcunha / Nome Falso&#10;…"></textarea>
        <button class="b" id="abLer" style="margin-top:6px">Ler os dados colados</button> <span class="mut" id="abLerMsg"></span>
        <div class="g2">
          <div><label>Nome</label><input type="text" id="abNome"></div><div><label>Alcunha / nome falso</label><input type="text" id="abAlc"></div>
          <div><label>Nome social <span class="mut" style="font-weight:400">(pessoa trans ou travesti, se usar)</span></label><input type="text" id="abNSoc"></div>
          <div><label>Sexo</label><input type="text" id="abSexo"></div><div><label>Data de nascimento</label><input type="text" id="abNasc" placeholder="dd/mm/aaaa" inputmode="numeric"></div>
          <div><label>Local de nascimento</label><input type="text" id="abLoc"></div><div><label>RG</label><input type="text" id="abRg"></div>
          <div><label>CPF</label><input type="text" id="abCpf" inputmode="numeric"></div><div><label>Filiação (uma por linha)</label><textarea id="abFil" rows="2"></textarea></div>
        </div>
        <div id="abJa" class="mut" style="margin-top:6px"></div>
      </div>
      <div class="cd"><b>2. Fotos do rosto</b>
        <div class="fts" style="margin-top:8px">
          <div class="ft"><div class="im" id="abFrV">frente</div><div class="abBt"><label class="b">📷 Frente<input type="file" id="abFr" accept="image/*" capture="environment" hidden></label><label class="b">🖼 Galeria<input type="file" id="abFrG" accept="image/*" hidden></label></div></div>
          <div class="ft"><div class="im" id="abPeV">perfil</div><div class="abBt"><label class="b">📷 Perfil<input type="file" id="abPe" accept="image/*" capture="environment" hidden></label><label class="b">🖼 Galeria<input type="file" id="abPeG" accept="image/*" hidden></label></div></div>
        </div>
        <h3>Tatuagens</h3><div id="abTats" class="mut">Nenhuma foto de tatuagem.</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px"><label class="b">📷 Foto de tatuagem<input type="file" id="abTat" accept="image/*" capture="environment" hidden></label><label class="b">🖼 Tatuagem da galeria<input type="file" id="abTatG" accept="image/*" multiple hidden></label></div>
        <p class="mut" style="margin:6px 0 0;font-size:12px">📷 abre a câmera; 🖼 escolhe fotos já tiradas (para quem fotografa na abordagem e cadastra depois).</p>
      </div>
      ${CEN ? `<div class="cd"><b>3. Local e data da abordagem</b> <span class="mut">(cadastro pela Central: digite; deixe em branco se não souber)</span>
        <div class="g2"><div><label>Endereço</label><input type="text" id="abEnd" placeholder="Rua, número, bairro"></div><div><label>Data e hora</label><div style="display:flex;gap:6px"><input type="text" id="abDia" placeholder="dd/mm/aaaa"><input type="text" id="abHora" placeholder="hh:mm" style="max-width:90px"></div></div></div>
        <button class="b" id="abEndB" style="margin-top:6px">Procurar no mapa</button> <span class="mut" id="abGps"></span></div>`
      : `<div class="cd"><b>3. Local e horário da abordagem</b>
        <div class="abModo" style="margin-top:6px"><button class="b on" id="abModoG" type="button">📍 Localização automática</button><button class="b" id="abModoE" type="button">✍ Digitar o endereço</button></div>
        <div id="abBoxG"><div id="abGps" class="mut" style="margin-top:6px">Pegando a localização…</div><button class="b" id="abGpsN" style="margin-top:6px">Pegar de novo</button></div>
        <div id="abBoxE" style="display:none"><label>Endereço da abordagem</label><input type="text" id="abEnd" placeholder="Rua, número, bairro"><button class="b" id="abEndB" style="margin-top:6px">Procurar no mapa</button> <span class="mut" id="abEndM"></span></div>
        <label>Data e hora <span class="mut" style="font-weight:400">(já vem com agora; altere se a abordagem foi antes)</span></label><div style="display:flex;gap:6px"><input type="text" id="abDia" placeholder="dd/mm/aaaa" inputmode="numeric"><input type="text" id="abHora" placeholder="hh:mm" style="max-width:90px" inputmode="numeric"></div></div>`}
      <div class="cd"><b>4. Descrição</b>
        <p class="mut" style="margin:4px 0">A descrição automática sugere o texto das tatuagens e do rosto. <b>Confira e corrija</b> antes de salvar.</p>
        <button class="b pri" id="abIa">Gerar descrição</button> <span class="mut" id="abIaMsg"></span>
        <label>Rosto (para retrato falado) <span class="ia" id="abRoIa" hidden>sugerido pela IA · confira</span></label><textarea id="abRo" rows="5"></textarea>
        <div id="abTatsD"></div>
      </div>
      <div class="cd"><b>Informações criminais (SC)</b> <span class="mut">(opcional: cole o relatório de consulta da pessoa no SISP)</span>
        ${pessoaId ? '<p class="mut" style="margin:4px 0">Se colar, entram só os registros novos; o que já está na ficha não se repete.</p>' : ""}
        <textarea id="abNSispT" rows="4" placeholder="Copie a lista de registros (APF, BO…) e cole aqui"></textarea>
        <button class="b" id="abNSispL" type="button" style="margin-top:6px">Ler relatório</button><div id="abNSispP"></div></div>
      <div class="cd"><b>Observações</b> <span class="mut">(opcional: comportamento, veículo, com quem estava, informações de inteligência…)</span><textarea id="abObs" rows="3" maxlength="2000"></textarea></div>
      <label style="display:flex;gap:8px;align-items:flex-start;font-size:14px;color:#0b1b3f;font-weight:500"><input type="checkbox" id="abConf" style="width:22px;height:22px;flex:none;margin-top:1px"> Conferi os dados, as fotos e as descrições.</label>
      <div class="err" id="abErr"></div>
      <button class="b ok" id="abSalvar" style="width:100%;min-height:50px;font-size:16px">Salvar cadastro</button>
    </div>`;
    const $ = s => m.querySelector(s);
    $("#abX").onclick = () => { if ((F.frente || F.tats.length || $("#abNome").value) && !confirm("Sair sem salvar o cadastro?")) return; m.hidden = true; m.innerHTML = ""; };
    const preenche = d => { $("#abNome").value = d.nome || ""; $("#abAlc").value = d.alcunha || ""; $("#abNSoc").value = d.nomeSocial || ""; if (d.obsExtra && $("#abObs") && !$("#abObs").value.includes(d.obsExtra)) $("#abObs").value = ($("#abObs").value ? $("#abObs").value + "\n" : "") + d.obsExtra; $("#abSexo").value = d.sexo || ""; $("#abNasc").value = d.nasc || ""; $("#abLoc").value = d.localNasc || ""; $("#abRg").value = d.rg || ""; $("#abCpf").value = d.cpf ? fmtCPF(d.cpf) : ""; $("#abFil").value = (d.filiacao || []).join("\n"); };
    /* print da consulta de pessoas: lido no aparelho (lerprint.js); preenche só o que achou e oferece a foto do print como foto de frente */
    $("#abPrint").onchange = async e => {
      const f = e.target.files && e.target.files[0]; e.target.value = ""; if (!f) return; const st = $("#abPrMsg"), box = $("#abPrFt");
      try {
        if (!window.GMI_LERPRINT) await new Promise((ok, erro) => { const x = document.createElement("script"); x.src = "lerprint.js?v=20261227a"; x.onload = ok; x.onerror = () => erro(new Error("leitor")); document.head.appendChild(x); });
        const r = await GMI_LERPRINT.ler(f, t => st.textContent = t), d = r.dados, n = Object.keys(d).filter(k => k !== "ufMun").length;
        if (!n) { st.innerHTML = '<span style="color:#b91c1c">Não achei os dados nesse print. Confira se aparecem Nome, CPF e Data de nascimento, ou cole o texto.</span>'; return; }
        const at = { nome: $("#abNome").value, alcunha: $("#abAlc").value, sexo: $("#abSexo").value, nasc: $("#abNasc").value, localNasc: $("#abLoc").value, rg: $("#abRg").value, cpf: so($("#abCpf").value), filiacao: $("#abFil").value.split("\n").filter(Boolean) };
        preenche({ ...at, ...d, filiacao: d.filiacao && d.filiacao.length ? d.filiacao : at.filiacao });
        if (d.ufMun) { const o = $("#abObs"); if (!/UF\/Município/.test(o.value)) o.value = (o.value ? o.value + "\n" : "") + "UF/Município (consulta): " + d.ufMun; }
        st.innerHTML = `<b style="color:#15803d">${n} campo(s) lido(s) do print.</b> <b>Confira</b> abaixo: a leitura pode errar letra ou número.`;
        if (r.foto && !F.frente) { box.style.display = "flex"; box.innerHTML = `<img src="${r.foto}" alt=""><div style="flex:1"><b>Foto achada no print.</b><div class="mut" style="font-size:12px">Use como foto de frente se for a pessoa abordada (serve para o reconhecimento facial).</div><button class="b ok" id="abPrUsa" style="margin-top:6px;min-height:34px;font-size:13px">Usar como foto de frente</button> <button class="b" id="abPrNao" style="margin-top:6px;min-height:34px;font-size:13px">Não usar</button></div>`;
          $("#abPrUsa").onclick = () => { F.frente = r.foto; $("#abFrV").innerHTML = `<img src="${r.foto}" alt="">`; box.style.display = "none"; box.innerHTML = ""; };
          $("#abPrNao").onclick = () => { box.style.display = "none"; box.innerHTML = ""; }; }
        procuraCPF();
      } catch (x) { st.innerHTML = '<span style="color:#b91c1c">Não consegui ler o print (' + esc(x.message || x) + '). Cole o texto ou tente de novo com internet.</span>'; }
    };
    /* SISP no cadastro novo e na nova abordagem (28/12): mesma leitura da ficha; só é guardado ao salvar o cadastro */
    $("#abNSispL").onclick = () => { const P = $("#abNSispP"), t = $("#abNSispT").value; F.sisp = null;
      if (!t.trim()) { P.innerHTML = ""; return; }
      const lido = sispLer(t, $("#abNome").value);
      if (!lido.total) { P.innerHTML = '<p class="err">Não achei registros no texto colado. Copie a lista inteira do SISP (com "Registro", "Data da Abertura"…).</p>'; return; }
      F.sisp = lido;
      P.innerHTML = `${lido.alvoConfere || !$("#abNome").value.trim() ? "" : '<p class="err">⚠ O nome do relatório não parece o do cadastro. Confira antes de salvar.</p>'}
        <p class="mut" style="margin:6px 0 2px">${lido.total} registro(s) lidos; ${lido.itens.length} como autor ou suspeito${lido.adol ? ` (${lido.adol} como adolescente ficaram de fora – ECA)` : ""}. Vai junto ao salvar o cadastro. Só data, tipo e fatos são guardados; nomes de outras pessoas não.</p>
        ${sispHtml({ itens: lido.itens, por: U.nome || "", em: Date.now() }).replace(/<div class="mut" style="font-size:12px[^]*?<\/div><\/div>$/, "</div>")}`; };
    $("#abNSispT").oninput = () => { if (F.sisp) { F.sisp = null; $("#abNSispP").innerHTML = '<p class="mut">Texto alterado: toque em "Ler relatório" de novo.</p>'; } };
    $("#abLer").onclick = () => { const d = ler($("#abCol").value), n = Object.keys(d).length; $("#abLerMsg").textContent = n ? n + " campo(s) lido(s). Confira abaixo." : "Não reconheci os dados. Copie com os rótulos (Nome, Sexo, Data de Nascimento…)."; if (n) { preenche(d); procuraCPF(); } };
    let jaId = pessoaId || null;
    if (pessoaId) (async () => { try { const x = (await db.collection("abordados").doc(pessoaId).get()).data() || {};
      preenche({ nome: x.nome, alcunha: x.alcunha, sexo: x.sexo, nasc: x.nasc, localNasc: x.localNasc, rg: x.rg, cpf: x.cpf, filiacao: x.filiacao });
      if (x.rosto) $("#abRo").value = x.rosto; $("#abJa").innerHTML = `<b style="color:#15803d">Nova abordagem na ficha de ${esc(x.nome || "")}</b> (${esc(x.nAbordagens || 1)} abordagem(ns)). Acrescente o local, o que mudou e fotos novas; fotos repetidas são descartadas e o sistema escolhe as melhores.`;
      const c1 = m.querySelector("#abCol"); if (c1) { c1.style.display = "none"; $("#abLer").style.display = "none"; $("#abLerMsg").style.display = "none"; const t1 = c1.closest(".cd").querySelector("b"); if (t1) t1.textContent = "1. Dados da pessoa (confira e atualize se mudou algo)"; } } catch (e) { } })();
    async function procuraCPF() {
      if (pessoaId) return;
      const c = so($("#abCpf").value); jaId = null; $("#abJa").textContent = ""; if (c.length !== 11) return;
      try { const q = await db.collection("abordados").where("cpf", "==", c).limit(1).get(); if (!q.empty) { jaId = q.docs[0].id; const x = q.docs[0].data(); $("#abJa").innerHTML = `<b style="color:#b45309">Já cadastrado</b> (${esc(x.nAbordagens || 1)} abordagem(ns), última em ${esc(dh(x.ultima && x.ultima.em))}). Ao salvar, esta abordagem, as fotos novas e as tatuagens novas entram na mesma ficha.`; } } catch (e) { }
    }
    $("#abCpf").addEventListener("change", procuraCPF);
    const foto = (inp, campo, vis) => { $(inp).onchange = async e => { const f = e.target.files && e.target.files[0]; if (!f) return; F[campo] = await reduz(f, 1100, .8); $(vis).innerHTML = F[campo] ? `<img src="${F[campo]}" alt="">` : "não abriu"; e.target.value = ""; }; };
    /* data e hora: o teclado numérico do celular não tem "/" nem ":"; as barras e os dois-pontos entram sozinhos */
    const mascara = (el, fmt) => { if (!el) return; el.setAttribute("inputmode", "numeric"); el.addEventListener("input", () => { const d = el.value.replace(/\D/g, ""); el.value = fmt(d); }); };
    mascara($("#abDia"), d => d.slice(0, 8).replace(/^(\d{2})(\d)/, "$1/$2").replace(/^(\d{2})\/(\d{2})(\d)/, "$1/$2/$3"));
    mascara($("#abHora"), d => d.slice(0, 4).replace(/^(\d{2})(\d)/, "$1:$2"));
    /* data e hora já preenchidas com o momento do cadastro (28/12); o GM altera se a abordagem foi antes */
    { const h = new Date(), p2 = n => String(n).padStart(2, "0"); if (!$("#abDia").value) $("#abDia").value = `${p2(h.getDate())}/${p2(h.getMonth() + 1)}/${h.getFullYear()}`; if (!$("#abHora").value) $("#abHora").value = `${p2(h.getHours())}:${p2(h.getMinutes())}`; }
    foto("#abFr", "frente", "#abFrV"); foto("#abPe", "perfil", "#abPeV"); foto("#abFrG", "frente", "#abFrV"); foto("#abPeG", "perfil", "#abPeV");
    function desenhaTats() {
      $("#abTats").innerHTML = F.tats.length ? F.tats.map((t, i) => `<div class="tat"><div class="im"><img src="${t.img}" alt=""></div><div style="flex:1"><label style="margin-top:0">Parte do corpo</label><input type="text" data-tl="${i}" value="${esc(t.local)}" placeholder="ex.: antebraço direito"><button class="b" data-tx="${i}" style="margin-top:6px;min-height:34px;font-size:13px">Remover</button></div></div>`).join("") : "Nenhuma foto de tatuagem.";
      $("#abTatsD").innerHTML = F.tats.map((t, i) => `<label>Tatuagem ${i + 1}${t.local ? " – " + esc(t.local) : ""} ${t.ia ? '<span class="ia">sugerido pela IA · confira</span>' : ""}</label><textarea data-td="${i}" rows="3">${esc(t.descricao)}</textarea>`).join("");
    }
    $("#abTat").onchange = $("#abTatG").onchange = async e => { for (const f of Array.from(e.target.files || [])) { const img = await reduz(f, 1100, .8); if (img) F.tats.push({ img, local: "", descricao: "", ia: "" }); } desenhaTats(); e.target.value = ""; };
    m.addEventListener("input", e => { const l = e.target.closest("[data-tl]"), d = e.target.closest("[data-td]"); if (l) F.tats[+l.dataset.tl].local = l.value; if (d) F.tats[+d.dataset.td].descricao = d.value; });
    m.addEventListener("click", e => { const x = e.target.closest("[data-tx]"); if (x && confirm("Remover esta foto de tatuagem?")) { F.tats.splice(+x.dataset.tx, 1); desenhaTats(); } });
    async function gps() {
      $("#abGps").textContent = "Pegando a localização…";
      try { const p = posAgora ? await posAgora() : await new Promise((r, j) => navigator.geolocation.getCurrentPosition(x => r({ lat: x.coords.latitude, lon: x.coords.longitude, acc: x.coords.accuracy }), j, { enableHighAccuracy: true, timeout: 15000 }));
        if (!p) throw new Error("sem GPS"); F.pos = { lat: p.lat, lon: p.lon, acc: Math.round(p.acc || 0) };
        $("#abGps").innerHTML = `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)} (±${F.pos.acc || "?"} m)`;
        if (ruaBairro) { try { const r = await ruaBairro(p.lat, p.lon); F.local = typeof r === "string" ? r : [r && r.rua, r && r.bairro].filter(Boolean).join(", "); if (F.local) $("#abGps").innerHTML = esc(F.local) + `<br><span style="font-size:12px">${p.lat.toFixed(5)}, ${p.lon.toFixed(5)} (±${F.pos.acc || "?"} m)</span>`; } catch (e) { } }
      } catch (e) { F.pos = null; $("#abGps").innerHTML = '<span style="color:#b91c1c">Não consegui a localização. Ligue o GPS e toque em “Pegar de novo”.</span>'; }
    }
    /* no app: o GM escolhe entre a localização automática (padrão) e o endereço digitado (cadastro feito depois, em outro lugar) */
    F.modo = CEN ? "end" : "gps";
    const modo = md => { F.modo = md; $("#abModoG").classList.toggle("on", md === "gps"); $("#abModoE").classList.toggle("on", md === "end");
      $("#abBoxG").style.display = md === "gps" ? "" : "none"; $("#abBoxE").style.display = md === "end" ? "" : "none";
      F.pos = null; F.local = ""; if (md === "gps") gps(); else { $("#abEndM").textContent = "digite e toque em “Procurar no mapa” (ou salve só com o texto)"; $("#abEnd").focus(); } };
    if (!CEN) { $("#abGpsN").onclick = gps; $("#abModoG").onclick = () => modo("gps"); $("#abModoE").onclick = () => modo("end"); gps(); }
    $("#abEndB").onclick = async () => {
      const st = $("#abEndM") || $("#abGps"), q = $("#abEnd").value.trim(); if (!q) return; st.textContent = "Procurando…";
      try { const r = await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=3&countrycodes=br&accept-language=pt-BR&q=" + encodeURIComponent(q + ", Itajaí, SC")); const j = await r.json();
        const x = (j || []).find(y => +y.lat > -26.99 && +y.lat < -26.83 && +y.lon > -48.80 && +y.lon < -48.58);
        if (x) { F.pos = { lat: +x.lat, lon: +x.lon, acc: null }; F.local = q; st.innerHTML = `achado: ${(+x.lat).toFixed(5)}, ${(+x.lon).toFixed(5)} · <a href="https://www.google.com/maps?q=${x.lat},${x.lon}" target="_blank" rel="noopener">conferir</a>`; }
        else { F.pos = null; st.textContent = "Não achei em Itajaí; o endereço fica salvo como texto."; }
      } catch (e) { st.textContent = "Sem resposta do mapa; o endereço fica salvo como texto."; }
    };
    $("#abIa").onclick = async () => {
      const fotos = []; if (F.frente) fotos.push({ tipo: "frente", img: F.frente }); if (F.perfil) fotos.push({ tipo: "perfil", img: F.perfil }); F.tats.forEach(t => fotos.push({ tipo: "tatuagem", local: t.local, img: t.img }));
      if (!fotos.length) { $("#abIaMsg").textContent = "Tire as fotos primeiro."; return; }
      const b = $("#abIa"); b.disabled = true; $("#abIaMsg").textContent = "Gerando… (pode levar até 1 minuto)";
      try { const r = await chamar("abordadoDescrever", { fotos }); F.ia = r;
        if (r.rosto && (F.frente || F.perfil)) { $("#abRo").value = r.rosto; F.rostoIA = r.rosto; $("#abRoIa").hidden = false; }
        (r.tatuagens || []).forEach((t, i) => { if (!F.tats[i]) return; F.tats[i].descricao = t.descricao; F.tats[i].ia = t.descricao; if (!F.tats[i].local && t.local) F.tats[i].local = t.local; });
        desenhaTats(); $("#abIaMsg").textContent = "Pronto. Confira e corrija o que precisar.";
      } catch (e) { $("#abIaMsg").textContent = "Não foi possível: " + e.message; }
      b.disabled = false;
    };
    $("#abSalvar").onclick = async () => {
      const err = $("#abErr"); err.textContent = "";
      const nome = limpa($("#abNome").value).toUpperCase(), cpf = so($("#abCpf").value);
      if (!nome) { err.textContent = "Falta o nome."; return; }
      if (cpf && cpf.length !== 11) { err.textContent = "O CPF precisa ter 11 números."; return; }
      if (!F.frente && !CEN && !pessoaId) { err.textContent = "Tire a foto de frente do rosto."; return; }
      if (!F.frente && CEN && !pessoaId && !confirm("Salvar sem foto de frente? (sem ela a pessoa não entra no reconhecimento facial)")) return;
      { if (F.modo === "end") F.local = $("#abEnd").value.trim() || F.local || ""; const dm = $("#abDia").value.match(/(\d{2})\/?(\d{2})\/?(\d{4})/), hm = $("#abHora").value.match(/(\d{1,2}):?(\d{2})/);
        if ($("#abDia").value.trim() && !dm) { err.textContent = "Data no formato dd/mm/aaaa."; return; }
        if (!$("#abDia").value.trim() && hm) { const h = new Date(); h.setHours(+hm[1], +hm[2], 0, 0); F.quando = h.getTime(); }
        else F.quando = dm ? new Date(+dm[3], +dm[2] - 1, +dm[1], hm ? +hm[1] : 12, hm ? +hm[2] : 0).getTime() : null;
        if (F.quando && F.quando > Date.now() + 10 * 60000) { err.textContent = "A data e hora não podem ser no futuro."; return; } }
      if (F.tats.some(t => !limpa(t.descricao))) { err.textContent = "Descreva todas as tatuagens (ou gere a descrição)."; return; }
      if (!$("#abConf").checked) { err.textContent = "Marque que conferiu os dados."; return; }
      if (!CEN && !F.pos && !F.local && !confirm("Salvar sem a localização da abordagem?")) return;
      if (cpf && jaId === null) await procuraCPF();
      const b = $("#abSalvar"); b.disabled = true; b.textContent = "Salvando…";
      try {
        const uid = firebase.auth().currentUser.uid, ts = FV().serverTimestamp(), ref = jaId ? db.collection("abordados").doc(jaId) : db.collection("abordados").doc(), bt = db.batch();
        const fid = () => ref.collection("fotos").doc();
        const fotos = {}, tats = [];
        /* foto vai para o Storage (com o login); sem internet fica no banco como antes. As gravações esperam os envios antes do commit. */
        const envios = [];
        const gravaFoto = (tipo, img, extra) => { const r = fid(); envios.push(GMI.FOTOS.guardar(ref.id, r.id, img).then(o => bt.set(r, { uid, tipo, ...o, em: Date.now(), ...(extra || {}) }))); return r.id; };
        const hsAnt = jaId ? (((await ref.get()).data() || {}).fotoHashes || {}) : {}, hs = {};
        { const ok = await semRepetidas(hsAnt, [F.frente ? { img: F.frente, k: "frente" } : null, F.perfil ? { img: F.perfil, k: "perfil" } : null, ...F.tats.map((t, i) => ({ img: t.img, k: "t" + i }))]);
          const fica = new Set(ok.map(o => o.k)); if (!fica.has("frente")) F.frente = ""; if (!fica.has("perfil")) F.perfil = ""; F.tats = F.tats.filter((t, i) => fica.has("t" + i)); F._h = Object.fromEntries(ok.map(o => [o.k, o.hash])); }
        const gravaFotoH = (k, tipo, img, extra) => { const id = gravaFoto(tipo, img, extra); if (F._h[k]) hs[id] = F._h[k]; return id; };
        const notaNova = F.frente ? await notaFoto(F.frente) : -1;
        if (F.frente) fotos.frente = gravaFotoH("frente", "frente", F.frente, { nota: notaNova }); if (F.perfil) fotos.perfil = gravaFotoH("perfil", "perfil", F.perfil, { nota: await notaFoto(F.perfil) });
        F.tats.forEach((t, i) => tats.push({ fid: gravaFotoH("t" + i, "tatuagem", t.img, { local: limpa(t.local) }), local: limpa(t.local), descricao: limpa(t.descricao), descricaoIA: t.ia || "", em: Date.now(), por: uid }));
        const ab = { em: ts, uid, gm: U.nome || "", vtr: (S && !S.fim && S.viatura) || "", turnoId: (S && !S.fim && S.turnoId) || "", lat: F.pos ? F.pos.lat : null, lon: F.pos ? F.pos.lon : null, acc: F.pos ? F.pos.acc : null, local: F.local || "", ...(CEN ? { origem: "central", quando: F.quando || null } : F.quando ? { quando: F.quando, posterior: true } : {}), ...(!CEN && F.modo === "end" ? { localDigitado: true } : {}), ...(U.externo ? { externo: true, forca: (GMI.FORCAS || {})[U.forca] || U.forca || "" } : {}) };
        bt.set(ref.collection("abordagens").doc(), ab);
        const dados = { nome, nomeSocial: limpa($("#abNSoc").value).toUpperCase(), nomeBusca: busca(nome + " " + $("#abAlc").value + " " + $("#abNSoc").value), sexo: limpa($("#abSexo").value), nasc: limpa($("#abNasc").value), localNasc: limpa($("#abLoc").value), rg: limpa($("#abRg").value), cpf, alcunha: limpa($("#abAlc").value),
          filiacao: $("#abFil").value.split(/\n/).map(limpa).filter(Boolean), rosto: limpa($("#abRo").value),
          ...(String($("#abObs").value || "").trim() ? { observacoes: String($("#abObs").value).trim().slice(0, 2000) } : {}), rostoIA: F.rostoIA || "", iaModelo: (F.ia && F.ia.modelo) || "",
          ultima: { em: F.quando || Date.now(), local: F.local || "", lat: ab.lat, lon: ab.lon, vtr: ab.vtr, gm: ab.gm }, atualizadoPor: uid, atualizadoEm: ts };
        if (!F.sisp && $("#abNSispT").value.trim()) { $("#abNSispL").click(); }
        if (F.sisp) dados.sisp = { itens: F.sisp.itens, total: F.sisp.total, em: Date.now(), por: U.nome || "", porUid: uid };
        if (jaId) {
          const ant = (await ref.get()).data() || {}, upd = { ...dados, nAbordagens: FV().increment(1), tatuagens: (ant.tatuagens || []).concat(tats) };
          for (const k of ["sexo", "nasc", "localNasc", "rg", "alcunha", "rosto"]) if (!upd[k]) delete upd[k];
          if (upd.observacoes && ant.observacoes) upd.observacoes = (ant.observacoes + "\n\n" + new Date().toLocaleDateString("pt-BR") + ": " + upd.observacoes).slice(-4000);
          if (!upd.filiacao.length) delete upd.filiacao;
          if (upd.sisp) { const J = sispJunta(ant.sisp, upd.sisp); upd.sisp = { ...upd.sisp, itens: J.itens, total: Math.max(upd.sisp.total || 0, (ant.sisp && ant.sisp.total) || 0) }; }
          /* foto principal: a da abordagem mais recente passa a ser a principal (a aparência muda com o tempo), a não ser que esteja ruim
             (nota < 35 ou print de tela) ou que a principal tenha sido escolhida à mão. Antes a nova era comparada com a nota do reconhecimento
             da antiga (outra escala) e quase nunca entrava. A que sair vai para as anteriores. */
          const af = ant.fotos || {}, nova = { ...af };
          if (fotos.frente && (!af.frente || (!ant.fotosPrincipalManual && notaNova >= 35 && !(await pareceTela(F.frente))))) nova.frente = fotos.frente; if (fotos.perfil) nova.perfil = fotos.perfil;
          upd.fotos = nova; const sai = [fotos.frente !== nova.frente ? fotos.frente : af.frente !== nova.frente ? af.frente : "", fotos.perfil && af.perfil ? af.perfil : ""].filter(x => x && x !== nova.frente);
          if (sai.length) upd.fotosAnteriores = FV().arrayUnion(...sai);
          for (const [k, v] of Object.entries(hs)) upd["fotoHashes." + k] = v;
          bt.update(ref, upd);
        } else bt.set(ref, { ...dados, fotos, tatuagens: tats, nAbordagens: 1, criadoPor: uid, criadoEm: ts, criadoNome: U.nome || "", fotoHashes: hs });
        await Promise.all(envios);
        /* sem internet: o banco guarda no aparelho e envia sozinho quando a conexão voltar (mesmo se fechar o app); não dá para esperar a confirmação */
        if (!navigator.onLine) { bt.commit().catch(e => console.error("cadastro guardado sem internet não subiu: " + (e.code || e.message))); registra(db, jaId ? "edicao" : "cadastro", ref.id);
          m.hidden = true; m.innerHTML = ""; (toast || alert)("Sem internet: cadastro guardado no aparelho. Ele sobe sozinho (com as fotos) quando a internet voltar — abra o app de novo com sinal."); return; }
        await bt.commit(); registra(db, jaId ? "edicao" : "cadastro", ref.id);
        const nj = await perguntaJuntos(db, ref.id, nome, dados.ultima, await sugereJuntos(db, ref.id, dados.ultima));
        m.hidden = true; m.innerHTML = ""; (toast || alert)((jaId ? "Abordagem registrada na ficha que já existia." : "Cadastro salvo.") + (nj ? ` Ligado a ${nj} pessoa(s) abordada(s) junto.` : ""));
      } catch (e) { err.textContent = "Não foi possível salvar: " + (e.code || e.message); b.disabled = false; b.textContent = "Salvar cadastro"; }
    };
  }

  /* ---------------- lista e ficha (app e Central) ---------------- */
  const AV = {};
  /* miniatura da foto principal (96×120, ~5 KB) guardada na própria ficha: a lista abre rápido e funciona sem internet */
  const fazMini = src => new Promise(ok => { const i = new Image(); i.onload = () => { const c = document.createElement("canvas"); c.width = 96; c.height = 120; const g = c.getContext("2d"), k = Math.max(96 / i.width, 120 / i.height), w = i.width * k, h = i.height * k; g.drawImage(i, (96 - w) / 2, (120 - h) / 3, w, h); ok(c.toDataURL("image/jpeg", 0.72)); }; i.onerror = () => ok(""); i.src = src; });
  async function avatar(db, id, fid, el) {
    if (!fid) return; const k = id + "/" + fid;
    try { if (!AV[k]) AV[k] = (await GMI.FOTOS.preencher((await db.collection("abordados").doc(id).collection("fotos").doc(fid).get()).data())).img; if (AV[k] && el && el.isConnected) el.innerHTML = `<img src="${AV[k]}" alt="">`; } catch (e) { }   // foto sem imagem (ex.: Storage indisponível): não põe src="undefined"
  }
  /* ---------------- ligar à mão "abordado junto com" (e sugerir quem foi citado nas observações) ---------------- */
  let TODOS = null;
  async function todos(db) { if (!TODOS) TODOS = (await db.collection("abordados").get()).docs.map(d => ({ id: d.id, ...d.data() })); return TODOS; }
  /* nomes de outras fichas citados no texto: nome com 3 palavras ou mais inteiro no texto (ou 2 palavras, se só uma ficha tiver esse nome) */
  function citados(L, id, texto, ja) {
    const t = " " + busca(texto || "") + " "; if (t.trim().length < 5) return [];
    const R = L.filter(y => y.id !== id && !ja.has(y.id) && y.nome && busca(y.nome).split(" ").length >= 2 && t.includes(" " + busca(y.nome) + " "));
    return R.filter(y => busca(y.nome).split(" ").length >= 3 || R.filter(z => busca(z.nome) === busca(y.nome)).length === 1).slice(0, 5);
  }
  async function ligarJunto(db, id, x, o) {
    const u = x.ultima || {}, uid = firebase.auth().currentUser.uid, em = u.em || Date.now();
    const item = (p, q) => ({ id: p.id, nome: p.nome || "", em, local: (q.ultima || {}).local || u.local || "", lat: u.lat == null ? null : u.lat, lon: u.lon == null ? null : u.lon, vtr: u.vtr || "", manual: true });
    await db.collection("abordados").doc(id).update({ junto: FV().arrayUnion(item(o, o)), atualizadoPor: uid, atualizadoEm: FV().serverTimestamp() });
    await db.collection("abordados").doc(o.id).update({ junto: FV().arrayUnion(item({ id, nome: x.nome }, x)), atualizadoPor: uid, atualizadoEm: FV().serverTimestamp() });
  }

  /* foto em tela cheia: toque na foto para ampliar (dá para dar zoom com dois dedos); toque de novo ou em Fechar para sair */
  function zoom(src) {
    if (!src) return; let z = document.getElementById("abZoom"); if (z) z.remove();
    z = document.createElement("div"); z.id = "abZoom";
    z.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.92);display:flex;align-items:center;justify-content:center;overflow:auto;touch-action:pinch-zoom";
    z.innerHTML = `<img src="${src}" alt="" style="max-width:100%;max-height:100%;object-fit:contain;touch-action:pinch-zoom"><button type="button" style="position:fixed;top:max(12px,env(safe-area-inset-top));right:12px;border:0;border-radius:10px;padding:10px 14px;font:700 15px system-ui;background:#fff;color:#0b1b3f">Fechar</button>`;
    z.onclick = () => z.remove(); document.body.appendChild(z);
  }
  /* liga o zoom em todas as fotos de um bloco */
  const comZoom = el => el.querySelectorAll(".im img, .tat img, img[data-zoom]").forEach(i => { i.style.cursor = "zoom-in"; i.onclick = e => { e.stopPropagation(); zoom(i.src); }; });

  function lista(ctx, el) {
    const { db } = ctx; estilo(); let L = [], q = "";
    el.innerHTML = `<div class="abL"><input type="search" placeholder="Buscar por nome, alcunha, CPF ou tatuagem" id="abQ">
      <div class="mt" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0"><button type="button" class="b" id="abOff" style="min-height:32px;font-size:12.5px">📥 Guardar para usar sem internet</button><span id="abOffSt"></span></div>
      <div id="abLs" class="mt">Carregando…</div></div>`;
    const ls = el.querySelector("#abLs");
    /* sem internet: a lista e a busca já ficam guardadas no aparelho (cópia do banco); este botão guarda também as abordagens de cada ficha.
       As fotos grandes não vão (seria pesado): sem sinal, aparece a miniatura da foto principal. */
    const offK = "gmiAbdOff", offSt = el.querySelector("#abOffSt"), mostraOff = () => { let t = 0; try { t = +localStorage.getItem(offK) || 0; } catch (e) { }
      offSt.textContent = (navigator.onLine ? "" : "Sem internet: mostrando a cópia guardada. ") + (t ? "Guardado em " + new Date(t).toLocaleString("pt-BR") : "Ainda não guardado neste aparelho."); };
    mostraOff(); window.addEventListener("online", mostraOff); window.addEventListener("offline", mostraOff);
    el.querySelector("#abOff").onclick = async e => { const b = e.target; if (!navigator.onLine) { alert("Precisa de internet para guardar."); return; } b.disabled = true;
      try { const L0 = L.length ? L : (await db.collection("abordados").get()).docs.map(d => ({ id: d.id })); let i = 0;
        for (const x of L0) { i++; if (i % 20 === 0) offSt.textContent = `Guardando… ${i}/${L0.length}`; await db.collection("abordados").doc(x.id).collection("abordagens").orderBy("em", "desc").limit(100).get().catch(() => { }); }
        try { localStorage.setItem(offK, String(Date.now())); } catch (e2) { } mostraOff(); }
      catch (e2) { offSt.textContent = "Não foi possível guardar: " + (e2.code || e2.message); } b.disabled = false; };
    function desenha() {
      const t = busca(q), d = so(q);
      const R = L.filter(x => !t || (x.nomeBusca || busca(x.nome)).includes(t) || (d.length >= 3 && String(x.cpf || "").includes(d)) || (x.tatuagens || []).some(z => busca(z.descricao + " " + z.local).includes(t)) || (t.length >= 4 && busca(x.observacoes || "").includes(t)));
      ls.innerHTML = R.length ? R.slice(0, 200).map(x => `<div class="row" data-ab="${esc(x.id)}"><div class="av" data-av="${esc(x.id)}"></div><div style="flex:1;min-width:0"><div class="nm">${esc(x.nome)}${x.nomeSocial ? ` <span class="mt">(nome social: ${esc(x.nomeSocial)})</span>` : ""}${x.alcunha ? ` <span class="mt">“${esc(x.alcunha)}”</span>` : ""}</div>
        <div class="mt">${esc([x.nasc ? x.nasc + (idade(x.nasc) ? " (" + idade(x.nasc) + ")" : "") : "", x.cpf ? "CPF " + fmtCPF(x.cpf) : "", (x.tatuagens || []).length ? (x.tatuagens.length + " tatuagem(ns)") : ""].filter(Boolean).join(" · "))}</div>
        <div class="mt">${esc((x.nAbordagens || 1) + " abordagem(ns) · última " + dh(x.ultima && x.ultima.em) + (x.ultima && x.ultima.local ? " · " + x.ultima.local : ""))}</div></div></div>`).join("") : `<div class="mt" style="padding:8px">${L.length ? "Nada encontrado." : "Nenhum abordado cadastrado ainda."}</div>`;
      ls.querySelectorAll("[data-av]").forEach(a => { const x = L.find(y => y.id === a.dataset.av); if (!x || !x.fotos) return;
        if (x.mini && x.miniFid === x.fotos.frente) a.innerHTML = `<img src="${x.mini}" alt="">`; else avatar(db, x.id, x.fotos.frente, a); });
    }
    el.querySelector("#abQ").addEventListener("input", e => { q = e.target.value; desenha(); });
    el.addEventListener("click", e => { const r = e.target.closest("[data-ab]"); if (r) ficha(ctx, r.dataset.ab); });
    const off = db.collection("abordados").orderBy("atualizadoEm", "desc").limit(1000).onSnapshot(s => { L = s.docs.map(d => ({ id: d.id, ...d.data() })); TODOS = L; desenha(); }, e => { ls.innerHTML = `<div class="err" style="color:#b91c1c">Sem acesso: ${esc(e.code || e.message)}</div>`; });
    return off;
  }
  /* Informações criminais de SC (28/12): o GM ou a Central cola o relatório de consulta do SISP e o sistema guarda só os registros
     em que esta pessoa aparece como autor, suspeito ou conduzido: data, tipo e fatos. Nomes de vítimas, testemunhas e outros
     envolvidos NÃO são guardados (LGPD), nem os registros como vítima/comunicante. Registros como adolescente (ECA, art. 143) ficam de fora.
     Fica só no Firestore, na própria ficha (abordados/{id}.sisp). */
  const SISP_PAPEL = /\b(AUTOR|CONDUZIDO|SUSPEITO|INDICIADO|AUTUADO|INVESTIGADO)\b/, SISP_ADOL = /ADOLESCENTE/;
  const SISP_ART = { "CP": { 121: "Homicídio", 129: "Lesão corporal", 147: "Ameaça", 148: "Sequestro e cárcere privado", 150: "Violação de domicílio", 155: "Furto", 157: "Roubo", 158: "Extorsão", 163: "Dano", 171: "Estelionato", 180: "Receptação", 213: "Estupro", 217: "Estupro de vulnerável", 288: "Associação criminosa", 299: "Falsidade ideológica", 307: "Falsa identidade", 329: "Resistência", 330: "Desobediência", 331: "Desacato" },
    "Lei de Drogas": { 28: "Posse de droga para uso", 33: "Tráfico de drogas", 35: "Associação para o tráfico" }, "Maria da Penha": { 24: "Descumprimento de medida protetiva" },
    "Desarmamento": { 12: "Posse irregular de arma", 14: "Porte ilegal de arma", 16: "Arma de uso restrito" }, "CTB": { 303: "Lesão corporal no trânsito", 305: "Fuga do local do acidente", 306: "Embriaguez ao volante", 308: "Racha", 309: "Dirigir sem habilitação" }, "Contravenções": { 21: "Vias de fato", 42: "Perturbação do sossego" } };
  const SISP_LEI = [[/2\.?848|Código Penal/i, "CP"], [/11\.?343/, "Lei de Drogas"], [/11\.?340/, "Maria da Penha"], [/10\.?826/, "Desarmamento"], [/9\.?503/, "CTB"], [/3\.?688/, "Contravenções"], [/8\.?069/, "ECA"]];
  function sispTipo(h) { const b = busca(h); return /PRISAO EM FLAGRANTE/.test(b) ? "Prisão em flagrante" : /TERMO CIRCUNSTANCIADO/.test(b) ? "TC" : /INQUERITO/.test(b) ? "Inquérito" : /MANDADO/.test(b) ? "Mandado" : /BO\b|BOLETIM/.test(b) ? "BO" : String(h).trim().slice(0, 40); }
  function sispEnq(l) { const m = String(l).match(/Art\.?\s*(\d+[-A-Z]*)\s*(.*)$/i); if (!m) return null; const lei = (SISP_LEI.find(([re]) => re.test(m[2])) || [])[1] || "";
    const nome = lei && SISP_ART[lei] ? SISP_ART[lei][parseInt(m[1], 10)] : ""; return nome ? nome + ` (${lei} art. ${m[1]})` : (lei ? `${lei} art. ${m[1]}` : `art. ${m[1]}`); }
  /* lê o texto colado: cada registro tem o tipo, "Registro", "Data da Abertura", "Unidade", "Envolvidos" e "Fatos Ocorridos" ou "Enquadramento Legal" */
  function sispLer(txt, nomeFicha) {
    const L = String(txt || "").split(/\r?\n/).map(l => l.trim()).filter(Boolean), regs = [];
    for (let i = 0; i < L.length; i++) if (/^Registro$/i.test(L[i]) && i > 0) regs.push(i);
    const E = regs.map((r, k) => { const fim = k + 1 < regs.length ? regs[k + 1] - 1 : L.length, B = L.slice(r, fim), e = { tipo: sispTipo(L[r - 1]), data: "", env: [], fatos: [] };
      let sec = ""; for (let j = 1; j < B.length; j++) { const l = B[j];
        if (/^Data da Abertura$/i.test(l)) { sec = "data"; continue; } if (/^Unidade$/i.test(l)) { sec = "un"; continue; } if (/^Envolvidos$/i.test(l)) { sec = "env"; continue; }
        if (/^(Fatos Ocorridos|Enquadramento Legal)$/i.test(l)) { sec = "fat"; continue; } if (/^\d{1,3}$/.test(l)) continue;
        if (sec === "data" && !e.data) { const m = l.match(/(\d{2})\/(\d{2})\/(\d{4})/); if (m) e.data = `${m[3]}-${m[2]}-${m[1]}`; }
        else if (sec === "env") { const m = l.match(/^(.+?)\s*\((.*)\)\s*$/); if (m) e.env.push({ nome: busca(m[1]), papel: busca(m[2]) }); }
        else if (sec === "fat") { const f = /^Crime,|Art\.?\s*\d/i.test(l) ? sispEnq(l) : l; if (f && !e.fatos.includes(f)) e.fatos.push(f); } }
      return e; });
    /* quem é a pessoa da consulta: o nome que aparece em mais registros, conferido com o da ficha */
    const cont = {}; E.forEach(e => new Set(e.env.map(v => v.nome)).forEach(n => cont[n] = (cont[n] || 0) + 1));
    const tok = n => busca(n).split(" ").filter(t => t.length > 2), nf = tok(nomeFicha);
    const pareceFicha = n => { const t = tok(n); if (!t.length || !nf.length) return false; return t[0] === nf[0] && t[t.length - 1] === nf[nf.length - 1]; };
    const alvo = Object.keys(cont).sort((a, b) => cont[b] - cont[a])[0] || "", ehAlvo = n => n === alvo || (pareceFicha(n) && pareceFicha(alvo));
    let adol = 0; const itens = [];
    E.forEach(e => { const me = e.env.filter(v => ehAlvo(v.nome)); if (!me.length) return; const papel = me.map(v => v.papel).join(" ");
      if (SISP_ADOL.test(papel)) { adol++; return; } if (!SISP_PAPEL.test(papel)) return;
      const p = /CONDUZIDO/.test(papel) ? "conduzido" : /SUSPEITO/.test(papel) ? "suspeito" : "autor";
      const it = { data: e.data, tipo: e.tipo, fatos: e.fatos.slice(0, 8), papel: p }; if (!itens.some(o => o.data === it.data && o.tipo === it.tipo && o.fatos.join() === it.fatos.join())) itens.push(it); });
    itens.sort((a, b) => String(b.data).localeCompare(String(a.data)));
    return { itens, total: E.length, alvoConfere: pareceFicha(alvo), adol };
  }
  /* junta o relatório colado com o que já está na ficha: o que já consta não duplica, só entra o que é novo (28/12) */
  const sispChave = it => [it.data || "", it.tipo || "", (it.fatos || []).join("|")].join("#");
  function sispJunta(ant, lido) { const ja = new Set(((ant && ant.itens) || []).map(sispChave)), novos = (lido.itens || []).filter(it => !ja.has(sispChave(it)));
    const itens = [...((ant && ant.itens) || []), ...novos].sort((a, b) => String(b.data).localeCompare(String(a.data))); return { itens, novos: novos.length }; }
  const sispHtml = S => !S || !(S.itens || []).length ? `<p class="mut" style="margin:2px 0 6px">Nenhum registro como autor ou suspeito${S ? " no último relatório colado" : ""}.</p>`
    : `<div style="margin:4px 0 6px">${S.itens.map(i => `<div style="padding:5px 0;border-bottom:1px solid rgba(127,127,127,.2)"><b>${esc(i.data ? i.data.split("-").reverse().join("/") : "sem data")}</b> · ${esc(i.tipo)}${i.papel !== "autor" ? ` <span class="mut">(${esc(i.papel)})</span>` : ""}<div>${esc((i.fatos || []).join("; ") || "fato não informado")}</div></div>`).join("")}
      <div class="mut" style="font-size:12px;margin-top:4px">Relatório do SISP colado por ${esc(S.por || "")} em ${esc(dh(S.em))}. Confira sempre no sistema oficial.</div></div>`;
  /* ---------------- ficha em PDF (01/01/2027): fotos, dados, SISP, observações, tatuagens, abordagens e ocorrências ----------------
     Documento restrito: marca d'água e rodapé com quem gerou e quando; o download fica registrado em abordadosAcessos ("pdf"). */
  function jsPDFlib() { if (window.jspdf) return Promise.resolve(window.jspdf.jsPDF); return new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"; s.onload = () => res(window.jspdf.jsPDF); s.onerror = () => rej(new Error("sem internet para carregar o gerador de PDF")); document.head.appendChild(s); }); }
  function imgCorte(src, w, h) {   // recorta a foto para caber no quadro (como object-fit: cover) e devolve JPEG
    return new Promise(res => { if (!src) return res(null); const i = new Image(); i.onload = () => { const c = document.createElement("canvas"), k = 4; c.width = w * k; c.height = h * k; const g = c.getContext("2d");
      const r = Math.max(c.width / i.width, c.height / i.height), dw = i.width * r, dh2 = i.height * r; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, (c.width - dw) / 2, (c.height - dh2) / 2, dw, dh2); res(c.toDataURL("image/jpeg", 0.88)); };
      i.onerror = () => res(null); i.src = src; });
  }
  async function brasao() { try { const b = await (await fetch("img/brasao_gm.png")).blob(); return await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); } catch (e) { return null; } }
  async function fichaPDF({ x, FT, abs, ocs, id, por }) {
    const J = await jsPDFlib(), P = new J({ unit: "mm", format: "a4" }), W = 210, H = 297, M = 14, LW = W - 2 * M, AZ = [0, 26, 103];
    const agora = new Date(), quando = dh(agora.getTime()), txt = v => String(v == null ? "" : v).replace(/[^\x00-\xFF–—‘’“”•…]/g, "");
    let y = M;
    const novaPag = () => { P.addPage(); y = M + 4; };
    const precisa = h => { if (y + h > H - 16) novaPag(); };
    const titulo = t => { precisa(12); y += 3; P.setFont("helvetica", "bold"); P.setFontSize(11.5); P.setTextColor(...AZ); P.text(txt(t), M, y); y += 1.6; P.setDrawColor(190, 198, 220); P.setLineWidth(0.3); P.line(M, y, W - M, y); y += 5; P.setTextColor(17, 17, 17); };
    const par = (t, tam, neg, cor) => { P.setFont("helvetica", neg ? "bold" : "normal"); P.setFontSize(tam || 10); P.setTextColor(...(cor || [17, 17, 17])); for (const l of P.splitTextToSize(txt(t), LW)) { precisa(5); P.text(l, M, y); y += (tam || 10) * 0.45; } };
    /* cabeçalho */
    const br = await brasao(); if (br) P.addImage(br, "PNG", M, y - 2, 16, 18);
    P.setFont("helvetica", "bold"); P.setFontSize(13); P.setTextColor(...AZ); P.text("Guarda Municipal de Itajaí", M + 20, y + 4);
    P.setFont("helvetica", "normal"); P.setFontSize(9); P.setTextColor(60, 60, 60); P.text("Prefeitura de Itajaí · Secretaria Municipal de Segurança Pública", M + 20, y + 9);
    P.setFont("helvetica", "bold"); P.setTextColor(180, 35, 24); P.text("FICHA DE PESSOA ABORDADA – DOCUMENTO RESTRITO", M + 20, y + 14);
    y += 20; P.setDrawColor(...AZ); P.setLineWidth(0.6); P.line(M, y, W - M, y); y += 8;
    P.setFont("helvetica", "bold"); P.setFontSize(16); P.setTextColor(17, 17, 17); for (const l of P.splitTextToSize(txt(x.nome || "(sem nome)"), LW)) { P.text(l, M, y); y += 7; }
    if (x.alcunha) { P.setFont("helvetica", "normal"); P.setFontSize(10.5); P.setTextColor(80, 80, 80); P.text(txt("Alcunha / nome falso: " + x.alcunha), M, y); y += 6; }
    /* fotos + dados lado a lado */
    const fw = 48, fh = 60, y0 = y + 1, src = fid => FT[fid] && FT[fid].img ? FT[fid].img : (fid && fid === (x.fotos || {}).frente ? x.mini : null);
    const fr = await imgCorte(src((x.fotos || {}).frente), fw, fh), pe = await imgCorte(src((x.fotos || {}).perfil), fw, fh);
    const quadro = (im, xx, rot) => { P.setDrawColor(150, 150, 150); P.setLineWidth(0.3); P.rect(xx, y0, fw, fh); if (im) P.addImage(im, "JPEG", xx, y0, fw, fh); else { P.setFontSize(9); P.setTextColor(120, 120, 120); P.text("sem foto", xx + fw / 2, y0 + fh / 2, { align: "center" }); }
      P.setFont("helvetica", "normal"); P.setFontSize(8.5); P.setTextColor(90, 90, 90); P.text(rot, xx + fw / 2, y0 + fh + 4, { align: "center" }); };
    quadro(fr, M, "frente"); quadro(pe, M + fw + 4, "perfil");
    const dx = M + 2 * fw + 10, dw = W - M - dx; let yy = y0 + 3;
    const campo = (k, v) => { if (!v) return; P.setFont("helvetica", "bold"); P.setFontSize(8); P.setTextColor(90, 90, 90); P.text(txt(k.toUpperCase()), dx, yy); yy += 3.8; P.setFont("helvetica", "normal"); P.setFontSize(10); P.setTextColor(17, 17, 17);
      for (const l of P.splitTextToSize(txt(v), dw)) { P.text(l, dx, yy); yy += 4.4; } yy += 1.6; };
    campo("Nome social", x.nomeSocial); campo("Sexo", x.sexo); campo("Nascimento", x.nasc ? x.nasc + (idade(x.nasc) ? " (" + idade(x.nasc) + ")" : "") : ""); campo("Local de nascimento", x.localNasc);
    campo("RG", x.rg); campo("CPF", x.cpf ? fmtCPF(x.cpf) : ""); campo("Filiação", (x.filiacao || []).join(" · ")); campo("Abordagens registradas", String(abs.length || x.nAbordagens || 0));
    y = Math.max(y0 + fh + 9, yy + 2);
    titulo("Informações criminais (SC – SISP)");
    const S = x.sisp; if (!S || !(S.itens || []).length) par("Nenhum registro como autor ou suspeito" + (S ? " no último relatório colado." : "."), 9.5, false, [90, 90, 90]);
    else { for (const i of S.itens) { par((i.data ? i.data.split("-").reverse().join("/") : "sem data") + " · " + (i.tipo || "") + (i.papel && i.papel !== "autor" ? " (" + i.papel + ")" : ""), 9.5, true); par((i.fatos || []).join("; ") || "fato não informado", 9.5); y += 1; }
      par("Relatório do SISP colado por " + (S.por || "") + " em " + dh(S.em) + ". Confira sempre no sistema oficial.", 8, false, [100, 100, 100]); }
    if (x.observacoes) { titulo("Observações"); par(x.observacoes, 10); }
    if (x.rosto) { titulo("Rosto (para retrato falado)"); par(x.rosto, 10); }
    const tats = x.tatuagens || []; if (tats.length) { titulo(`Tatuagens (${tats.length})`);
      for (const t of tats) { const im = await imgCorte(src(t.fid), 34, 34); precisa(38); const ty = y; P.setDrawColor(150, 150, 150); P.rect(M, ty, 34, 34); if (im) P.addImage(im, "JPEG", M, ty, 34, 34);
        let ly = ty + 4; P.setFont("helvetica", "bold"); P.setFontSize(10); P.text(txt(t.local || "Local não informado"), M + 38, ly); ly += 5; P.setFont("helvetica", "normal"); P.setFontSize(9.5);
        for (const l of P.splitTextToSize(txt(t.descricao || ""), LW - 38).slice(0, 6)) { P.text(l, M + 38, ly); ly += 4.3; } y = Math.max(ty + 38, ly + 2); } }
    titulo(`Abordagens (${abs.length})`);
    if (!abs.length) par("Nenhuma.", 9.5, false, [90, 90, 90]);
    for (const b of abs) { const q = b.origem === "central" ? (b.quando ? dh(b.quando) + " (informada)" : "data não informada") : b.quando ? dh(b.quando) : dh(b.em);
      par(q + (b.vtr ? " · VTR " + b.vtr : "") + (b.gm ? " · " + b.gm : "") + (b.forca ? " · " + b.forca : ""), 9.5, true);
      const det = [b.local, b.motivo, b.resultado, b.obs].filter(Boolean).join(" · "); if (det) par(det, 9.2); y += 1; }
    const jn = []; (x.junto || []).forEach(j => { if (!jn.some(z => z.id === j.id)) jn.push({ id: j.id, t: (j.nome || "") + " – " + dh(j.em) + (j.local ? " · " + j.local : "") }); });
    if (jn.length) { titulo(`Abordado junto com (${jn.length})`); jn.forEach(j => par("• " + j.t, 9.5)); }
    if (ocs.length) { titulo(`Ocorrências (${ocs.length})`); for (const o of ocs) { const e = (o.envolvidos || []).find(z => z.abordadoId === id) || {}; par((o.natureza || "") + " · " + String(o.data || "").split("-").reverse().join("/") + (o.vtr ? " · VTR " + o.vtr : ""), 9.5, true); const d2 = [e.papel, (o.locais || [])[0] && o.locais[0].endereco].filter(Boolean).join(" · "); if (d2) par(d2, 9.2); y += 1; } }
    y += 3; par("Cadastrado em " + dh(x.criadoEm) + (x.criadoNome ? " por " + x.criadoNome : "") + ".", 8.5, false, [100, 100, 100]);
    /* rodapé e marca d'água em todas as páginas */
    const n = P.getNumberOfPages();
    for (let i = 1; i <= n; i++) { P.setPage(i);
      P.saveGraphicsState && P.setGState && P.setGState(new P.GState({ opacity: 0.08 })); P.setFont("helvetica", "bold"); P.setFontSize(34); P.setTextColor(180, 35, 24);
      P.text("RESTRITO – " + txt(por || "GMI"), W / 2, H / 2, { align: "center", angle: 35 }); P.setGState && P.setGState(new P.GState({ opacity: 1 }));
      P.setDrawColor(160, 160, 160); P.setLineWidth(0.2); P.line(M, H - 12, W - M, H - 12); P.setFont("helvetica", "normal"); P.setFontSize(7.5); P.setTextColor(90, 90, 90);
      P.text(txt(`Documento restrito da GMI – uso exclusivo em serviço. Não compartilhe. Gerado por ${por || "usuário"} em ${quando}.`), M, H - 8); P.text(`Página ${i} de ${n}`, W - M, H - 8, { align: "right" }); }
    const nome = "Ficha - " + txt(x.nome || "abordado").replace(/[\\/:*?"<>|]/g, "").slice(0, 60) + ".pdf", blob = P.output("blob");
    const f = typeof File === "function" ? new File([blob], nome, { type: "application/pdf" }) : null;
    if (f && /Android|iPhone|iPad/i.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: nome }); return; } catch (e) { if (e && e.name === "AbortError") return; } }
    const u = URL.createObjectURL(blob), a = document.createElement("a"); a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  }
  async function ficha(ctx, id) {
    const { db } = ctx; const m = modal("abFicha"); m.innerHTML = `<div class="bx"><div class="top"><h2>Carregando…</h2><button class="b" id="abFx">Fechar</button></div></div>`;
    const fecha = () => { m.hidden = true; m.innerHTML = ""; }; m.querySelector("#abFx").onclick = fecha;
    registra(db, "ficha", id);
    try {
      const ref = db.collection("abordados").doc(id), [d0, fs, as, oc] = await Promise.all([ref.get(), ref.collection("fotos").get(), ref.collection("abordagens").orderBy("em", "desc").limit(100).get(),
        db.collection("ocorrenciasRomu").where("abordadoIds", "array-contains", id).limit(100).get().catch(() => null)]);
      const ocs = oc ? oc.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.data).localeCompare(String(a.data))) : [];
      const x = d0.data() || {}, FT = {}; fs.docs.forEach(f => FT[f.id] = f.data()); await Promise.all(Object.values(FT).map(GMI.FOTOS.preencher));
      const im = fid => FT[fid] && FT[fid].img ? `<img src="${FT[fid].img}" alt="" style="width:100%;height:100%;object-fit:cover">` : (fid && fid === (x.fotos || {}).frente && x.mini ? `<img src="${x.mini}" alt="" style="width:100%;height:100%;object-fit:cover" title="miniatura (sem internet)">` : (FT[fid] && FT[fid].erro ? `<span style="color:#b91c1c;font-size:12px;padding:4px;text-align:center">foto não carregou<br>(${esc(FT[fid].erro)})<br>feche e abra a ficha</span>` : "sem foto"));
      const EU = ctx.ME || ctx.U || {}, RET = GMI.pode(EU, "abordadosFotoRetirar");   // só o Adm retira foto errada
      let CONF = {}; try { if (GMI.pode(EU, "reconhecimento") || RET) { const cd = (await db.collection("abordadosConferir").doc(id).get()).data(); ((cd && cd.itens) || []).forEach(it => { if (it.status === "aberto") CONF[it.fid] = it.motivo; }); } } catch (e) { }
      const tira = fid => (fid && CONF[fid] ? `<div style="font-size:11px;color:#b91c1c;font-weight:700;margin-top:2px">⚠ ${esc(CONF[fid])}</div>` : "") + (RET && fid && FT[fid] ? `<button class="b" data-ftira="${esc(fid)}" style="min-height:28px;font-size:11.5px;width:100%;margin-top:2px;color:#b91c1c">🗑 Retirar foto</button>` : "");
      const lin = (k, v) => v ? `<div><label>${k}</label><div>${esc(v)}</div></div>` : "";
      m.innerHTML = `<div class="bx">
        <div class="top"><h2>${esc(x.nome)}</h2><div style="display:flex;gap:6px">${EU.externo || EU.role === "externo" ? "" : '<button class="b" id="abFPdf" title="Baixar a ficha com fotos e dados em PDF">📄 PDF</button>'}<button class="b" id="abFx">Fechar</button></div></div>
        <div class="priv">${esc(PRIV)}</div>
        <div class="fts"><div class="ft"><div class="im">${im((x.fotos || {}).frente)}</div><div class="mut" style="text-align:center">principal</div>${tira((x.fotos || {}).frente)}</div><div class="ft"><div class="im">${im((x.fotos || {}).perfil)}</div><div class="mut" style="text-align:center">perfil</div>${tira((x.fotos || {}).perfil)}</div></div>
        ${(() => { const out = Object.entries(FT).filter(([k, f]) => f.tipo === "frente" && k !== (x.fotos || {}).frente); return out.length ? `<details style="margin:6px 0"><summary class="mut" style="cursor:pointer">Outras fotos do rosto (${out.length}) – escolher a principal</summary><div class="fts" style="margin-top:6px">${out.map(([k, f]) => `<div class="ft"><div class="im">${im(k)}</div><div class="mut" style="text-align:center;font-size:11.5px">${f.qRosto != null ? "rosto " + Math.round(f.qRosto) : f.nota != null ? "nota " + f.nota : ""}</div><button class="b" data-fprin="${esc(k)}" style="min-height:30px;font-size:12px;width:100%;margin-top:2px">Tornar principal</button>${tira(k)}</div>`).join("")}</div></details>` : ""; })()}
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin:4px 0 8px"><button class="b ok" data-novaab style="min-height:34px;font-size:13px">+ Nova abordagem</button><label class="b" style="min-height:34px;font-size:13px;display:inline-flex;align-items:center;cursor:pointer">📷 Tirar foto do rosto<input type="file" accept="image/*" capture="environment" data-addft hidden></label><label class="b" style="min-height:34px;font-size:13px;display:inline-flex;align-items:center;cursor:pointer">🖼 Anexar foto(s)<input type="file" accept="image/*" multiple data-addft hidden></label><span class="mut" id="abAddSt" style="align-self:center;font-size:12.5px"></span></div>
        <div class="g2">${lin("Nome social", x.nomeSocial)}${lin("Alcunha / nome falso", x.alcunha)}${lin("Sexo", x.sexo)}${lin("Data de nascimento", x.nasc ? x.nasc + (idade(x.nasc) ? " (" + idade(x.nasc) + ")" : "") : "")}${lin("Local de nascimento", x.localNasc)}${lin("RG", x.rg)}${lin("CPF", x.cpf ? fmtCPF(x.cpf) : "")}${lin("Filiação", (x.filiacao || []).join(" · "))}</div>
        ${GMI.nivel(EU.role) <= 4 || GMI.pode(EU, "abordadosFotoRetirar") ? `<button class="b" id="abFEdit" style="min-height:32px;font-size:13px;margin:4px 0">✏️ Corrigir dados pessoais</button>
        <div id="abFEdB" class="cd" style="display:none"><div class="g2">
          <div><label>Nome completo</label><input type="text" id="abENome" value="${esc(x.nome || "")}"></div><div><label>Alcunha / nome falso</label><input type="text" id="abEAlc" value="${esc(x.alcunha || "")}"></div>
          <div><label>Nome social</label><input type="text" id="abENSoc" value="${esc(x.nomeSocial || "")}"></div>
          <div><label>Sexo</label><select id="abESexo">${["", "Masculino", "Feminino"].map(v => `<option ${v === (x.sexo || "") ? "selected" : ""}>${v}</option>`).join("")}</select></div><div><label>Data de nascimento</label><input type="text" id="abENasc" value="${esc(x.nasc || "")}" placeholder="dd/mm/aaaa" inputmode="numeric"></div>
          <div><label>Local de nascimento</label><input type="text" id="abELoc" value="${esc(x.localNasc || "")}"></div><div><label>RG</label><input type="text" id="abERg" value="${esc(x.rg || "")}"></div>
          <div><label>CPF</label><input type="text" id="abECpf" value="${esc(x.cpf || "")}" inputmode="numeric"></div><div><label>Filiação (uma por linha)</label><textarea id="abEFil" rows="2">${esc((x.filiacao || []).join("\n"))}</textarea></div></div>
          <button class="b ok" id="abESalva" style="margin-top:8px">Salvar dados</button> <span id="abEErr" class="mut"></span></div>` : ""}
        ${RET ? `<button class="b" id="abFJun" style="min-height:32px;font-size:13px;margin:4px 0 4px 6px">🔗 Juntar com outra ficha</button>
        <div id="abFJunB" class="cd" style="display:none"><label style="margin-top:0">Procure a outra ficha da mesma pessoa (nome ou CPF)</label><input type="text" id="abFJunQ" placeholder="Nome ou CPF"><div id="abFJunR"></div></div>` : ""}
        ${RET ? `<button class="b" id="abFRet" style="min-height:32px;font-size:13px;margin:4px 0 4px 6px;color:#b91c1c">🗑 Retirar ficha (erro)</button>` : ""}
        <div id="abFDup"></div>
        <h3>Informações criminais (SC)</h3><div id="abSispV">${sispHtml(x.sisp)}</div>
        <button class="b" id="abSispB" style="min-height:32px;font-size:13px">📋 ${x.sisp ? "Atualizar" : "Colar"} relatório do SISP</button>
        <div id="abSispBox" class="cd" style="display:none"><label style="margin-top:0">Cole aqui o relatório de consulta da pessoa no SISP</label><textarea id="abSispT" rows="6" placeholder="Copie a lista de registros (APF, BO…) e cole aqui"></textarea>
          <button class="b" id="abSispL" style="margin-top:6px">Ler</button><div id="abSispP"></div></div>
        <h3>Observações</h3><textarea id="abFObs" rows="4" maxlength="4000" placeholder="Informações sobre a pessoa (comportamento, veículos, com quem anda, locais…)">${esc(x.observacoes || "")}</textarea>
        <h3>Rosto (para retrato falado)</h3><textarea id="abFRo" rows="5">${esc(x.rosto)}</textarea>
        <h3>Tatuagens</h3>${(x.tatuagens || []).length ? x.tatuagens.map((t, i) => `<div class="tat"><div><div class="im">${im(t.fid)}</div>${tira(t.fid)}</div><div style="flex:1"><label style="margin-top:0">Parte do corpo</label><input type="text" data-fl="${i}" value="${esc(t.local)}"><label>Descrição</label><textarea data-fd="${i}" rows="3">${esc(t.descricao)}</textarea></div></div>`).join("") : '<div class="mut">Nenhuma.</div>'}
        <div class="err" id="abFErr"></div><button class="b pri" id="abFSalva">Salvar correções</button>
        <h3>Abordagens (${as.size})</h3>${as.docs.map(a => { const b = a.data(); return `<div class="cd" style="padding:8px 10px"><b>${esc(b.origem === "central" ? (b.quando ? dh(b.quando) + " (informada)" : "data não informada") : b.quando ? dh(b.quando) : dh(b.em))}</b>${b.origem === "central" ? " · cadastro pela Central" : b.posterior ? " · cadastrada depois, em " + esc(dh(b.em)) : ""}${b.localDigitado ? " · endereço digitado" : ""}${b.forca ? " · " + esc(b.forca) : ""}${b.vtr ? " · VTR " + esc(b.vtr) : ""}${b.gm ? " · " + esc(b.gm) : ""}<div class="mut">${esc(b.local || "")}${b.lat != null ? ` · <a href="https://www.google.com/maps?q=${b.lat},${b.lon}" target="_blank" rel="noopener">abrir no mapa</a>` : " · sem localização"}</div></div>`; }).join("")}
        ${(() => { const J = {};
          (x.junto || []).forEach(j => { const k = j.id + "|" + Math.round((j.em || 0) / 36e5); if (!J[k]) J[k] = { id: j.id, nome: j.nome, quando: dh(j.em), onde: j.local || "", lat: j.lat, lon: j.lon, vtr: j.vtr, por: j.manual ? (j.abordagemId ? "mesma abordagem" : "confirmado pelo GM") : "ligado automaticamente – confira", orig: [] }; J[k].orig.push(j); });
          ocs.forEach(o => (o.envolvidos || []).forEach(e => { if (!e.abordadoId || e.abordadoId === id) return; const k = e.abordadoId + "|oc" + o.id; J[k] = { id: e.abordadoId, nome: e.nome, quando: String(o.data || "").split("-").reverse().join("/") + (o.hora ? " " + o.hora : ""), onde: ((o.locais || [])[0] || {}).endereco || "", lat: ((o.locais || [])[0] || {}).lat, lon: ((o.locais || [])[0] || {}).lon, vtr: o.vtr, por: "ocorrência: " + (o.natureza || "") + (e.papel ? " (" + e.papel + ")" : "") }; }));
          const L = Object.values(J);
          return `<h3>Abordado junto com (${L.length})</h3><div id="abJSug"></div>` + (L.map(j => `<div class="cd" style="padding:8px 10px;cursor:pointer" data-jf="${esc(j.id)}"><b>${esc(j.nome)}</b><div class="mut">${esc(j.quando)}${j.onde ? " · " + esc(j.onde) : ""}${j.vtr ? " · VTR " + esc(j.vtr) : ""} · ${esc(j.por)}${j.lat != null ? ` · <a href="https://www.google.com/maps?q=${j.lat},${j.lon}" target="_blank" rel="noopener">mapa</a>` : ""}</div>${j.orig && j.orig.length ? `<button class="b" data-jdel="${esc(JSON.stringify(j.orig))}" style="margin-top:6px;min-height:32px;font-size:12.5px">Não estavam juntos</button>` : ""}</div>`).join("") || '<div class="mut">Ninguém.</div>'); })()}
        <button class="b" id="abJAdd" style="margin:4px 0 6px">+ Ligar pessoa abordada junto</button>
        <div id="abJBox" class="cd" style="display:none"><label style="margin-top:0">Procure pelo nome ou CPF</label><input type="text" id="abJQ" placeholder="Nome ou CPF"><div id="abJR"></div></div>
        <h3>Ocorrências (${ocs.length})</h3>${ocs.map(o => { const e = (o.envolvidos || []).find(z => z.abordadoId === id) || {}; return `<div class="cd" style="padding:8px 10px;cursor:pointer" data-ocf="${esc(o.id)}"><b>${esc(o.natureza)}</b> · ${esc(String(o.data || "").split("-").reverse().join("/"))}${o.vtr ? " · VTR " + esc(o.vtr) : ""}<div class="mut">${esc(e.papel || "")}${(o.locais || [])[0] ? " · " + esc(o.locais[0].endereco) : ""}</div></div>`; }).join("") || '<div class="mut">Nenhuma.</div>'}
        <p class="mut">Cadastrado em ${esc(dh(x.criadoEm))}${x.criadoNome ? " por " + esc(x.criadoNome) : ""}${x.iaModelo ? " · descrição inicial sugerida pela IA e conferida pelo GM" : ""}.</p>
      </div>`;
      m.querySelector("#abFx").onclick = fecha;
      { const bp = m.querySelector("#abFPdf"); if (bp) bp.onclick = async () => { bp.disabled = true; const t0 = bp.textContent; bp.textContent = "Gerando…";
          try { await fichaPDF({ x, FT, abs: as.docs.map(a => a.data()), ocs, id, por: EU.nome || "" }); registra(db, "pdf", id); }
          catch (e) { alert("Não foi possível gerar o PDF: " + (e.message || e)); } finally { bp.disabled = false; bp.textContent = t0; } }; }
      { let lido = null; const bx = m.querySelector("#abSispBox");
        m.querySelector("#abSispB").onclick = () => { bx.style.display = bx.style.display === "none" ? "" : "none"; };
        m.querySelector("#abSispL").onclick = () => { const P = m.querySelector("#abSispP"); lido = sispLer(m.querySelector("#abSispT").value, x.nome);
          if (!lido.total) { P.innerHTML = '<p class="err">Não achei registros no texto colado. Copie a lista inteira do SISP (com "Registro", "Data da Abertura"…).</p>'; return; }
          P.innerHTML = `${lido.alvoConfere ? "" : '<p class="err">⚠ O nome do relatório não parece o desta ficha. Confira antes de salvar.</p>'}
            <p class="mut" style="margin:6px 0 2px">${lido.total} registro(s) lidos; ${lido.itens.length} como autor ou suspeito${lido.adol ? ` (${lido.adol} como adolescente ficaram de fora – ECA)` : ""}; <b>${sispJunta(x.sisp, lido).novos} novo(s)</b> (o que já está na ficha não se repete). Só data, tipo e fatos são guardados; nomes de outras pessoas não.</p>
            ${!sispJunta(x.sisp, lido).novos ? '<p class="mut" style="margin:2px 0 6px">Nada novo: todos esses registros já estão na ficha.</p>' : sispHtml({ itens: lido.itens.filter(it => !((x.sisp && x.sisp.itens) || []).some(o => sispChave(o) === sispChave(it))), por: EU.nome || "", em: Date.now() }).replace(/<div class="mut" style="font-size:12px[^]*?<\/div><\/div>$/, "</div>")}
            <button class="b ok" id="abSispS" style="margin-top:6px">Salvar na ficha</button>`;
          m.querySelector("#abSispS").onclick = async e => { e.target.disabled = true; e.target.textContent = "Salvando…";
            const J = sispJunta(x.sisp, lido), S = { itens: J.itens, total: Math.max(lido.total, (x.sisp && x.sisp.total) || 0), em: Date.now(), por: EU.nome || "", porUid: firebase.auth().currentUser.uid };
            try { await ref.update({ sisp: S, atualizadoPor: firebase.auth().currentUser.uid, atualizadoEm: Date.now() }); x.sisp = S;
              m.querySelector("#abSispV").innerHTML = sispHtml(S); bx.style.display = "none"; m.querySelector("#abSispT").value = ""; P.innerHTML = ""; registra(db, "edicao", id); }
            catch (err) { e.target.disabled = false; e.target.textContent = "Salvar na ficha"; alert("Não foi possível salvar: " + (err.code || err.message)); } }; }; }
      comZoom(m);
      /* juntar duas fichas da mesma pessoa (Adm): esta fica e recebe a outra; o nome que fica é o mais completo (dá para trocar) */
      const bj = m.querySelector("#abFJun"); if (bj) {
        bj.onclick = async () => { const b = m.querySelector("#abFJunB"); b.style.display = b.style.display === "none" ? "" : "none"; m.querySelector("#abFJunQ").focus(); await todos(db).catch(() => { }); };
        m.querySelector("#abFJunQ").oninput = async e => { const q = busca(e.target.value), d = so(e.target.value), out = m.querySelector("#abFJunR"); if (q.length < 3 && d.length < 3) { out.innerHTML = ""; return; }
          const L = (await todos(db)).filter(y => y.id !== id && ((y.nomeBusca || busca(y.nome)).includes(q) || (d.length >= 3 && String(y.cpf || "").includes(d)))).slice(0, 8);
          out.innerHTML = L.length ? L.map(y => `<div class="cd" style="padding:8px 10px;display:flex;gap:8px;align-items:center"><div style="flex:1"><b>${esc(y.nome)}</b><div class="mut">${y.cpf ? "CPF " + esc(y.cpf) + " · " : ""}${y.nasc ? esc(y.nasc) + " · " : ""}${esc(y.nAbordagens || 0)} abordagem(ns)</div></div><button class="b ok" data-jun="${esc(y.id)}" style="min-height:34px;font-size:13px">Juntar</button></div>`).join("") : '<div class="mut">Nenhuma ficha com esse nome ou CPF.</div>';
          out.querySelectorAll("[data-jun]").forEach(b => b.onclick = async () => { const o = (TODOS || []).find(y => y.id === b.dataset.jun); if (!o) return;
            if (so(o.cpf).length === 11 && so(x.cpf).length === 11 && so(o.cpf) !== so(x.cpf)) { alert("As duas fichas têm CPF diferentes. Confira: se for a mesma pessoa, corrija o CPF errado primeiro."); return; }
            const pa = n => busca(n).split(" ").filter(Boolean).length, sug = pa(o.nome) > pa(x.nome) ? o.nome : x.nome;
            const nome = prompt(`Juntar "${o.nome}" nesta ficha ("${x.nome}")?\nAbordagens, fotos e dados vão para esta ficha; a outra vai para a lixeira (dá para recuperar).\n\nNome que fica (o mais completo já está escrito; pode corrigir):`, sug);
            if (nome == null) return; if (busca(nome).split(" ").length < 2) { alert("Escreva o nome completo."); return; }
            b.disabled = true; b.textContent = "Juntando…";
            try { await chamar("abordadoJuntar", { principal: id, duplicada: o.id, nome: nome.trim() }); if (TODOS) TODOS = TODOS.filter(y => y.id !== o.id); ficha(ctx, id); }
            catch (e2) { b.disabled = false; b.textContent = "Juntar"; alert("Não foi possível: " + (e2.message || e2.code)); } }); };
      }
      const bret = m.querySelector("#abFRet"); if (bret) bret.onclick = async () => {
        const motivo = prompt(`Retirar a ficha inteira de "${x.nome || ""}"?\nUse só para cadastro que é erro (não é pessoa, duplicado sem como juntar…). Ficha, abordagens, fotos e biometria vão para a lixeira (dá para recuperar).\n\nMotivo:`, "cadastro feito por erro");
        if (motivo == null) return; if (motivo.trim().length < 3) { alert("Escreva o motivo."); return; }
        if (!confirm("Confirmar a retirada da ficha?")) return;
        bret.disabled = true; bret.textContent = "Retirando…";
        try { await chamar("abordadoFichaRemover", { abordado: id, motivo: motivo.trim() }); fecha(); if (TODOS) TODOS = TODOS.filter(y => y.id !== id); }
        catch (e) { bret.disabled = false; bret.textContent = "🗑 Retirar ficha (erro)"; alert("Não foi possível: " + (e.message || e.code)); } };
      /* abordado junto: ligar à mão e sugestões de quem foi citado nas observações */
      const jaJ = new Set((x.junto || []).map(j => j.id)), item = y => `<div class="cd" style="padding:8px 10px;display:flex;gap:8px;align-items:center"><div style="flex:1"><b>${esc(y.nome)}</b><div class="mut">${y.cpf ? "CPF " + esc(y.cpf) + " · " : ""}${y.nasc ? esc(y.nasc) : ""}</div></div><button class="b ok" data-jlig="${esc(y.id)}" style="min-height:34px;font-size:13px">Ligar</button></div>`;
      const ligaBotoes = box => box.querySelectorAll("[data-jlig]").forEach(b => b.onclick = async () => {
        const o = (TODOS || []).find(y => y.id === b.dataset.jlig); if (!o) return; b.disabled = true; b.textContent = "Ligando…";
        try { await ligarJunto(db, id, x, o); registra(db, "edicao", id); ficha(ctx, id); } catch (e) { b.disabled = false; b.textContent = "Ligar"; alert("Não foi possível: " + (e.code || e.message)); } });
      const sugere = async texto => { const el = m.querySelector("#abJSug"); if (!el) return; try { const c = citados(await todos(db), id, texto, jaJ);
        el.innerHTML = c.length ? `<div class="mut" style="margin:2px 0 4px">Citado(s) nas observações e com cadastro – ligar como abordado junto?</div>` + c.map(item).join("") : ""; ligaBotoes(el); } catch (e) { } };
      sugere(x.observacoes);
      m.querySelector("#abJAdd").onclick = async () => { const bx = m.querySelector("#abJBox"); bx.style.display = bx.style.display === "none" ? "" : "none"; m.querySelector("#abJQ").focus(); await todos(db).catch(() => { }); };
      m.querySelector("#abJQ").oninput = async e => { const q = busca(e.target.value), d = so(e.target.value), out = m.querySelector("#abJR"); if (q.length < 3 && d.length < 3) { out.innerHTML = ""; return; }
        const L = (await todos(db)).filter(y => y.id !== id && !jaJ.has(y.id) && ((y.nomeBusca || busca(y.nome)).includes(q) || (d.length >= 3 && String(y.cpf || "").includes(d)))).slice(0, 8);
        out.innerHTML = L.length ? L.map(item).join("") : '<div class="mut">Ninguém com esse nome ou CPF nos Abordados.</div>'; ligaBotoes(out); };
      if (GMI.pode(quem(ctx), "reconhecimento")) Promise.all([db.collection("abordadosAlertas").where("a", "==", id).get(), db.collection("abordadosAlertas").where("b", "==", id).get()]).then(([q1, q2]) => {
        const L = q1.docs.concat(q2.docs).map(d => ({ id: d.id, ...d.data() })).filter(a => a.status === "mesma" || (a.status === "aberto" && (a.criterio === 2 || a.d <= 0.38))); const el = m.querySelector("#abFDup"); if (!el || !L.length) return;
        el.innerHTML = L.map(a => { const o = a.a === id ? { id: a.b, nome: a.nomeB } : { id: a.a, nome: a.nomeA };
          return `<div class="cd" style="border:2px solid #d97706;background:#FFF7E6"><b style="color:#b45309">⚠ ${a.status === "mesma" ? "Marcado como a mesma pessoa de" : "Rosto muito parecido com outro cadastro"}:</b> <a href="#" data-jf2="${esc(o.id)}">${esc(o.nome || o.id)}</a> <span class="mut">(distância ${esc(a.d)})</span></div>`; }).join("");
        el.querySelectorAll("[data-jf2]").forEach(x => x.onclick = e => { e.preventDefault(); ficha(ctx, x.dataset.jf2); }); }).catch(() => { });
      m.querySelectorAll("[data-jf]").forEach(b => b.onclick = e => { if (e.target.closest("a") || e.target.closest("[data-jdel]")) return; ficha(ctx, b.dataset.jf); });
      m.querySelectorAll("[data-jdel]").forEach(b => b.onclick = async e => { e.stopPropagation(); if (!confirm("Desfazer o vínculo \"abordado junto com\"? Sai das duas fichas.")) return;
        b.disabled = true; b.textContent = "Desfazendo…"; try { await desfazJunto(db, id, JSON.parse(b.dataset.jdel)); ficha(ctx, id); } catch (err) { b.textContent = "Erro: " + (err.code || err.message); } });
      /* nova foto do rosto na ficha (sem criar abordagem): fica guardada; vira a principal se for melhor e a principal não foi escolhida à mão */
      m.querySelectorAll("[data-novaab]").forEach(b => b.onclick = () => { m.hidden = true; m.innerHTML = ""; novo(ctx, id); });
      m.querySelectorAll("[data-addft]").forEach(inp => inp.onchange = async () => {
        const L = Array.from(inp.files || []).slice(0, 4); inp.value = ""; if (!L.length) return; const stt = m.querySelector("#abAddSt"), uid = firebase.auth().currentUser.uid;
        try {
          stt.textContent = "Salvando…"; const bt = db.batch(), af = x.fotos || {}; let melhor = null, notaAnt = af.frente ? await notaDe(db, id, af.frente) : -1; const novas = [];
          const lidas = []; for (const fl of L) { const img = await reduz(fl, 1100, .8); if (img) lidas.push({ img }); }
          const ok = await semRepetidas(x.fotoHashes, lidas), hs = {};
          for (const { img, hash } of ok) { const tela = await pareceTela(img), nota = (await notaFoto(img)) - (tela ? 80 : 0);
            const r = ref.collection("fotos").doc(); bt.set(r, { uid, tipo: "frente", ...(await GMI.FOTOS.guardar(id, r.id, img)), nota, em: Date.now(), origem: "ficha" }); novas.push(r.id); if (hash) hs["fotoHashes." + r.id] = hash; if (!melhor || nota > melhor.nota) melhor = { id: r.id, nota }; }
          if (!novas.length) { stt.textContent = lidas.length ? "Essa foto já está na ficha (repetida): descartada." : "Não consegui ler a foto."; return; }
          const troca = melhor && !x.fotosPrincipalManual && (!af.frente || melhor.nota >= 35);   // foto nova (mais recente) vira a principal se não estiver ruim
          const ant = novas.filter(k => !troca || k !== melhor.id).concat(troca && af.frente ? [af.frente] : []);
          bt.update(ref, { ...hs, ...(troca ? { "fotos.frente": melhor.id } : {}), ...(ant.length ? { fotosAnteriores: FV().arrayUnion(...ant) } : {}), atualizadoPor: uid, atualizadoEm: FV().serverTimestamp() });
          await bt.commit(); registra(db, "edicao", id); ficha(ctx, id);
        } catch (e) { stt.textContent = "Não foi possível: " + (e.code || e.message); }
      });
      m.querySelectorAll("[data-ftira]").forEach(b => b.onclick = async () => {
        const motivo = prompt("Retirar esta foto da ficha de " + (x.nome || "") + "?\nEla vai para a lixeira (dá para recuperar). Motivo (ex.: foto de outra pessoa):");
        if (motivo == null) return; if (motivo.trim().length < 3) { alert("Escreva o motivo."); return; }
        b.disabled = true; b.textContent = "Retirando…";
        try { await chamar("abordadoFotoRemover", { abordado: id, foto: b.dataset.ftira, motivo: motivo.trim() }); ficha(ctx, id); }
        catch (e) { b.disabled = false; b.textContent = "🗑 Retirar foto"; alert("Não foi possível: " + (e.message || e.code)); } });
      m.querySelectorAll("[data-fprin]").forEach(b => b.onclick = async () => { const nv = b.dataset.fprin, af = x.fotos || {};
        const mn = FT[nv] ? await fazMini(FT[nv].img) : "";
        try { await ref.update({ "fotos.frente": nv, fotosPrincipalManual: true, ...(mn ? { mini: mn, miniFid: nv } : {}), ...(af.frente ? { fotosAnteriores: FV().arrayUnion(af.frente) } : {}), atualizadoPor: firebase.auth().currentUser.uid, atualizadoEm: FV().serverTimestamp() }); registra(db, "edicao", id); ficha(ctx, id); }
        catch (e) { alert("Não foi possível: " + (e.code || e.message)); } });
      m.querySelectorAll("[data-ocf]").forEach(b => b.onclick = () => window.GMI_OCROMU && GMI_OCROMU.detalhe(ctx, b.dataset.ocf));
      /* corrigir dados pessoais (gestores e Adm): nome errado na importação, nome incompleto, CPF… */
      const be = m.querySelector("#abFEdit"); if (be) {
        be.onclick = () => { const b = m.querySelector("#abFEdB"); b.style.display = b.style.display === "none" ? "" : "none"; };
        const nz = m.querySelector("#abENasc"); nz.addEventListener("input", () => { const d = nz.value.replace(/\D/g, "").slice(0, 8); nz.value = d.replace(/^(\d{2})(\d)/, "$1/$2").replace(/^(\d{2})\/(\d{2})(\d)/, "$1/$2/$3"); });
        m.querySelector("#abESalva").onclick = async () => { const v = k => m.querySelector(k).value.trim(), er = m.querySelector("#abEErr");
          const nome = v("#abENome").replace(/\s+/g, " ").toUpperCase(), cpf = so(v("#abECpf"));
          if (nome.split(" ").length < 2 && !confirm("O nome tem uma palavra só. Salvar assim mesmo?")) return;
          if (cpf && cpf.length !== 11) { er.textContent = "CPF precisa de 11 números."; return; }
          if (v("#abENasc") && !/^\d{2}\/\d{2}\/\d{4}$/.test(v("#abENasc"))) { er.textContent = "Data de nascimento: dd/mm/aaaa."; return; }
          if (cpf && cpf !== so(x.cpf)) { try { const q = await db.collection("abordados").where("cpf", "==", cpf).limit(2).get(); const o = q.docs.find(d => d.id !== id); if (o) { er.innerHTML = `Já existe a ficha de <b>${esc(o.data().nome || "")}</b> com esse CPF. Não salvei (seria cadastro duplicado).`; return; } } catch (e) { } }
          er.textContent = "Salvando…";
          try { await ref.update({ nome, alcunha: v("#abEAlc"), nomeSocial: v("#abENSoc").toUpperCase(), sexo: m.querySelector("#abESexo").value, nasc: v("#abENasc"), localNasc: v("#abELoc"), rg: v("#abERg"), cpf, filiacao: m.querySelector("#abEFil").value.split("\n").map(z => z.trim().toUpperCase()).filter(Boolean),
              nomeBusca: busca(nome + " " + v("#abEAlc") + " " + v("#abENSoc")), atualizadoPor: firebase.auth().currentUser.uid, atualizadoEm: FV().serverTimestamp() }); registra(db, "edicao", id); ficha(ctx, id); }
          catch (e) { er.textContent = "Não foi possível salvar: " + (e.code || e.message); } };
      }
      m.querySelector("#abFSalva").onclick = async () => {
        const tats = (x.tatuagens || []).map((t, i) => ({ ...t, local: limpa(m.querySelector(`[data-fl="${i}"]`).value), descricao: limpa(m.querySelector(`[data-fd="${i}"]`).value) }));
        try { await ref.update({ rosto: limpa(m.querySelector("#abFRo").value), observacoes: String(m.querySelector("#abFObs").value || "").trim().slice(0, 4000), tatuagens: tats, nomeBusca: busca(x.nome + " " + (x.alcunha || "") + " " + (x.nomeSocial || "")), atualizadoPor: firebase.auth().currentUser.uid, atualizadoEm: FV().serverTimestamp() }); registra(db, "edicao", id); m.querySelector("#abFErr").innerHTML = '<span style="color:#15803d">Correções salvas.</span>'; sugere(m.querySelector("#abFObs").value); }
        catch (e) { m.querySelector("#abFErr").textContent = "Não foi possível salvar: " + (e.code || e.message); }
      };
    } catch (e) { m.querySelector(".bx").insertAdjacentHTML("beforeend", `<p class="err">Sem acesso: ${esc(e.code || e.message)}</p>`); }
  }

  /* fotos para conferir (abordadosConferir, gerado todo dia pelo Actions do GMI-APP › "Abordados – conferir fotos"):
     rosto diferente das outras fotos da ficha e rosto do sexo contrário ao da ficha. "Está certo" não volta; o Adm pode retirar a foto. */
  let offConf = null;
  function avisosConf(ctx, box) {
    const { db } = ctx; if (offConf) offConf(); const EU = quem(ctx) || {}, RET = GMI.pode(EU, "abordadosFotoRetirar");
    offConf = db.collection("abordadosConferir").where("status", "==", "aberto").onSnapshot(async s => {
      const L = []; s.docs.forEach(d => (d.data().itens || []).forEach((it, i) => { if (it.status === "aberto") L.push({ a: d.id, i, ...it }); }));
      if (!L.length) { box.innerHTML = ""; return; }
      const nomes = {}, imgs = {}, existe = {};
      await Promise.all([...new Set(L.slice(0, 40).map(x => x.a))].map(async a => { try { const d = await db.collection("abordados").doc(a).get(); existe[a] = d.exists; nomes[a] = (d.data() || {}).nome || ""; } catch (e) { existe[a] = true; nomes[a] = a; } }));
      await Promise.all(L.slice(0, 40).map(async x => { if (!x.fid) return; try { imgs[x.a + "/" + x.fid] = ((await GMI.FOTOS.preencher((await db.collection("abordados").doc(x.a).collection("fotos").doc(x.fid).get()).data() || {})) || {}).img || ""; } catch (e) { } }));
      /* mostra todos os avisos (com ou sem foto); some o de ficha que não existe mais e o de "nome" que já foi corrigido ou que só caía por sobrenome (ex.: Placa) */
      const NAOP = /\b(VEICULO|APREENDID[OA]S?|MOTOCICLETA|CAMINHAO|BICICLETA|OCORRENCIA|BOLETIM|DROGAS?|ENTORPECENTES?|APREENSAO|MANDADO|FLAGRANTE|DENUNCIA|AVISO|INFORME|ATENCAO|SEM NOME|NAO INFORMADO|DESCONHECIDO)\b/;
      const nomeOk = n => { const b = busca(n); return b.split(" ").length >= 2 && !NAOP.test(b) && !/\d/.test(b); };
      const vivos = L.slice(0, 40).filter(x => existe[x.a] !== false && !(x.tipo === "nome" && nomeOk(nomes[x.a])));
      if (!vivos.length) { box.innerHTML = ""; return; }
      const grupos = Object.values(vivos.reduce((o, x) => ((o[x.a] = o[x.a] || []).push(x), o), {}));
      box.innerHTML = `<div style="border:2px solid #b91c1c;background:rgba(185,28,28,.06);border-radius:12px;padding:10px;margin:0 0 8px">
        <b style="color:#b91c1c">⚠ Para conferir: ${grupos.length} ficha(s)</b> <span class="mt">foto que não parece da mesma pessoa da ficha, rosto de outro sexo ou nome estranho/incompleto (verificação automática – confira; para corrigir o nome, abra a ficha)</span>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">${grupos.map(G => { const a = G[0].a, F = G.filter(x => x.fid && imgs[a + "/" + x.fid]), mot = [...new Set(G.map(x => x.motivo || ""))].filter(Boolean);
          /* uma ficha por cartão (28/12): as fotos lado a lado, para comparar de uma vez */
          return `<div style="width:${F.length > 1 ? 306 : 150}px;background:#fff;border-radius:10px;padding:6px;font-size:12px;color:#0b1b3f">
          <div style="display:flex;gap:6px">${F.length ? F.map(x => `<div style="flex:1;min-width:0"><img src="${imgs[a + "/" + x.fid]}" alt="" data-zoom style="width:100%;height:150px;object-fit:cover;border-radius:8px">
            ${RET ? `<button type="button" data-cftira="${esc(a)}|${esc(x.fid)}" style="border:0;border-radius:8px;padding:5px 6px;margin-top:4px;cursor:pointer;width:100%;color:#b91c1c">🗑 Retirar esta foto</button>` : ""}</div>`).join("")
            : `<div style="width:100%;height:150px;border-radius:8px;background:#eef2f9;display:flex;align-items:center;justify-content:center;color:#5b6884">sem foto</div>`}</div>
          <a href="#" data-cfa="${esc(a)}" style="font-weight:700;display:block;margin-top:3px">${esc(nomes[a] || a)}</a><div>${esc(mot.join(" · "))}</div>
          <button type="button" data-cfok="${esc(a)}|${G.map(x => x.i).join(",")}" style="border:0;border-radius:8px;padding:5px 6px;margin-top:4px;cursor:pointer;width:100%">Está certo</button>
          ${RET && G.some(x => x.tipo === "nome") ? `<button type="button" data-cfret="${esc(a)}" style="border:0;border-radius:8px;padding:5px 6px;margin-top:4px;cursor:pointer;width:100%;color:#b91c1c">🗑 Retirar ficha</button>` : ""}</div>`; }).join("")}</div></div>`;
      comZoom(box);
      box.querySelectorAll("[data-cfret]").forEach(x => x.onclick = async () => { const a = x.dataset.cfret;
        const motivo = prompt(`Retirar a ficha inteira de "${nomes[a] || ""}"? Vai para a lixeira (dá para recuperar). Motivo:`, "cadastro feito por erro (não é pessoa)"); if (motivo == null) return; if (motivo.trim().length < 3) { alert("Escreva o motivo."); return; }
        x.disabled = true; x.textContent = "Retirando…";
        try { await chamar("abordadoFichaRemover", { abordado: a, motivo: motivo.trim() }); } catch (e) { x.disabled = false; x.textContent = "🗑 Retirar ficha"; alert("Não foi possível: " + (e.message || e.code)); } });
      box.querySelectorAll("[data-cfa]").forEach(x => x.onclick = e => { e.preventDefault(); ficha(ctx, x.dataset.cfa); });
      box.querySelectorAll("[data-cfok]").forEach(x => x.onclick = async () => { const [a, is] = x.dataset.cfok.split("|"); x.disabled = true;
        try { const r = db.collection("abordadosConferir").doc(a), d = (await r.get()).data() || {}, it = (d.itens || []).slice(); is.split(",").forEach(i => { if (it[+i]) it[+i] = { ...it[+i], status: "ok", por: EU.nome || "", em2: Date.now() }; });
          await r.update({ itens: it, status: it.some(z => z.status === "aberto") ? "aberto" : "ok", por: EU.nome || "", porUid: firebase.auth().currentUser.uid, em2: Date.now() }); } catch (e) { x.disabled = false; alert("Não foi possível: " + (e.code || e.message)); } });
      box.querySelectorAll("[data-cftira]").forEach(x => x.onclick = async () => { const [a, fid] = x.dataset.cftira.split("|");
        const motivo = prompt("Retirar esta foto da ficha? Ela vai para a lixeira (dá para recuperar). Motivo:", "foto de outra pessoa"); if (motivo == null) return; if (motivo.trim().length < 3) { alert("Escreva o motivo."); return; }
        x.disabled = true; x.textContent = "Retirando…";
        try { await chamar("abordadoFotoRemover", { abordado: a, foto: fid, motivo: motivo.trim() });
          const r = db.collection("abordadosConferir").doc(a), d = (await r.get()).data() || {}, it = (d.itens || []).map(z => z.fid === fid ? { ...z, status: "ok", retirada: true, por: EU.nome || "", em2: Date.now() } : z);
          await r.update({ itens: it, status: it.some(z => z.status === "aberto") ? "aberto" : "ok", por: EU.nome || "", porUid: firebase.auth().currentUser.uid, em2: Date.now() }); }
        catch (e) { x.disabled = false; x.textContent = "🗑 Retirar foto"; alert("Não foi possível: " + (e.message || e.code)); } });
    }, () => { box.innerHTML = ""; });
  }

  /* avisos de rosto igual em cadastros diferentes (abordadosAlertas, gerados pelo reconhecimento facial) */
  let offDup = null;
  function avisosDup(ctx, box) {
    const { db } = ctx; if (offDup) offDup();
    offDup = db.collection("abordadosAlertas").where("status", "==", "aberto").onSnapshot(s => {
      /* avisos antigos (critério solto) com semelhança abaixo de 0,62 não aparecem mais (continuam guardados), salvo se o nome for igual nos dois lados */
      const L = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(a => a.criterio === 2 || a.d <= 0.38 || (a.nomeA && a.nomeA === a.nomeB)).sort((a, b) => a.d - b.d);
      const sem = a => Math.round((1 - a.d) * 100) / 100;
      box.innerHTML = `<div style="border:2px solid #d97706;background:rgba(217,119,6,.08);border-radius:12px;padding:10px;margin:0 0 8px">
        <b style="color:#b45309">⚠ Rosto igual em cadastros diferentes: ${L.length}</b> <button type="button" id="abDupV" style="margin-left:8px;border:0;border-radius:8px;padding:5px 10px;cursor:pointer">Verificar todos agora</button><span id="abDupMsg" class="mt" style="margin-left:6px"></span>
        ${L.slice(0, 20).map(a => `<div class="row" style="cursor:default"><div style="flex:1"><a href="#" data-dpa="${esc(a.a)}">${esc(a.nomeA || a.a)}</a> × <a href="#" data-dpa="${esc(a.b)}">${esc(a.nomeB || a.b)}</a> <span class="mt">semelhança ${esc(sem(a))}${a.d2 != null ? " (2ª foto " + esc(Math.round((1 - a.d2) * 100) / 100) + ")" : ""}</span></div>
          <button type="button" data-dpm="${esc(a.id)}" style="border:0;border-radius:8px;padding:5px 8px;cursor:pointer">Mesma pessoa</button> <button type="button" data-dpd="${esc(a.id)}" style="border:0;border-radius:8px;padding:5px 8px;cursor:pointer">Pessoas diferentes</button></div>`).join("") || '<div class="mt">Nenhum aviso aberto. Os avisos aparecem quando o reconhecimento facial prepara o índice das fotos.</div>'}
        <details id="abDupJa" style="margin-top:8px"><summary class="mt" style="cursor:pointer">Já conferidos (desfazer)</summary><div id="abDupJaL" class="mt">Carregando…</div></details></div>`;
      box.querySelectorAll("[data-dpa]").forEach(x => x.onclick = e => { e.preventDefault(); ficha(ctx, x.dataset.dpa); });
      box.querySelectorAll("[data-dpm],[data-dpd]").forEach(x => x.onclick = async () => { const id = x.dataset.dpm || x.dataset.dpd, a = L.find(z => z.id === id) || {};
        if (x.dataset.dpd && !confirm(`Confirmar: ${a.nomeA || ""} e ${a.nomeB || ""} são PESSOAS DIFERENTES?\n\nSe não tiver certeza, toque em Cancelar e abra as duas fichas para comparar. (Dá para desfazer em "Já conferidos".)`)) return;
        const obs = x.dataset.dpm ? prompt("Mesma pessoa: anote o que foi verificado (ex.: nome falso, documento de outro):", "") : "";
        if (obs === null) return; try { await db.collection("abordadosAlertas").doc(id).update({ status: x.dataset.dpm ? "mesma" : "diferentes", por: (quem(ctx) || {}).nome || "", porUid: firebase.auth().currentUser.uid, em2: Date.now(), obs: String(obs || "").slice(0, 300) }); } catch (e) { alert("Não foi possível: " + (e.code || e.message)); } });
      /* já conferidos: lista os últimos e permite desfazer (volta para "aberto") */
      const ja = box.querySelector("#abDupJa"); if (ja) ja.ontoggle = async () => { if (!ja.open) return; const el = box.querySelector("#abDupJaL");
        try { const [q1, q2] = await Promise.all([db.collection("abordadosAlertas").where("status", "==", "diferentes").limit(60).get(), db.collection("abordadosAlertas").where("status", "==", "mesma").limit(60).get()]);
          const J = q1.docs.concat(q2.docs).map(d => ({ id: d.id, ...d.data() })).sort((p, q) => (q.em2 || 0) - (p.em2 || 0)).slice(0, 40);
          el.innerHTML = J.length ? J.map(a => `<div class="row" style="cursor:default"><div style="flex:1"><a href="#" data-dpa="${esc(a.a)}">${esc(a.nomeA || a.a)}</a> × <a href="#" data-dpa="${esc(a.b)}">${esc(a.nomeB || a.b)}</a>
            <span class="mt">${a.status === "mesma" ? "mesma pessoa" : "pessoas diferentes"} · ${esc(a.por || "")}${a.em2 ? " · " + esc(new Date(a.em2).toLocaleString("pt-BR")) : ""}</span></div>
            <button type="button" data-dpu="${esc(a.id)}" style="border:0;border-radius:8px;padding:5px 8px;cursor:pointer">Desfazer</button></div>`).join("") : "Nenhum conferido ainda.";
          el.querySelectorAll("[data-dpa]").forEach(x => x.onclick = e => { e.preventDefault(); ficha(ctx, x.dataset.dpa); });
          el.querySelectorAll("[data-dpu]").forEach(x => x.onclick = async () => { if (!confirm("Desfazer a conferência? O aviso volta para a lista de abertos.")) return; x.disabled = true;
            try { await db.collection("abordadosAlertas").doc(x.dataset.dpu).update({ status: "aberto", por: (quem(ctx) || {}).nome || "", porUid: firebase.auth().currentUser.uid, em2: Date.now(), obs: "desfeito" }); x.closest(".row").remove(); }
            catch (e) { x.disabled = false; alert("Não foi possível: " + (e.code || e.message)); } });
        } catch (e) { el.textContent = "Não foi possível carregar: " + (e.code || e.message); } };
      const v = box.querySelector("#abDupV"); if (v) v.onclick = async () => { if (!window.GMI_RECON || !GMI_RECON.verificarTodos) return; v.disabled = true; const msgEl = box.querySelector("#abDupMsg");
        try { const n = await GMI_RECON.verificarTodos(db, t => { if (msgEl) msgEl.textContent = t; }); if (box.querySelector("#abDupMsg")) box.querySelector("#abDupMsg").textContent = n ? n + " aviso(s) novo(s)." : "Nenhum aviso novo."; } catch (e) { if (msgEl) msgEl.textContent = "Não foi possível: " + e.message; } v.disabled = false; };
    }, () => { box.innerHTML = ""; });
  }

  /* ---------------- App: tela inicial dos Abordados (novo + consultar) ---------------- */
  let offApp = null;
  function abrir(ctx) {
    const m = modal("abApp");
    m.innerHTML = `<div class="bx"><div class="top"><h2>Abordados</h2><button class="b" id="abAx">Fechar</button></div>
      <button class="b ok" id="abAn" style="width:100%;min-height:52px;font-size:16px;margin:4px 0 8px">+ Novo abordado</button>${botaoRF(ctx)}<div id="abAl"></div></div>`;
    ligaRF(ctx, m);
    m.querySelector("#abAx").onclick = () => { if (offApp) offApp(); offApp = null; m.hidden = true; m.innerHTML = ""; };
    m.querySelector("#abAn").onclick = () => novo(ctx);
    if (offApp) offApp(); offApp = lista(ctx, m.querySelector("#abAl"));
  }

  /* reconhecimento facial (reconhecimento.js): o botão só aparece para quem tem a permissão; as regras também exigem */
  const quem = ctx => ctx.ME || ctx.U;
  const botaoRF = ctx => window.GMI_RECON && GMI.pode(quem(ctx), "reconhecimento") ? '<button id="abRF" type="button" style="width:100%;min-height:46px;margin:0 0 8px;border:0;border-radius:11px;background:#001A67;color:#fff;font-weight:700;font-size:14.5px;cursor:pointer">Reconhecimento facial</button>' : "";
  function ligaRF(ctx, el) { const b = el.querySelector("#abRF"); if (b) b.onclick = () => GMI_RECON.abrir({ ...ctx, ME: quem(ctx) }); }

  /* ---------------- Central: dentro da aba ROMU ---------------- */
  let offCen = null;
  function central(ctx, el) {
    if (!el) return; if (offCen) offCen();
    estilo(); el.innerHTML = `<h3 style="margin:14px 0 4px">Abordados</h3><p class="mut" style="margin:0 0 6px;font-size:13px">Cadastro feito pelos GMs no app da viatura ou aqui na Central. Clique para ver a ficha, as fotos e as abordagens.</p>
      <button id="abCN" type="button" style="width:100%;min-height:46px;margin:0 0 8px;border:0;border-radius:11px;background:#15803d;color:#fff;font-weight:700;font-size:14.5px;cursor:pointer">+ Novo abordado</button>${botaoRF(ctx)}<div id="abCl"></div>`;
    el.querySelector("#abCN").onclick = () => novo({ ...ctx, U: ctx.ME, central: true });
    if (GMI.pode(ctx.ME, "reconhecimento") || GMI.pode(ctx.ME, "abordadosFotoRetirar")) { const bc = document.createElement("div"); bc.id = "abConf"; el.querySelector("#abCl").before(bc); avisosConf(ctx, bc); }
    if (GMI.pode(ctx.ME, "reconhecimento")) { const box = document.createElement("div"); box.id = "abDups"; el.querySelector("#abCl").before(box); avisosDup(ctx, box); }
    if (window.GMI_ABIMP && GMI.pode(ctx.ME, "reconhecimentoAutorizar")) { const b = document.createElement("button"); b.type = "button"; b.textContent = "Importar do WhatsApp (grupo Abordados)";
      b.style.cssText = "width:100%;min-height:42px;margin:0 0 8px;border:1px dashed #9aa6c4;border-radius:11px;background:transparent;color:inherit;font-weight:700;cursor:pointer"; b.onclick = () => GMI_ABIMP.abrir(ctx); el.querySelector("#abCN").after(b); }
    ligaRF(ctx, el);
    offCen = lista(ctx, el.querySelector("#abCl"));
  }

  window.GMI_ABORD = { ligaPar, sispLer, limpaAlcunha, zoom, abrir, novo, central, ficha, ler, estilo, modal, notaFoto, notaDe, pareceTela, hashFoto, semRepetidas, pareceNome, nomeSolto, limpaNome };
})();
