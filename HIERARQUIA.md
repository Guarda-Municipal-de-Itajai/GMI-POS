# Hierarquia de perfis

Cada usuário tem um perfil em `users/{uid}.role`. O perfil define o nível e, com ele, o que a pessoa acessa e quem ela pode gerenciar.

**Tudo fica em `comum.js`:** `NIVEL`, `ROTULO`, `PERM`, `pode()`, `podeGerir()` e `perfisAtribuiveis()`. Para mudar uma permissão, mude ali, não nas páginas.

| Nível | Perfil (`role`) | Nome no app |
|---|---|---|
| 1 | `comando` | Adm |
| 1 | `central` | Central |
| 2 | `coordenacao` | Coordenação |
| 3 | `diretoria` | Diretoria |
| 4 | `supervisao` | Supervisão |
| 4 | `nic` | NIC (Núcleo de Inteligência e Contrainteligência) |
| 5 | `guarnicao` | Guarnição |
| — | `pendente` | Pendente: cadastro aguardando aprovação |
| — | `inativo` | Inativo: sem acesso |

## O que cada nível acessa (`PERM`)

| Função | Níveis |
|---|---|
| App da viatura, Minha escala, Instruções, normas públicas | 1 a 5 |
| Central de Operações: planejamento, guarnições, POs, boletim, normas | 1 a 4 |
| Documentos "somente supervisão / central" | 1 a 4 |
| Cadastrar ordens de serviço | 1 a 4 |
| Cadastrar a composição e publicar a escala | Diretor Administrativo e o Adm (`GMI.podeCompor`, `GMI.dirAdm`) |
| "Montar pelo plantão" (guarnições do dia) | 1 a 3 e a Supervisão |
| Horas extras (vagas, confirmação e planilha) | 1 a 3 e a Supervisão (`GMI.podeHE`) |
| Configurar as Instruções | 1 a 4 e o Diretor de Ensino |
| Aba Cadastros: definir perfis (quem é guarda, supervisor, NIC…) | 1 a 3 |
| Aprovar cadastros pendentes (como Guarnição) ou recusá-los (Inativo) | 1 a 3 e a Supervisão |
| Grupos de instrução e instrutores | 1 a 3 e o Diretor de Ensino |
| Estatísticas | 1 a 4, menos a Central (Adm, Coordenação, Diretoria, Supervisão e NIC) |
| Grupo Pessoal no menu da Central (Guardas, Cadastros, Composição, Horas extras) | quem tem a função, menos a Central |
| Furtos e roubos | Adm, Coordenação e Diretoria |
| Grupo Comando na Central: Resumo semanal, Caixa de sugestões (leitura), Trocas de plantão (acompanhar), Cursos (ver), Mensagem da semana (só leitura) | Adm, Coordenação e Diretoria (`comandoArea`) |
| Aprovar trocas de plantão e cadastrar cursos obrigatórios | Diretor Administrativo (`users.funcao = "diretor_adm"`) e o Adm (`GMI.dirAdm`) |
| Função dentro do Comando (Comandante — chave `coordenador`, nome antigo —, Diretor Administrativo, Diretor Operacional; quem tem Comandante e Diretor Operacional assina os relatórios) | só o Adm define, na aba Cadastros |
| Alerta de emergência do GM (localização e áudio) | Central, Supervisão, NIC, Diretoria, Coordenação e Adm (níveis 1 a 4) |
| ROMU › Abordados e Ocorrências | Adm, Coordenação, Diretoria, Supervisão, NIC e os GMs marcados como ROMU (não a Central) |
| ROMU › Reconhecimento facial | Adm que é Diretor Operacional e quem ele autorizar entre os que têm os Abordados (não precisa ser da ROMU) (só ele autoriza e vê o registro das buscas) |
| Diretor de Ensino (`users.ensino = true`, `GMI.ensino`) | só o Adm marca, na aba Cadastros, em qualquer perfil de 1 a 5. Administra as Instruções (configuração, calendário, grupos, instrutores e avaliações) sem ganhar acesso à Central |
| Termos da OS 139 (mandado em regime aberto) | preencher: qualquer GM no app; ver e baixar: Supervisão, Coordenação, Diretoria e Adm (`GMI.pode(u,"termos139")`); nem a Central nem o NIC |
| Auditoria do almoxarifado (`almoxLog`) | igual à da reserva: ver Supervisão, Coordenação, Diretoria e Adm; ninguém altera nem apaga; toda gravação em `almoxItens`, `almoxMov` e `almoxCautelas` exige registro novo no mesmo lote ou transação; cancelar pede motivo |
| Auditoria da reserva de armamento (`armLog`) | ver: Supervisão, Coordenação, Diretoria e Adm; **ninguém altera nem apaga** (nem o Adm). Toda gravação na reserva exige um registro novo de auditoria no mesmo lote, e nada da reserva é apagado (cancelar cautela muda o status para "cancelada") |
| Erros do sistema (`erros`) | registrar: qualquer pessoa logada (só os do próprio aparelho); ver e marcar resolvido: só o Adm (`GMI.pode(u,"erros")`); nada é apagado |
| LGPD – registro de acessos aos termos da OS 139 (`termos139Acessos`) | registra: quem vê a lista, baixa o PDF ou o mandado, ou preenche; ver: Adm, Coordenação e Diretoria; ninguém altera nem apaga. Prazo de guarda (`config/lgpd`): só o Adm define |
| Mensagem da semana (escrever) | só a Psicologia, em `psicologia.html` |
| Perfil Psicologia | não entra no app nem na Central; configura o envio e escreve a mensagem da semana em `psicologia.html`. Os pedidos de apoio vão do celular do GM direto para o e-mail dela e não ficam no Firestore |
| Boletins (semanal e extraordinário): criar, publicar e ver a ciência | Adm, Coordenação, Diretoria, Supervisão e NIC (a Central não) |
| Aba Guardas: nome, matrícula, telefone funcional e tipo sanguíneo | 1 a 4 |
| Ficha dos guardas (categoria da CNH, ETSP e conta ligada) | 1 a 3, e o próprio guarda |
| Importar a lista de guardas | Diretor Administrativo e o Adm |
| Definir o cargo de cada GM | Diretor Administrativo e o Adm |
| Registrar férias, licenças e exoneração | Diretor Administrativo e o Adm |
| Ver a composição da escala (aba Composição) | 1 a 4 |
| Montar a composição (duplas e trios, equipe e regime de cada guarda), publicar em Minha escala e "Montar pelo plantão" | 1 a 3 e a Supervisão (o NIC só vê) |
| Definir a especializada da GU-3 de cada equipe e marcar guarnições inseparáveis | 1 a 3 |

