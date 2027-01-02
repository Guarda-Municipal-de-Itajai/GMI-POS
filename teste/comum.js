/* Funções comuns – app das viaturas e Central (OS 135/2026) */
window.GMI = (function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const hhmm = t => t ? new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "--:--";
  const hoje = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const rad = x => x * Math.PI / 180;
  function dist(a, b, c, d) { const x = rad(d - b) * Math.cos(rad((a + c) / 2)), y = rad(c - a); return 6371000 * Math.hypot(x, y); }
  function centroid(setor) { const p = (window.GMI_SET[setor] || { pos: [] }).pos; if (!p.length) return [-26.9078, -48.6619]; return [p.reduce((a, x) => a + x[2], 0) / p.length, p.reduce((a, x) => a + x[3], 0) / p.length]; }
  function quad(setor, lat, lon) { const [c0, c1] = centroid(setor); const dy = lat - c0, dx = (lon - c1) * Math.cos(rad(c0)); return Math.abs(dy) >= Math.abs(dx) ? (dy > 0 ? "Norte" : "Sul") : (dx > 0 ? "Leste" : "Oeste"); }
  function cobertura(setor, track, pos) {
    const Q = { Norte: { m: 0, t: 0, f: 0 }, Sul: { m: 0, t: 0, f: 0 }, Leste: { m: 0, t: 0, f: 0 }, Oeste: { m: 0, t: 0, f: 0 } };
    let km = 0;
    for (let i = 1; i < track.length; i++) { const a = track[i - 1], b = track[i], d = dist(a[0], a[1], b[0], b[1]); if (d < 600) { Q[quad(setor, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)].m += d; km += d; } }
    for (const [c, , la, lo] of (window.GMI_SET[setor] || { pos: [] }).pos) { const q = Q[quad(setor, la, lo)]; q.t++; if ((pos[c] || {}).status === "realizado") q.f++; }
    return { Q, km: km / 1000 };
  }
  function configOk() { const c = window.GMI_FIREBASE || {}; return c.apiKey && c.apiKey !== "COLE_AQUI" && c.projectId && c.projectId !== "COLE_AQUI"; }
  function iniciarFirebase() {
    if (!configOk()) return null;
    if (!firebase.apps.length) firebase.initializeApp(window.GMI_FIREBASE);
    const db = firebase.firestore();
    try { db.enablePersistence({ synchronizeTabs: true }).catch(() => { }); } catch (e) { }
    return { auth: firebase.auth(), db, ts: () => Date.now() };
  }
  function erroAuth(e) {
    const m = {
      "auth/invalid-email": "E-mail inválido.", "auth/user-not-found": "Usuário não encontrado.", "auth/wrong-password": "Senha incorreta.",
      "auth/invalid-credential": "E-mail ou senha incorretos.", "auth/invalid-login-credentials": "E-mail ou senha incorretos.",
      "auth/email-already-in-use": "Este e-mail já está cadastrado.", "auth/weak-password": "A senha deve ter pelo menos 6 caracteres.",
      "auth/too-many-requests": "Muitas tentativas. Aguarde alguns minutos.", "auth/network-request-failed": "Sem conexão com a internet."
    };
    return m[e && e.code] || ("Erro: " + (e && (e.code || e.message) || "desconhecido"));
  }
  const FREQ = { unico: "1 PO no período", hora: "1 PO por hora", fixo: "PO fixo (permanência no local)" };
  function minutos(hm) { const [h, m] = String(hm || "0:0").split(":").map(Number); return h * 60 + m; }
  function esperado(m) { if (m.freq !== "hora") return 1; let d = minutos(m.fim) - minutos(m.ini); if (d <= 0) d += 1440; return Math.max(1, Math.ceil(d / 60)); }
  function ontem() { const d = new Date(); d.setDate(d.getDate() - 1); return hoje(d); }
  function dataBR(iso) { const [y, m, d] = String(iso).split("-"); return `${d}/${m}/${y}`; }
  if (window.GMI_SET && !window.GMI_SET.livre) window.GMI_SET.livre = { nome: "Serviço geral / missões do dia", pos: [], comp: [] };
  const BOL = [
    ["avisos", "Avisos do Comando"], ["missoes", "Missões especiais"], ["eventos", "Eventos fora do município"],
    ["cursosop", "Cursos operacionais"], ["cursos", "Outros cursos e capacitações"], ["alteracoes", "Alterações (férias, afastamentos, transferências, escala)"], ["outros", "Outras informações"]];
  // Status operacional das guarnições: código -> [descrição, cor, limite em minutos para alerta (0 = sem limite)]
  const JST = { J1: ["Disponível", "#1fa463", 0], J2: ["Missão específica / Ocorrência", "#3b82f6", 0], J4: ["Alimentação", "#f97316", 60],
    J5: ["Abastecimento", "#eab308", 30], J6: ["Lavação", "#06b6d4", 30], J8: ["Necessidades fisiológicas", "#a855f7", 30], J12: ["Na base", "#84cc16", 0], J13: ["Em operação", "#dc2626", 0], NB: ["Na base (sem motivo informado)", "#64748b", 0] };
  /* ---------- Hierarquia: perfis, níveis e permissões (ver HIERARQUIA.md) ----------
     Nível 1 é o mais alto. Quem gerencia cadastros só mexe em quem está abaixo dele. */
  const NIVEL = { comando: 1, central: 1, coordenacao: 2, diretoria: 3, supervisao: 4, nic: 4, guarnicao: 5 };
  const ROTULO = { comando: "Adm", central: "Central", coordenacao: "Coordenação", diretoria: "Diretoria", supervisao: "Supervisão", nic: "NIC", /* Núcleo de Inteligência e Contrainteligência */ guarnicao: "Guarnição", externo: "Força externa", pendente: "Pendente", inativo: "Inativo" };
  const PERFIS = ["comando", "central", "coordenacao", "diretoria", "supervisao", "nic", "guarnicao", "psicologia", "pendente", "inativo"];
  /* psicologia: perfil da psicóloga – não entra no app nem na Central (nível 99); só configura o envio dos pedidos de apoio (psicologia.html) */
  ROTULO.psicologia = "Psicologia";
  /* função dentro do Comando (users.funcao): Comandante (chave "coordenador", nome antigo), diretor administrativo ou operacional. Definida pelo Adm na aba Cadastros. */
  const FUNCOES = { coordenador: "Comandante", diretor_adm: "Diretor Administrativo", diretor_op: "Diretor Operacional", diretor_ensino: "Diretor Acadêmico de Ensino" };
  const funcao = u => (u && FUNCOES[u.funcao]) ? u.funcao : "";
  /* Diretor Administrativo: aprova trocas de plantão e cadastra os cursos obrigatórios (o Adm também pode) */
  const dirAdm = u => !!u && (u.role === "comando" || (funcao(u) === "diretor_adm" && ["coordenacao", "diretoria", "comando"].includes(u.role)));
  /* Diretor de Ensino (users.ensino = true, marcado pelo Adm nos Cadastros): administra as Instruções
     (configuração, calendário, grupos, instrutores e avaliações) sem ganhar acesso à Central. */
  const ensino = u => !!u && funcao(u) === "diretor_ensino" && ["comando", "coordenacao", "diretoria"].includes(u.role);   // Diretor de Ensino: função no Comando (01/01/2027), administra as Instruções
  /* nível máximo (número) que pode usar cada função */
  const PERM = {
    app: 5,            // app da viatura, escala, instruções, normas públicas
    central: 4,        // entrar na Central de Operações (planejamento, guarnições, boletim, POs)
    docsRestritos: 4,  // ver documentos "somente supervisão / central"
    ordens: 4,         // cadastrar ordens de serviço
    escala: 4,         // publicar a escala
    instrucaoCfg: 4,   // configurar instruções
    cadastros: 3,      // definir perfis: só Diretoria, Coordenação e Adm/Central (cada um só gerencia quem está abaixo); a Supervisão só aprova pendentes (podeAprovar)
    instrutores: 3,    // definir grupos de instrução e instrutores
    estatisticas: 4,   // aba Estatísticas (níveis 1 a 4, menos o perfil Central: ver EXCLUI)
    pessoal: 4,        // grupo Pessoal no menu da Central (Guardas, Cadastros, Composição, Horas extras), menos o perfil Central
    furtos: 3,         // aba Furtos e roubos: Adm, Coordenação e Diretoria (menos o perfil Central)
    comandoArea: 3,    // grupo Comando no menu da Central: resumo semanal, sugestões, trocas, cursos, mensagem da semana (menos a Central)
    guardasLista: 4,   // aba Guardas: nome, matrícula, telefone funcional e tipo sanguíneo (GUARDAS.md)
    guardasFicha: 3,   // ficha completa dos guardas (dados pessoais)
    guardasImportar: 0,// importar a lista de guardas: só o Diretor Administrativo e o Adm (PERM_FN)
    cargos: 0,         // definir o cargo de cada GM: só o Diretor Administrativo e o Adm (PERM_FN)
    afastamentos: 3,   // registrar férias, licenças e exoneração (a Supervisão também registra licença médica: podeAfastar)
    composicaoVer: 4,  // ver a composição da escala (equipes, duplas e trios)
    guarnicaoFixa: 3   // marcar ou desmarcar uma guarnição como inseparável
  };
  /* perfis que não usam uma função mesmo tendo o nível (a Central fica com a operação: viaturas ao vivo e status J) */
  const EXCLUI = { estatisticas: ["central"], pessoal: ["central"], furtos: ["central"], comandoArea: ["central"] };
  const nivel = r => NIVEL[r] || 99;
  /* funções que dependem da função no Comando, e não só do nível */
  const PERM_FN = { guardasImportar: u => dirAdm(u), cargos: u => dirAdm(u),
    /* termos da OS 139 (dados da pessoa abordada): Supervisão, Coordenação, Diretoria e Adm; nem a Central nem o NIC */
    termos139: u => ["comando", "coordenacao", "diretoria", "supervisao"].includes(u.role),
    /* audiências (audiencias.js): quem cadastra as intimações dos guardas: Adm, Coordenação, Diretoria e Supervisão */
    audiencias: u => u.role === "comando" || (["diretor_adm", "diretor_op", "coordenador"].includes(funcao(u)) && ["coordenacao", "diretoria"].includes(u.role)),   // veem (Área do Dir. Adm, 01/01/2027); cadastra e cancela: audienciasEd
    audienciasEd: u => dirAdm(u),
    apontamentos: u => ["comando", "coordenacao", "diretoria", "supervisao"].includes(u.role),   // apontamentos da Supervisão (01/01/2027): registram e veem; o guarda vê só os próprios no app
    ceforEd: u => ensino(u) || u.role === "comando",   // CEFOR-GMI (LC 538/2026): altera o Diretor Acadêmico de Ensino e o Adm
    ceforVer: u => ensino(u) || u.role === "comando" || (["diretor_adm", "diretor_op", "coordenador"].includes(funcao(u)) && ["coordenacao", "diretoria"].includes(u.role)),   // veem também o Comandante e os diretores
    areaDirAdm: u => u.role === "comando" || (["diretor_adm", "diretor_op", "coordenador"].includes(funcao(u)) && ["coordenacao", "diretoria"].includes(u.role)),   // Área do Dir. Adm: Adm, Comandante e diretores veem; altera só Dir. Adm e Adm (dirAdm)
    /* faltas ao serviço e atestados (faltas.js): a Supervisão e acima registram (não a Central nem o NIC); o atestado e o CID só o Adm, o Diretor
       Administrativo e o Comandante veem; lançar o afastamento é com o Diretor Administrativo (e o Adm), igual às regras (atVer, dirAdm) */
    faltaReg: u => ["comando", "coordenacao", "diretoria", "supervisao"].includes(u.role),
    atestadoVer: u => u.role === "comando" || (["diretor_adm", "coordenador"].includes(funcao(u)) && ["coordenacao", "diretoria"].includes(u.role)),
    atestadoLancar: u => dirAdm(u),
    atestadoDecidir: u => !!u && funcao(u) === "diretor_adm" && ["coordenacao", "diretoria", "comando"].includes(u.role),   // Conferir e lançar / Justificar sem atestado: só o Diretor Administrativo (01/01/2027)
    /* Área administrativa no app (administrativo.html, 28/12): diretores (administrativo e operacional), Comandante e Adm */
    /* Gestão funcional (gestaofuncional.js, 28/12): ficha funcional dos guardas. Adm, Comandante e diretores (administrativo e operacional); igual às regras (gfVer) */
    gestaoFuncional: u => u.role === "comando" || (["diretor_adm", "diretor_op", "coordenador"].includes(funcao(u)) && ["coordenacao", "diretoria"].includes(u.role)),
    /* link do Comando (comando.html, 29/12): Pessoal, Gestão, Área do Supervisor e ROMU */
    comandoPainel: u => ["comando", "coordenacao", "diretoria", "supervisao"].includes(u.role),
    administrativo: u => u.role === "comando" || (["diretor_adm", "diretor_op", "coordenador"].includes(funcao(u)) && ["coordenacao", "diretoria", "comando"].includes(u.role)),
    /* erros do sistema (erros.js): só o Adm */
    erros: u => u.role === "comando",
    /* ROMU › Abordados: Adm, Coordenação, Diretoria, Supervisão, NIC (inteligência) e os GMs marcados como ROMU (o Adm marca em Cadastros) */
    abordados: u => ["comando", "coordenacao", "diretoria", "supervisao", "nic"].includes(u.role) || ((u.romu === true || u.abordados === true) && nivel(u.role) <= 5) || externoValido(u),   // ROMU ou autorizado pelo Adm (campo "abordados")
    /* reconhecimento facial (reconhecimento.js): o Adm que é Diretor Operacional e quem ele autorizar entre os que têm os Abordados (não precisa ser da ROMU) */
    reconhecimento: u => (u.role === "comando" && funcao(u) === "diretor_op") || (u.reconhecimento === true && PERM_FN.abordados(u)),   // autorizado pelo Diretor Operacional, entre quem tem os Abordados
    /* autorizar o reconhecimento facial (Cadastros) e ver o registro das buscas: só o Diretor Operacional */
    reconhecimentoAutorizar: u => u.role === "comando" && funcao(u) === "diretor_op",
    /* Abordados: retirar uma foto que subiu errado (vai para a lixeira, pela função abordadoFotoRemover): só o Adm */
    abordadosFotoRetirar: u => u.role === "comando",
    /* aba ROMU da Central: quem usa os Abordados */
    romu: u => ["comando", "coordenacao", "diretoria", "supervisao", "nic"].includes(u.role) || (u.romu === true && nivel(u.role) <= 5) };
  /* policial de outra força (PM, PC, Polícia Penal…) aceito pelo Adm: só os Abordados (e o reconhecimento, se marcado), até externoAte */
  function externoValido(u) { if (!u || u.role !== "externo" || u.externo !== true) return false; const a = u.externoAte; const ms = a && a.toMillis ? a.toMillis() : +a || 0; return ms > Date.now(); }
  /* Fotos dos Abordados no Storage (27/12/2026): o app grava e baixa com o login (cabeçalho Authorization), sem link público.
     As regras do Storage conferem as mesmas pessoas dos Abordados. Foto antiga ainda no banco (campo img) continua valendo. */
  /* Aviso de versão nova do site (28/12/2026). O app do Android fica aberto em segundo plano por dias (o GPS segura) e a página
     nunca recarrega sozinha: as atualizações não chegavam. Cada página informa a sua versão; o versao.json (sem cache) diz a mais nova.
     Ao abrir, a cada 10 min e sempre que o app volta para a tela, confere; se houver nova, mostra a faixa "Atualizar agora".
     Ao publicar: aumente "web" no versao.json e a versão da página (VERSAO_APP no index.html, VERSAO_PAG nas outras). */
  function semInternet() {   // app sem internet (sw.js); "a:off" desligado em Funções do sistema remove a cópia
    if (!("serviceWorker" in navigator) || location.protocol !== "https:" && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") return;
    let off = false; try { off = localStorage.getItem("gmi_sw_off") === "1"; } catch (_) { }
    if (off) { navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => r.unregister())).catch(() => { }); try { caches.delete("gmi-app-v1"); } catch (_) { } return; }
    navigator.serviceWorker.register("sw.js").catch(() => { });
  }
  /* versão de teste (29/12/2026): o aparelho marcado (Eu › Versão de teste, só o Adm) abre as páginas de /teste/,
     publicadas da branch "teste"; os demais ficam na oficial, que só muda na publicação das 4h. Faixa vermelha no topo. */
  const EM_TESTE = /\/teste\//.test(location.pathname);
  function versaoTeste() {
    let quer = false; try { quer = localStorage.getItem("gmi_teste") === "1"; } catch (_) { }
    if (quer && !EM_TESTE) { const pag = location.pathname.split("/").pop() || "index.html"; location.replace("teste/" + pag + location.search + location.hash); return true; }
    if (EM_TESTE) { const f = () => { if (document.getElementById("gmiTesteFx")) return; const d = document.createElement("div"); d.id = "gmiTesteFx";
      d.style.cssText = "position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:100000;background:#dc2626;color:#fff;font:800 11px system-ui;padding:3px 10px;border-radius:0 0 10px 10px;letter-spacing:.5px";
      d.innerHTML = 'VERSÃO DE TESTE · <a href="#" style="color:#fff">sair</a>'; d.querySelector("a").onclick = e => { e.preventDefault(); try { localStorage.removeItem("gmi_teste"); } catch (_) { } const pag = location.pathname.split("/").pop() || "index.html"; location.replace("../" + pag + location.search); };
      document.body.appendChild(d); }; if (document.body) f(); else document.addEventListener("DOMContentLoaded", f); }
    return false;
  }
  function entrarTeste(sim) { try { if (sim) localStorage.setItem("gmi_teste", "1"); else localStorage.removeItem("gmi_teste"); } catch (_) { } const pag = location.pathname.split("/").pop() || "index.html"; location.replace((sim ? (EM_TESTE ? "" : "teste/") : (EM_TESTE ? "../" : "")) + pag); }
  function vigiarVersao(minha) {
    if (vigiarVersao.ok || !minha) return; vigiarVersao.ok = true;
    if (versaoTeste()) return;
    try { semInternet(); } catch (_) { }
    const faixa = () => {
      if (document.getElementById("gmiNovaVer")) return;
      const d = document.createElement("div"); d.id = "gmiNovaVer"; d.setAttribute("role", "alert");
      d.style.cssText = "position:fixed;left:8px;right:8px;bottom:calc(84px + env(safe-area-inset-bottom));z-index:99999;background:#001A67;color:#fff;border:2px solid #F2C200;border-radius:14px;padding:10px 12px;display:flex;gap:10px;align-items:center;font:600 14px system-ui,-apple-system,Segoe UI,Roboto,sans-serif;box-shadow:0 6px 20px #0006;max-width:640px;margin:0 auto";
      d.innerHTML = '<span style="flex:1">Há uma atualização do sistema GMI.</span><button type="button" style="background:#F2C200;color:#001A67;border:0;border-radius:10px;padding:10px 14px;font:800 14px system-ui;min-height:44px">Atualizar agora</button><button type="button" data-dep style="background:none;color:#c8d2ee;border:0;padding:10px 4px;font:600 13px system-ui;min-height:44px">Depois</button>';
      d.querySelector("[data-dep]").onclick = () => { try { localStorage.setItem("gmi_ver_depois", String(Date.now() + 30 * 60000)); } catch (_) { } d.remove(); };   // 29/12: a faixa não pode travar o uso do app
      d.querySelector("button").onclick = () => { try { sessionStorage.setItem("gmi_atualizou", "1"); } catch (_) { } const q = new URLSearchParams(location.search); q.set("v", Date.now()); location.replace(location.pathname + "?" + q.toString() + location.hash); };
      document.body.appendChild(d);
    };
    const ver = async () => { try { if (+(localStorage.getItem("gmi_ver_depois") || 0) > Date.now()) return; } catch (_) { } try { const r = await fetch("versao.json?" + Date.now(), { cache: "no-store" }); if (!r.ok) return; const j = await r.json(); if (j && j.web && String(j.web) > String(minha)) faixa(); } catch (_) { } };
    ver(); setInterval(ver, 10 * 60000);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") ver(); });
  }
  const FOTOS = (() => {
    const B = "gmi-pos.firebasestorage.app", API = "https://firebasestorage.googleapis.com/v0/b/" + B + "/o", cache = new Map();
    const tk = async () => "Firebase " + await firebase.auth().currentUser.getIdToken();
    const blobDe = d => { const [h, b] = String(d).split(","), t = (h.match(/data:([^;]+)/) || [])[1] || "image/jpeg", bin = atob(b || ""), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: t }); };
    async function subir(path, dataUrl) {
      const blob = blobDe(dataUrl), r = await fetch(API + "?name=" + encodeURIComponent(path), { method: "POST", headers: { Authorization: await tk(), "Content-Type": blob.type }, body: blob });
      if (!r.ok) throw new Error("não enviou a foto (" + r.status + ")"); cache.set(path, dataUrl); return path;
    }
    async function baixar(path) {
      if (cache.has(path)) return cache.get(path);
      const p = (async () => { const r = await fetch(API + "/" + encodeURIComponent(path) + "?alt=media", { headers: { Authorization: await tk() } }); if (!r.ok) throw new Error("foto " + r.status); return URL.createObjectURL(await r.blob()); })();
      cache.set(path, p); try { const u = await p; cache.set(path, u); return u; } catch (e) { cache.delete(path); throw e; }
    }
    /* completa fd.img a partir do Storage quando a foto já não está no banco */
    async function preencher(fd) {
      if (fd && !fd.img && fd.path) {
        for (let t = 0; t < 2 && !fd.img; t++) { try { fd.img = await baixar(fd.path); delete fd.erro; } catch (e) { fd.erro = e.message || String(e); if (!t) await new Promise(r => setTimeout(r, 800)); } }
        /* 28/12: antes a falha sumia em silêncio e a ficha mostrava "sem foto"; agora fica registrada (sem dados da pessoa) */
        if (!fd.img && window.GMI_ERR) GMI_ERR.registra("Foto do Storage não carregou (" + fd.erro + ")", "FOTOS");
      }
      return fd;
    }
    /* grava a foto no Storage; sem internet (ou se falhar), devolve a foto para ficar no banco como antes */
    async function guardar(ficha, fid, dataUrl) { if (!navigator.onLine) return { img: dataUrl }; try { return { path: await subir(`abordados/${ficha}/${fid}.jpg`, dataUrl) }; } catch (e) { console.warn("Storage:", e.message); return { img: dataUrl }; } }
    return { subir, baixar, preencher, guardar, BUCKET: B };
  })();
  const FORCAS = { pm: "Polícia Militar", pc: "Polícia Civil", pp: "Polícia Penal", prf: "Polícia Rodoviária Federal", pf: "Polícia Federal", gm: "Guarda Municipal (outro município)", outra: "Outra força de segurança" };
  const pode = (u, acao) => PERM_FN[acao] ? (!!u && typeof u === "object" && PERM_FN[acao](u)) : (!!u && nivel(u.role || u) <= (PERM[acao] || 0) && !(EXCLUI[acao] || []).includes(u.role || u));
  const rotulo = r => ROTULO[r] || r || "—";
  /* quem registra cada tipo de afastamento: níveis 1 a 3 todos; a Supervisão só a licença médica (atestado) */
  /* nome digitado com uma letra a mais ou a menos (ex.: RICETI × RICETTI): devolve o índice do nome mais próximo da lista, ou -1.
     Só aceita se a diferença for pequena (1 letra até 7 letras; 2 letras acima) e não houver empate. Os nomes já vêm normalizados. */
  function nomeProximo(lista, alvo) {
    const a = String(alvo || ""); if (a.length < 4) return -1;
    const dist = (x, y) => { if (Math.abs(x.length - y.length) > 2) return 9; let p = Array.from({ length: y.length + 1 }, (_, j) => j);
      for (let i = 1; i <= x.length; i++) { const c = [i]; for (let j = 1; j <= y.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1)); p = c; } return p[y.length]; };
    const lim = a.length >= 8 ? 2 : 1; let mel = -1, md = 99, emp = false;
    (lista || []).forEach((n, i) => { const d = dist(a, String(n || "")); if (d < md) { md = d; mel = i; emp = false; } else if (d === md) emp = true; });
    return md <= lim && !emp ? mel : -1;
  }
  const podeAfastar = (u, tipo) => dirAdm(u);   // quadro de guardas: o Diretor Administrativo (e o Adm) registra todos os afastamentos
    /* quem monta a composição da escala e as guarnições do dia pelo plantão: níveis 1 a 3 e a Supervisão (não o NIC) */
  const podeCompor = u => dirAdm(u);   // cadastrar e publicar a escala (composição): Diretor Administrativo (e o Adm)
  /* "Montar pelo plantão" (guarnições do dia a partir da escala publicada): níveis 1 a 3 e a Supervisão (não o NIC) */
  const podeMontarDia = u => pode(u, "afastamentos") || (!!u && u.role === "supervisao");
  /* horas extras: cadastrar vagas, confirmar ou recusar reservas e baixar a planilha – Supervisão para cima (não o NIC), como a composição (HORASEXTRAS.md) */
  const podeHE = u => podeMontarDia(u) && !!u && u.role !== "central";   // horas extras: Supervisão, diretorias, Coordenação e Adm (a Central não)
  /* a Supervisão continua aprovando cadastros: só pendentes, como Guarnição (ou recusa, como Inativo) */
  const supAprova = u => !!u && u.role === "supervisao";
  const podeAprovar = u => pode(u, "cadastros") || supAprova(u);
  /* boletins (semanal e extraordinário): criam e publicam Adm, Coordenação, Diretoria, Supervisão e NIC – a Central não */
  const podeBoletim = u => !!u && ["comando", "coordenacao", "diretoria", "supervisao", "nic"].includes(u.role);
    /* "eu" pode alterar o perfil de "alvo"? */
  function podeGerir(eu, alvo) {
    if (!eu || !alvo || eu.uid === alvo.uid) return false;
    if (!pode(eu, "cadastros")) return supAprova(eu) && alvo.role === "pendente";
    if (alvo.role === "comando") return eu.role === "comando";
    if (alvo.role === "pendente" || alvo.role === "inativo" || !NIVEL[alvo.role]) return true;
    return nivel(eu.role) === 1 || nivel(alvo.role) > nivel(eu.role);
  }
  /* perfis que "eu" pode dar a alguém */
  function perfisAtribuiveis(eu) {
    if (!pode(eu, "cadastros")) return supAprova(eu) ? ["guarnicao", "inativo"] : [];
    return PERFIS.filter(r => r !== "pendente" && (r === "inativo" || (r === "comando" ? eu.role === "comando" : (nivel(eu.role) === 1 || nivel(r) > nivel(eu.role)))));
  }
  /* lê o perfil do usuário com novas tentativas. Falha de leitura (rede, cache entre abas) NÃO é falta de permissão:
     quem chama não deve sair da conta nesse caso, só tentar de novo. */
  async function lerPerfil(db, uid) {
    let ult = null;
    for (let i = 0; i < 3; i++) {
      try { const d = await db.collection("users").doc(uid).get(); return { ok: true, perfil: d.exists ? { uid, ...d.data() } : null }; }
      catch (e) { ult = e; await new Promise(r => setTimeout(r, 800 * (i + 1))); }
    }
    return { ok: false, erro: ult };
  }
  /* chaves dos integrantes da guarnição (data|nome sem "GM"), para cada GM achar a própria guarnição no app */
  function chaveNome(x) { return String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/^\s*gm\.?\s+/, "").replace(/\s+/g, " ").trim(); }
  function membrosGu(g, data) { const r = []; for (const x of [g.comandante, g.motorista, ...(g.patrulheiros || [])]) { const k = chaveNome(x); if (k && !r.includes(data + "|" + k)) r.push(data + "|" + k); } return r; }
  /* tempo que não conta como parada nem como patrulha: pausas de J4 e J12 previstas no roteiro (15 min de tolerância
     para os lados), status J4/J12 e visitas à base. Retorna [[inicio, fim], ...] em ms. Ver ESTATISTICAS no FIMPLANTAO.md. */
  const COD_PAUSA = ["J4", "J12"];
  function janelasPausa(t, stHist) {
    const L = [], ini = +(t && t.inicio) || 0, fim = +(t && t.fim) || Date.now();
    for (const p of ((t && t.rot && t.rot.pausas) || [])) if (COD_PAUSA.includes(p.cod) && p.ini) {
      const [h, m] = String(p.ini).split(":").map(Number), d = new Date(ini || Date.now()); d.setHours(h, m || 0, 0, 0);
      let a = d.getTime(); if (ini && a < ini - 3600e3) a += 864e5;
      L.push([a - 15 * 6e4, a + ((+p.dur || 60) + 15) * 6e4]);
    }
    const H = (stHist || []).slice().sort((x, y) => x.t - y.t);
    H.forEach((x, i) => { if (COD_PAUSA.includes(x.cod)) L.push([x.t, i < H.length - 1 ? H[i + 1].t : fim]); });
    for (const v of ((t && t.baseVisitas) || [])) if (v.ent) L.push([v.ent, v.sai || v.ent + (+v.min || 0) * 6e4]);
    if (t && t.naBase && t.naBase.ent) L.push([t.naBase.ent, fim]);
    return L.filter(j => j[1] > j[0]);
  }
  /* minutos de [a, b] que caem dentro das janelas (sem contar duas vezes o que se sobrepõe) */
  function minPausa(a, b, L) {
    const J = (L || []).map(j => [Math.max(a, j[0]), Math.min(b, j[1])]).filter(j => j[1] > j[0]).sort((x, y) => x[0] - y[0]);
    let tot = 0, ca = null, cb = null;
    for (const [x, y] of J) { if (cb == null || x > cb) { if (cb != null) tot += cb - ca; ca = x; cb = y; } else cb = Math.max(cb, y); }
    if (cb != null) tot += cb - ca; return tot / 6e4;
  }
  const emPausa = (t, L) => (L || []).some(j => t >= j[0] && t < j[1]);
  /* perto da base: fica fora do mapa de calor e das ruas mais patrulhadas (ruas atrás da base apareciam como as mais patrulhadas) */
  function pertoBase(la, lo, extra) { const B = window.GMI_BASE; return !!B && dist(B.lat, B.lon, la, lo) <= Math.max(B.raio || 0, 50) + (extra == null ? 200 : extra); }
  /* aviso de permissão nova: guarda no aparelho o que o usuário já podia; quando aparece algo novo, mostra uma janela.
     (Na primeira vez num aparelho só guarda, sem avisar. A notificação no celular vem da função pushPermissao do Firebase.) */
  function permissoesDe(u) {
    if (!u) return [];
    const L = [];
    if (u.role && u.role !== "pendente" && u.role !== "inativo") L.push("perfil:" + u.role);
    if (u.funcao && FUNCOES[u.funcao]) L.push("funcao:" + u.funcao);
    if (u.romu === true) L.push("romu");
    if (u.abordados === true) L.push("abordados");
    if (pode(u, "reconhecimento")) L.push("reconhecimento");
    if (u.instrutor === true) L.push("instrutor");
    return L;
  }
  function nomePermissao(k) {
    const [t, v] = k.split(":");
    return { perfil: () => "Perfil " + rotulo(v), funcao: () => FUNCOES[v] || v, romu: () => "ROMU › Abordados e Ocorrências", abordados: () => "Abordados (cadastro e consulta)", reconhecimento: () => "ROMU › Reconhecimento facial", ensino: () => "Diretor de Ensino (Instruções)", instrutor: () => "Instrutor (Instruções)" }[t]();
  }
  function avisoPermissoes(u) {
    try {
      if (!u || !u.uid) return; const k = "gmiPerm_" + u.uid, agora = permissoesDe(u), antes = JSON.parse(localStorage.getItem(k) || "null");
      localStorage.setItem(k, JSON.stringify(agora)); if (!antes) return;
      const novas = agora.filter(x => !antes.includes(x)); if (!novas.length) return;
      const m = document.createElement("div");
      m.style.cssText = "position:fixed;inset:0;background:rgba(0,10,40,.7);z-index:10001;display:flex;align-items:center;justify-content:center;padding:16px";
      m.innerHTML = `<div style="background:#fff;color:#0b1b3f;border-radius:14px;max-width:420px;width:100%;padding:20px;font:15px/1.45 system-ui,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.35)">
        <div style="font-size:30px">🔓</div><h2 style="margin:4px 0 8px;font-size:20px;color:#001A67">Você recebeu nova permissão</h2>
        <ul style="margin:0 0 10px 18px;padding:0">${novas.map(x => "<li><b>" + esc(nomePermissao(x)) + "</b></li>").join("")}</ul>
        <p style="margin:0 0 12px;color:#5b6884;font-size:13.5px">Os novos recursos já estão disponíveis. Use somente em serviço e siga as orientações do Comando.</p>
        <button type="button" style="width:100%;min-height:46px;border:0;border-radius:10px;background:#001A67;color:#fff;font-weight:700;font-size:16px;cursor:pointer">Entendi</button></div>`;
      m.querySelector("button").onclick = () => m.remove(); document.body.appendChild(m);
    } catch (e) { }
  }
  /* Escala: enquanto o comando não confirmar outra, vale o modelo de dezembro (24x72 ALPHA a DELTA às 08h; ECHO e FOX 12h, 2 dias
     sim, 2 não). Meses sem escala publicada são projetados a partir do último publicado: mesmas equipes, ciclo continuando.
     A escala híbrida (Índia, Golf…) NÃO é usada (ESCALA_HIBRIDA = false) até ser confirmada. */
  const ESCALA_HIBRIDA = false;
  function projetarEscalas(MESES, ateISO) {
    const L = (MESES || []).filter(x => x && x.inicio && x.fim && x.ciclo24 && x.ciclo12).slice().sort((a, b) => String(a.inicio).localeCompare(b.inicio)); if (!L.length) return L;
    const p2 = n => String(n).padStart(2, "0"), dia = iso => new Date(iso + "T12:00:00"), iso = d => d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
    const ate = ateISO || iso(new Date(Date.now() + 90 * 864e5)), base = L[L.length - 1];
    let d = dia(base.fim); d.setDate(d.getDate() + 1);
    while (iso(d) <= ate) {
      const ini = iso(new Date(d.getFullYear(), d.getMonth(), 1)), fim = iso(new Date(d.getFullYear(), d.getMonth() + 1, 0));
      const k = ((Math.round((dia(ini) - dia(base.inicio)) / 864e5) % 4) + 4) % 4, rot = a => [0, 1, 2, 3].map(i => a[(i + k) % 4]);
      const eq = {}; for (const [e, ms] of Object.entries(base.equipes || {})) eq[e] = ms.filter(m => !(m.ate && m.ate < ini)).map(m => { const c = { ...m }; delete c.afast; if (c.desde && c.desde <= ini) delete c.desde; return c; });   // troca de equipe já feita: no mês seguinte fica só a equipe nova
      L.push({ ...base, inicio: ini, fim, ciclo24: rot(base.ciclo24), ciclo12: rot(base.ciclo12), equipes: eq, afastados: [], projetada: true, base: base.inicio.slice(0, 7) });
      d = dia(fim); d.setDate(d.getDate() + 1);
    }
    return L;
  }
  function marcaLoginDia() { try { localStorage.setItem("gmi_login_dia", hoje()); } catch (_) { } }   // vale para o app e para a Central (mesmo aparelho)
  /* interruptores das funções (config/funcoes, só o Adm muda; ver FUNCOES.md): "c:<aba>" na Central, "a:<botão>" no app.
     Desligar só esconde: nada é apagado, e o Adm continua vendo (marcado como desligado) para conferir. */
  const FUNC = { desl: new Set(), dados: {}, ok: false, cbs: [] };
  function ligado(id) { return !FUNC.desl.has(id); }
  function ouvirFuncoes(db, cb) {
    if (cb) FUNC.cbs.push(cb); if (FUNC.ok || !db) return; FUNC.ok = true;
    try { db.collection("config").doc("funcoes").onSnapshot(d => { const x = (d && d.exists) ? (d.data() || {}) : {}; FUNC.dados = x; FUNC.desl = new Set(Array.isArray(x.desligadas) ? x.desligadas : []); try { const o = FUNC.desl.has("a:off"), a = localStorage.getItem("gmi_sw_off") === "1"; if (o !== a) { localStorage.setItem("gmi_sw_off", o ? "1" : "0"); semInternet(); } } catch (_) { } FUNC.cbs.forEach(f => { try { f(x); } catch (_) { } }); }, () => { }); } catch (_) { }
  }
  const funcoesDados = () => FUNC.dados || {};
  return { EM_TESTE, entrarTeste, vigiarVersao, ligado, ouvirFuncoes, funcoesDados, FOTOS, externoValido, FORCAS, lerPerfil, marcaLoginDia, projetarEscalas, ESCALA_HIBRIDA, COD_PAUSA, janelasPausa, minPausa, emPausa, pertoBase, JST, BOL, FREQ, minutos, esperado, ontem, dataBR, $, esc, hhmm, hoje, dist, quad, cobertura, configOk, iniciarFirebase, erroAuth,
    NIVEL, ROTULO, PERFIS, PERM, FUNCOES, funcao, dirAdm, nomeProximo, ensino, nivel, pode, rotulo, podeGerir, perfisAtribuiveis, podeAfastar, podeCompor, podeMontarDia, podeAprovar, podeHE, podeBoletim, chaveNome, membrosGu, permissoesDe, nomePermissao, avisoPermissoes };
})();

