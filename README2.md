# Explorador Interativo de Matriz de Fraudes - F3 (Sicredi)

## Visão Geral
Este projeto é um **Explorador Interativo do MITRE Fight Fraud Framework™ (F3 v1.1)**, customizado para o time de Prevenção a Fraudes do Sicredi. A ferramenta permite visualizar e interagir com as **8 Táticas** e os **123 itens** do framework da MITRE (**74 técnicas pai** e **49 subtécnicas**), mapear o **Status de Aderência** e os **Times Responsáveis** pelas defesas de fraude, recolher/expandir subtécnicas e alternar dinamicamente o idioma entre **Inglês (ENG)** e **Português (PT-BR)**.

---

## Arquitetura do Projeto
O projeto estende o repositório oficial da MITRE (`src/`, `public/`, `scripts/`) com uma aplicação customizada dividida em três camadas:

### 1. Frontend (`/frontend`)
Aplicação Single-Page (SPA) desenvolvida com **HTML, CSS (Vanilla) e JavaScript**.
* **Como funciona:** Carrega a estrutura de táticas, técnicas e subtécnicas diretamente de `frontend/f3_matrix_export.csv` utilizando a biblioteca `PapaParse`. Em seguida, consulta os endpoints `/api/adherence` e `/api/translations` do backend para preencher status de aderência, times responsáveis e traduções em PT-BR.
* **Arquivos-chave:**
  * `index.html`: Estrutura base da matriz, barra de filtros (status, time, subtécnicas e idioma) e painel lateral de detalhes (`detail-panel`).
  * `app.js`: Renderiza a matriz na ordem oficial das 8 táticas do MITRE F3, agrupa subtécnicas sob suas técnicas pai, aplica filtros combinados, controla o toggle ENG/PT-BR e persiste alterações via `POST /api/adherence`.
  * `styles.css`: Estilização com identidade visual Sicredi, cores por status de aderência, árvore visual de subtécnicas e painel lateral responsivo.
  * `f3_matrix_export.csv`: Base CSV da matriz F3 v1.1 consumida pelo navegador.

### 2. Backend (`/backend`)
API REST leve feita em **Node.js com Express 5**, utilizando **SQLite (`sqlite3`)** como banco de dados embarcado.
* **Como funciona:** O arquivo `server.js` inicializa a conexão com `backend/database.sqlite` (criando/atualizando as tabelas automaticamente), expõe a API REST na porta `3001` (`process.env.PORT || 3001`) e serve diretamente os arquivos estáticos da pasta `../frontend`.
* **Banco de Dados (SQLite - `database.sqlite`):**
  * Tabela `adherence_v2`: Chave primária composta `(tactic_id, technique_id)`, armazenando `status`, `teams` (separados por vírgula), `observation` (observação de até 255 caracteres) e `updated_at`.
  * Tabela `translations`: Chave primária `technique_id`, armazenando `name_pt`, `description_pt` e `updated_at`.
* **Endpoints:**
  * `GET /api/adherence`: Retorna um dicionário indexado por `<tactic_id>_<technique_id>` com `{ status, teams, observation }`.
  * `POST /api/adherence`: Grava ou atualiza `{ tactic_id, technique_id, status, teams, observation }` (validando o limite de 255 caracteres em `observation`) na tabela `adherence_v2`.
  * `GET /api/translations`: Retorna todas as traduções indexadas por `technique_id` com `{ name_pt, description_pt }`.
* **Scripts utilitários em `/backend`:**
  * `import_csv.js`: Importa em lote registros de aderência (`Cobertura`) e times (`Time`) a partir de `temp/exemplo.csv` (delimitador `;`) para a tabela `adherence_v2`.
  * `init_db.js`: Script legado de inicialização da antiga tabela `adherence`.

### 3. Scripts de Manipulação e Tradução de Dados (Raiz)
Scripts utilitários em **Python** localizados na raiz do projeto para gerar e traduzir os dados sem alterar os arquivos originais da MITRE.
* `export_f3_to_csv.py`: Extrai táticas, técnicas e subtécnicas do bundle oficial STIX (`public/f3-stix-v1.1.json`) e gera `f3_matrix_export.csv` na raiz (ao atualizar a base, copie também para `frontend/f3_matrix_export.csv`).
* `translate_desc.py`: Lê `f3_matrix_export.csv`, identifica técnicas sem tradução no SQLite, traduz as descrições para PT-BR (ajustando termos de contexto como *"fraud actors"* para *"fraudadores"*) e grava na tabela `translations`.
* `populate_technique_names.py`: Popula e atualiza os **123** nomes traduzidos (`name_pt`) das técnicas e subtécnicas na tabela `translations`.

---

## Funcionalidades e Fluxo de Uso
* **Filtros por Status e Time**: Filtra os cards em tempo real por **Status de Aderência** (`Aderente`, `Parcialmente aderente`, `Não aderente`, `Em implantação`, `Não aplicável`, `Não Avaliado`) e por **Time Responsável** (`Cartões`, `Canais`, `Uso Ilícito`, `Onboarding`, `Compliance`, `Conta Corrente`), ocultando colunas e grupos sem correspondência.
* **Subtécnicas Expansíveis e Recolhíveis**: Subtécnicas são agrupadas abaixo da técnica pai com botão individual de alternância (`+` / `−` e contador de subtécnicas visíveis) e controles globais na barra superior (`Mostrar Todas` / `Recolher Todas`).
* **Internacionalização Completa Dinâmica**: O toggle **🇺🇸 ENG** / **🇧🇷 PT-BR** alterna em tempo real as 8 táticas, os 123 cards (74 técnicas pai + 49 subtécnicas) e as descrições exibidas no painel lateral.
* **Segregação de Aderência, Times e Observações por Tática + Técnica**: O mapeamento usa chave composta `(tactic_id, technique_id)`. Assim, uma mesma técnica presente em duas táticas diferentes pode ter status de aderência, times responsáveis e observação independentes em cada tática.
* **Edição via Painel Lateral**: Ao clicar em qualquer card, o painel lateral exibe ID, tática, seletor de status, checkboxes de múltipla seleção para os times, descrição (ENG/PT-BR), campo **Observação** (até 255 caracteres, com salvamento automático), técnica pai (quando aplicável), plataformas e fontes/referências.

---

## Como Executar Localmente

### 1. Iniciar a Aplicação (Backend + Frontend integrados)
O `server.js` já serve os arquivos estáticos de `frontend/` na mesma origem da API:

```bash
cd backend
npm install
node server.js
```

Acesse `http://localhost:3001/index.html` (ou `http://localhost:3001`) no seu navegador.

> **Nota:** Para alterar a porta padrão (`3001`), defina a variável de ambiente `PORT` antes de iniciar o servidor.

### 2. (Opcional) Atualizar CSV, Traduções ou Importar Dados em Lote
Execute a partir da raiz do repositório:

```bash
# Reexportar CSV a partir do STIX v1.1 oficial (lembre-se de copiar para frontend/f3_matrix_export.csv se houver mudanças)
python export_f3_to_csv.py

# Traduzir descrições faltantes para PT-BR no SQLite
python translate_desc.py

# Popular/atualizar os 123 nomes de técnicas em PT-BR no SQLite
python populate_technique_names.py

# Importar em lote status de aderência e times a partir de temp/exemplo.csv
node backend/import_csv.js
```