## Quem gerencia quem (aba Cadastros)

- **Regra geral:** cada um só altera o perfil de quem está **abaixo** dele e só dá perfis abaixo do seu.
  - **Quem gerencia os níveis são a Diretoria e a Coordenação** (decisão do comando, 13/12/2026), além do Adm/Central: definem quem é guarda, quem é supervisor ou NIC, e o cargo/especializada de cada GM.
  - Uma Diretoria pode aprovar guardas e tornar alguém Supervisão ou NIC, mas não Diretoria nem Coordenação.
  - A Supervisão **aprova cadastros pendentes** como Guarnição (ou recusa, marcando Inativo), mas não muda o perfil de quem já tem um. O NIC não aprova nem muda perfis.
- **Nível 1 (Adm e Central):** altera qualquer perfil e dá qualquer perfil, menos um ponto: **só um Adm torna alguém Adm ou altera um Adm**.
- **Pendentes e inativos:** qualquer pessoa com acesso a Cadastros pode aprovar um pendente ou reativar um inativo, mas só para um perfil abaixo do seu.
- **O próprio perfil:** ninguém altera o seu.
- **Ordens de serviço:** uma OS só pode ser editada ou suspensa por alguém do mesmo nível de quem a criou, ou acima. O nível de quem criou fica gravado no campo `criadoNivel`. As OS antigas, sem esse campo, continuam editáveis por qualquer gestor.

## Regras do Firestore (obrigatório antes de usar os perfis novos)

As páginas escondem o que cada nível não pode fazer, mas **quem protege os dados são as regras do Firestore**. Se as regras atuais citam os perfis um por um (`'supervisao','central','comando'`), os perfis novos `coordenacao`, `diretoria` e `nic` ficam bloqueados até as regras serem atualizadas.

O modelo abaixo vai junto às regras atuais. **Troque as listas de perfis pelas funções `aprovado()` e `gestor()`, sem apagar o resto.**

```
function nivelDe(r) {
  return {'comando': 1, 'central': 1, 'coordenacao': 2, 'diretoria': 3,
          'supervisao': 4, 'nic': 4, 'guarnicao': 5}.get(r, 99);
}
function perfil() { return get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role; }
function meuNivel() { return request.auth != null ? nivelDe(perfil()) : 99; }
function aprovado() { return meuNivel() <= 5; }   // qualquer perfil ativo
function gestor() { return meuNivel() <= 4; }     // entra na Central
function direcao() { return meuNivel() <= 3; }    // perfis, cargos, Estatísticas, instrutores

// eu posso mudar o perfil de quem hoje é "antes" para "novo"?
function podeMudarPerfil(antes, novo) {
  return (perfil() == 'supervisao' && antes == 'pendente' && novo in ['guarnicao', 'inativo'])
    || (direcao()
      && (antes == 'comando' ? perfil() == 'comando'
          : (antes in ['pendente', 'inativo'] || meuNivel() == 1 || nivelDe(antes) > meuNivel()))
      && (novo == 'inativo'
          || (novo == 'comando' ? perfil() == 'comando'
              : (meuNivel() == 1 || nivelDe(novo) > meuNivel()))));
}

match /users/{uid} {
  allow read: if aprovado() || request.auth.uid == uid;
  allow create: if request.auth.uid == uid && request.resource.data.role == 'pendente';
  // o próprio usuário: muda os próprios dados, nunca o perfil nem a matrícula (que liga a conta à ficha, ver GUARDAS.md)
  allow update: if request.auth.uid == uid
    && !request.resource.data.diff(resource.data).affectedKeys().hasAny(['role', 'instrutor', 'grupo', 'matricula']);
  // gestores: perfil de quem está abaixo
  allow update: if request.auth.uid != uid
    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['role', 'alteradoPor', 'alteradoEm'])
    && podeMudarPerfil(resource.data.role, request.resource.data.role);
  // direção: grupo de instrução e instrutor
  allow update: if direcao()
    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['grupo', 'instrutor', 'alteradoPor', 'alteradoEm']);
}
```

As outras coleções (`missoes`, `guarnicoes`, `boletins`, `documentos`, `ordens`, `config`…) continuam com as regras atuais. Basta trocar as listas de perfis por `aprovado()` (leitura) e `gestor()` (gravação), como já descrito em `ESCALA.md` e `ORDENS.md`.

## Como dar um perfil novo

1. A pessoa cria o cadastro no app e fica como Pendente.
2. A Diretoria, a Coordenação ou o Adm/Central abre Central → Cadastros e escolhe o perfil. A lista só mostra os perfis que esse usuário pode dar.
3. **O primeiro Coordenador, Diretor ou NIC** precisa ser definido por um Adm ou Central.
