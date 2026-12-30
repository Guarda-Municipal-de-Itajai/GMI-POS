# Atualização semanal (Actions › "Atualizar legislação", toda segunda de madrugada): se algum texto mudou, vai para a branch teste.
# Baixa o texto compilado das leis no Planalto e gera um JSON por lei para a consulta offline do app (Legislação).
# Texto de lei é público (Lei 9.610/98, art. 8º, IV). Trechos revogados (riscados no Planalto) ficam de fora.
import json, re, sys, html, urllib.request, os
LEIS = [
 ("cp", "Código Penal", "Decreto-Lei nº 2.848/1940", "https://www.planalto.gov.br/ccivil_03/decreto-lei/del2848compilado.htm"),
 ("ctb", "Código de Trânsito Brasileiro", "Lei nº 9.503/1997", "https://www.planalto.gov.br/ccivil_03/leis/l9503compilado.htm"),
 ("drogas", "Lei de Drogas", "Lei nº 11.343/2006", "https://www.planalto.gov.br/ccivil_03/_ato2004-2006/2006/lei/l11343.htm"),
 ("desarm", "Estatuto do Desarmamento", "Lei nº 10.826/2003", "https://www.planalto.gov.br/ccivil_03/leis/2003/l10.826.htm"),
 ("lcp", "Lei das Contravenções Penais", "Decreto-Lei nº 3.688/1941", "https://www.planalto.gov.br/ccivil_03/decreto-lei/del3688.htm"),
 ("eca", "Estatuto da Criança e do Adolescente", "Lei nº 8.069/1990", "https://www.planalto.gov.br/ccivil_03/leis/l8069.htm"),
 ("mpenha", "Lei Maria da Penha", "Lei nº 11.340/2006", "https://www.planalto.gov.br/ccivil_03/_ato2004-2006/2006/lei/l11340.htm"),
 ("abuso", "Lei de Abuso de Autoridade", "Lei nº 13.869/2019", "https://www.planalto.gov.br/ccivil_03/_ato2019-2022/2019/lei/l13869.htm"),
 ("egm", "Estatuto Geral das Guardas Municipais", "Lei nº 13.022/2014", "https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2014/lei/l13022.htm"),
]
os.makedirs("leis", exist_ok=True)
def baixa(u):
    req = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 (GMI Itajai)"})
    b = urllib.request.urlopen(req, timeout=90).read()
    if b[:2] in (b"\xff\xfe", b"\xfe\xff"): return b.decode("utf-16", "replace")
    for enc in ("utf-8", "cp1252"):
        try:
            s = b.decode(enc)
            if enc == "utf-8" and "\ufffd" in s: raise UnicodeError
            return s
        except UnicodeError: pass
    return b.decode("cp1252", "replace")
ART = re.compile(r"^Art\.\s*(\d+[\.\d]*)\s*[ºo°]?\s*(-[A-Z]{1,2})?\s*[\.\-–]?\s*(.*)$", re.S)
indice = []
for k, nome, ato, url in LEIS:
    try: s = baixa(url)
    except Exception as e: print("ERRO", k, e); sys.exit(1)
    s = re.sub(r"(?is)<(script|style|head)\b.*?</\1>", " ", s)
    s = re.sub(r"(?is)<(strike|s|del)\b.*?</\1>", " ", s)          # revogado / redação anterior
    for _ in range(3):                                              # riscado por estilo (text-decoration: line-through)
        s = re.sub(r"(?is)<(span|font|p|a|b|i)\b[^>]*line-through[^>]*>(?:(?!<\1\b).)*?</\1>", " ", s)
    s = re.sub(r"\s+", " ", s)                                  # quebras de linha do HTML não são parágrafos
    s = re.sub(r"(?is)<br\s*/?>", "\n", s)
    s = re.sub(r"(?is)</?(p|div|tr|h\d|li|table|center)\b[^>]*>", "\n", s)
    s = re.sub(r"(?is)</?(span|font|a|b|i|u|strong|em|sup|sub|small)\b[^>]*>", "", s)   # marcação dentro da palavra
    s = re.sub(r"(?s)<[^>]+>", " ", s)
    s = html.unescape(s).replace("\xa0", " ")
    linhas = [re.sub(r"[ \t]+", " ", l).strip() for l in s.split("\n")]
    linhas = [l for l in linhas if l]
    arts, cur, ult_tit, hier = [], None, "", ""
    for l in linhas:
        l2 = re.sub(r"\s*\((Reda[çc][ãa]o dada|Inclu[íi]d[oa]|Vide|Vig[êe]ncia|Revogad[oa]|Renumerad|Acrescid|Regulamento)[^)]*\)", "", l).strip()
        if not l2: continue
        m = ART.match(l2)
        if m:
            n = m.group(1).rstrip(".") + (m.group(2) or "")
            if cur: arts.append(cur)
            cur = {"n": n, "t": ult_tit, "h": hier, "x": [m.group(3).strip()] if m.group(3).strip() else []}
            ult_tit = ""; continue
        if re.match(r"^(PARTE|LIVRO|T[ÍI]TULO|CAP[ÍI]TULO|SE[ÇC][ÃA]O|SUBSE[ÇC][ÃA]O)\b", l2) or (l2.isupper() and len(l2) < 120):
            hier = l2[:80]; ult_tit = ""; continue
        # epígrafe (ex.: "Furto"): linha curta, sem ponto final, antes do artigo
        if len(l2) < 70 and not l2.endswith((".", ";", ":", ",")) and re.match(r"^[A-ZÁÉÍÓÚÂÊÔÃÕÇ]", l2) and not re.match(r"^(Pena|Penalidade|Infração|Medida|Parágrafo|[IVXLC]+\b)", l2):
            ult_tit = l2; 
            if cur and cur["x"] and len(l2) < 70: pass
            continue
        if cur: cur["x"].append(l2)
    if cur: arts.append(cur)
    if len(arts) < 10:
        i = max(0, s.find("Lei")); print("POUCOS ARTIGOS", k, len(s), repr(s[i:i+1500]))
    # some com repetidos de redação (o Planalto às vezes repete o artigo): mantém o último
    vis = {}; 
    for a in arts: vis[a["n"]] = a
    arts = [a for a in arts if vis.get(a["n"]) is a and a["x"]]
    for a in arts: a["x"] = "\n".join(a["x"])
    json.dump({"k": k, "nome": nome, "ato": ato, "url": url, "arts": arts}, open(f"leis/{k}.json", "w"), ensure_ascii=False, separators=(",", ":"))
    tam = os.path.getsize(f"leis/{k}.json")
    indice.append({"k": k, "nome": nome, "ato": ato, "url": url, "n": len(arts), "kb": round(tam / 1024)})
    print(k, len(arts), "artigos", round(tam / 1024), "KB")
import datetime
json.dump({"leis": indice, "em": datetime.datetime.utcnow().strftime("%Y-%m-%d")}, open("leis/indice.json", "w"), ensure_ascii=False, separators=(",", ":"))
