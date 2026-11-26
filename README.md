# MITRE Fight Fraud Framework™

The MITRE Fight Fraud Framework™ (F3) is a curated knowledge base of tactics, techniques, and procedures (TTPs) used by financial fraud actors, derived from real-world observations of cyber fraud incidents. The framework includes behaviors that characterize known fraud TTPs and references existing [MITRE ATT&CK®](https://attack.mitre.org/) cyber techniques as applicable to financial fraud. MITRE F3™ provides a common structure and taxonomy to consistently describe and enumerate the material events of a cyber fraud incident, enabling stronger collaboration on fraud prevention, detection, and response across organizational teams. The knowledge base is globally accessible, open, and available at no charge to any person or organization.

### Table of Contents:

- [Sicredi Custom Explorer (F3 Matrix)](#sicredi-custom-explorer-f3-matrix)
- [Getting Started (Upstream MITRE F3)](#getting-started-upstream-mitre-f3)
- [Upstream Website Development](#upstream-website-development)
- [Getting Involved](#getting-involved)
- [Questions and Feedback](#questions-and-feedback)
- [Notice](#notice)

## Sicredi Custom Explorer (F3 Matrix)

This repository extends the upstream MITRE Fight Fraud Framework™ (F3 v1.1) with a custom **Interactive Fraud Matrix Explorer** designed for Fraud Prevention teams. For full documentation in Portuguese, see [README2.md](README2.md).

### Key Additions
- **Frontend (`frontend/`)**: Vanilla HTML/CSS/JS SPA (`index.html`, `app.js`, `styles.css`) that loads the F3 v1.1 matrix from `frontend/f3_matrix_export.csv` (8 tactics, 74 parent techniques, and 49 sub-techniques — 123 items total).
  - Filter by **Adherence Status** and **Responsible Team** (`Cartões`, `Canais`, `Uso Ilícito`, `Onboarding`, `Compliance`, `Conta Corrente`).
  - Expand/collapse sub-techniques individually or globally (`Mostrar Todas` / `Recolher Todas`).
  - Dynamic **ENG / PT-BR** language toggle translating tactics, technique names, and descriptions.
  - Composite `(tactic_id, technique_id)` tracking so shared techniques can hold independent statuses, teams, and observations (up to 255 characters) per tactic.
- **Backend (`backend/`)**: Express 5 + SQLite3 REST API (`server.js`) running on port `3001` (`process.env.PORT || 3001`). It serves `frontend/` static files and persists `adherence_v2` and `translations` in `backend/database.sqlite`, plus `backend/import_csv.js` for bulk CSV import from `temp/exemplo.csv`.
- **Root Python Utilities**: `export_f3_to_csv.py` (converts `public/f3-stix-v1.1.json` to CSV), `translate_desc.py` (populates PT-BR descriptions), and `populate_technique_names.py` (populates 123 PT-BR technique names).

### Running the Custom Explorer
```bash
cd backend
npm install
node server.js
```
Open `http://localhost:3001/index.html` in your browser.

## Getting Started (Upstream MITRE F3)

The website hosts all of the resources for this project. The website is linked below along with some shortcuts to important pages on the website.

| Resource                                                                                          | Description                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Web Site](https://ctid.mitre.org/fraud)                                                          | The website hosts the F3 matrix, design principles & methodology, and project information.                                                                                                                    |
| [Matrix](https://ctid.mitre.org/fraud/#/matrix)                                                   | The F3 Matrix provides a visual representation of F3 tactics (these are the fraud actor's goals) and the different techniques under each tactic, which are actions fraud actors may use to achieve that goal. |
| [About](https://ctid.mitre.org/fraud/#/about)                                                     | Learn more about the F3 project.                                                                                                                                                                              |
| [Design Principles & Methodology](https://top-attack-techniques.mitre-engenuity.org/#methodology) | An authoritative source of information about F3, describing the motivation behind the creation of F3, its design philosophy, the components contained within the knowledge base, and how it can be used.      |

## Upstream Website Development

The original MITRE F3 Vue 3 + TypeScript + Vite web application lives in `src/`, `public/`, and `scripts/`:

```bash
npm install
npm run dev
```

Additional upstream scripts in `package.json`: `npm run build`, `npm run type-check`, `npm run lint`, and `npm run update-everything`.

## Getting Involved

There are several ways that you can get involved with this project and help advance threat-informed defense:

- **Review the F3 Financial Matrix.**
  We're particularly interested in feedback on any existing techniques or techniques used by fraud actors in real-world, cyber-based incidents that are not yet represented in F3.
- **Spread the word.** If you find F3 valuable, share your experience
  with your industry peers.

## Questions and Feedback

We welcome your feedback and contributions to help advance F3.
Please see the guidance for contributors if are you interested in
[contributing or simply reporting issues.](/CONTRIBUTING.md)

Please submit [issues](https://github.com/center-for-threat-informed-defense/fight-fraud-framework/issues) for
any technical questions/concerns or contact
[ctid@mitre.org](mailto:ctid@mitre.org?subject=Question%20about%20Fight%20Fraud%20Framework)
directly for more general inquiries.

## Notice

© 2026 MITRE. Approved for public release. Document number(s) PR_25-02691-6.

Licensed under the Apache License, Version 2.0 (the "License"); you may not use this
file except in compliance with the License. You may obtain a copy of the License at

http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software distributed under
the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
KIND, either express or implied. See the License for the specific language governing
permissions and limitations under the License.
