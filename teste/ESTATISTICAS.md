# Estatísticas e Resumo semanal (`estatisticas.js`, `comando.js`)

## Estatísticas (Central › Análise › Histórico e Estatísticas)

**Como funciona:** a Central carrega os dados (botão "Gerar estatísticas": turnos, eventos, missões, guarnições e trajetos) e o período anterior do mesmo tamanho, que serve para a comparação. Depois entrega tudo a `GMI_EST.carregar(dados, contexto)`. O contexto leva as funções da Central, porque o script dela roda dentro de um bloco `{ }`.

**O que aparece na tela:**
- **Cabeçalho:** brasão, período e filtros, com os botões **Tema claro/escuro**, **Excel** e **Relatório PDF**.
- **Filtros:** setor da guarnição, equipe da escala e tipo de guarnição, além do turno (dia ou noite). Mudar um filtro recalcula sem baixar os dados de novo. Clicar num setor do painel também filtra e destaca o setor no mapa.
- **Abas:**
  - **Visão geral:** quatro indicadores (km, % dos POs do roteiro visitados, % do tempo em J1 e abordagens) com ▲▼ sobre o período anterior, um resumo escrito automático, patrulha por setor × furtos do setor, onde merece atenção, evolução dia a dia e POs por horário.
  - **Patrulhamento:** mapa de calor, ruas mais patrulhadas, onde direcionar, paradas e tempo na base.
  - **POs e missões:** visitas por PO, motivos de PO não realizado, missões e outros locais escolhidos.
  - **Pausas e status:** tempo por status, status por viatura em barras, pausas acima do limite e J2 por local.
  - **Qualidade do GPS:** tempo sem GPS por viatura.
  - **Por guarnição e equipe:** comparação entre equipes (km, POs, abordagens e % em J1, sem ranking de guarda) e a tabela por guarnição.
- **Patrulha por setor:** tempo da trilha em cada setor (`setores.js`), sem os arredores da base e sem as pausas, comparado com a participação do setor nos furtos e roubos da cidade (documento da SMSP, `GMI_SETORES.REF`).
- **Equipe de cada turno:** vem do campo `equipe` da guarnição criada pela escala ou, se não houver, dos nomes da guarnição comparados com a escala publicada (`config/escalaDez`).

**Relatório PDF:** tem capa com o brasão, as seis seções, o mapa de calor e espaço para assinatura do Diretor Operacional e do Comandante, sempre em tema claro.

**Excel:** planilha XML com as abas Resumo, Por guarnição, Por setor, Por equipe, Por dia, Visitas por PO, Status por VTR e Sem GPS.

## Resumo semanal (Central › Comando)

Tem o mesmo visual das Estatísticas:
- indicadores comparados com a semana anterior (km, POs, abordagens e SOS);
- resumo escrito;
- tabela por viatura e pontos de atenção;
- furtos e roubos por setor e por bairro;
- viaturas e pessoal;
- OS 135 por noite.

O PDF tem cabeçalho com o brasão e espaço para assinaturas.
