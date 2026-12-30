/* Diário de Bordo das Viaturas da GMI – mesmos itens do Google Forms usado até hoje, em etapas no app.
   Usado no app (preenchimento pelo motorista na entrada e na saída do serviço) e na Central (aba Viaturas › Diário de bordo).
   A lista de viaturas vem do Firestore; nada de frota fica neste arquivo. */
window.GMI_BORDO = (function () {
  const TURNOS = ["ALPHA", "BRAVO", "CHARLIE", "DELTA", "ECHO", "FOX"];
  const SETORES = ["SUPERVISÃO", "01", "02", "03", "04", "SANTA REGINA", "05", "GAMF", "GPCAMI", "ESCOLA GUARDADA", "REFORÇADA", "HORA EXTRA", "OFICINA/MECÂNICA/MANUTENÇÃO"];
  const GRUPOS = [
    { k: "seguranca", t: "SEGURANÇA", op: ["BOM", "RUIM"], itens: [["pneus", "ESTADO PNEUS"], ["estepe", "ESTEPE"], ["freios", "FREIOS"], ["fluidos", "FLUÍDOS MOTOR"], ["radio", "RÁDIO COMUNICADOR"], ["giroflex", "GIROFLEX / SIRENE"]] },
    { k: "acessorios", t: "ACESSÓRIOS", op: ["OK", "FALTANDO"], itens: [["cones", "5 CONES"], ["pasta", "PASTA DOCUMENTOS (cartão abastecimento, TRV, RRD, Termo constatação)"], ["talonario", "TALONÁRIO"]] },
    { k: "iluminacao", t: "ILUMINAÇÃO", op: ["OK", "QUEIMADO"], itens: [["dianteiros", "FARÓIS DIANTEIROS"], ["traseiros", "FARÓIS TRASEIROS"]] }
  ];
  const CONDICAO = ["SUJA", "RAZOÁVEL", "LIMPA"];
  const MAX_FS = 3;   // fotos da sujeira (reduzidas para 1024 px, guardadas no próprio registro)
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const hojeL = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const dataBR = d => d ? String(d).split("-").reverse().join("/") : "";

  /* setores do formulário a partir da guarnição (Setor 2 → 02, Escola Guardada, Reforçada...) */
  function setoresDe(g) {
    const r = [], txt = [g && g.setor, g && g.setor2, g && g.tipo].filter(Boolean).join(" | ");
    for (const m of txt.matchAll(/Setor\s*(\d)/gi)) r.push("0" + m[1]);
    const T = txt.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
    if (/SUPERVIS/.test(T)) r.push("SUPERVISÃO");
    if (/ESCOLA GUARDADA/.test(T)) r.push("ESCOLA GUARDADA");
    if (/REFORCADA/.test(T)) r.push("REFORÇADA");
    if (/AMBIENTAL|GAMF/.test(T)) r.push("GAMF");
    if (/MANUTEN/.test(T)) r.push("OFICINA/MECÂNICA/MANUTENÇÃO");
    return [...new Set(r)];
  }
  /* itens com problema (RUIM / FALTANDO / QUEIMADO) */
  function problemas(d) {
    const r = [];
    if (!d || d.feito === false || d.tipo === "saida") return r;
    for (const G of GRUPOS) for (const [k, n] of G.itens) { const v = (d[G.k] || {})[k]; if (v && v === G.op[1]) r.push(n.replace(/ \(.*\)/, "") + ": " + v); }
    if (d.condicao === "SUJA") r.push("LIMPEZA: VIATURA SUJA" + ((d.fotosSujeira || []).length ? ` (${d.fotosSujeira.length} foto${d.fotosSujeira.length > 1 ? "s" : ""})` : ""));   // a guarnição anterior deve entregar a viatura em condições de uso (NGA, art. 62)
    return r;
  }
  /* ---------- formulário em etapas (app): uma tela por vez, botões grandes, checklist com "tudo OK" ---------- */
  const NOMES = {   // nome curto, detalhe e ícone de cada item do checklist
    pneus: ["Pneus", "estado dos 4 pneus", "pneu"], estepe: ["Estepe", "pneu reserva", "pneu"], freios: ["Freios", "pedal e freio de mão", "freio"],
    fluidos: ["Fluidos do motor", "óleo, água e freio", "gota"], radio: ["Rádio comunicador", "liga e transmite", "radio"], giroflex: ["Giroflex e sirene", "luzes e som", "sirene"],
    cones: ["5 cones", "no porta-malas", "cone"], pasta: ["Pasta de documentos", "cartão abastecimento, TRV, RRD, termo de constatação", "pasta"], talonario: ["Talonário", "talonário de multa", "pasta"],
    dianteiros: ["Faróis dianteiros", "baixo, alto e setas", "farol"], traseiros: ["Faróis traseiros", "lanternas, freio e ré", "farol"]
  };
  const ICON = {
    pneu: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>', freio: '<circle cx="12" cy="12" r="8"/><path d="M12 4v4M12 16v4M4 12h4M16 12h4"/>',
    gota: '<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/>', radio: '<rect x="7" y="7" width="10" height="14" rx="2"/><path d="M10 7V3M10 12h4M10 16h4"/>',
    sirene: '<path d="M7 18v-6a5 5 0 0 1 10 0v6"/><path d="M5 18h14v3H5zM12 3v2M4 8l1.5 1M20 8l-1.5 1"/>', cone: '<path d="M10 4h4l4 15H6z"/><path d="M8 11h8M4 19h16"/>',
    pasta: '<path d="M4 7h6l2 2h8v10H4z"/>', farol: '<path d="M9 6a6 6 0 0 0 0 12h3V6z"/><path d="M15 8l5-1M15 12h5M15 16l5 1"/>',
    seguranca: '<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/>', acessorios: '<rect x="4" y="7" width="16" height="13" rx="2"/><path d="M9 7V4h6v3"/>',
    iluminacao: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
    entrada: '<path d="M10 17l5-5-5-5"/><path d="M15 12H3M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/>', saida: '<path d="M14 17l5-5-5-5"/><path d="M19 12H7M10 20H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h4"/>'
  };
  const ic = (k, cor) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="${cor || "currentColor"}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k] || ""}</svg>`;
  const ROT_OP = { BOM: "Bom", RUIM: "Ruim", OK: "OK", FALTANDO: "Faltando", QUEIMADO: "Queimado" };
  const COND = { "SUJA": ["Suja", "precisa lavar", "#D92D20", "#FDECEA"], "RAZOÁVEL": ["Razoável", "dá para usar", "#B7791F", "#FFF6DD"], "LIMPA": ["Limpa", "em ordem", "#1FA463", "#E6F6EE"] };
  function css() {
    if (document.getElementById("dbCss2")) return;
    const s = document.createElement("style"); s.id = "dbCss2";
    s.textContent = `.dbw{--n:#001A67;--g:#F2C200;--ok:#1FA463;--no:#D92D20;color:#0F1830}
.dbw .topo{position:sticky;top:-18px;background:#fff;z-index:2;padding:4px 0 10px;margin:0 0 6px}
.dbw .barra{height:6px;border-radius:6px;background:#E1E5EE;overflow:hidden}.dbw .barra i{display:block;height:100%;background:linear-gradient(90deg,var(--n),#2563EB);border-radius:6px;transition:width .25s}
.dbw .passo{display:flex;justify-content:space-between;align-items:baseline;margin-top:8px}.dbw .passo b{font-size:19px;color:var(--n)}.dbw .passo span{font-size:12.5px;color:#5B6478;font-weight:700}
.dbw .dbtela{animation:dbIn .18s ease-out both}@keyframes dbIn{from{transform:translateX(14px)}to{transform:none}}
.dbw .dbl{display:block;background:none;padding:0;border:0;border-radius:0;font-size:12.5px;font-weight:800;color:#5B6478;letter-spacing:.3px;margin:16px 0 7px;text-transform:uppercase}
.dbw .duo{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.dbw .big{border:2px solid #E1E5EE;background:#fff;border-radius:18px;padding:14px 12px;display:flex;flex-direction:column;align-items:flex-start;gap:6px;font-weight:800;font-size:16px;color:#0F1830;text-align:left;min-height:84px;cursor:pointer}
.dbw .big small{font-weight:600;color:#5B6478;font-size:12.5px}.dbw .big.on{border-color:var(--n);background:#EEF2FF;box-shadow:0 0 0 3px rgba(0,26,103,.12)}
.dbw .chips{display:flex;flex-wrap:wrap;gap:8px}.dbw .chips.rolar{flex-wrap:nowrap;overflow-x:auto;padding-bottom:4px}
.dbw .chip{border:2px solid #E1E5EE;background:#fff;border-radius:999px;padding:10px 15px;font-weight:800;font-size:15px;color:#0F1830;white-space:nowrap;cursor:pointer}
.dbw .chip.on{background:var(--n);border-color:var(--n);color:#fff}
.dbw .km{font-size:30px;font-weight:800;text-align:center;letter-spacing:1px;padding:14px;border-radius:16px;border:2px solid #E1E5EE;width:100%;box-sizing:border-box;color:var(--n)}
.dbw .km:focus{border-color:var(--n);outline:none}.dbw .dica{font-size:12.5px;color:#5B6478;margin-top:6px;text-align:center}.dbw .dica.alerta{color:#B42318;font-weight:700}
.dbw .quando{display:flex;align-items:center;justify-content:space-between;background:#F2F4F8;border-radius:14px;padding:10px 14px;font-weight:700}.dbw .quando button{background:none;border:0;color:#2563EB;font-weight:800;font-size:14px;padding:4px;cursor:pointer}
.dbw .tudo{width:100%;border:0;border-radius:16px;padding:14px;font-size:16px;font-weight:800;background:#E6F6EE;color:#11683a;display:flex;align-items:center;justify-content:center;gap:8px;cursor:pointer;margin:4px 0 10px}
.dbw .item{border:1.5px solid #E1E5EE;border-radius:18px;padding:12px;margin:0 0 10px;background:#fff;transition:border-color .15s,background .15s}
.dbw .item.bom{border-color:#9ad8b6;background:#F4FBF7}.dbw .item.mau{border-color:#f2a59e;background:#FFF5F4}
.dbw .item .cab{display:flex;align-items:center;gap:10px}.dbw .item .ico{width:42px;height:42px;border-radius:12px;background:#EEF1F7;display:flex;align-items:center;justify-content:center;color:var(--n);flex:none}
.dbw .item.bom .ico{background:#dff5e8;color:#11683a}.dbw .item.mau .ico{background:#fde2df;color:#B42318}
.dbw .item .nm{flex:1;min-width:0}.dbw .item .nm b{display:block;font-size:15.5px}.dbw .item .nm small{color:#5B6478;font-size:12px}
.dbw .sn{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}
.dbw .sn button{border:2px solid #E1E5EE;background:#fff;border-radius:12px;padding:11px 6px;font-weight:800;font-size:15px;cursor:pointer;color:#0F1830}
.dbw .sn button.s.on{background:var(--ok);border-color:var(--ok);color:#fff}.dbw .sn button.n.on{background:var(--no);border-color:var(--no);color:#fff}
.dbw .nota{margin-top:8px;width:100%;box-sizing:border-box;border:1.5px solid #f2a59e;border-radius:12px;padding:10px;font-size:15px}
.dbw .cond{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px}.dbw .cond button{border:2px solid #E1E5EE;border-radius:16px;padding:14px 6px;background:#fff;font-weight:800;font-size:15px;display:flex;flex-direction:column;align-items:center;gap:4px;cursor:pointer;color:#0F1830}
.dbw .cond button i{width:22px;height:22px;border-radius:50%;display:block}.dbw .cond button small{font-weight:600;font-size:11.5px;color:#5B6478}
.dbw select.dbsel{font-size:20px;font-weight:800;color:#001A67;padding:16px 44px 16px 16px;border:2px solid #E1E5EE;border-radius:16px;-webkit-appearance:none;appearance:none;background:#fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='%23001A67' stroke-width='2.5'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E") no-repeat right 14px center}.dbw select.dbsel.ok{border-color:#001A67}
.dbw select,.dbw textarea,.dbw input.ln{width:100%;box-sizing:border-box;border:1.5px solid #E1E5EE;border-radius:14px;padding:12px;font-size:16px;background:#fff}
.dbw .res{border:1.5px solid #E1E5EE;border-radius:18px;overflow:hidden}.dbw .res div{display:flex;justify-content:space-between;gap:10px;padding:11px 14px;border-bottom:1px solid #EEF1F7;font-size:14.5px}.dbw .res div:last-child{border:0}.dbw .res span{color:#5B6478}.dbw .res b{text-align:right}
.dbw .selo{border-radius:16px;padding:14px;font-weight:800;display:flex;gap:10px;align-items:center;margin:0 0 12px}.dbw .selo.ok{background:#E6F6EE;color:#11683a}.dbw .selo.no{background:#FDECEA;color:#B42318}
.dbw .nav{position:sticky;bottom:-18px;background:#fff;display:flex;gap:10px;padding:12px 0 4px;margin-top:14px;border-top:1px solid #EEF1F7}
.dbw .nav button{flex:1;border-radius:14px;padding:14px;font-size:16px;font-weight:800;border:0;cursor:pointer}.dbw .nav .vol{background:#EEF1F7;color:#0F1830;flex:.6}.dbw .nav .prox{background:var(--n);color:#fff}.dbw .nav .env{background:var(--ok)}
.dbw .erro{color:#B42318;font-weight:700;font-size:14px;margin-top:8px;min-height:1em}`;
    document.head.appendChild(s);
  }
  /* desenha o formulário em etapas. o = {vtrs:[[prefixo,placa]], nomes:[{g,n}], pre:{...}, kmAnterior, onFim(bool)} */
  function formulario(el, o) {
    css(); o = o || {}; const p = o.pre || {};
    const st = { tipo: p.tipo || "entrada", data: p.data || "", hora: p.hora || "", turno: p.turno || "", vtr: p.vtr ? String(p.vtr) : "", setores: (p.setores || []).slice(), km: p.km || "", condicao: p.condicao || "", obs: p.obs || "", condutor: p.condutor || "", notas: {}, mudaQuando: false, fotosSujeira: (p.fotosSujeira || []).slice() };
    for (const G of GRUPOS) st[G.k] = Object.assign({}, p[G.k] || {});
    const placa = v => ((o.vtrs || []).find(x => String(x[0]) === v) || [])[1] || "";
    const vts = [...new Set((o.vtrs || []).map(v => String(v[0])).filter(Boolean).concat(st.vtr ? [st.vtr] : []))];
    let passo = 0;
    const passos = () => st.tipo === "saida" ? ["viatura", "turno", "final", "conferir"] : ["viatura", "turno", "seguranca", "acessorios", "iluminacao", "final", "conferir"];
    const TIT = { viatura: "Viatura", turno: st => st.tipo === "saida" ? "Turno" : "Turno e setor", seguranca: "Segurança", acessorios: "Acessórios", iluminacao: "Iluminação", final: st => st.tipo === "saida" ? "Observações" : "Limpeza e condutor", conferir: "Conferir e enviar" };
    const tit = k => typeof TIT[k] === "function" ? TIT[k](st) : TIT[k];
    const G_ = k => GRUPOS.find(g => g.k === k);
    const kmAnt = +o.kmAnterior || 0;

    function telaViatura() {
      const ag = st.data && st.hora ? `${st.data === hojeL() ? "Hoje" : dataBR(st.data)}, ${st.hora}` : "Agora";
      return `<div class="dbl">O que você vai registrar?</div>
<div class="duo"><button type="button" class="big${st.tipo === "entrada" ? " on" : ""}" data-tipo="entrada">${ic("entrada")}Entrada<small>início do serviço</small></button><button type="button" class="big${st.tipo === "saida" ? " on" : ""}" data-tipo="saida">${ic("saida")}Saída<small>fim do serviço</small></button></div>
<div class="dbl">Viatura</div><select id="dbVtr" class="dbsel${st.vtr ? " ok" : ""}"><option value="">Toque para escolher a viatura</option>${vts.map(v => `<option value="${esc(v)}"${st.vtr === v ? " selected" : ""}>VTR ${esc(v)}${placa(v) ? " · " + esc(placa(v)) : ""}</option>`).join("")}</select>
<div class="dbl">Quilometragem do painel</div><input class="km" id="dbKm" inputmode="numeric" placeholder="000000" value="${esc(st.km)}" autocomplete="off"><div class="dica" id="dbKmDica">${kmAnt ? `Último km registrado nesta viatura: ${kmAnt.toLocaleString("pt-BR")}` : "Digite só os números."}</div>
<div class="dbl">Data e horário</div><div class="quando"><span>${esc(ag)}</span><button type="button" data-quando>${st.mudaQuando ? "Ok" : "Alterar"}</button></div>
${st.mudaQuando ? `<div class="duo" style="margin-top:8px"><input class="ln" type="date" id="dbData" value="${esc(st.data)}"><input class="ln" type="time" id="dbHora" value="${esc(st.hora)}"></div>` : ""}`;
    }
    function telaTurno() {
      return `<div class="dbl">Turno</div><div class="chips">${TURNOS.map(t => `<button type="button" class="chip${st.turno === t ? " on" : ""}" data-turno="${t}" style="min-width:30%">${t.charAt(0) + t.slice(1).toLowerCase()}</button>`).join("")}</div>
${st.tipo === "saida" ? "" : `<div class="dbl">Setor (pode marcar mais de um)</div><div class="chips">${SETORES.map(t => `<button type="button" class="chip${st.setores.includes(t) ? " on" : ""}" data-setor="${esc(t)}">${esc(/^\d\d$/.test(t) ? "Setor " + (+t) : t.charAt(0) + t.slice(1).toLowerCase())}</button>`).join("")}</div>`}`;
    }
    function telaGrupo(k) {
      const G = G_(k), resp = G.itens.filter(([i]) => st[k][i]).length;
      return `<button type="button" class="tudo" data-tudo="${k}">${ic("seguranca", "#11683a").replace(ICON.seguranca, '<path d="M5 12l5 5L20 7"/>')}Tudo ${ROT_OP[G.op[0]]} – continuar</button>
<div class="dica" style="text-align:left;margin:-4px 0 10px">${resp} de ${G.itens.length} respondidos. Se algum item tiver problema, marque <b>${ROT_OP[G.op[1]]}</b> e diga o que houve.</div>
${G.itens.map(([i]) => { const v = st[k][i], N = NOMES[i] || [i, "", "pasta"], bom = v === G.op[0], mau = v === G.op[1];
  return `<div class="item${bom ? " bom" : mau ? " mau" : ""}"><div class="cab"><div class="ico">${ic(N[2])}</div><div class="nm"><b>${esc(N[0])}</b><small>${esc(N[1])}</small></div></div>
<div class="sn"><button type="button" class="s${bom ? " on" : ""}" data-it="${k}|${i}|${G.op[0]}">✓ ${ROT_OP[G.op[0]]}</button><button type="button" class="n${mau ? " on" : ""}" data-it="${k}|${i}|${G.op[1]}">✕ ${ROT_OP[G.op[1]]}</button></div>
${mau ? `<input class="nota" data-nota="${i}" placeholder="O que houve? (obrigatório)" value="${esc(st.notas[i] || "")}">` : ""}</div>`; }).join("")}`;
    }
    function telaFinal() {
      const nomes = (o.nomes || []).slice(); if (st.condutor && !nomes.some(x => x.g === st.condutor)) nomes.unshift({ g: st.condutor, n: "" });
      return `${st.tipo === "saida" ? "" : `<div class="dbl">Como está a limpeza da viatura?</div><div class="cond">${CONDICAO.map(c => { const C = COND[c]; return `<button type="button" data-cond="${c}" style="${st.condicao === c ? `border-color:${C[2]};background:${C[3]}` : ""}"><i style="background:${C[2]}"></i>${C[0]}<small>${C[1]}</small></button>`; }).join("")}</div>${st.condicao === "SUJA" ? `<div class="dica" style="text-align:left;margin:4px 0 6px">Viatura suja é registrada como alteração e vai para a Supervisão. Se puder, tire foto da sujeira (até ${MAX_FS}).</div>
<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:6px">${st.fotosSujeira.length < MAX_FS ? `<label class="fsBt" style="flex:1;min-width:140px;text-align:center;padding:12px;border:2px dashed #94a3b8;border-radius:12px;font-weight:700;cursor:pointer">📷 Tirar foto<input type="file" accept="image/*" capture="environment" data-fsfoto hidden></label><label class="fsBt" style="flex:1;min-width:140px;text-align:center;padding:12px;border:2px dashed #94a3b8;border-radius:12px;font-weight:700;cursor:pointer">🖼 Da galeria<input type="file" accept="image/*" multiple data-fsfoto hidden></label>` : ""}</div>
<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">${st.fotosSujeira.map((f, i) => `<span style="position:relative;display:inline-block"><img src="${f}" alt="Foto da sujeira ${i + 1}" style="width:84px;height:84px;object-fit:cover;border-radius:8px;border:1px solid #cbd5e1"><button type="button" data-fstira="${i}" aria-label="Tirar foto ${i + 1}" style="position:absolute;top:-6px;right:-6px;width:26px;height:26px;border-radius:13px;border:0;background:#b91c1c;color:#fff;font-weight:800;padding:0">✕</button></span>`).join("")}</div>` : ""}`}
<div class="dbl">Condutor</div><select id="dbCondutor"><option value="">Escolha o condutor…</option>${nomes.map(x => `<option value="${esc(x.g)}"${st.condutor === x.g ? " selected" : ""}>${esc(x.g)}${x.n ? " – " + esc(x.n) : ""}</option>`).join("")}</select>
<div class="dbl">${st.tipo === "saida" ? "Observações da viatura" : "Outras observações (opcional)"}</div><textarea id="dbObs" rows="3" placeholder="${st.tipo === "saida" ? "Itens faltantes ou defeitos percebidos no serviço" : "Algo mais sobre a viatura"}">${esc(st.obs)}</textarea>`;
    }
    function telaConferir() {
      const d = coletar(), pr = []; if (st.tipo !== "saida") for (const G of GRUPOS) for (const [i] of G.itens) if (st[G.k][i] === G.op[1]) pr.push(`${NOMES[i][0]} (${ROT_OP[G.op[1]].toLowerCase()})`);
      const linha = (a, b) => `<div><span>${a}</span><b>${b}</b></div>`;
      return `${st.tipo === "saida" ? "" : pr.length ? `<div class="selo no">⚠ ${pr.length === 1 ? "1 item com problema" : pr.length + " itens com problema"}: ${esc(pr.join("; "))}</div>` : '<div class="selo ok">✓ Checklist sem problemas</div>'}
<div class="res">${linha("Registro", st.tipo === "saida" ? "Saída do serviço" : "Entrada no serviço")}${linha("Data e hora", `${dataBR(d.data)} ${esc(d.hora)}`)}${linha("Viatura", esc(d.vtr || "—"))}${linha("Quilometragem", d.km ? (+d.km).toLocaleString("pt-BR") + " km" : "—")}${linha("Turno", esc(d.turno || "—"))}${st.tipo === "saida" ? "" : linha("Setor", esc(d.setores.map(x => /^\d\d$/.test(x) ? "Setor " + (+x) : x).join(", ") || "—")) + linha("Limpeza", esc((COND[d.condicao] || [d.condicao || "—"])[0]) + (d.fotosSujeira && d.fotosSujeira.length ? ` (${d.fotosSujeira.length} foto${d.fotosSujeira.length > 1 ? "s" : ""})` : ""))}${linha("Condutor", esc(d.condutor || "—"))}${d.obs ? linha("Observações", esc(d.obs)) : ""}</div>
<p class="dica" style="text-align:left;margin-top:10px">Confira os dados. Se algo estiver errado, toque em Voltar.</p>`;
    }
    function render() {
      const L = passos(); if (passo >= L.length) passo = L.length - 1; const k = L[passo];
      const corpo = k === "viatura" ? telaViatura() : k === "turno" ? telaTurno() : k === "final" ? telaFinal() : k === "conferir" ? telaConferir() : telaGrupo(k);
      el.innerHTML = `<div class="dbw"><div class="topo"><div class="barra"><i style="width:${Math.round((passo + 1) / L.length * 100)}%"></i></div><div class="passo"><b>${esc(tit(k))}</b><span>Passo ${passo + 1} de ${L.length}</span></div></div>
<div class="dbtela">${corpo}</div><div class="erro" id="dbPErr"></div>
<div class="nav">${passo > 0 ? '<button type="button" class="vol" data-nav="-1">Voltar</button>' : ""}${k !== "conferir" ? '<button type="button" class="prox" data-nav="1">Próximo</button>' : '<button type="button" class="prox env" data-enviar="1">Enviar diário de bordo</button>'}</div></div>`;
      if (o.onFim) o.onFim(k === "conferir");
      el.oninput = () => { const e = el.querySelector("#dbPErr"); if (e) e.textContent = ""; };
      const km = el.querySelector("#dbKm"); if (km) km.oninput = () => { const e = el.querySelector("#dbPErr"); if (e) e.textContent = ""; st.km = km.value.replace(/\D/g, ""); km.value = st.km; const di = el.querySelector("#dbKmDica"); if (di && kmAnt) { const baixo = st.km && +st.km < kmAnt; di.className = "dica" + (baixo ? " alerta" : ""); di.textContent = baixo ? `Atenção: menor que o último km registrado (${kmAnt.toLocaleString("pt-BR")}).` : `Último km registrado nesta viatura: ${kmAnt.toLocaleString("pt-BR")}`; } };
      const dd = el.querySelector("#dbData"), hh = el.querySelector("#dbHora"); if (dd) dd.onchange = () => st.data = dd.value; if (hh) hh.onchange = () => st.hora = hh.value;
      const sv = el.querySelector("#dbVtr"); if (sv) sv.onchange = () => { st.vtr = sv.value; sv.classList.toggle("ok", !!sv.value); };
      const cd = el.querySelector("#dbCondutor"); if (cd) cd.onchange = () => st.condutor = cd.value;
      const ob = el.querySelector("#dbObs"); if (ob) ob.oninput = () => st.obs = ob.value;
      el.querySelectorAll("[data-nota]").forEach(n => n.oninput = () => st.notas[n.dataset.nota] = n.value);
      el.querySelectorAll("[data-fsfoto]").forEach(inp => inp.onchange = async () => {
        const red = (window.GMI_AVARIA && GMI_AVARIA.reduzFoto) || null; if (!red) return;
        for (const f of [...inp.files].slice(0, MAX_FS - st.fotosSujeira.length)) { try { st.fotosSujeira.push(await red(f, 1024)); } catch (_) { } }
        render();
      });
      el.scrollTop = 0; const box = el.closest(".box"); if (box) box.scrollTop = 0;
    }
    function errPasso(k) {
      if (k === "viatura") { if (!st.vtr) return "Escolha a viatura."; if (!st.km) return "Informe a quilometragem do painel."; if (!st.data || !st.hora) return "Informe a data e o horário."; }
      if (k === "turno") { if (!st.turno) return "Escolha o turno."; if (st.tipo !== "saida" && !st.setores.length) return "Marque pelo menos um setor."; }
      if (G_(k)) { const G = G_(k), f = G.itens.filter(([i]) => !st[k][i]); if (f.length) return "Responda: " + f.map(([i]) => NOMES[i][0]).join(", ") + "."; const sem = G.itens.filter(([i]) => st[k][i] === G.op[1] && !(st.notas[i] || "").trim()); if (sem.length) return "Diga o que houve com: " + sem.map(([i]) => NOMES[i][0]).join(", ") + "."; }
      if (k === "final") { if (st.tipo !== "saida" && !st.condicao) return "Marque como está a limpeza."; if (!st.condutor) return "Escolha o condutor."; }
      return "";
    }
    el.onclick = e => {
      const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
      if (d.nav) { const L = passos(); if (+d.nav > 0) { const er = errPasso(L[passo]); if (er) { el.querySelector("#dbPErr").textContent = er; return; } } passo = Math.max(0, Math.min(L.length - 1, passo + (+d.nav))); render(); return; }
      if (d.enviar) { if (o.onEnviar) o.onEnviar(); return; }
      if (d.tipo) { st.tipo = d.tipo; render(); return; }
      if (d.vtr) { st.vtr = d.vtr; render(); return; }
      if (d.quando !== undefined) { st.mudaQuando = !st.mudaQuando; render(); return; }
      if (d.turno) { st.turno = d.turno; render(); return; }
      if (d.setor) { const i = st.setores.indexOf(d.setor); i < 0 ? st.setores.push(d.setor) : st.setores.splice(i, 1); render(); return; }
      if (d.it) { const [k, i, v] = d.it.split("|"); st[k][i] = v; render(); const n = el.querySelector(`[data-nota="${i}"]`); if (n && !n.value) n.focus(); return; }
      if (d.tudo) { const G = G_(d.tudo); for (const [i] of G.itens) { st[d.tudo][i] = G.op[0]; delete st.notas[i]; } passo++; render(); return; }
      if (d.cond) { st.condicao = d.cond; if (d.cond !== "SUJA") st.fotosSujeira = []; render(); return; }
      if (d.fstira !== undefined) { st.fotosSujeira.splice(+d.fstira, 1); render(); return; }
    };
    function coletar() {
      const det = [];
      const r = { tipo: st.tipo, data: st.data, hora: st.hora, turno: st.turno, vtr: st.vtr, setores: st.tipo === "saida" ? [] : st.setores.slice(), km: String(st.km || "").replace(/\D/g, ""), condicao: st.tipo === "saida" ? "" : st.condicao, condutor: st.condutor, feito: true };
      if (st.tipo !== "saida") for (const G of GRUPOS) { r[G.k] = {}; for (const [i] of G.itens) { r[G.k][i] = st[G.k][i] || ""; if (st[G.k][i] === G.op[1] && (st.notas[i] || "").trim()) det.push(`${NOMES[i][0]}: ${st.notas[i].trim()}`); } }
      r.obs = det.concat((st.obs || "").trim() ? [(st.obs || "").trim()] : []).join(" | ");
      if (r.condicao === "SUJA" && st.fotosSujeira.length) r.fotosSujeira = st.fotosSujeira.slice(0, MAX_FS);
      if (det.length) r.notas = Object.fromEntries(Object.entries(st.notas).filter(([, v]) => (v || "").trim()));
      return r;
    }
    function erro(d) {
      for (const k of passos()) { const er = errPasso(k); if (er) { passo = passos().indexOf(k); render(); el.querySelector("#dbPErr").textContent = er; return er; } }
      return "";
    }
    render();
    return { coletar, erro };
  }
  function resumo(d) {
    if (d.feito === false) return `${d.tipo === "saida" ? "Saída" : "Entrada"} – NÃO PREENCHIDO (${d.motivo || "o GM optou por não fazer"})`;
    const L = [`Diário de bordo – ${d.tipo === "saida" ? "SAÍDA" : "ENTRADA"} SERVIÇO`, `Data: ${dataBR(d.data)} ${d.hora || ""} • Turno: ${d.turno || ""}`, `VTR: ${d.vtr || ""}${d.placa ? " (" + d.placa + ")" : ""} • Setor: ${(d.setores || []).join(", ")} • Km: ${d.km || ""}`];
    if (d.tipo === "saida") L[2] = `VTR: ${d.vtr || ""}${d.placa ? " (" + d.placa + ")" : ""} • Km: ${d.km || ""}`;
    else for (const G of GRUPOS) L.push(`${G.t}: ` + G.itens.map(([k, n]) => `${n.replace(/ \(.*\)/, "")} ${(d[G.k] || {})[k] || "—"}`).join("; "));
    if (d.tipo !== "saida") L.push(`CONDIÇÃO: ${d.condicao || ""}`); if (d.obs) L.push(`OBSERVAÇÕES: ${d.obs}`); L.push(`CONDUTOR: ${d.condutor || ""}`);
    return L.join("\n");
  }
  function csv(lista) {
    const cab = ["Data", "Horário", "Entrada/Saída", "Preenchido", "Turno", "VTR", "Placa", "Setor", "Km"];
    for (const G of GRUPOS) for (const [, n] of G.itens) cab.push(n.replace(/ \(.*\)/, ""));
    cab.push("Condição", "Observações", "Condutor", "Registrado por", "Problemas");
    const c = v => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
    const linhas = lista.map(d => { const r = [dataBR(d.data), d.hora, d.tipo === "saida" ? "Saída" : "Entrada", d.feito === false ? "Não" : "Sim", d.turno, d.vtr, d.placa, (d.setores || []).join(", "), d.km];
      for (const G of GRUPOS) for (const [k] of G.itens) r.push((d[G.k] || {})[k] || "");
      r.push(d.condicao, d.obs, d.condutor, d.nome, problemas(d).join("; ")); return r.map(c).join(";"); });
    return "\ufeff" + [cab.map(c).join(";"), ...linhas].join("\r\n");
  }
  return { TURNOS, SETORES, GRUPOS, CONDICAO, setoresDe, problemas, formulario, resumo, csv };
})();