/* Troca de equipe no meio do mês (31/12/2026): na escala do modelo de dezembro, o guarda pode estar em duas equipes do mesmo mês,
   uma com "ate" (último dia nela) e outra com "desde" (primeiro dia nela). GMI.naEquipe(m, iso) diz se vale nesse dia. */
if (window.GMI) GMI.naEquipe = (m, iso) => !!m && !(m.desde && iso < m.desde) && !(m.ate && iso > m.ate);

/* Identidade visual (30/12/2026): o mesmo cabeçalho institucional na entrada de todas as páginas e nos documentos impressos/PDF.
   GMI.timbre(sub) = cabeçalho do documento (sub já escapado); GMI.rodapeDoc(por) = rodapé com data de geração. */
(function () {
  const G = window.GMI; if (!G) return;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  G.INST = { nome: "Guarda Municipal de Itajaí", pref: "Prefeitura de Itajaí", sec: "Secretaria Municipal de Segurança Pública",
    contato: "Dúvidas ou problemas para entrar: fale com a Supervisão do seu turno." };
  G.brasaoUrl = () => { try { return new URL("img/brasao_gm.png", location.href).href; } catch (_) { return "img/brasao_gm.png"; } };
  G.timbre = sub => `<div style="display:flex;align-items:center;gap:12px;border-bottom:2px solid #0b2a5b;padding-bottom:8px;margin:0 0 14px;font-family:Arial,Helvetica,sans-serif;color:#000;text-align:left">`
    + `<img src="${G.brasaoUrl()}" alt="" style="width:58px;height:58px;object-fit:contain;flex:none"><div style="line-height:1.3">`
    + `<div style="font-size:8.5pt;letter-spacing:.05em;color:#333">PREFEITURA DE ITAJAÍ · SECRETARIA MUNICIPAL DE SEGURANÇA PÚBLICA</div>`
    + `<div style="font-size:13.5pt;font-weight:bold;color:#0b2a5b">GUARDA MUNICIPAL DE ITAJAÍ</div>${sub ? `<div style="font-size:10pt;color:#222">${sub}</div>` : ""}</div></div>`;
  G.rodapeDoc = por => `<div style="margin-top:16px;border-top:1px solid #999;padding-top:4px;font:8pt Arial,Helvetica,sans-serif;color:#555;text-align:left">Documento gerado pelo sistema da Guarda Municipal de Itajaí em ${new Date().toLocaleString("pt-BR")}${por ? " por " + esc(por) : ""}.</div>`;
  const vv = G.vigiarVersao; if (typeof vv === "function") G.vigiarVersao = function (v, ...r) { G._versao = v; const s = document.querySelector("#gmiRodape .gv"); if (s) s.textContent = "Versão " + v + " · "; return vv.call(this, v, ...r); };
  function versao() { try { if (typeof VERSAO_APP !== "undefined") return VERSAO_APP; } catch (_) { } try { if (typeof VERSAO_PAG !== "undefined") return VERSAO_PAG; } catch (_) { } return G._versao || ""; }
  G.entrada = function () {
    const e = document.getElementById("lEmail"); if (!e || document.getElementById("gmiSelo")) return;
    const box = e.closest(".box,.card,form,section") || e.parentElement; if (!box) return;
    if (!document.getElementById("gmiSeloCss")) { const s = document.createElement("style"); s.id = "gmiSeloCss";
      s.textContent = "#gmiSelo{display:flex;align-items:center;gap:12px;margin:0 0 14px;padding-bottom:12px;border-bottom:1px solid rgba(128,128,128,.28);text-align:left}"
        + "#gmiSelo img{width:54px;height:54px;object-fit:contain;flex:none}#gmiSelo b{display:block;font-size:1.06rem;line-height:1.2}"
        + "#gmiSelo small{display:block;opacity:.72;font-size:.76rem;line-height:1.3;margin-top:2px}"
        + "#gmiRodape{margin-top:16px;padding-top:10px;border-top:1px solid rgba(128,128,128,.28);font-size:.72rem;opacity:.72;text-align:center;line-height:1.55}#gmiRodape a{color:inherit}";
      document.head.appendChild(s); }
    const t = document.createElement("div"); t.id = "gmiSelo";
    t.innerHTML = `<img src="img/brasao_gm.png" alt="Brasão da Guarda Municipal de Itajaí"><div><b>${G.INST.nome}</b><small>${G.INST.pref} · ${G.INST.sec}</small></div>`;
    box.insertBefore(t, box.firstChild);
    const v = versao(), r = document.createElement("div"); r.id = "gmiRodape";
    r.innerHTML = `<span class="gv">${v ? "Versão " + esc(v) + " · " : ""}</span><a href="privacidade.html" target="_blank" rel="noopener">Política de privacidade</a>${G.INST.contato ? "<br>" + esc(G.INST.contato) : ""}`;
    box.appendChild(r);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => G.entrada()); else setTimeout(() => G.entrada(), 0);
})();
