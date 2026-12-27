# Estabelecimentos municipais no mapa (`estabelecimentos.js`)

Escolas, CEIs, unidades de saúde, assistência social, prédios públicos e outros próprios municipais aparecem no mapa da Central e do app. No app, durante o turno, a viatura recebe um aviso ao passar a menos de **100 m** de um estabelecimento (uma vez a cada 4 h por lugar; precisão do GPS até 80 m).

## De onde vêm os dados
- **Fontes públicas**, pelo Actions do GMI-APP › "Estabelecimentos municipais – baixar de fontes públicas" (`diag/estab-baixar.mjs`; `modo` = `relatorio` ou `gravar`):
  - OpenStreetMap (Overpass): escolas, creches, saúde, assistência social, prédios públicos, esporte;
  - CNES (arquivo aberto do Ministério da Saúde): unidades de saúde de natureza jurídica municipal.
- Itens claramente municipais entram já no mapa; os duvidosos entram como **a conferir** (fora do mapa). Rodar de novo não sobrescreve o que foi conferido ou editado na Central.
- **Conecta.í (SETEC):** pedido feito por ofício. Quando a base chegar, entra na mesma coleção.

## Na Central
Mapa › botão **Estabelecimentos** (mostra/esconde) e **Gerenciar** (Supervisão para cima): filtros (a conferir, no mapa, não municipais, todos), busca, **É municipal ✓**, **Não é**, **Editar**, **Ver no mapa** e **+ Incluir no mapa** (clica no mapa onde fica). Nada é apagado.

## Firestore
`estabelecimentos/{id}`: `nome`, `tipo` (escola, cei, saude, social, predio, esporte, seguranca, outro), `lat`, `lon`, `endereco`, `bairro`, `telefone`, `horario`, `fonte`, `esfera`, `ativo`, `conferido`. Regras: leitura para ativos; criar/editar só gestor (exige nome e coordenadas); apagar não.

## Retirados em 27/12/2026

A pedido do Diretor Operacional, os 210 pontos (muitos errados) foram retirados do mapa pelo Actions do GMI-APP › "Estabelecimentos – retirar todos" e guardados em `lixeiraEstabelecimentos`. A camada e o aviso de proximidade ficam vazios até chegar a base com geolocalização da SETEC. Não rode "estab-baixar" de novo sem combinar.

Os botões "Estabelecimentos" e "Gerenciar" do mapa só aparecem quando houver estabelecimentos cadastrados (desde 27/12/2026, com a base retirada, ficam escondidos).
