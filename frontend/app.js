document.addEventListener('DOMContentLoaded', () => {
    // DOM Elements
    const loadingEl = document.getElementById('loading');
    const matrixWrapper = document.querySelector('.matrix-wrapper');
    const matrixContainer = document.getElementById('matrix-container');
    
    const panelOverlay = document.getElementById('panel-overlay');
    const detailPanel = document.getElementById('detail-panel');
    const closePanelBtn = document.getElementById('close-panel');
    
    // Panel Elements
    const detailTitle = document.getElementById('detail-title');
    const detailId = document.getElementById('detail-id');
    const detailTactic = document.getElementById('detail-tactic');
    const detailDescription = document.getElementById('detail-description');
    const detailParentContainer = document.getElementById('detail-parent-container');
    const detailParent = document.getElementById('detail-parent');
    const detailPlatformsContainer = document.getElementById('detail-platforms-container');
    const detailPlatforms = document.getElementById('detail-platforms');
    const detailSourcesContainer = document.getElementById('detail-sources-container');
    const detailSources = document.getElementById('detail-sources');
    const detailAdherence = document.getElementById('detail-adherence');
    const adherenceFeedback = document.getElementById('adherence-save-feedback');
    const statusFilter = document.getElementById('status-filter');
    const teamFilter = document.getElementById('team-filter');
    const filterBar = document.getElementById('filter-bar');
    
    // Translation Elements
    const langEngBtn = document.getElementById('lang-eng');
    const langPtBtn = document.getElementById('lang-pt');
    const descriptionEngContainer = document.getElementById('description-eng-container');
    const descriptionPtContainer = document.getElementById('description-pt-container');
    const descPtReadonly = document.getElementById('detail-description-pt');
    
    let currentDetailItem = null;
    let currentDetailTactic = null;
    let currentStatusFilter = 'todos';
    let currentTeamFilter = 'todos';
    let currentLanguage = 'ENG';

    // Data Storage
    let tacticsMap = new Map(); // id -> { id, name, items: [] }
    let techniquesMap = new Map(); // tech_id -> item_data
    let adherenceMap = new Map(); // tech_id -> status
    let translationsMap = new Map(); // tech_id -> description_pt

    // 1. Fetch and Parse CSV
    Papa.parse('f3_matrix_export.csv', {
        download: true,
        header: true,
        skipEmptyLines: true,
        complete: async function(results) {
            await Promise.all([fetchAdherence(), fetchTranslations()]);
            processData(results.data);
            renderMatrix();
            loadingEl.style.display = 'none';
            matrixWrapper.style.display = 'block';
            filterBar.style.display = 'flex';
        },
        error: function(error) {
            console.error("Error parsing CSV:", error);
            loadingEl.innerHTML = `<p style="color:red">Erro ao carregar dados: ${error.message}</p>`;
        }
    });

    async function fetchAdherence() {
        try {
            const response = await fetch('/api/adherence');
            const data = await response.json();
            for (const [key, value] of Object.entries(data)) {
                // Se a API antiga ainda retornar só string, a gente converte.
                if (typeof value === 'string') {
                    adherenceMap.set(key, { status: value, teams: '' });
                } else {
                    adherenceMap.set(key, value);
                }
            }
        } catch (error) {
            console.error("Error fetching adherence:", error);
        }
    }

    async function fetchTranslations() {
        try {
            const response = await fetch('/api/translations');
            const data = await response.json();
            for (const [techId, val] of Object.entries(data)) {
                if (typeof val === 'string') {
                    translationsMap.set(techId, { name_pt: '', description_pt: val });
                } else {
                    translationsMap.set(techId, {
                        name_pt: val.name_pt || '',
                        description_pt: val.description_pt || ''
                    });
                }
            }
        } catch (error) {
            console.error("Error fetching translations:", error);
        }
    }

    // Tactic and Technique Translation Helpers
    const tacticTranslations = {
        "Reconnaissance": "Reconhecimento",
        "Resource Development": "Desenvolvimento de Recursos",
        "Initial Access": "Acesso Inicial",
        "Stealth": "Ocultação",
        "Defense Impairment": "Degradação de Defesas",
        "Positioning": "Posicionamento",
        "Execution": "Execução",
        "Monetization": "Monetização"
    };

    function getTacticName(tacticName) {
        if (currentLanguage === 'PT-BR') {
            return tacticTranslations[tacticName] || tacticName;
        }
        return tacticName;
    }

    function getTechniqueName(item) {
        if (currentLanguage === 'PT-BR') {
            const tr = translationsMap.get(item.technique_id);
            if (tr && tr.name_pt) {
                return tr.name_pt;
            }
        }
        return item.technique_name;
    }

    // 2. Process Data
    function processData(data) {
        // First pass: extract all unique tactics
        data.forEach(row => {
            if (!row.tactic_id) return;
            
            const t_ids = row.tactic_id.split(',').map(s => s.trim());
            const t_names = row.tactic_name.split(',').map(s => s.trim());
            
            t_ids.forEach((tid, idx) => {
                if (!tacticsMap.has(tid)) {
                    tacticsMap.set(tid, {
                        id: tid,
                        name: t_names[idx] || tid,
                        items: []
                    });
                }
            });
            
            // Store technique in a global map
            techniquesMap.set(row.technique_id, row);
        });

        // Second pass: assign techniques/subtechniques to tactics
        data.forEach(row => {
            if (!row.tactic_id) return;
            
            const t_ids = row.tactic_id.split(',').map(s => s.trim());
            
            t_ids.forEach(tid => {
                const tactic = tacticsMap.get(tid);
                tactic.items.push(row);
            });
        });

        // Sort items in each tactic: parent techniques first, then subtechniques under their parent
        tacticsMap.forEach(tactic => {
            const sorted = [];
            const parents = tactic.items.filter(i => !i.parent_technique_id);
            const subs = tactic.items.filter(i => i.parent_technique_id);

            // Sort parents alphabetically by name or ID
            parents.sort((a, b) => a.technique_name.localeCompare(b.technique_name));

            parents.forEach(p => {
                sorted.push(p);
                // Find and append subtechniques for this parent
                const children = subs.filter(s => s.parent_technique_id === p.technique_id);
                children.sort((a, b) => a.technique_id.localeCompare(b.technique_id));
                sorted.push(...children);
            });
            
            tactic.items = sorted;
        });
    }

    // 3. Render Matrix
    function renderMatrix() {
        matrixContainer.innerHTML = '';
        
        // Ordem oficial das táticas conforme o site do MITRE F3
        const tacticOrder = [
            "Reconnaissance",
            "Resource Development",
            "Initial Access",
            "Stealth",
            "Defense Impairment",
            "Positioning",
            "Execution",
            "Monetization"
        ];

        // Convert Map to array and sort by the predefined order
        const tacticsList = Array.from(tacticsMap.values()).sort((a, b) => {
            let indexA = tacticOrder.indexOf(a.name);
            let indexB = tacticOrder.indexOf(b.name);
            
            // Caso alguma tática não esteja na lista, joga pro final
            if (indexA === -1) indexA = 999;
            if (indexB === -1) indexB = 999;
            
            return indexA - indexB;
        });

        tacticsList.forEach(tactic => {
            const filteredItems = tactic.items.filter(item => {
                const key = `${tactic.id}_${item.technique_id}`;
                const adData = adherenceMap.get(key) || {};
                const status = adData.status || 'nao_avaliado';
                const teamsStr = adData.teams || '';
                
                const matchStatus = currentStatusFilter === 'todos' || status === currentStatusFilter;
                const matchTeam = currentTeamFilter === 'todos' || teamsStr.includes(currentTeamFilter);
                
                return matchStatus && matchTeam;
            });

            if (filteredItems.length === 0) return; // Oculta a coluna se não houver itens correspondentes
            
            const col = document.createElement('div');
            col.className = 'tactic-column';
            
            // Header
            const header = document.createElement('div');
            header.className = 'tactic-header';
            header.innerHTML = `
                <div class="tactic-name">${getTacticName(tactic.name)}</div>
                <div class="tactic-id">${tactic.id}</div>
                <div class="tactic-count">${filteredItems.length} técnicas</div>
            `;
            col.appendChild(header);
            
            // List
            const list = document.createElement('div');
            list.className = 'techniques-list';
            
            filteredItems.forEach(item => {
                const isSub = !!item.parent_technique_id;
                const card = document.createElement('div');
                card.className = isSub ? 'subtechnique-card' : 'technique-card';
                
                // If it's a parent, check if it has subtechniques (for UI styling)
                if (!isSub) {
                    const hasSubs = tactic.items.some(i => i.parent_technique_id === item.technique_id);
                    if (hasSubs) card.classList.add('has-subtechniques');
                }

                const key = `${tactic.id}_${item.technique_id}`;
                const adData = adherenceMap.get(key) || {};
                const status = adData.status || 'nao_avaliado';
                card.classList.add(`status-${status}`);

                card.innerHTML = `
                    <div class="${isSub ? 'subtechnique-name' : 'technique-name'}">${getTechniqueName(item)}</div>
                    <div class="technique-id">${item.technique_id}</div>
                `;
                
                card.addEventListener('click', () => openDetailPanel(tactic, item));
                list.appendChild(card);
            });
            
            col.appendChild(list);
            matrixContainer.appendChild(col);
        });
    }

    // 4. Panel Interactions
    function updateDetailPanelContent() {
        if (!currentDetailItem || !currentDetailTactic) return;
        const item = currentDetailItem;
        const tactic = currentDetailTactic;

        detailTitle.textContent = getTechniqueName(item);
        detailId.textContent = item.technique_id;
        detailTactic.textContent = getTacticName(tactic.name) || 'Desconhecido';
        
        detailDescription.textContent = item.description || 'Nenhuma descrição fornecida.';
        
        // Handle Translation view
        const tr = translationsMap.get(item.technique_id);
        const ptText = (tr && tr.description_pt) ? tr.description_pt : (item.description || 'Nenhuma descrição fornecida.');
        descPtReadonly.textContent = ptText;
        
        updateLanguageView();
        
        // Parent Technique
        if (item.parent_technique_id) {
            const parent = techniquesMap.get(item.parent_technique_id);
            if (parent) {
                const parentName = getTechniqueName(parent);
                detailParent.textContent = `${parentName} (${item.parent_technique_id})`;
            } else {
                detailParent.textContent = item.parent_technique_id;
            }
            detailParentContainer.style.display = 'block';
        } else {
            detailParentContainer.style.display = 'none';
        }

        // Platforms
        if (item.platforms) {
            detailPlatforms.textContent = item.platforms;
            detailPlatformsContainer.style.display = 'block';
        } else {
            detailPlatformsContainer.style.display = 'none';
        }

        // Sources
        if (item.sources) {
            detailSources.innerHTML = '';
            const urls = item.sources.split(',').map(s => s.trim());
            urls.forEach(url => {
                if(!url) return;
                const li = document.createElement('li');
                li.innerHTML = `<a href="${url}" target="_blank">${url}</a>`;
                detailSources.appendChild(li);
            });
            detailSourcesContainer.style.display = 'block';
        } else {
            detailSourcesContainer.style.display = 'none';
        }
    }

    function openDetailPanel(tactic, item) {
        currentDetailItem = item;
        currentDetailTactic = tactic;
        
        const key = `${tactic.id}_${item.technique_id}`;
        const adData = adherenceMap.get(key) || {};
        detailAdherence.value = adData.status || 'nao_avaliado';
        
        const teamsStr = adData.teams || '';
        const selectedTeams = teamsStr.split(',').filter(Boolean);
        document.querySelectorAll('#detail-teams input[type="checkbox"]').forEach(cb => {
            cb.checked = selectedTeams.includes(cb.value);
        });
        
        adherenceFeedback.textContent = '';
        
        updateDetailPanelContent();

        panelOverlay.classList.add('active');
        detailPanel.classList.add('active');
    }

    function closePanel() {
        panelOverlay.classList.remove('active');
        detailPanel.classList.remove('active');
    }

    closePanelBtn.addEventListener('click', closePanel);
    panelOverlay.addEventListener('click', closePanel);

    async function saveAdherenceData() {
        if (!currentDetailItem || !currentDetailTactic) return;
        const newStatus = detailAdherence.value;
        const selectedTeams = Array.from(document.querySelectorAll('#detail-teams input[type="checkbox"]:checked')).map(cb => cb.value).join(',');
        
        const techId = currentDetailItem.technique_id;
        const tacticId = currentDetailTactic.id;
        const key = `${tacticId}_${techId}`;
        
        adherenceFeedback.textContent = 'Salvando...';
        adherenceFeedback.style.color = '#666';

        try {
            const response = await fetch('/api/adherence', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ tactic_id: tacticId, technique_id: techId, status: newStatus, teams: selectedTeams })
            });

            if (response.ok) {
                adherenceMap.set(key, { status: newStatus, teams: selectedTeams });
                adherenceFeedback.textContent = 'Salvo!';
                adherenceFeedback.style.color = 'green';
                renderMatrix(); // update colors and potentially filter
                setTimeout(() => { adherenceFeedback.textContent = ''; }, 2000);
            } else {
                adherenceFeedback.textContent = 'Erro ao salvar';
                adherenceFeedback.style.color = 'red';
            }
        } catch (error) {
            console.error("Save error:", error);
            adherenceFeedback.textContent = 'Erro de conexão';
            adherenceFeedback.style.color = 'red';
        }
    }

    detailAdherence.addEventListener('change', saveAdherenceData);
    document.querySelectorAll('#detail-teams input[type="checkbox"]').forEach(cb => {
        cb.addEventListener('change', saveAdherenceData);
    });

    statusFilter.addEventListener('change', (e) => {
        currentStatusFilter = e.target.value;
        renderMatrix();
    });

    teamFilter.addEventListener('change', (e) => {
        currentTeamFilter = e.target.value;
        renderMatrix();
    });

    // Language Toggle Logic
    function updateLanguageView() {
        if (currentLanguage === 'ENG') {
            langEngBtn.classList.add('active');
            langPtBtn.classList.remove('active');
            descriptionEngContainer.style.display = 'block';
            descriptionPtContainer.style.display = 'none';
        } else {
            langEngBtn.classList.remove('active');
            langPtBtn.classList.add('active');
            descriptionEngContainer.style.display = 'none';
            descriptionPtContainer.style.display = 'block';
        }
    }

    langEngBtn.addEventListener('click', () => {
        if (currentLanguage === 'ENG') return;
        currentLanguage = 'ENG';
        updateLanguageView();
        renderMatrix();
        if (detailPanel.classList.contains('active')) {
            updateDetailPanelContent();
        }
    });

    langPtBtn.addEventListener('click', () => {
        if (currentLanguage === 'PT-BR') return;
        currentLanguage = 'PT-BR';
        updateLanguageView();
        renderMatrix();
        if (detailPanel.classList.contains('active')) {
            updateDetailPanelContent();
        }
    });
});
