# MITRE Fight Fraud Framework™ (F3) — Explorador Interativo de Matriz de Fraudes (Sicredi)

Este repositório estende a base oficial do **MITRE Fight Fraud Framework™ (F3 v1.1)** com uma aplicação customizada — o **Explorador Interativo de Matriz de Fraudes** — desenvolvida para apoiar o time de **Prevenção a Fraudes do Sicredi** no mapeamento de aderência, governança de times responsáveis, registro de observações e visualização bilíngue (**ENG / PT-BR**) das Táticas, Técnicas e Procedimentos (TTPs) de fraude financeira.

> O **MITRE Fight Fraud Framework™ (F3)** é uma base de conhecimento aberta e curada de táticas, técnicas e procedimentos usados por fraudadores financeiros, derivada de incidentes reais de fraude cibernética e integrada, quando aplicável, às técnicas do [MITRE ATT&CK®](https://attack.mitre.org/).

---

## Sumário

- [Visão Geral da Matriz (F3 v1.1)](#visão-geral-da-matriz-f3-v11)
- [Funcionalidades do Explorador Customizado](#funcionalidades-do-explorador-customizado)
- [Arquitetura e Estrutura do Repositório](#arquitetura-e-estrutura-do-repositório)
- [Banco de Dados e API REST](#banco-de-dados-e-api-rest)
- [Como Executar Localmente](#como-executar-localmente)
- [Scripts Utilitários de Dados e Tradução](#scripts-utilitários-de-dados-e-tradução)
- [Aplicação Oficial Upstream (MITRE F3)](#aplicação-oficial-upstream-mitre-f3)
- [Recursos Oficiais, Contribuição e Contato](#recursos-oficiais-contribuição-e-contato)
- [Licença e Aviso Legal (Notice)](#licença-e-aviso-legal-notice)

---

## Visão Geral da Matriz (F3 v1.1)

A base utilizada pelo explorador (extraída do bundle STIX 2.1 oficial `public/f3-stix-v1.1.json`) contém:

- **8 Táticas** (exibidas na ordem oficial do framework):
  1. `TA0043` — **Reconnaissance** (*Reconhecimento*)
  2. `TA0042` — **Resource Development** (*Desenvolvimento de Recursos*)
  3. `TA0001` — **Initial Access** (*Acesso Inicial*)
  4. `TA0005` — **Stealth** (*Ocultação*)
  5. `TA0112` — **Defense Impairment** (*Degradação de Defesas*)
  6. `FA0001` — **Positioning** (*Posicionamento*)
  7. `TA0002` — **Execution** (*Execução*)
  8. `FA0002` — **Monetization** (*Monetização*)
- **123 itens únicos**: **74 técnicas pai** e **49 subtécnicas**.
- **169 pares `(tactic_id, technique_id)`** distribuídos entre as colunas da matriz (uma mesma técnica pode pertencer a múltiplas táticas).

---

## Funcionalidades do Explorador Customizado

- **Filtros combinados em tempo real**:
  - **Status de Aderência**: `Aderente` (`aderente`), `Parcialmente aderente` (`parcial`), `Não aderente` (`nao_aderente`), `Em implantação` (`implantacao`), `Não aplicável` (`nao_aplicavel`) e `Não Avaliado` (`nao_avaliado`).
  - **Time Responsável**: `Cartões`, `Canais`, `Uso Ilícito`, `Onboarding`, `Compliance` e `Conta Corrente`.
  - Na visão **Mostrar Todos**, os cards exibem a cor do **status consolidado**; ao filtrar por um **time específico**, o filtro e a cor de cada card passam a refletir o **status individual daquele time**.
  - Colunas e grupos de técnicas sem correspondência são ocultados dinamicamente.
- **Aderência Individual por Time e Consolidação Automática (Cobertura Agregada)**:
  - Cada time vinculado a um par `(tactic_id, technique_id)` possui seu próprio **status de aderência** e sua própria **observação** (até 255 caracteres).
  - O **status consolidado** do card é calculado automaticamente a partir dos times vinculados: ignora times marcados como `nao_aplicavel` (a menos que todos sejam `nao_aplicavel`); se todos os times aplicáveis tiverem o mesmo status avaliado, mantém esse status; qualquer mistura de status avaliados (ou `aderente` combinado com `nao_avaliado`) resulta em **Parcialmente aderente** (`parcial`).
  - Quando uma técnica possui **mais de um time vinculado**, o rodapé do card exibe **mini-indicadores coloridos por time** para visualização rápida de divergências.
- **Árvore de Subtécnicas Expansível/Recolhível**:
  - Subtécnicas agrupadas visualmente abaixo da técnica pai com botão individual (`+` / `−` e contador de subtécnicas visíveis).
  - Controles globais na barra superior (`Mostrar Todas` / `Recolher Todas`).
- **Alternância Dinâmica de Idioma (`ENG` / `PT-BR`)**:
  - Traduz em tempo real os nomes das 8 táticas, os 123 títulos de técnicas/subtécnicas e as descrições exibidas no painel lateral.
- **Rastreamento Composto por `(tactic_id, technique_id)`**:
  - Técnicas compartilhadas entre múltiplas táticas mantêm aderência por time, status consolidado e observações independentes em cada tática.
- **Controle de Acesso (RBAC: `ADM` vs `User_Comum`) e Painel `/admin`**:
  - A visualização da matriz é aberta para visitantes; a edição de aderências, times e observações (`POST /api/adherence`) é liberada para qualquer usuário autenticado (**`ADM`** ou **`User_Comum`**), enquanto a atualização de versões STIX, edição de traduções, histórico de descontinuadas e gestão de usuários (`/admin` e `/api/admin/*`) são restritas ao perfil **`ADM`**.
  - O painel administrativo (`/admin`) permite:
    - **Atualizar versões do MITRE F3 via STIX 2.1** (por **URL** ou **upload de arquivo `.json` local**, ideal para ambientes atrás de proxy corporativo), com simulação prévia (**Dry-Run**), **backup automático** do SQLite em `backend/backups/`, preservação integral de `adherence_v2` / `adherence_team` e tradução automática das novidades para PT-BR (com opção desmarcada por padrão para re-traduzir descrições alteradas, preservando sempre nomes PT-BR já existentes).
    - **Destacar novidades na matriz**: selo **`NOVO vX.Y`** nos cards/táticas recém-adicionados e filtro rápido **✨ Apenas Novidades** na barra superior.
    - **Histórico de Técnicas Descontinuadas**: técnicas removidas em novas versões ficam ocultas na matriz principal e acessíveis na aba *Histórico de Descontinuadas* do `/admin` com todos os status consolidados, aderência por time e observações preservadas.
    - **Gestão de Usuários e Política de Senha Forte**: cadastro e gerenciamento de usuários (`Nome`, `E-mail`, `Senha` e privilégio `ADM` ou `User_Comum`). Todo usuário recém-criado (ou com senha redefinida por um ADM) recebe `must_change_password = 1` e é obrigado, no primeiro acesso, a definir uma **senha forte** (mínimo de 8 caracteres, com letras minúsculas, maiúsculas, números e caracteres especiais) antes de operar o sistema.
    - **Revisão de Traduções PT-BR**: edição direta de `name_pt` e `description_pt` pelo navegador.
- **Painel Lateral de Detalhes e Edição**:
  - Exibe ID, tática, selo `NOVO` (quando aplicável), status consolidado (ou seletor manual quando não há times vinculados), bloco **Aderência por Time** com status e observação individual por time (máx. 255 caracteres), descrição (ENG/PT-BR), campo **Observação Geral** (máx. 255 caracteres, salvamento automático via debounce de 600 ms / blur / fechamento para usuários `ADM`), técnica pai, plataformas, links de referência e metadados dinâmicos da versão vigente.

---

## Arquitetura e Estrutura do Repositório

O repositório reúne a aplicação customizada (**Sicredi Custom Explorer**) e o código original da **MITRE F3**:

```text
F3/
├── frontend/                     # SPA customizada + Painel /admin (HTML, CSS Vanilla e JavaScript)
│   ├── index.html                # Matriz principal, filtros, barra de autenticação e painel lateral
│   ├── app.js                    # Consome /api/matrix, /api/adherence, /api/translations e /api/auth/me
│   ├── styles.css                # Identidade visual Sicredi, cores por status, selos NOVO e modal de login
│   ├── admin.html                # Interface /admin (Login, Atualização STIX, Usuários, Traduções e Descontinuadas)
│   ├── admin.js                  # Lógica do painel administrativo e fluxo Dry-Run -> Aplicar
│   ├── admin.css                 # Estilização do painel /admin
│   ├── f3_matrix_export.csv      # Espelho CSV atualizado automaticamente após sincronizações
│   └── logo_Sicredi.png          # Logotipo Sicredi exibido no cabeçalho e no /admin
├── backend/                      # API REST (Node.js + Express 5 + SQLite3)
│   ├── server.js                 # Servidor HTTP (porta 3001), rotas REST, RBAC e static hosting
│   ├── auth.js                   # Hash de senhas (scrypt), sessões HttpOnly e middlewares requireAuth/requireAdmin
│   ├── f3_sync.js                # Parser STIX 2.1, engine de Diff, backup automático, merge e tradução PT-BR
│   ├── database.sqlite           # Banco embarcado SQLite (catálogo versionado, aderência, traduções e usuários)
│   ├── backups/                  # Backups automáticos gerados antes de cada atualização de versão
│   ├── import_csv.js             # Importação em lote de status e times a partir de temp/exemplo.csv
│   ├── init_db.js                # Script legado de criação da antiga tabela adherence
│   └── package.json              # Dependências do backend (express, sqlite3, cors, papaparse)
├── export_f3_to_csv.py           # Utilitário Python: converte public/f3-stix-v1.1.json em f3_matrix_export.csv
├── translate_desc.py             # Utilitário Python: traduz descrições pendentes para PT-BR no SQLite
├── populate_technique_names.py   # Utilitário Python: popula/atualiza os 123 nomes em PT-BR na tabela translations
├── f3_matrix_export.csv          # Exportação CSV na raiz
├── temp/                         # Arquivos auxiliares de importação (exemplo.csv, techniques_list.json)
├── src/                          # Aplicação web oficial upstream (Vue 3 + TypeScript + Vite)
├── public/                       # Artefatos oficiais MITRE F3 (STIX baseline v1.1, JSON, Excel, Navigator, PDF)
├── scripts/                      # Pipeline upstream (Excel -> JSON -> STIX -> Navigator)
└── package.json                  # Scripts e dependências da aplicação oficial upstream
```

### Fluxo de Dados do Explorador Customizado

1. O navegador acessa o servidor Express (`backend/server.js`), que entrega a matriz (`frontend/index.html`) e o painel administrativo (`/admin` → `frontend/admin.html`).
2. `frontend/app.js` carrega em paralelo `GET /api/matrix` (catálogo ativo versionado no SQLite), `GET /api/adherence`, `GET /api/translations` e `GET /api/auth/me`.
3. Usuários `ADM` autenticados podem editar status/times/observações via `POST /api/adherence` e atualizar o framework para novas versões STIX (ex.: `v1.3`) pelo `/admin` sem perder nenhum dado do banco.

---

## Banco de Dados e API REST

O servidor Express inicializa automaticamente a conexão com `backend/database.sqlite` e garante a existência das tabelas necessárias.

### Esquema SQLite (`backend/database.sqlite`)

| Tabela | Chave Primária | Colunas Principais | Finalidade |
| :--- | :--- | :--- | :--- |
| `adherence_team` | `(tactic_id, technique_id, team)` | `status`, `observation`, `updated_at` | Armazena o status de aderência e a observação individual (máx. 255 caracteres) de cada time vinculado a um par Tática–Técnica. |
| `adherence_v2` | `(tactic_id, technique_id)` | `status`, `teams`, `observation`, `updated_at` | Armazena o status consolidado (ou manual quando sem time), resumo de times e a **Observação Geral** (notas macro, máx. 255 caracteres). |
| `translations` | `technique_id` | `name_pt`, `description_pt`, `updated_at` | Armazena nomes e descrições traduzidos em PT-BR. |
| `framework_versions` | `id` | `version`, `source`, `applied_at`, `applied_by`, `backup_file`, `summary_json`, `is_current` | Registra o histórico de versões STIX aplicadas e os backups gerados. |
| `catalog_tactics` | `tactic_id` | `name`, `name_pt`, `shortname`, `sort_order`, `introduced_in_version`, `is_new`, `is_deprecated` | Catálogo dinâmico de táticas na ordem oficial STIX. |
| `catalog_techniques` | `technique_id` | `name`, `parent_technique_id`, `description`, `platforms`, `sources`, `introduced_in_version`, `updated_in_version`, `is_new`, `is_deprecated`, `deprecated_in_version` | Catálogo dinâmico de técnicas/subtécnicas com controle de novidades e descontinuação sem apagar aderências. |
| `catalog_tactic_techniques` | `(tactic_id, technique_id)` | `introduced_in_version`, `is_new`, `is_deprecated`, `deprecated_in_version` | Vínculos ativos e históricos entre táticas e técnicas. |
| `users` / `sessions` | `id` / `token` | `name`, `email`, `password_hash`, `role` (`ADM` / `User_Comum`), `active`, `must_change_password`, `expires_at` | Autenticação com senha `scrypt`, troca obrigatória de senha forte no primeiro acesso e sessões via cookie `HttpOnly` (`f3_session`). |

> **Nota:** O banco ainda contém a tabela legada `adherence` (criada por `backend/init_db.js`), substituída por `adherence_v2` e `adherence_team`.

### Endpoints da API

| Método | Rota | Acesso | Descrição |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/matrix` | Público | Retorna a versão vigente e o catálogo ativo (ocultando itens `is_deprecated`) com flags `is_new`. |
| `GET` | `/api/adherence` | Público | Retorna dicionário `<tactic_id>_<technique_id>` com `{ status, teams, observation, team_adherence }`. |
| `POST` | `/api/adherence` | **ADM / User_Comum** | Atualiza atomicamente `adherence_v2` e `adherence_team` com recálculo automático do status consolidado. |
| `GET` | `/api/translations` | Público | Retorna traduções PT-BR indexadas por `technique_id`. |
| `GET` / `POST` | `/api/auth/me`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/change-password` | Público / Autenticado | Consulta sessão atual, realiza login, encerra sessão e executa troca de senha (exigindo senha forte: ≥ 8 caracteres, minúsculas, maiúsculas, números e caracteres especiais). |
| `GET` | `/api/admin/overview` | **ADM** | Estatísticas do catálogo vigente, histórico de versões e lista de backups. |
| `POST` | `/api/admin/sync/preview` | **ADM** | Simula (Dry-Run) a atualização a partir de URL ou arquivo `.json` local, retornando o diff completo. |
| `POST` | `/api/admin/sync/apply` | **ADM** | Cria backup automático do SQLite, aplica o merge transacional e traduz novidades para PT-BR. |
| `POST` | `/api/admin/clear-new-flags` | **ADM** | Limpa os selos `NOVO` após a revisão da equipe. |
| `GET` | `/api/admin/deprecated` | **ADM** | Lista técnicas descontinuadas com todos os status, times e observações preservados. |
| `GET` / `PUT` | `/api/admin/translations`, `/api/admin/translations/:techniqueId` | **ADM** | Lista e edita manualmente `name_pt` e `description_pt`. |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/admin/users`, `/api/admin/users/:id` | **ADM** | CRUD completo de usuários (`ADM` / `User_Comum`). |

**Exemplo de payload (`POST /api/adherence`):**

```json
{
  "tactic_id": "TA0005",
  "technique_id": "F1032",
  "observation": "Nota macro sobre controles institucionais.",
  "team_adherence": {
    "Cartões": {
      "status": "aderente",
      "observation": "Regras antifraude e 3DS ativos em produção."
    },
    "Canais": {
      "status": "nao_aderente",
      "observation": "Controles em avaliação no backlog."
    }
  }
}
```

---

## Como Executar Localmente

### Pré-requisitos

- **Node.js** (v18+ recomendado) e **npm**
- **Python 3** (opcional, apenas para rodar os scripts de exportação/tradução ou pipeline STIX)

### Iniciar o Explorador Customizado (Backend + Frontend integrados)

O `backend/server.js` serve tanto a API REST quanto os arquivos estáticos de `frontend/` na mesma origem:

```bash
cd backend
npm install
node server.js
```

Acesse no navegador:

- **Matriz F3:** `http://localhost:3001/index.html` (ou `http://localhost:3001`)
- **Painel Administrativo:** `http://localhost:3001/admin`

> **Usuário ADM inicial:** na primeira inicialização com a tabela `users` vazia, o servidor cria automaticamente o administrador padrão `admin@sicredi.com.br` / `Admin@123` (personalizável via variáveis de ambiente `ADMIN_NAME`, `ADMIN_EMAIL` e `ADMIN_PASSWORD`). Recomenda-se alterar a senha logo após o primeiro acesso na aba **Usuários** do `/admin`.
>
> **Porta:** para alterar a porta padrão (`3001`), defina a variável de ambiente `PORT` antes de iniciar o servidor (ex.: `PORT=8080 node server.js`).

---

## Scripts Utilitários de Dados e Tradução

Execute os comandos abaixo a partir da **raiz do repositório** quando precisar atualizar a base da matriz, gerar traduções ou importar avaliações em lote:

```bash
# 1. Reexportar a matriz a partir do STIX v1.1 oficial para f3_matrix_export.csv
#    Importante: após atualizar, copie o arquivo também para frontend/f3_matrix_export.csv
python export_f3_to_csv.py

# 2. Traduzir descrições faltantes para PT-BR no SQLite
#    (usa Google Translate e normaliza termos como "atores de fraude" -> "fraudadores")
python translate_desc.py

# 3. Popular/atualizar os 123 nomes traduzidos (name_pt) no SQLite
python populate_technique_names.py

# 4. Importar em lote status de aderência (Cobertura) e times (Time) a partir de temp/exemplo.csv (delimitador ';')
node backend/import_csv.js
```

---

## Aplicação Oficial Upstream (MITRE F3)

A aplicação web original da MITRE F3 — construída com **Vue 3, TypeScript, Vite, Tailwind CSS, PrimeVue e Bootstrap** — permanece preservada em `src/`, `public/` e `scripts/`.

```bash
# Na raiz do repositório
npm install
npm run dev
```

Outros scripts disponíveis no `package.json` da raiz:

- `npm run build` — executa checagem de tipos (`vue-tsc`) e build de produção (`dist/`).
- `npm run preview` — pré-visualiza o build gerado.
- `npm run type-check` — valida tipagem TypeScript.
- `npm run lint` — executa ESLint com correção automática.
- `npm run update` — converte `src/data/FFF Complete.xlsx` em `src/data/matrix-data.json` e `public/f3-v1.json`.
- `npm run generate:stix` — gera o bundle STIX 2.1 (`scripts/generate_stix.py`).
- `npm run generate:navigator` — gera a camada para o ATT&CK Navigator (`scripts/generate_navigator_layer.py`).
- `npm run update-everything` — executa em sequência `update`, `generate:stix` e `generate:navigator`.

---

## Recursos Oficiais, Contribuição e Contato

### Recursos do Projeto MITRE F3

| Recurso | Descrição |
| :--- | :--- |
| [Web Site](https://ctid.mitre.org/fraud) | Portal oficial com a matriz F3, princípios de design, metodologia e informações do projeto. |
| [Matrix](https://ctid.mitre.org/fraud/#/matrix) | Representação visual oficial das táticas e técnicas de fraude financeira do MITRE F3. |
| [About](https://ctid.mitre.org/fraud/#/about) | Informações sobre a iniciativa e motivação do projeto F3. |
| [Design Principles & Methodology](https://top-attack-techniques.mitre-engenuity.org/#methodology) | Documentação metodológica e filosofia de design da base de conhecimento. |

### Como Contribuir com o Projeto Upstream

- **Revisar a Matriz Financeira F3**: envie feedback sobre técnicas existentes ou novas técnicas observadas em incidentes reais de fraude cibernética.
- **Consulte o guia de contribuição**: [CONTRIBUTING.md](CONTRIBUTING.md).
- **Dúvidas e Issues**: abra uma issue em [fight-fraud-framework/issues](https://github.com/center-for-threat-informed-defense/fight-fraud-framework/issues) ou envie um e-mail para [ctid@mitre.org](mailto:ctid@mitre.org?subject=Question%20about%20Fight%20Fraud%20Framework).

---

## Licença e Aviso Legal (Notice)

© 2026 MITRE. Approved for public release. Document number(s) PR_25-02691-6.

Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except in compliance with the License. You may obtain a copy of the License at:

http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software distributed under the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the License for the specific language governing permissions and limitations under the License.
