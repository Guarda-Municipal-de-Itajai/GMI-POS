"""Teste de fumaça das telas (roda no GitHub a cada push).
Só dados FICTÍCIOS: nenhum nome, matrícula ou dado real entra aqui (o repositório é público).
Abre cada página com um Firebase simulado (fbmock.js), entra com usuários de teste e falha se
aparecer erro de programa ou se as telas principais não abrirem."""
import asyncio, json, sys, os, threading, http.server, functools
from playwright.async_api import async_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AQUI = os.path.dirname(os.path.abspath(__file__))
PORTA = 8799
U = [("uADM","adm@t.com","Teste Adm","9001","comando"),("uSUP","sup@t.com","Teste Supervisor","9002","supervisao"),
     ("uCEN","cen@t.com","Teste Central","9003","central"),("uG1","g1@t.com","Teste Guarda Um","9004","guarnicao"),
     ("uG2","g2@t.com","Teste Guarda Dois","9005","guarnicao")]
def semente():
    S = {"docs": {}, "users": {}}
    for uid, em, nome, mat, role in U:
        S["users"][em] = {"uid": uid, "email": em, "p": "123456"}
        S["docs"]["users/"+uid] = {"nome": nome, "matricula": mat, "email": em, "role": role, "criadoEm": 1, "nomeGuerra": "GM "+nome.split()[-1]}
    S["docs"]["config/frota"] = {"lista": [{"prefixo": "0001", "placa": "TST0A01"}, {"prefixo": "0002", "placa": "TST0A02"}]}
    return S
def servidor():
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=RAIZ)
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    h = functools.partial(H, directory=RAIZ)
    s = http.server.ThreadingHTTPServer(("127.0.0.1", PORTA), h)
    threading.Thread(target=s.serve_forever, daemon=True).start()
async def rota(ctx):
    async def r(rt):
        u = rt.request.url
        if "gstatic" in u:
            await (rt.fulfill(path=AQUI+"/fbmock.js") if "app-compat" in u else rt.fulfill(body="", content_type="text/javascript"))
        elif "unpkg" in u:
            await (rt.fulfill(path=AQUI+"/leaflet-falso.js") if u.endswith(".js") else rt.fulfill(body="", content_type="text/css"))
        elif "127.0.0.1" in u: await rt.continue_()
        else: await rt.fulfill(body="", content_type="text/plain")
    await ctx.route("**/*", r)
FALHAS = []
def ok(cond, msg):
    print(("  ok   " if cond else "  FALHOU ")+msg)
    if not cond: FALHAS.append(msg)
async def pagina(ctx, url, em=None):
    p = await ctx.new_page(); erros = []
    p.on("pageerror", lambda e: erros.append(str(e)))
    p.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
    await p.goto(f"http://127.0.0.1:{PORTA}/{url}"); await p.wait_for_timeout(900)
    if em and await p.locator("#lEmail").count():
        await p.fill("#lEmail", em); await p.fill("#lSenha", "123456"); await p.click("#bLogin"); await p.wait_for_timeout(1800)
        for t in ("Agora não",):
            b = p.get_by_text(t, exact=True)
            if await b.count() and await b.first.is_visible(): await b.first.click(); await p.wait_for_timeout(400)
    return p, erros
async def main():
    servidor()
    async with async_playwright() as pw:
        nav = await pw.chromium.launch()
        ctx = await nav.new_context(viewport={"width": 1400, "height": 900}); await rota(ctx)
        p0 = await ctx.new_page(); await p0.goto(f"http://127.0.0.1:{PORTA}/versao.json")
        await p0.evaluate("s=>localStorage.__fbmock=s", json.dumps(semente()))
        v = json.loads(await p0.inner_text("body"))["web"]
        # versões iguais em todas as páginas (regra 9 do CLAUDE.md)
        import re, glob
        for f in glob.glob(RAIZ+"/*.html"):
            t = open(f, encoding="utf-8").read()
            m = re.search(r'VERSAO_(?:PAG|APP)\s*=\s*"([^"]+)"', t)
            if m: ok(m.group(1) == v, f"versão de {os.path.basename(f)} = versao.json ({m.group(1)})")
        print("Central (Adm)")
        p, e = await pagina(ctx, "central.html?modo=comando", "adm@t.com")
        ok(await p.locator("#t-agora").is_visible(), "Agora abre"); 
        for aba in ("gf", "vtr", "st"):
            ok(await p.evaluate("a=>{const b=document.querySelector('[data-t=\"'+a+'\"]');if(!b||b.hidden)return false;b.click();return !document.getElementById('t-'+a).hidden}", aba), f"aba {aba} abre")
            await p.wait_for_timeout(500)
        ok(not e, "Central sem erro de programa " + "; ".join(e[:3])); await p.close()
        print("Central (operador)")
        p, e = await pagina(ctx, "central.html", "cen@t.com")
        ok(await p.evaluate("()=>{const b=document.querySelector('[data-t=\"gf\"]');return !b||b.hidden}"), "operador não vê Gestão funcional")
        ok(not e, "Central (operador) sem erro " + "; ".join(e[:3])); await p.close()
        print("Supervisão")
        p, e = await pagina(ctx, "central.html?modo=supervisao", "sup@t.com")
        ok(not e, "Supervisão sem erro " + "; ".join(e[:3])); await p.close()
        print("App da viatura")
        ctx2 = await nav.new_context(viewport={"width": 400, "height": 860}, geolocation={"latitude": -26.9, "longitude": -48.66}, permissions=["geolocation"]); await rota(ctx2)
        q = await ctx2.new_page(); await q.goto(f"http://127.0.0.1:{PORTA}/versao.json"); await q.evaluate("s=>localStorage.__fbmock=s", json.dumps(semente())); await q.close()
        p, e = await pagina(ctx2, "index.html", "g1@t.com")
        ok(await p.locator("#lEmail:visible").count() == 0, "guarda entra no app")
        ok(not e, "App sem erro " + "; ".join(e[:3])); await p.close()
        for pg in ("escala.html", "instrucao.html", "horasextras.html", "administrativo.html", "externo.html"):
            if os.path.exists(RAIZ+"/"+pg):
                p, e = await pagina(ctx2, pg, "adm@t.com" if pg == "administrativo.html" else "g1@t.com")
                ok(not e, f"{pg} sem erro " + "; ".join(e[:3])); await p.close()
        await nav.close()
    print(f"\n{len(FALHAS)} falha(s)")
    sys.exit(1 if FALHAS else 0)
asyncio.run(main())
