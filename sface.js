/* GMI – Reconhecimento facial com SFace (OpenCV Zoo, licença Apache 2.0) e detector YuNet (MIT), rodando no aparelho
   com onnxruntime-web. Mesmo cálculo do OpenCV (FaceDetectorYN + FaceRecognizerSF.alignCrop/feature), conferido no banco público LFW
   pelo Actions do GMI-APP ("Teste dos modelos de reconhecimento facial"). Funciona no navegador e no Node (teste).
   Uso: const m = await GMI_SFACE.carregar(ort, { yunet: url, sface: url });
        const faces = await GMI_SFACE.detectar(m, canvas);                 // [{ box:[x,y,w,h], kps:[[x,y]×5], score }]
        const v = await GMI_SFACE.assinatura(m, canvas, faces[0]);        // Float32Array(128), norma 1 (normal + espelhado)
        GMI_SFACE.similaridade(v1, v2)                                     // cosseno: quanto MAIOR, mais parecido */
(function (raiz) {
  "use strict";
  const MOLDE = [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]];   // posições-padrão (112×112)
  let criaCanvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  function usarCanvas(f) { criaCanvas = f; }
  async function carregar(ort, urls, opc) {
    const op = { executionProviders: [(opc && opc.provedor) || (typeof window === "undefined" ? "cpu" : "wasm")], graphOptimizationLevel: "all" };
    const [det, rec] = await Promise.all([ort.InferenceSession.create(urls.yunet, op), ort.InferenceSession.create(urls.sface, op)]);
    return { ort, det, rec };
  }
  /* YuNet: entrada BGR 0–255, NCHW 640×640 (a imagem é reduzida para caber, sem ampliar, e completada com preto) */
  async function detectar(m, fonte, opc) {
    opc = opc || {}; const lim = opc.limite || 0.6, nmsT = opc.nms || 0.3, MAXL = opc.maxLado || 640;
    const W0 = fonte.width, H0 = fonte.height, k = Math.min(1, MAXL / Math.max(W0, H0)), w = Math.round(W0 * k), h = Math.round(H0 * k);
    // o modelo do OpenCV Zoo tem entrada fixa 640×640: a imagem vai no canto e o resto fica preto
    const PW = MAXL, PH = MAXL, c = criaCanvas(PW, PH), x = c.getContext("2d");
    x.fillStyle = "#000"; x.fillRect(0, 0, PW, PH); x.drawImage(fonte, 0, 0, w, h);
    const px = x.getImageData(0, 0, PW, PH).data, N = PW * PH, t = new Float32Array(3 * N);
    for (let i = 0; i < N; i++) { t[i] = px[i * 4 + 2]; t[N + i] = px[i * 4 + 1]; t[2 * N + i] = px[i * 4]; }   // B, G, R
    const ent = {}; ent[m.det.inputNames[0]] = new m.ort.Tensor("float32", t, [1, 3, PH, PW]);
    const o = await m.det.run(ent), F = [];
    for (const s of [8, 16, 32]) {
      const cls = o["cls_" + s].data, obj = o["obj_" + s].data, bb = o["bbox_" + s].data, kp = o["kps_" + s].data, cols = PW / s, rows = PH / s;
      for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
        const i = r * cols + q, sc = Math.sqrt(Math.min(1, Math.max(0, cls[i])) * Math.min(1, Math.max(0, obj[i]))); if (sc < lim) continue;
        const cx = (q + bb[i * 4]) * s, cy = (r + bb[i * 4 + 1]) * s, bw = Math.exp(bb[i * 4 + 2]) * s, bh = Math.exp(bb[i * 4 + 3]) * s;
        const kps = []; for (let j = 0; j < 5; j++) kps.push([((q + kp[i * 10 + 2 * j]) * s) / k, ((r + kp[i * 10 + 2 * j + 1]) * s) / k]);
        F.push({ box: [(cx - bw / 2) / k, (cy - bh / 2) / k, bw / k, bh / k], kps, score: sc });
      }
    }
    F.sort((a, b) => b.score - a.score); const R = [];
    const iou = (a, b) => { const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]), x2 = Math.min(a[0] + a[2], b[0] + b[2]), y2 = Math.min(a[1] + a[3], b[1] + b[3]); const I = Math.max(0, x2 - x1) * Math.max(0, y2 - y1); return I / (a[2] * a[3] + b[2] * b[3] - I || 1); };
    for (const f of F) if (!R.some(g => iou(g.box, f.box) > nmsT)) R.push(f);
    return R;
  }
  /* semelhança (rotação + escala + deslocamento) que leva os 5 pontos do rosto ao molde – método de Umeyama, como o OpenCV */
  function semelhanca(src, dst) {
    const n = src.length; let mx = 0, my = 0, ux = 0, uy = 0; for (let i = 0; i < n; i++) { mx += src[i][0]; my += src[i][1]; ux += dst[i][0]; uy += dst[i][1]; } mx /= n; my /= n; ux /= n; uy /= n;
    let a = 0, b = 0, v = 0; for (let i = 0; i < n; i++) { const sx = src[i][0] - mx, sy = src[i][1] - my, dx = dst[i][0] - ux, dy = dst[i][1] - uy; a += sx * dx + sy * dy; b += sx * dy - sy * dx; v += sx * sx + sy * sy; }
    const c = a / v, s = b / v;   // matriz [[c,-s],[s,c]]
    return { a: c, b: s, c: -s, d: c, e: ux - (c * mx - s * my), f: uy - (s * mx + c * my) };
  }
  function alinhar(fonte, face, espelho) {
    const T = semelhanca(face.kps, MOLDE), c = criaCanvas(112, 112), x = c.getContext("2d");
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
    if (espelho) { x.translate(112, 0); x.scale(-1, 1); }
    x.transform(T.a, T.b, T.c, T.d, T.e, T.f); x.drawImage(fonte, 0, 0); return c;
  }
  /* SFace: entrada RGB 0–255, NCHW 112×112; saída 128 números. Média do rosto normal e espelhado, norma 1 */
  async function vetor(m, c) {
    const px = c.getContext("2d").getImageData(0, 0, 112, 112).data, N = 112 * 112, t = new Float32Array(3 * N);
    for (let i = 0; i < N; i++) { t[i] = px[i * 4]; t[N + i] = px[i * 4 + 1]; t[2 * N + i] = px[i * 4 + 2]; }
    const ent = {}; ent[m.rec.inputNames[0]] = new m.ort.Tensor("float32", t, [1, 3, 112, 112]);
    const o = await m.rec.run(ent); return o[m.rec.outputNames[0]].data;
  }
  const norma = v => { let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s) || 1; return Float32Array.from(v, x => x / s); };
  async function assinatura(m, fonte, face) {
    const a = norma(await vetor(m, alinhar(fonte, face, false))), b = norma(await vetor(m, alinhar(fonte, face, true)));
    return norma(a.map((x, i) => x + b[i]));
  }
  const similaridade = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
  /* frontalidade pelos 5 pontos: nariz no meio dos olhos e cabeça reta (0 a 1) */
  function frontal(face) {
    const [oe, od, nz] = face.kps, r = (nz[0] - oe[0]) / Math.max(1, od[0] - oe[0]), inc = Math.abs(Math.atan2(od[1] - oe[1], od[0] - oe[0]));
    return Math.max(0, 1 - Math.abs(r - 0.5) * 2.2) * Math.max(0, 1 - inc / 0.5);
  }
  const api = { carregar, detectar, alinhar, assinatura, similaridade, frontal, usarCanvas, MOLDE };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else raiz.GMI_SFACE = api;
})(typeof window !== "undefined" ? window : globalThis);
