/* Reserva de armamento – aba da Central (só Supervisão, Coordenação, Diretoria e Adm.).
   ATENÇÃO: este arquivo é público. A relação de armamentos, espargidores e numerações NÃO fica aqui:
   é importada pela própria aba (arquivo .json guardado fora do repositório) ou cadastrada nela, e fica só no Firestore.
   Cautela de turno: só carabinas, espingardas calibre 12 e espargidores (as pistolas não são cauteladas no turno).
   A cautela é feita no NOME DO GM (não da viatura): a Supervisão registra (armas, munição e espargidor com peso inicial) →
   o próprio GM confirma no app dele → o GM informa uso na via → a Supervisão descautela conferindo item por item (OK ou com alteração) → relatório de uso.
   Coleções: armamentos, cautelasArm, armUsos, armLimpezas, armConfig/geral. */
window.GMI_ARM = (function () {
  const $ = s => document.querySelector(s), esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const PODE = ["comando", "coordenacao", "diretoria", "supervisao"];
  const ESPT = "Espargidor de pimenta";
  const TIPOS = ["Carabina", "Calibre 12", ESPT, "Glock G17", "Glock G19", "TH380"];
  const CAUT = ["Carabina", "Calibre 12", ESPT];            // o que é cautelado no turno
  const LIMPA = ["Carabina", "Calibre 12"];                 // controle de limpeza
  /* munição entregue com cada arma: [chave, rótulo, padrão] */
  const MUN = {
    "Carabina": [["carreg", "Carregadores", 2], ["m9", "Munição 9mm", 60]],
    "Calibre 12": [["balote", "Munição balote", 10], ["borracha", "Munição de elastômero (Condor AM-403/P)", 10]]
  };
  const ROT = { carreg: "carregadores", m9: "munições 9mm", balote: "munições balote", borracha: "munições de elastômero" };
  /* total de carregadores e munições: carregadores, 9mm, balote, elastômero */
  const ORDK = ["carreg", "m9", "balote", "borracha"];
  function totMun(armas) { const t = {}; for (const a of armas || []) for (const [k, v] of Object.entries(a.mun || {})) if (v !== "" && v != null) t[k] = (t[k] || 0) + (+v); return ORDK.filter(k => t[k]).map(k => `${t[k]} ${ROT[k]}`).join(", "); }
  const TOL = 2;   // diferença de peso (g) do espargidor tolerada pela balança
  let db = null, ME = null, ARM = [], CAU = [], USOS = [], LIMP = [], GUD = [], GMS = [], FROTA = [], CFG = { dias: 30 }, subs = [], sel = new Set(), det = {}, iniciado = false, REL = [];
  const dl = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const hoje = () => dl(new Date()), ontem = () => dl(new Date(Date.now() - 864e5));
  const dataBR = d => d ? String(d).split("-").reverse().join("/") : "";
  const hm = t => t ? new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
  const dh = t => t ? new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
  const slug = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "").toUpperCase();
  const idArma = (tipo, n) => slug(tipo) + "_" + slug(n);
  const pode = me => !!me && PODE.includes(me.role);
  const ehEsp = a => a && a.tipo === ESPT;
  const ordTipo = t => { const i = TIPOS.indexOf(t); return i < 0 ? 99 : i; };
  const ordArm = (a, b) => ordTipo(a.tipo) - ordTipo(b.tipo) || String(a.tipo).localeCompare(b.tipo) || String(a.numero).localeCompare(String(b.numero), "pt", { numeric: true });
  const abertas = () => CAU.filter(c => c.status === "aberta" || c.status === "aguardando");
  const munTxt = m => Object.entries(m || {}).filter(([, v]) => v !== "" && v != null).map(([k, v]) => `${v} ${ROT[k] || k}`).join(", ");

  /* limpeza (carabinas e espingardas): usada sem limpeza depois → pode ser cautelada, mas fica marcada para limpar o quanto antes; senão, a cada CFG.dias */
  function ultUso(a) { let t = a.ultUso || 0; for (const u of USOS) if (u.armaId === a.id && u.t > t) t = u.t; return t; }
  function limpeza(a) {
    if (ehEsp(a)) return { k: "na", txt: a.peso ? `Peso atual ${a.peso} g` : "Sem peso registrado", bloq: false, cor: "inherit" };
    if (!LIMPA.includes(a.tipo)) return { k: "na", txt: "Pistola: não é cautelada no turno", bloq: false, cor: "inherit" };
    const uu = ultUso(a), ul = a.ultLimpezaT || 0, dias = +CFG.dias || 30;
    if (uu && uu > ul) return { k: "uso", txt: `Usada em ${dh(uu)}: precisa de limpeza o quanto antes`, bloq: false, alerta: true, cor: "#ffb3b5" };
    if (!ul) return { k: "sem", txt: "Sem registro de limpeza", bloq: false, cor: "#ffd58a" };
    const passou = Math.floor((Date.now() - ul) / 864e5), falta = dias - passou;
    if (falta <= 0) return { k: "venc", txt: `Limpeza vencida há ${-falta} dia(s) (última ${dataBR(a.ultLimpeza)})`, bloq: false, cor: "#ffb3b5" };
    if (falta <= 5) return { k: "perto", txt: `Limpar em ${falta} dia(s) (última ${dataBR(a.ultLimpeza)})`, bloq: false, cor: "#ffd58a" };
    return { k: "ok", txt: `Em dia (última ${dataBR(a.ultLimpeza)}, próxima em ${falta} dias)`, bloq: false, cor: "#a9ecc6" };
  }
  const SIT = { reserva: "Na reserva", cautelado: "Cautelado", manutencao: "Em manutenção", baixado: "Baixado" };
  const ST_CAU = { aguardando: "Aguardando o ok do GM no app", aberta: "✓ GM deu ok – pode entregar", devolvida: "Descautelada" };
  function aviso(t) { let d = document.getElementById("gmiAviso"); if (!d) { d = document.createElement("div"); d.id = "gmiAviso"; d.style.cssText = "position:fixed;right:18px;bottom:18px;z-index:3000;max-width:380px;background:#11683a;color:#fff;border-radius:14px;padding:14px 16px;font-weight:700;box-shadow:0 8px 30px rgba(0,0,0,.35);cursor:pointer"; d.onclick = () => d.remove(); document.body.appendChild(d); } d.textContent = t; clearTimeout(d._t); d._t = setTimeout(() => d.remove(), 12000); }
  let jaOk = null;
  const chave = x => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/^\s*gm\.?\s+/, "").replace(/\s+/g, " ").trim();
  let NGM = [];   // lista oficial de nomes de guerra (config/nomesGM: {g:"GM X", n:"Nome completo"})
  const guerraDe = n => { const k = chave(n), p = NGM.find(x => chave(x.n) === k); if (p) return p.g; try { return window.GMI_GD && GMI_GD.guerra ? GMI_GD.guerra(n) : "GM " + n; } catch (_) { return "GM " + n; } };
  /* guarnição de hoje em que o GM está (só referência da viatura) */
  function guDoGm(g) { const ks = [chave(g.guerra), chave(g.nome)]; return GUD.find(x => [x.comandante, x.motorista, ...(x.patrulheiros || [])].some(n => n && ks.includes(chave(n)))); }

  function html() {
    return `<div class="vsub" id="arSub"><button data-as="cau" class="on">Cautelas <b id="arNC"></b></button><button data-as="rel">Relatório de uso</button><button data-as="arm">Armamentos e espargidores</button><button data-as="lim">Limpeza <b id="arNL"></b></button><button data-as="dis">Disparos <b id="arND"></b></button><button data-as="aud">Auditoria</button><button data-as="imp">Importar / configurar</button></div>
<div id="as-cau">
  <p class="mut" style="margin-top:4px">A cautela é feita no nome do GM. No turno são cauteladas só as carabinas, as espingardas calibre 12 e os espargidores (as pistolas não). A Supervisão registra o que o GM recebeu: viatura, armas com carregadores e munição, espargidor com peso inicial, talonário de multa e baterias de rádio; o GM confirma no aplicativo dele; na descautela, a Supervisão confere item por item.</p>
  <div class="card"><h3 style="margin-top:0">Nova cautela</h3>
    <div id="arGmHoje" style="margin:0 0 6px"></div><div class="g2"><div><label for="arGm">GM que recebe a cautela</label><select id="arGm"></select></div><div><label for="arVtr">Viatura cautelada</label><select id="arVtr"></select></div></div>
    <div class="g3"><div><label for="arTal">Talonário de multa (nº)</label><input id="arTal" placeholder="Se for cautelado"></div><div><label for="arBat">Baterias de rádio (quantidade)</label><input id="arBat" inputmode="numeric" placeholder="0"></div><div><label for="arBusca">Procurar arma ou espargidor (nº)</label><input id="arBusca" placeholder="Número" autocomplete="off"></div></div>
    <div id="arEscolha" style="max-height:300px;overflow:auto;margin-top:8px"></div>
    <div id="arSel" style="margin:10px 0"></div><div class="err" id="arErr"></div>
    <div class="acts"><button class="pri" id="arCautelar">Registrar cautela</button></div></div>
  <h3>Cautelas em andamento</h3><div id="arAbertas"></div>
  <h3>Descauteladas (últimos 7 dias)</h3><div id="arDev"></div>
</div>
<div id="as-rel" hidden>
  <p class="mut" style="margin-top:4px">Uso ou não do armamento em cada cautela: o que foi entregue, o que voltou, o uso informado pela guarnição e as alterações (munição faltando, espargidor com peso diferente).</p>
  <div class="g3"><div><label for="arRDe">De</label><input id="arRDe" type="date"></div><div><label for="arRAte">Até</label><input id="arRAte" type="date"></div><div><label for="arRF">Mostrar</label><select id="arRF"><option value="">Todas as cautelas</option><option value="alt">Só com alteração ou uso</option></select></div></div>
  <div class="acts"><button class="pri" id="arRBusca">Gerar relatório</button><button id="arRImp">Imprimir relatório</button></div>
  <div id="arRTot" style="margin:8px 0"></div><div id="arRList"></div>
</div>
<div id="as-arm" hidden>
  <div class="acts"><select id="arFT" style="width:auto"><option value="">Todos os tipos</option>${TIPOS.map(t => `<option>${t}</option>`).join("")}</select><select id="arFS" style="width:auto"><option value="">Todas as situações</option>${Object.entries(SIT).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select><input id="arFN" placeholder="Número" style="width:160px"><button id="arImp">Imprimir relação</button></div>
  <div id="arResumo" class="mut" style="margin:6px 0"></div><div id="arList"></div>
  <details class="card" style="margin-top:10px" open><summary style="cursor:pointer;font-weight:700">Cadastrar arma ou espargidor</summary>
    <div class="g3"><div><label for="arNT">Tipo</label><select id="arNT">${TIPOS.map(t => `<option${t === ESPT ? " selected" : ""}>${t}</option>`).join("")}</select></div><div><label for="arNN">Numeração</label><input id="arNN"></div><div id="arNPw"><label for="arNP">Peso (g) – espargidor</label><input id="arNP" inputmode="decimal"></div></div>
    <div class="acts"><button id="arNovo">Cadastrar</button></div><div class="err" id="arNErr"></div></details>
</div>
<div id="as-lim" hidden>
  <p class="mut" style="margin-top:4px">Carabinas e espingardas. Sem uso: limpeza a cada <b id="arDiasT">30</b> dias. Com uso na via (ou munição faltando na descautela): limpeza no serviço seguinte, o quanto antes. A arma usada pode ser cautelada se for preciso, mas fica marcada “⚠ limpar” até registrar a limpeza.</p>
  <div class="acts"><select id="arLF" style="width:auto"><option value="pend">Precisam de limpeza (usadas, vencidas e sem registro)</option><option value="">Todas</option></select><button class="pri" id="arLimpar">Registrar limpeza das marcadas</button></div>
  <div class="g3"><div><label for="arLData">Data da limpeza</label><input id="arLData" type="date"></div><div><label for="arLPor">Responsável</label><input id="arLPor" placeholder="GM …"></div><div><label for="arLObs">Observação</label><input id="arLObs"></div></div>
  <div id="arLList"></div>
  <h3>Histórico de limpezas</h3><div id="arLHist"></div>
</div>
<div id="as-dis" hidden></div>
<div id="as-aud" hidden>
  <p class="mut" style="margin-top:4px">Registro permanente de tudo o que acontece na reserva: cautelas, confirmações do GM, usos informados, descautelas, cancelamentos, mudanças de situação, pesagens, limpezas, cadastros, importações e configuração. Cada registro guarda quem fez, o horário do servidor e o que mudou. <b>Ninguém altera nem apaga</b> (nem o Adm).</p>
  <div class="g3"><div><label for="arADe">De</label><input id="arADe" type="date"></div><div><label for="arAAte">Até</label><input id="arAAte" type="date"></div><div><label for="arAN">Arma, GM ou ação</label><input id="arAN" placeholder="ex.: CT-0001, Mendes, cautela"></div></div>
  <div class="acts"><button class="pri" id="arABusca">Buscar</button><button id="arAImp">Imprimir</button></div>
  <div id="arATot" class="mut" style="margin:8px 0"></div><div id="arAList"></div>
</div>
<div id="as-imp" hidden>
  <div class="card"><h3 style="margin-top:0">Importar relação de armamentos</h3>
    <p class="mut">Use o arquivo <b>.json</b> da relação (entregue fora do GitHub). Itens novos entram como "Na reserva"; os que já existem não são alterados.</p>
    <input type="file" id="arArq" accept=".json,application/json"><div id="arPrev" style="margin-top:8px"></div><div class="acts"><button class="pri" id="arImpOk" hidden>Gravar relação</button></div></div>
  <div class="card"><h3 style="margin-top:0">Periodicidade</h3><div class="g3"><div><label for="arDias">Limpeza sem uso a cada (dias)</label><input id="arDias" inputmode="numeric"></div><div style="display:flex;align-items:flex-end"><button id="arDiasOk">Salvar</button></div></div><div class="err" id="arCfgErr"></div></div>
</div>
<div class="modal" id="arMDev"><div class="box" style="max-width:760px"><h3 style="margin-top:0" id="arDTit">Descautela</h3><p class="mut" style="margin-top:0">Confira cada item. O que voltar diferente do que foi entregue fica como <b>com alteração</b> e entra no relatório de uso.</p><div id="arDItens"></div>
  <label for="arDObs">Observação geral</label><textarea id="arDObs" rows="2"></textarea><div class="err" id="arDErr"></div>
  <div class="acts"><button class="pri" id="arDOk">Confirmar descautela</button><button id="arDX">Cancelar</button></div></div></div>`;
  }

  function iniciar(o) {
    db = o.db; ME = o.ME; const tab = $("#tabArm"); if (tab) tab.hidden = !pode(ME);
    if (!pode(ME) || iniciado) return; iniciado = true;
    $("#t-arm").innerHTML = `<h2>Reserva de armamento</h2>` + html();
    $("#arLData").value = hoje(); $("#arLPor").value = guerraME(); $("#arRAte").value = hoje(); $("#arRDe").value = dl(new Date(Date.now() - 30 * 864e5));
    ligar();
    if (window.GMI_DISPARO) GMI_DISPARO.central($("#as-dis"), { db, ME, aoNovos: n => { const e = $("#arND"); if (e) e.textContent = n ? `(${n})` : ""; } });   // relatórios de disparo (disparo.js, 01/01/2027)
    subs.push(db.collection("armamentos").onSnapshot(q => { ARM = q.docs.map(d => ({ id: d.id, ...d.data() })).sort(ordArm); sincUsos(); render(); }, e => erro(e)));
    subs.push(db.collection("cautelasArm").where("status", "in", ["aguardando", "aberta"]).onSnapshot(q => { const ab = q.docs.map(d => ({ id: d.id, ...d.data() }));
      const ok = new Set(ab.filter(c => c.status === "aberta").map(c => c.id)); if (jaOk) for (const c of ab) if (ok.has(c.id) && !jaOk.has(c.id)) aviso(`✓ ${c.gm} deu ok na cautela de armamento – pode entregar.`); jaOk = ok; CAU = ab.concat(CAU.filter(c => c.status === "devolvida")); render(); }, e => erro(e)));
    subs.push(db.collection("cautelasArm").where("devolvidoEm", ">=", Date.now() - 7 * 864e5).onSnapshot(q => { const dv = q.docs.map(d => ({ id: d.id, ...d.data() })); CAU = abertas().concat(dv); render(); }, () => { }));
    subs.push(db.collection("armUsos").orderBy("t", "desc").limit(500).onSnapshot(q => { USOS = q.docs.map(d => ({ id: d.id, ...d.data() })); sincUsos(); render(); }, () => { }));
    subs.push(db.collection("armLimpezas").orderBy("t", "desc").limit(200).onSnapshot(q => { LIMP = q.docs.map(d => ({ id: d.id, ...d.data() })); render(); }, () => { }));
    subs.push(db.collection("armConfig").doc("geral").onSnapshot(x => { CFG = Object.assign({ dias: 30 }, x.exists ? x.data() : {}); $("#arDias").value = CFG.dias; $("#arDiasT").textContent = CFG.dias; render(); }, () => { }));
    subs.push(db.collection("guarnicoes").where("data", "in", [ontem(), hoje()]).onSnapshot(q => { GUD = q.docs.map(d => ({ id: d.id, ...d.data() })).filter(g => !g.encerrada && !g.fim); gmSelect(); }, () => { }));
    db.collection("config").doc("frota").get().then(x => { FROTA = x.exists && Array.isArray(x.data().lista) ? x.data().lista : []; gmSelect(); }).catch(() => { });
    db.collection("config").doc("nomesGM").get().catch(() => null).then(x => { NGM = x && x.exists ? (x.data().lista || []) : []; return db.collection("users").get(); }).then(s => { GMS = s.docs.map(x => ({ uid: x.id, ...x.data() })).filter(u => u.nome && !["pendente", "inativo"].includes(u.role)).map(u => ({ uid: u.uid, nome: u.nome, matricula: u.matricula || "", guerra: guerraDe(u.nome) })).sort((a, b) => a.guerra.localeCompare(b.guerra, "pt")); gmSelect(); }).catch(() => { });
  }
  /* AUDITORIA (para sempre): toda gravação na reserva vai num lote junto com um registro em armLog, que ninguém altera nem apaga.
     As regras do Firestore só aceitam a gravação se o documento trouxer _log = id de um registro novo criado no mesmo lote. */
  function aud(b, acao, info) {
    const r = db.collection("armLog").doc();
    b.set(r, Object.assign({ acao, uid: ME.uid, por: guerraME(), porNome: ME.nome || "", perfil: ME.role || "", t: Date.now(), em: firebase.firestore.FieldValue.serverTimestamp() }, info || {}));
    return r.id;
  }
  const armRes = a => a ? { id: a.id, tipo: a.tipo || "", numero: a.numero || "" } : null;
  /* ---- tela de auditoria ---- */
  const ACAO = { cautela: "Cautela registrada", confirmacao_gm: "GM confirmou o recebimento", uso: "Uso informado pelo GM", descautela: "Descautela", cancelamento: "Cautela cancelada", situacao: "Situação alterada", peso: "Pesagem de espargidor", limpeza: "Limpeza", cadastro: "Cadastro de arma", importacao: "Importação da relação", config: "Configuração", ultimo_uso: "Último uso atualizado" };
  let AUD = null;
  const quando = x => { const ms = x.em && x.em.toMillis ? x.em.toMillis() : x.t; return ms ? new Date(ms).toLocaleString("pt-BR") : ""; };
  const audTxt = x => { const p = []; if (x.gm) p.push(/^gm\b/i.test(x.gm) ? x.gm : "GM " + x.gm); if (x.vtr) p.push("VTR " + x.vtr); if ((x.armas || []).length) p.push(x.armas.map(a => (typeof a === "object" ? (a.tipo || "") + " " + (a.numero || "") : a)).join(", "));
    if (x.antes || x.depois) p.push("de " + JSON.stringify(x.antes || {}).replace(/[{}"]/g, "") + " para " + JSON.stringify(x.depois || {}).replace(/[{}"]/g, ""));
    if ((x.alteracoes || []).length) p.push("alterações: " + x.alteracoes.join("; ")); if (x.motivo) p.push("motivo: " + x.motivo); if (x.obs) p.push("obs.: " + x.obs); if (x.responsavel) p.push("responsável: " + x.responsavel); if (x.data && x.acao === "limpeza") p.push("data " + dataBR(x.data)); return p.join(" • "); };
  async function buscarAud() {
    if (!$("#arADe").value) { $("#arADe").value = dl(new Date(Date.now() - 7 * 864e5)); $("#arAAte").value = hoje(); }
    const de = new Date($("#arADe").value + "T00:00:00").getTime(), ate = new Date(($("#arAAte").value || hoje()) + "T23:59:59").getTime();
    $("#arATot").textContent = "Buscando…";
    try { const q = await db.collection("armLog").where("t", ">=", de).where("t", "<=", ate).orderBy("t", "desc").limit(2000).get(); AUD = q.docs.map(d => ({ id: d.id, ...d.data() })); renderAud(); }
    catch (e) { $("#arATot").textContent = "Sem acesso à auditoria (" + (e.code || e.message) + ")."; }
  }
  const audFilt = () => { const f = chave($("#arAN").value || ""); return (AUD || []).filter(x => !f || chave([ACAO[x.acao] || x.acao, x.por, x.gm, x.vtr, audTxt(x)].join(" ")).includes(f)); };
  function renderAud() {
    const L = audFilt(); $("#arATot").textContent = `${L.length} registro(s)${AUD && AUD.length >= 2000 ? " (mostrando os 2000 mais recentes; diminua o período)" : ""}.`;
    $("#arAList").innerHTML = L.length ? `<table><thead><tr><th>Quando</th><th>Ação</th><th>Quem</th><th>Detalhes</th></tr></thead><tbody>${L.map(x => `<tr><td style="white-space:nowrap">${esc(quando(x))}</td><td>${esc(ACAO[x.acao] || x.acao)}</td><td>${esc(x.por || "")}</td><td style="font-size:12.5px">${esc(audTxt(x))}<div class="mut" style="font-size:11px">registro ${esc(x.id)}</div></td></tr>`).join("")}</tbody></table>` : '<p class="mut">Nenhum registro no período.</p>';
  }
  function guerraME() { try { return window.GMI_GD && GMI_GD.guerra ? GMI_GD.guerra(ME.nome) : ME.nome; } catch (_) { return ME.nome; } }
  function erro(e) { const el = $("#arAbertas"); if (el) el.innerHTML = `<p class="mut">Sem acesso à reserva de armamento (${esc(e.code || e.message)}). Publique as regras do Firestore.</p>`; }
  function sincUsos() { for (const a of ARM) { const u = ultUso(a); if (u && u > (a.ultUso || 0)) { a.ultUso = u; const b = db.batch(), lg = aud(b, "ultimo_uso", { armas: [armRes(a)], depois: { ultUso: u }, antes: { ultUso: a.ultUso || null } }); b.set(db.collection("armamentos").doc(a.id), { ultUso: u, _log: lg }, { merge: true }); b.commit().catch(() => { }); } } }
  function gmSelect() {
    const el = $("#arGm"); if (!el) return; const v = el.value, abertos = new Set(abertas().map(c => c.gmUid).filter(Boolean));
    el.innerHTML = '<option value="">Escolha o GM…</option>' + GMS.map(g => { const gu = guDoGm(g); return `<option value="${esc(g.uid)}">${esc(g.guerra)} – ${esc(g.nome)}${gu ? ` (VTR ${esc(gu.vtr)})` : ""}${abertos.has(g.uid) ? " – já tem cautela" : ""}</option>`; }).join("");
    el.value = v;
    const vs = $("#arVtr"), vv = vs.value, usadas = new Set(abertas().map(c => String(c.vtr || "")).filter(Boolean)), gsel = GMS.find(x => x.uid === v), gu = gsel && guDoGm(gsel);
    vs.innerHTML = '<option value="">Sem viatura</option>' + FROTA.map(f => `<option value="${esc(f.prefixo)}"${usadas.has(String(f.prefixo)) ? " disabled" : ""}>VTR ${esc(f.prefixo)}${f.placa ? " – " + esc(f.placa) : ""}${usadas.has(String(f.prefixo)) ? " (já cautelada)" : ""}</option>`).join("");
    vs.value = vv || (gu && !usadas.has(String(gu.vtr)) ? String(gu.vtr) : ""); if (vs.selectedIndex < 0) vs.value = "";
    const hoje_ = GMS.filter(g => guDoGm(g));
    $("#arGmHoje").innerHTML = hoje_.length ? `<div class="mut" style="font-size:12px;margin-bottom:3px">GMs nas guarnições de hoje:</div><div style="display:flex;flex-wrap:wrap;gap:5px">${hoje_.map(g => `<button class="sm${v === g.uid ? " pri" : ""}" data-argm="${esc(g.uid)}" ${abertos.has(g.uid) ? 'disabled style="opacity:.45" title="já tem cautela"' : ""}>${esc(g.guerra)} · VTR ${esc(guDoGm(g).vtr)}</button>`).join("")}</div>` : "";
  }
  function render() { if (!$("#arSub")) return; gmSelect(); renderEscolha(); renderAbertas(); renderArm(); renderLim(); const nU = ARM.filter(a => limpeza(a).k === "uso").length, nV = ARM.filter(a => ["venc", "uso"].includes(limpeza(a).k)).length, nA = abertas().length; $("#arNC").textContent = nA ? `(${nA})` : ""; $("#arNL").textContent = nV ? `(${nV})` : ""; const b = $("#nArm"); if (b) b.textContent = nU || ""; }

  /* ---------- nova cautela ---------- */
  function renderEscolha() {
    const q = slug($("#arBusca").value || ""), emUso = new Set(abertas().flatMap(c => (c.armas || []).map(x => x.id)));
    const L = ARM.filter(a => CAUT.includes(a.tipo) && a.situacao !== "baixado" && (!q || slug(a.numero).includes(q)));
    const grupos = {}; L.forEach(a => (grupos[a.tipo] = grupos[a.tipo] || []).push(a));
    $("#arEscolha").innerHTML = ARM.length ? (Object.entries(grupos).sort((a, b) => ordTipo(a[0]) - ordTipo(b[0])).map(([t, as]) => `<div style="margin:6px 0 2px;font-weight:800">${esc(t)} <span class="mut" style="font-weight:400">(${as.filter(a => !emUso.has(a.id) && a.situacao === "reserva").length} na reserva)</span></div><div style="display:flex;flex-wrap:wrap;gap:5px">${as.map(a => {
      const l = limpeza(a), fora = emUso.has(a.id) || a.situacao !== "reserva" || l.bloq, mot = emUso.has(a.id) ? "cautelado" : a.situacao !== "reserva" ? SIT[a.situacao] : l.bloq ? "usado: limpar" : "";
      return `<button class="sm${sel.has(a.id) ? " pri" : ""}" data-ars="${esc(a.id)}" ${fora ? "disabled" : ""} title="${esc(fora ? mot : l.txt)}" style="${fora ? "opacity:.45;text-decoration:line-through" : (l.k === "uso" ? "border:2px solid #f59e0b;color:#ffd58a" : l.k === "venc" ? "border-color:#d93025" : "")}">${esc(a.numero)}${ehEsp(a) && a.peso && !fora ? ` · ${esc(a.peso)} g` : ""}${fora ? " · " + esc(mot) : l.k === "uso" ? " · ⚠ limpar" : ""}</button>`;
    }).join("")}</div>`).join("") || '<p class="mut">Nenhum item encontrado.</p>') + (ARM.some(a => a.tipo === ESPT) ? "" : '<p class="mut">Nenhum espargidor cadastrado: cadastre em "Armamentos e espargidores".</p>') : '<p class="mut">Nada cadastrado. Importe a relação em "Importar / configurar" e cadastre os espargidores em "Armamentos e espargidores".</p>';
    const S = ARM.filter(a => sel.has(a.id)).sort(ordArm);
    $("#arSel").innerHTML = S.length ? `<b>Itens da cautela (${S.length}):</b><table style="margin-top:4px"><tbody>${S.map(a => {
      const d = det[a.id] || (det[a.id] = ehEsp(a) ? { pesoIni: a.peso || "" } : { mun: Object.fromEntries((MUN[a.tipo] || []).map(([k, , p]) => [k, p])) });
      const campos = ehEsp(a) ? `<label style="display:inline-flex;gap:6px;align-items:center">Peso inicial (g) <input data-arp="${esc(a.id)}" value="${esc(d.pesoIni)}" inputmode="decimal" style="width:90px"></label>`
        : (MUN[a.tipo] || []).map(([k, r]) => `<label style="display:inline-flex;gap:6px;align-items:center;margin-right:10px">${esc(r)} <input data-arm="${esc(a.id)}" data-k="${k}" value="${esc(d.mun[k])}" inputmode="numeric" style="width:64px"></label>`).join("");
      return `<tr><td style="white-space:nowrap">${esc(a.tipo)} <b>${esc(a.numero)}</b>${limpeza(a).k === "venc" ? ' <span style="color:#ffb3b5">⚠ limpeza vencida</span>' : limpeza(a).k === "uso" ? ' <span style="color:#ffd58a">⚠ usada: precisa de limpeza o quanto antes</span>' : ""}</td><td>${campos}</td><td><button class="sm" data-arx="${esc(a.id)}" title="Tirar da cautela">✕</button></td></tr>`;
    }).join("")}</tbody></table>${totMun(S.map(a => ({ mun: (det[a.id] || {}).mun }))) ? `<div style="margin-top:6px"><b>Total da cautela:</b> ${esc(totMun(S.map(a => ({ mun: (det[a.id] || {}).mun }))))}</div>` : ""}` : '<span class="mut">Toque nos números para incluir carabinas, espingardas e espargidores na cautela.</span>';
  }

  /* ---------- cautelas em andamento e descauteladas ---------- */
  function extrasTxt(c) { return [c.vtr ? `Viatura ${esc(c.vtr)}${c.placa ? " (" + esc(c.placa) + ")" : ""}` : "", c.talonario ? `Talonário nº ${esc(c.talonario)}` : "", c.baterias ? `${c.baterias} bateria(s) de rádio` : ""].filter(Boolean); }
  function itemTxt(a) { return `${esc(a.tipo)} <b>${esc(a.numero)}</b>${a.limpar ? ' <span style="color:#b45309;font-weight:700">⚠ precisa de limpeza</span>' : ""}${a.pesoIni !== undefined && a.pesoIni !== "" ? ` – ${esc(a.pesoIni)} g` : ""}${munTxt(a.mun) ? ` <span class="mut">(${esc(munTxt(a.mun))})</span>` : ""}`; }
  function renderAbertas() {
    const usosDe = c => USOS.filter(u => u.cautelaId === c.id);
    const lin = (c, dev) => { const us = usosDe(c), alt = (c.devolucao || {}).alteracoes || []; return `<tr><td><b>${esc(c.gm || "—")}</b><div class="mut" style="font-size:12px">${esc(c.gmNome || "")}${c.gmMat ? " · " + esc(c.gmMat) : ""}${c.gmUid ? "" : " · sem conta no app"}</div><div style="font-size:12px;font-weight:700;color:${c.status === "aguardando" ? "#ffd58a" : c.status === "aberta" ? "#a9ecc6" : "inherit"}">${ST_CAU[c.status] || ""}${c.confirmadoEm ? ` às ${hm(c.confirmadoEm)}` : (c.status === "devolvida" ? " · sem confirmação do GM" : "")}</div></td>
      <td>${extrasTxt(c).map(x => `<div>${x}</div>`).join("")}${(c.armas || []).map(a => { const u = us.filter(x => x.armaId === a.id); return `<div>${itemTxt(a)}${u.length ? ` <b style="color:#ffb3b5">• USO ${u.map(x => hm(x.t)).join(", ")}</b>` : ""}</div>`; }).join("")}${totMun(c.armas) ? `<div style="font-size:12px;margin-top:2px"><b>Total:</b> ${esc(totMun(c.armas))}</div>` : ""}${us.filter(u => u.obs).map(u => `<div class="mut" style="font-size:12px">${esc(u.nome)}: ${esc(u.obs)}</div>`).join("")}${dev ? (alt.length ? `<div style="color:#ffb3b5;font-weight:700;margin-top:3px">Com alteração: ${alt.map(esc).join("; ")}</div>` : '<div style="color:#a9ecc6;font-weight:700;margin-top:3px">Devolvido sem alteração</div>') : ""}</td>
      <td>${dh(c.cauteladoEm)}<div class="mut" style="font-size:12px">${esc(c.cauteladoPor || "")}</div></td>
      <td>${dev ? `${dh(c.devolvidoEm)}<div class="mut" style="font-size:12px">${esc(c.devolvidoPor || "")}</div><button class="sm" data-arimp="${esc(c.id)}">Imprimir</button>` : `<button class="sm ok" data-ardev="${esc(c.id)}">Descautelar</button> <button class="sm" data-arimp="${esc(c.id)}">Imprimir</button>${c.status === "aguardando" ? ` <button class="sm" data-arcan="${esc(c.id)}">Cancelar</button>` : ""}`}</td></tr>`; };
    const cab = dev => `<table><thead><tr><th>GM</th><th>Itens cautelados</th><th>Cautela</th><th>${dev ? "Descautela" : ""}</th></tr></thead><tbody>`;
    const A = abertas().sort((a, b) => b.cauteladoEm - a.cauteladoEm), D = CAU.filter(c => c.status === "devolvida").sort((a, b) => b.devolvidoEm - a.devolvidoEm);
    $("#arAbertas").innerHTML = A.length ? cab(false) + A.map(c => lin(c, false)).join("") + "</tbody></table>" : '<p class="mut">Nenhuma cautela em andamento.</p>';
    $("#arDev").innerHTML = D.length ? cab(true) + D.map(c => lin(c, true)).join("") + "</tbody></table>" : '<p class="mut">Nenhuma.</p>';
  }
  function filtArm() { const t = $("#arFT").value, s = $("#arFS").value, n = slug($("#arFN").value || ""); return ARM.filter(a => (!t || a.tipo === t) && (!s || a.situacao === s) && (!n || slug(a.numero).includes(n))); }
  function renderArm() {
    const L = filtArm(), cont = {}; ARM.forEach(a => { cont[a.tipo] = cont[a.tipo] || { t: 0, r: 0 }; cont[a.tipo].t++; if (a.situacao === "reserva") cont[a.tipo].r++; });
    $("#arResumo").innerHTML = Object.entries(cont).sort((a, b) => ordTipo(a[0]) - ordTipo(b[0])).map(([t, c]) => `${esc(t)}: <b>${c.t}</b> (${c.r} na reserva)`).join(" • ") + (ARM.length ? ` • Total: <b>${ARM.length}</b>` : "");
    $("#arList").innerHTML = L.length ? `<table><thead><tr><th>Tipo</th><th>Numeração</th><th>Situação</th><th>Limpeza / peso</th><th></th></tr></thead><tbody>${L.map(a => { const l = limpeza(a), c = abertas().find(x => (x.armas || []).some(y => y.id === a.id)); return `<tr><td>${esc(a.tipo)}</td><td><b>${esc(a.numero)}</b></td><td>${c ? `Cautelado – ${esc(c.gm)}` : esc(SIT[a.situacao] || a.situacao)}${a.obs ? `<div class="mut" style="font-size:12px">${esc(a.obs)}</div>` : ""}</td><td style="color:${l.cor}">${esc(l.txt)}${ehEsp(a) ? ` <button class="sm" data-arpeso="${esc(a.id)}" ${c ? "disabled" : ""}>Pesar</button>` : ""}</td><td><select class="sm" data-arsit="${esc(a.id)}" ${c ? "disabled" : ""} style="width:auto">${Object.entries(SIT).filter(([k]) => k !== "cautelado" || c).map(([k, v]) => `<option value="${k}"${a.situacao === k ? " selected" : ""}>${v}</option>`).join("")}</select></td></tr>`; }).join("")}</tbody></table>` : '<p class="mut">Nada no filtro.</p>';
  }
  function renderLim() {
    const f = $("#arLF").value, L = ARM.filter(a => LIMPA.includes(a.tipo) && a.situacao !== "baixado" && (!f || ["uso", "venc", "sem"].includes(limpeza(a).k))).sort((a, b) => { const o = { uso: 0, venc: 1, sem: 2, perto: 3, ok: 4 }; return o[limpeza(a).k] - o[limpeza(b).k] || ordArm(a, b); });
    $("#arLList").innerHTML = L.length ? `<table><thead><tr><th><input type="checkbox" id="arLTodos" aria-label="Marcar todas"></th><th>Tipo</th><th>Numeração</th><th>Situação da limpeza</th></tr></thead><tbody>${L.map(a => { const l = limpeza(a); return `<tr><td><input type="checkbox" data-arl="${esc(a.id)}"></td><td>${esc(a.tipo)}</td><td><b>${esc(a.numero)}</b></td><td style="color:${l.cor};font-weight:700">${esc(l.txt)}</td></tr>`; }).join("")}</tbody></table>` : '<p class="mut">Nenhuma arma precisa de limpeza agora.</p>';
    const t = $("#arLTodos"); if (t) t.onchange = () => document.querySelectorAll("[data-arl]").forEach(x => x.checked = t.checked);
    $("#arLHist").innerHTML = LIMP.length ? `<table><thead><tr><th>Data</th><th>Arma</th><th>Motivo</th><th>Responsável</th><th>Obs.</th></tr></thead><tbody>${LIMP.slice(0, 80).map(l => `<tr><td>${dataBR(l.data)}</td><td>${esc(l.tipo)} <b>${esc(l.numero)}</b></td><td>${l.motivo === "uso" ? "Após uso" : "Periódica"}</td><td>${esc(l.por || "")}</td><td>${esc(l.obs || "")}</td></tr>`).join("")}</tbody></table>` : '<p class="mut">Nenhuma limpeza registrada.</p>';
  }

  /* ---------- descautela: conferência item por item ---------- */
  let devC = null;
  function abrirDev(c) {
    devC = c; const us = USOS.filter(u => u.cautelaId === c.id);
    $("#arDTit").textContent = `Descautela – ${c.gm || ""}${c.vtr ? " (VTR " + c.vtr + ")" : ""}`;
    $("#arDItens").innerHTML = (c.status === "aguardando" ? '<p style="color:#ffd58a;font-weight:700">Atenção: o GM ainda não confirmou o recebimento desta cautela.</p>' : "") + `<table><thead><tr><th>Item</th><th>Entregue</th><th>Devolvido</th><th>Conferência</th></tr></thead><tbody>${(c.armas || []).map(a => {
      const u = us.filter(x => x.armaId === a.id);
      const ent = ehEsp(a) ? `${esc(a.pesoIni)} g` : (munTxt(a.mun) || "—");
      const dev = ehEsp(a) ? `<label>Peso final (g) <input data-dp="${esc(a.id)}" inputmode="decimal" style="width:90px"></label>`
        : Object.entries(a.mun || {}).filter(([, v]) => v !== "" && v != null).map(([k, v]) => `<label style="display:block">${esc(ROT[k] || k)} <input data-dm="${esc(a.id)}" data-k="${k}" value="${esc(v)}" inputmode="numeric" style="width:64px"></label>`).join("") || '<span class="mut">sem munição registrada</span>';
      return `<tr><td>${esc(a.tipo)} <b>${esc(a.numero)}</b>${u.length ? `<div style="color:#ffb3b5;font-weight:700;font-size:12px">uso informado ${u.map(x => hm(x.t)).join(", ")}</div>` : ""}</td><td>${ent}</td><td>${dev}</td><td><select data-dok="${esc(a.id)}" style="width:auto"><option value="ok">Devolvido – OK</option><option value="alt">Com alteração</option><option value="falta">Não devolvido</option></select><input data-dobs="${esc(a.id)}" placeholder="Observação do item" style="margin-top:4px"></td></tr>`;
    }).join("")}${c.vtr ? `<tr><td>Viatura <b>${esc(c.vtr)}</b></td><td>${esc(c.placa || "")}</td><td></td><td><select data-dx="vtr" style="width:auto"><option value="ok">Devolvida – OK</option><option value="alt">Com alteração</option></select><input data-dxo="vtr" placeholder="Observação (avaria, km, limpeza…)" style="margin-top:4px"></td></tr>` : ""}${c.talonario ? `<tr><td>Talonário <b>${esc(c.talonario)}</b></td><td></td><td></td><td><select data-dx="tal" style="width:auto"><option value="ok">Devolvido – OK</option><option value="alt">Com alteração</option><option value="falta">Não devolvido</option></select><input data-dxo="tal" placeholder="Observação (autos lavrados etc.)" style="margin-top:4px"></td></tr>` : ""}${c.baterias ? `<tr><td>Baterias de rádio</td><td>${c.baterias}</td><td><label>Devolvidas <input data-dbat inputmode="numeric" value="${c.baterias}" style="width:64px"></label></td><td><input data-dxo="bat" placeholder="Observação"></td></tr>` : ""}</tbody></table>`;
    $("#arDObs").value = ""; $("#arDErr").textContent = ""; $("#arMDev").classList.add("on");
  }
  async function confirmarDev() {
    const c = devC; if (!c) return; const us = USOS.filter(u => u.cautelaId === c.id), usadas = new Set(us.map(u => u.armaId)), itens = [], alteracoes = [];
    for (const a of c.armas || []) {
      const ok = (document.querySelector(`[data-dok="${a.id}"]`) || {}).value || "ok", obs = ((document.querySelector(`[data-dobs="${a.id}"]`) || {}).value || "").trim(), it = { id: a.id, tipo: a.tipo, numero: a.numero, conf: ok, obs }, dif = [];
      if (ehEsp(a)) {
        const pf = String((document.querySelector(`[data-dp="${a.id}"]`) || {}).value || "").replace(",", "."); if (ok !== "falta" && pf === "") { $("#arDErr").textContent = `Informe o peso final do espargidor ${a.numero}.`; return; }
        if (pf !== "") { it.pesoFim = +pf; const d = Math.round(((+a.pesoIni || 0) - it.pesoFim) * 10) / 10; it.pesoUsado = d; if (Math.abs(d) > TOL) dif.push(`espargidor ${a.numero}: ${d > 0 ? d + " g a menos" : -d + " g a mais"} (${a.pesoIni} g → ${it.pesoFim} g)`); }
      } else {
        it.munDev = {}; it.munFalta = {};
        for (const [k, v] of Object.entries(a.mun || {})) { if (v === "" || v == null) continue; const el = document.querySelector(`[data-dm="${a.id}"][data-k="${k}"]`), dv = el && el.value !== "" ? +el.value : 0; it.munDev[k] = dv; const f = (+v) - dv; if (f) { it.munFalta[k] = f; dif.push(`${a.tipo} ${a.numero}: ${f > 0 ? "faltando " + f : "sobrando " + (-f)} ${ROT[k] || k}`); } }
      }
      if (ok === "falta") dif.push(`${a.tipo} ${a.numero}: NÃO DEVOLVIDO`);
      if (ok === "alt" && !dif.length) dif.push(`${a.tipo} ${a.numero}: alteração${obs ? " – " + obs : ""}`);
      it.alterado = ok !== "ok" || dif.length > 0; it.usado = usadas.has(a.id) || Object.values(it.munFalta || {}).some(x => x > 0);
      itens.push(it); alteracoes.push(...dif);
    }
    const extras = {}, ob = k => ((document.querySelector(`[data-dxo="${k}"]`) || {}).value || "").trim(), sv = k => (document.querySelector(`[data-dx="${k}"]`) || {}).value || "ok";
    if (c.vtr) { extras.vtr = { conf: sv("vtr"), obs: ob("vtr") }; if (extras.vtr.conf !== "ok") alteracoes.push(`viatura ${c.vtr}: alteração${extras.vtr.obs ? " – " + extras.vtr.obs : ""}`); }
    if (c.talonario) { extras.tal = { conf: sv("tal"), obs: ob("tal") }; if (extras.tal.conf === "falta") alteracoes.push(`talonário ${c.talonario}: NÃO DEVOLVIDO`); else if (extras.tal.conf !== "ok") alteracoes.push(`talonário ${c.talonario}: alteração${extras.tal.obs ? " – " + extras.tal.obs : ""}`); }
    if (c.baterias) { const el = document.querySelector("[data-dbat]"), dv = el && el.value !== "" ? +el.value : 0; extras.bat = { dev: dv, obs: ob("bat") }; if (dv !== +c.baterias) alteracoes.push(`baterias de rádio: ${dv < c.baterias ? "faltando " + (c.baterias - dv) : "sobrando " + (dv - c.baterias)}`); }
    if (alteracoes.length && !confirm(`Descautela COM ALTERAÇÃO:\n\n${alteracoes.join("\n")}\n\nConfirmar?`)) return;
    $("#arDErr").textContent = "Gravando…";
    try {
      const b = db.batch(), agora = Date.now();
      const lg = aud(b, "descautela", { cautelaId: c.id, gm: c.gm || "", gmUid: c.gmUid || "", vtr: c.vtr || "", armas: (c.armas || []).map(armRes), itens, extras, alteracoes, obs: $("#arDObs").value.trim(), usos: us.length });
      b.set(db.collection("cautelasArm").doc(c.id), { _log: lg, status: "devolvida", devolvidoPor: guerraME(), devolvidoUid: ME.uid, devolvidoEm: agora, usos: us.map(u => ({ armaId: u.armaId, numero: u.numero, t: u.t, nome: u.nome, obs: u.obs || "" })), devolucao: { itens, extras, alteracoes, obs: $("#arDObs").value.trim(), comAlteracao: alteracoes.length > 0 } }, { merge: true });
      for (const it of itens) {
        const up = { situacao: it.conf === "falta" ? "manutencao" : "reserva", cautelaId: null };
        if (it.usado) up.ultUso = Math.max(agora, ...us.filter(u => u.armaId === it.id).map(u => u.t));
        if (it.pesoFim !== undefined) up.peso = it.pesoFim;
        if (it.conf === "falta") up.obs = `Não devolvido na descautela de ${dataBR(hoje())} (${c.gm || ""})`;
        up._log = lg; b.set(db.collection("armamentos").doc(it.id), up, { merge: true });
      }
      await b.commit(); $("#arMDev").classList.remove("on");
    } catch (e) { $("#arDErr").textContent = "Erro: " + (e.code || e.message); }
  }

  /* ---------- relatório de uso ---------- */
  async function gerarRel() {
    const de = $("#arRDe").value || hoje(), ate = $("#arRAte").value || hoje(), t0 = new Date(de + "T00:00:00").getTime(), t1 = new Date(ate + "T23:59:59").getTime();
    $("#arRList").innerHTML = '<p class="mut">Carregando…</p>';
    try { const q = await db.collection("cautelasArm").where("devolvidoEm", ">=", t0).get(); REL = q.docs.map(d => ({ id: d.id, ...d.data() })).filter(c => c.devolvidoEm <= t1).sort((a, b) => a.devolvidoEm - b.devolvidoEm); renderRel(); }
    catch (e) { $("#arRList").innerHTML = `<p class="mut">Erro: ${esc(e.code || e.message)}</p>`; }
  }
  function relFilt() { return REL.filter(c => !$("#arRF").value || ((c.devolucao || {}).comAlteracao || (c.usos || []).length)); }
  function totais(L) { const t = {}, esp = { g: 0, n: 0 }; let usos = 0, nd = 0; for (const c of L) { usos += (c.usos || []).length; for (const it of (c.devolucao || {}).itens || []) { for (const [k, f] of Object.entries(it.munFalta || {})) if (f > 0) t[k] = (t[k] || 0) + f; if (it.pesoUsado > TOL) { esp.g += it.pesoUsado; esp.n++; } if (it.conf === "falta") nd++; } } return { t, esp, usos, nd }; }
  function totaisTxt(L) { const T = totais(L); return `<b>${L.length}</b> cautela(s) • com alteração: <b>${L.filter(c => (c.devolucao || {}).comAlteracao).length}</b> • usos informados: <b>${T.usos}</b>${Object.keys(T.t).length ? " • munição consumida: " + Object.entries(T.t).map(([k, v]) => `<b>${v}</b> ${ROT[k] || k}`).join(", ") : ""}${T.esp.n ? ` • espargidor: <b>${Math.round(T.esp.g * 10) / 10} g</b> em ${T.esp.n} uso(s)` : ""}${T.nd ? ` • <b style="color:#ffb3b5">${T.nd} item(ns) não devolvido(s)</b>` : ""}`; }
  function linhaRel(c) { const d = c.devolucao || {}; return `<tr><td>${dataBR(c.data)}<div class="mut" style="font-size:12px">descautela ${dh(c.devolvidoEm)}</div></td><td><b>${esc(c.gm || "")}</b><div class="mut" style="font-size:12px">${esc(c.gmNome || "")}${c.vtr ? " · VTR " + esc(c.vtr) : ""}</div></td><td>${extrasTxt(c).concat((c.armas || []).map(itemTxt)).join("<br>")}</td><td>${(c.usos || []).map(u => `${hm(u.t)} ${esc(u.numero)} – ${esc(u.obs || "")}`).join("<br>") || "Sem uso informado"}</td><td>${d.comAlteracao ? `<b style="color:#c0392b">${(d.alteracoes || []).map(esc).join("<br>")}</b>` : "Devolvido nos mesmos moldes"}${d.obs ? `<div class="mut" style="font-size:12px">${esc(d.obs)}</div>` : ""}</td></tr>`; }
  function renderRel() { const L = relFilt(); $("#arRTot").innerHTML = totaisTxt(L); $("#arRList").innerHTML = L.length ? `<table><thead><tr><th>Data</th><th>GM</th><th>Cautelado</th><th>Uso informado</th><th>Descautela</th></tr></thead><tbody>${L.map(linhaRel).join("")}</tbody></table>` : '<p class="mut">Nenhuma cautela descautelada no período.</p>'; }

  function brasao() { return new Promise(r => { const i = new Image(); i.onload = () => { const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; c.getContext("2d").drawImage(i, 0, 0); try { r(c.toDataURL("image/png")); } catch (_) { r(""); } }; i.onerror = () => r(""); i.src = "img/brasao_gm.png?v=1"; }); }
  function imprimir(titulo, corpo) {
    const w = window.open("", "_blank"); if (!w) return;
    brasao().then(br => { w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>@page{size:A4;margin:14mm}body{font:11pt Calibri,Carlito,Arial,sans-serif;color:#222}.cab{text-align:center;line-height:1.35}.cab img{width:22mm;display:block;margin:0 auto 4px}h1{font-size:14pt;margin:8px 0 10px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #555;padding:4px 6px;font-size:10pt;text-align:left;vertical-align:top}th{background:#eee}.mut{color:#666}.ass{margin-top:34px;display:flex;gap:40px}.ass div{flex:1;border-top:1px solid #333;text-align:center;padding-top:4px;font-size:10pt}.rod{margin-top:16px;text-align:center;font-size:9.5pt;color:#555}</style></head><body><div class="cab">${br ? `<img src="${br}">` : ""}<div>Guarda Municipal de Itajaí</div><div>Diretoria Operacional</div></div><h1>${esc(titulo)}</h1>${corpo}<div class="rod">Documento de controle interno – uso restrito</div><script>window.onload=()=>setTimeout(()=>print(),300)<\/script></body></html>`); w.document.close(); });
  }
  function imprimirCautela(c) {
    const us = c.usos && c.usos.length ? c.usos : USOS.filter(u => u.cautelaId === c.id), d = c.devolucao;
    const linha = (a, i) => { const it = d && (d.itens || []).find(x => x.id === a.id); return `<tr><td>${i + 1}</td><td>${esc(a.tipo)}</td><td>${esc(a.numero)}</td><td>${ehEsp(a) ? esc(a.pesoIni) + " g" : esc(munTxt(a.mun) || "—")}</td><td>${it ? (ehEsp(a) ? `${esc(it.pesoFim ?? "—")} g` : esc(munTxt(it.munDev) || "—")) : ""}</td><td>${us.some(u => u.armaId === a.id) ? "SIM" : ""}</td><td>${it ? (it.conf === "falta" ? "NÃO DEVOLVIDO" : it.alterado ? "Com alteração" : "OK") + (it.obs ? " – " + esc(it.obs) : "") : ""}</td></tr>`; };
    imprimir(`Cautela de armamento – ${c.gm || ""} – ${dataBR(c.data)}`, `<p><b>GM:</b> ${esc(c.gm || "")} – ${esc(c.gmNome || "")}${c.gmMat ? " – matrícula " + esc(c.gmMat) : ""}<br><b>Cautelado por:</b> ${esc(c.cauteladoPor || "")} em ${dh(c.cauteladoEm)}<br><b>Recebimento confirmado pelo GM:</b> ${c.confirmadoEm ? esc(c.confirmadoPor || "") + " em " + dh(c.confirmadoEm) : "não confirmado"}${c.devolvidoEm ? `<br><b>Descautelado por:</b> ${esc(c.devolvidoPor || "")} em ${dh(c.devolvidoEm)}` : ""}</p>
<table><thead><tr><th>#</th><th>Tipo</th><th>Numeração</th><th>Entregue</th><th>Devolvido</th><th>Uso na via</th><th>Conferência</th></tr></thead><tbody>${(c.armas || []).map(linha).join("")}</tbody></table>
${extrasTxt(c).length ? `<p><b>Também cautelado:</b> ${extrasTxt(c).join(" • ")}${d && d.extras ? `<br><b>Na descautela:</b> ${[d.extras.vtr ? "viatura " + (d.extras.vtr.conf === "ok" ? "OK" : "com alteração") + (d.extras.vtr.obs ? " – " + esc(d.extras.vtr.obs) : "") : "", d.extras.tal ? "talonário " + (d.extras.tal.conf === "ok" ? "OK" : d.extras.tal.conf === "falta" ? "NÃO DEVOLVIDO" : "com alteração") + (d.extras.tal.obs ? " – " + esc(d.extras.tal.obs) : "") : "", d.extras.bat ? d.extras.bat.dev + " bateria(s) devolvida(s)" : ""].filter(Boolean).join(" • ")}` : ""}</p>` : ""}
${totMun(c.armas) ? `<p><b>Total cautelado:</b> ${esc(totMun(c.armas))}${d ? `<br><b>Total devolvido:</b> ${esc(totMun((d.itens || []).map(x => ({ mun: x.munDev }))) || "—")}` : ""}</p>` : ""}
${us.length ? `<p><b>Uso informado pela guarnição:</b><br>${us.map(u => `${dh(u.t)} – ${esc(u.numero)} – ${esc(u.nome || "")}: ${esc(u.obs || "")}`).join("<br>")}</p>` : ""}
${d ? `<p><b>Resultado:</b> ${d.comAlteracao ? "COM ALTERAÇÃO – " + (d.alteracoes || []).map(esc).join("; ") : "devolvido nos mesmos moldes da cautela"}${d.obs ? `<br><b>Observação:</b> ${esc(d.obs)}` : ""}</p>` : ""}
<div class="ass"><div>Supervisão</div><div>${esc(c.gm || "GM")}</div></div>`);
  }

  function ligar() {
    $("#arSub").onclick = e => { const b = e.target.closest("[data-as]"); if (!b) return; document.querySelectorAll("#arSub button").forEach(x => x.classList.toggle("on", x === b)); ["cau", "rel", "arm", "lim", "dis", "aud", "imp"].forEach(k => $("#as-" + k).hidden = k !== b.dataset.as); if (b.dataset.as === "rel" && !REL.length) gerarRel(); if (b.dataset.as === "aud" && !AUD) buscarAud(); render(); };
    $("#arBusca").oninput = renderEscolha;
    $("#arGm").onchange = () => { $("#arVtr").value = ""; gmSelect(); };
    $("#arGmHoje").onclick = e => { const b = e.target.closest("[data-argm]"); if (!b || b.disabled) return; $("#arGm").value = b.dataset.argm; $("#arVtr").value = ""; gmSelect(); };
    $("#arEscolha").onclick = e => { const b = e.target.closest("[data-ars]"); if (!b || b.disabled) return; const id = b.dataset.ars; if (sel.has(id)) { sel.delete(id); delete det[id]; } else sel.add(id); renderEscolha(); };
    $("#arSel").oninput = e => { const m = e.target.closest("[data-arm]"), p = e.target.closest("[data-arp]"); if (m) det[m.dataset.arm].mun[m.dataset.k] = m.value.replace(/\D/g, ""); if (p) det[p.dataset.arp].pesoIni = p.value.replace(",", "."); };
    $("#arSel").onclick = e => { const x = e.target.closest("[data-arx]"); if (x) { sel.delete(x.dataset.arx); delete det[x.dataset.arx]; renderEscolha(); } };
    $("#arCautelar").onclick = async () => {
      const g = GMS.find(x => x.uid === $("#arGm").value), S = ARM.filter(a => sel.has(a.id)).sort(ordArm);
      const vtrC = $("#arVtr").value, tal = $("#arTal").value.trim(), bat = +String($("#arBat").value).replace(/\D/g, "") || 0;
      if (!g) { $("#arErr").textContent = "Escolha o GM que recebe a cautela."; return; } if (!S.length && !vtrC && !tal && !bat) { $("#arErr").textContent = "Inclua pelo menos um item: viatura, arma, espargidor, talonário ou bateria."; return; }
      if (vtrC && abertas().some(c => String(c.vtr) === vtrC)) { $("#arErr").textContent = `A VTR ${vtrC} já está cautelada para outro GM.`; return; }
      const bloq = S.filter(a => !CAUT.includes(a.tipo) || limpeza(a).bloq || a.situacao !== "reserva"); if (bloq.length) { $("#arErr").textContent = "Não pode cautelar: " + bloq.map(a => a.numero).join(", ") + "."; return; }
      const sujas = S.filter(a => limpeza(a).k === "uso");
      if (sujas.length && !confirm(`Usada(s) e ainda sem limpeza: ${sujas.map(a => a.tipo + " " + a.numero).join(", ")}.\n\nCautelar mesmo assim? A arma segue marcada para limpeza o quanto antes.`)) return;
      const semPeso = S.filter(a => ehEsp(a) && !(+(det[a.id] || {}).pesoIni > 0)); if (semPeso.length) { $("#arErr").textContent = "Informe o peso inicial do espargidor " + semPeso.map(a => a.numero).join(", ") + "."; return; }
      if (abertas().some(c => c.gmUid === g.uid)) { $("#arErr").textContent = `${g.guerra} já tem cautela em andamento. Descautele antes de registrar outra.`; return; }
      const gu = guDoGm(g); $("#arErr").textContent = "Gravando…";
      try {
        const ref = db.collection("cautelasArm").doc(), b = db.batch();
        const armas = S.map(a => { const d = det[a.id] || {}; return ehEsp(a) ? { id: a.id, tipo: a.tipo, numero: a.numero, pesoIni: +d.pesoIni } : { id: a.id, tipo: a.tipo, numero: a.numero, mun: Object.fromEntries(Object.entries(d.mun || {}).filter(([, v]) => v !== "" && v != null).map(([k, v]) => [k, +v])), ...(limpeza(a).k === "uso" ? { limpar: true } : {}) }; });
        const lg = aud(b, "cautela", { cautelaId: ref.id, gm: g.guerra, gmNome: g.nome, gmMat: g.matricula || "", gmUid: g.uid, vtr: vtrC, talonario: tal, baterias: bat, armas });
        b.set(ref, { _log: lg, data: hoje(), gm: g.guerra, gmNome: g.nome, gmMat: g.matricula, gmUid: g.uid, vtr: vtrC, placa: ((FROTA.find(f => String(f.prefixo) === vtrC) || {}).placa) || "", talonario: tal, baterias: bat, guarnicaoId: gu ? gu.id : null, tipoGu: gu ? gu.tipo || "" : "", armas, status: "aguardando", cauteladoPor: guerraME(), cauteladoUid: ME.uid, cauteladoEm: Date.now() });
        S.forEach(a => b.set(db.collection("armamentos").doc(a.id), { situacao: "cautelado", cautelaId: ref.id, _log: lg }, { merge: true }));
        await b.commit(); sel.clear(); det = {}; $("#arGm").value = ""; $("#arVtr").value = ""; $("#arTal").value = ""; $("#arBat").value = ""; $("#arErr").innerHTML = `<span class="okmsg">Cautela registrada no nome de ${esc(g.guerra)}. Aguardando o GM confirmar no aplicativo.</span>`; render();
      } catch (e) { $("#arErr").textContent = "Erro: " + (e.code || e.message); }
    };
    const acoes = async e => {
      const d = e.target.closest("[data-ardev]"), p = e.target.closest("[data-arimp]"), cn = e.target.closest("[data-arcan]");
      if (p) { const c = CAU.find(x => x.id === p.dataset.arimp); if (c) imprimirCautela(c); }
      if (d) { const c = CAU.find(x => x.id === d.dataset.ardev); if (c) abrirDev(c); }
      if (cn) { const c = CAU.find(x => x.id === cn.dataset.arcan); if (!c || !confirm(`Cancelar a cautela de ${c.gm}? Os itens voltam para a reserva.`)) return;
        const mot = prompt("Motivo do cancelamento (fica registrado na auditoria):", ""); if (mot == null) return; if (mot.trim().length < 3) { alert("Informe o motivo."); return; }
        try { const b = db.batch(), lg = aud(b, "cancelamento", { cautelaId: c.id, gm: c.gm || "", gmUid: c.gmUid || "", statusAntes: c.status, armas: (c.armas || []).map(armRes), motivo: mot.trim() });
          b.set(db.collection("cautelasArm").doc(c.id), { status: "cancelada", canceladoPor: guerraME(), canceladoUid: ME.uid, canceladoEm: Date.now(), motivoCancel: mot.trim(), _log: lg }, { merge: true });
          (c.armas || []).forEach(a => b.set(db.collection("armamentos").doc(a.id), { situacao: "reserva", cautelaId: null, _log: lg }, { merge: true })); await b.commit(); } catch (er) { alert("Erro: " + (er.code || er.message)); } }
    };
    $("#arAbertas").onclick = acoes; $("#arDev").onclick = acoes;
    $("#arDOk").onclick = confirmarDev; $("#arDX").onclick = () => $("#arMDev").classList.remove("on");
    $("#arRBusca").onclick = gerarRel; $("#arABusca").onclick = buscarAud; $("#arAN").oninput = () => AUD && renderAud();
    $("#arAImp").onclick = () => { const L = audFilt(); imprimir(`Auditoria da reserva de armamento – ${dataBR($("#arADe").value)} a ${dataBR($("#arAAte").value)}`, `<table><thead><tr><th>Quando</th><th>Ação</th><th>Quem</th><th>Detalhes</th></tr></thead><tbody>${L.map(x => `<tr><td>${esc(quando(x))}</td><td>${esc(ACAO[x.acao] || x.acao)}</td><td>${esc(x.por || "")}</td><td>${esc(audTxt(x))} (registro ${esc(x.id)})</td></tr>`).join("")}</tbody></table>`); }; $("#arRF").onchange = renderRel;
    $("#arRImp").onclick = () => { const L = relFilt(); imprimir(`Relatório de uso de armamento – ${dataBR($("#arRDe").value)} a ${dataBR($("#arRAte").value)}`, `<p>${totaisTxt(L)}</p><table><thead><tr><th>Data</th><th>GM</th><th>Cautelado</th><th>Uso informado</th><th>Descautela</th></tr></thead><tbody>${L.map(linhaRel).join("")}</tbody></table>`); };
    ["arFT", "arFS"].forEach(i => $("#" + i).onchange = renderArm); $("#arFN").oninput = renderArm; $("#arLF").onchange = renderLim;
    $("#arList").onchange = async e => { const s = e.target.closest("[data-arsit]"); if (!s) return; const a = ARM.find(x => x.id === s.dataset.arsit); try { const b = db.batch(), lg = aud(b, "situacao", { armas: [armRes(a)], antes: { situacao: a ? a.situacao || "" : "" }, depois: { situacao: s.value } }); b.set(db.collection("armamentos").doc(s.dataset.arsit), { situacao: s.value, _log: lg }, { merge: true }); await b.commit(); } catch (er) { alert("Erro: " + (er.code || er.message)); } };
    $("#arList").onclick = async e => { const b = e.target.closest("[data-arpeso]"); if (!b) return; const a = ARM.find(x => x.id === b.dataset.arpeso); const v = prompt(`Peso atual do espargidor ${a.numero} (g):`, a.peso || ""); if (v == null) return; const n = +String(v).replace(",", "."); if (!(n > 0)) return; try { const b = db.batch(), lg = aud(b, "peso", { armas: [armRes(a)], antes: { peso: a.peso || null }, depois: { peso: n } }); b.set(db.collection("armamentos").doc(a.id), { peso: n, pesadoEm: Date.now(), _log: lg }, { merge: true }); await b.commit(); } catch (er) { alert("Erro: " + (er.code || er.message)); } };
    const npw = () => { $("#arNPw").style.visibility = $("#arNT").value === ESPT ? "visible" : "hidden"; }; $("#arNT").onchange = npw; npw();
    $("#arImp").onclick = () => { const L = filtArm(); imprimir("Relação de armamentos – situação em " + new Date().toLocaleDateString("pt-BR"), `<table><thead><tr><th>Tipo</th><th>Numeração</th><th>Situação</th><th>Limpeza / peso</th></tr></thead><tbody>${L.map(a => { const c = abertas().find(x => (x.armas || []).some(y => y.id === a.id)); return `<tr><td>${esc(a.tipo)}</td><td>${esc(a.numero)}</td><td>${c ? "Cautelado – " + esc(c.gm) : esc(SIT[a.situacao] || "")}</td><td>${esc(limpeza(a).txt)}</td></tr>`; }).join("")}</tbody></table>`); };
    $("#arNovo").onclick = async () => { const t = $("#arNT").value, n = $("#arNN").value.trim().toUpperCase(), p = +String($("#arNP").value).replace(",", "."); if (!t || !n) { $("#arNErr").textContent = "Informe tipo e numeração."; return; } if (t === ESPT && !(p > 0)) { $("#arNErr").textContent = "Informe o peso do espargidor."; return; } const id = idArma(t, n); if (ARM.some(a => a.id === id)) { $("#arNErr").textContent = "Já está cadastrado."; return; } try { const b = db.batch(), lg = aud(b, "cadastro", { armas: [{ id, tipo: t, numero: n }], depois: { situacao: "reserva", ...(t === ESPT ? { peso: p } : {}) } }); b.set(db.collection("armamentos").doc(id), { tipo: t, numero: n, situacao: "reserva", ...(t === ESPT ? { peso: p, pesadoEm: Date.now() } : {}), criadoEm: Date.now(), criadoPor: guerraME(), _log: lg }); await b.commit(); $("#arNN").value = ""; $("#arNP").value = ""; $("#arNErr").innerHTML = '<span class="okmsg">Cadastrado.</span>'; } catch (e) { $("#arNErr").textContent = "Erro: " + (e.code || e.message); } };
    $("#arLimpar").onclick = async () => {
      const ids = [...document.querySelectorAll("[data-arl]:checked")].map(x => x.dataset.arl), data = $("#arLData").value || hoje(), por = $("#arLPor").value.trim(), obs = $("#arLObs").value.trim();
      if (!ids.length) { alert("Marque as armas limpas."); return; } if (!por) { alert("Informe o responsável pela limpeza."); return; }
      const agora = Date.now(), tl = data === hoje() ? agora : new Date(data + "T12:00:00").getTime();
      try { for (let i = 0; i < ids.length; i += 200) { const b = db.batch(), pt = ids.slice(i, i + 200), lg = aud(b, "limpeza", { armas: pt.map(id => armRes(ARM.find(x => x.id === id))).filter(Boolean), data, responsavel: por, obs }); pt.forEach(id => { const a = ARM.find(x => x.id === id); if (!a) return; b.set(db.collection("armamentos").doc(id), { ultLimpeza: data, ultLimpezaT: tl, _log: lg }, { merge: true }); b.set(db.collection("armLimpezas").doc(), { _log: lg, armaId: id, tipo: a.tipo, numero: a.numero, data, por, obs, motivo: limpeza(a).k === "uso" ? "uso" : "periodica", t: agora, registradoPor: guerraME() }); }); await b.commit(); } $("#arLObs").value = ""; } catch (e) { alert("Erro: " + (e.code || e.message)); }
    };
    let PREV = null;
    $("#arArq").onchange = async () => {
      const f = $("#arArq").files[0]; if (!f) return; $("#arImpOk").hidden = true;
      try { const j = JSON.parse(await f.text()), L = (Array.isArray(j) ? j : j.armamentos || []).map(x => ({ tipo: String(x.tipo || "").trim(), numero: String(x.numero || "").trim().toUpperCase(), peso: x.peso })).filter(x => x.tipo && x.numero);
        const novos = L.filter(x => !ARM.some(a => a.id === idArma(x.tipo, x.numero))), cont = {}; L.forEach(x => cont[x.tipo] = (cont[x.tipo] || 0) + 1);
        PREV = novos; $("#arPrev").innerHTML = `<b>${L.length}</b> itens no arquivo (${Object.entries(cont).map(([t, n]) => `${esc(t)}: ${n}`).join(" • ")}). <b>${novos.length}</b> novos; ${L.length - novos.length} já cadastrados.`; $("#arImpOk").hidden = !novos.length;
      } catch (e) { $("#arPrev").textContent = "Arquivo inválido: " + e.message; }
    };
    $("#arImpOk").onclick = async () => { if (!PREV) return; $("#arImpOk").disabled = true; try { for (let i = 0; i < PREV.length; i += 400) { const b = db.batch(), pt = PREV.slice(i, i + 400), lg = aud(b, "importacao", { armas: pt.map(x => ({ id: idArma(x.tipo, x.numero), tipo: x.tipo, numero: x.numero })) }); pt.forEach(x => b.set(db.collection("armamentos").doc(idArma(x.tipo, x.numero)), { tipo: x.tipo, numero: x.numero, situacao: "reserva", ...(x.peso ? { peso: +x.peso } : {}), criadoEm: Date.now(), criadoPor: guerraME(), _log: lg })); await b.commit(); } $("#arPrev").innerHTML = `<span class="okmsg">${PREV.length} itens gravados.</span>`; $("#arImpOk").hidden = true; $("#arArq").value = ""; PREV = null; } catch (e) { $("#arPrev").textContent = "Erro: " + (e.code || e.message); } $("#arImpOk").disabled = false; };
    $("#arDiasOk").onclick = async () => { const d = +String($("#arDias").value).replace(/\D/g, ""); if (!d) { $("#arCfgErr").textContent = "Informe os dias."; return; } try { const b = db.batch(), lg = aud(b, "config", { antes: { dias: CFG.dias }, depois: { dias: d } }); b.set(db.collection("armConfig").doc("geral"), { dias: d, _log: lg }, { merge: true }); await b.commit(); $("#arCfgErr").innerHTML = '<span class="okmsg">Salvo.</span>'; } catch (e) { $("#arCfgErr").textContent = "Erro: " + (e.code || e.message); } };
  }
  return { iniciar, pode, limpeza, ROT, ESPT, totMun };
})();
