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
    const detailObservation = document.getElementById('detail-observation');
    const observationCounter = document.getElementById('observation-counter');
    const observationSaveFeedback = document.getElementById('observation-save-feedback');
    const statusFilter = document.getElementById('status-filter');
    const teamFilter = document.getElementById('team-filter');
    const filterBar = document.getElementById('filter-bar');
    
    // Translation Elements
    const langEngBtn = document.getElementById('lang-eng');
    const langPtBtn = document.getElementById('lang-pt');
    const descriptionEngContainer = document.getElementById('description-eng-container');
    const descriptionPtContainer = document.getElementById('description-pt-container');
    const descPtReadonly = document.getElementById('detail-description-pt');
    
    const subtechExpandAllBtn = document.getElementById('subtech-expand-all');
    const subtechCollapseAllBtn = document.getElementById('subtech-collapse-all');
    
    let currentDetailItem = null;
    let currentDetailTactic = null;
    let observationSaveTimer = null;
    let currentStatusFilter = 'todos';
    let currentTeamFilter = 'todos';
    let currentLanguage = 'ENG';
    let collapsedParentKeys = new Set(); // Chaves no formato `${tactic.id}_${parent.technique_id}`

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
                    adherenceMap.set(key, { status: value, teams: '', observation: '' });
                } else {
                    adherenceMap.set(key, {
                        status: value.status || 'nao_avaliado',
                        teams: value.teams || '',
                        observation: value.observation || ''
                    });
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
            // Helper de filtro por status e time
            function itemMatchesFilter(item) {
                const key = `${tactic.id}_${item.technique_id}`;
                const adData = adherenceMap.get(key) || {};
                const status = adData.status || 'nao_avaliado';
                const teamsStr = adData.teams || '';
                
                const matchStatus = currentStatusFilter === 'todos' || status === currentStatusFilter;
                const itemTeams = teamsStr.split(',').map(t => t.trim()).filter(Boolean);
                const matchTeam = currentTeamFilter === 'todos' || itemTeams.includes(currentTeamFilter);
                return matchStatus && matchTeam;
            }

            // Separa pais e subtécnicas desta tática
            const parents = tactic.items.filter(i => !i.parent_technique_id);
            const allSubs = tactic.items.filter(i => i.parent_technique_id);

            // Agrupa os itens da tática por técnica pai
            const groups = [];
            let totalTechniquesCount = 0;

            parents.forEach(p => {
                const children = allSubs.filter(s => s.parent_technique_id === p.technique_id);
                const parentMatches = itemMatchesFilter(p);
                const matchingChildren = children.filter(itemMatchesFilter);

                // Se nem o pai nem nenhuma das filhas combinam com o filtro ativo, não exibe o grupo
                if (!parentMatches && matchingChildren.length === 0) {
                    return;
                }

                groups.push({
                    parent: p,
                    children: children,
                    matchingChildren: matchingChildren,
                    parentMatches: parentMatches
                });

                totalTechniquesCount++; // conta técnica pai
                totalTechniquesCount += matchingChildren.length; // conta filhas visíveis
            });

            if (groups.length === 0) return; // Oculta a coluna se não houver itens correspondentes
            
            const col = document.createElement('div');
            col.className = 'tactic-column';
            
            // Header
            const header = document.createElement('div');
            header.className = 'tactic-header';
            header.innerHTML = `
                <div class="tactic-name">${getTacticName(tactic.name)}</div>
                <div class="tactic-id">${tactic.id}</div>
                <div class="tactic-count">${totalTechniquesCount} técnicas</div>
            `;
            col.appendChild(header);
            
            // List
            const list = document.createElement('div');
            list.className = 'techniques-list';
            
            groups.forEach(group => {
                const p = group.parent;
                const hasSubs = group.children.length > 0;
                const groupKey = `${tactic.id}_${p.technique_id}`;
                const isCollapsed = collapsedParentKeys.has(groupKey);

                const groupContainer = document.createElement('div');
                groupContainer.className = 'technique-group';
                if (isCollapsed) {
                    groupContainer.classList.add('collapsed');
                }

                // Card da Técnica Pai
                const parentCard = document.createElement('div');
                parentCard.className = 'technique-card';

                const pKey = `${tactic.id}_${p.technique_id}`;
                const pAdData = adherenceMap.get(pKey) || {};
                const pStatus = pAdData.status || 'nao_avaliado';
                parentCard.classList.add(`status-${pStatus}`);

                // Corpo do Card Pai
                const cardBody = document.createElement('div');
                cardBody.className = 'technique-card-body';
                cardBody.innerHTML = `
                    <div class="technique-name">${getTechniqueName(p)}</div>
                    <div class="technique-id">${p.technique_id}</div>
                `;
                cardBody.addEventListener('click', () => openDetailPanel(tactic, p));
                parentCard.appendChild(cardBody);

                // Se tiver subtécnicas, adiciona a aba de alternância (estilo MITRE tab)
                if (hasSubs) {
                    const visibleSubCount = group.matchingChildren.length;
                    const toggleBtn = document.createElement('button');
                    toggleBtn.className = 'subtech-toggle-btn';
                    toggleBtn.type = 'button';
                    toggleBtn.title = isCollapsed ? `Expandir ${visibleSubCount} subtécnica(s)` : `Recolher ${visibleSubCount} subtécnica(s)`;
                    toggleBtn.innerHTML = `
                        <span class="toggle-symbol">${isCollapsed ? '+' : '−'}</span>
                        <span class="toggle-count">${visibleSubCount}</span>
                    `;

                    toggleBtn.addEventListener('click', (e) => {
                        e.stopPropagation(); // Evita abrir o painel lateral ao clicar no botão de expandir/recolher
                        if (collapsedParentKeys.has(groupKey)) {
                            collapsedParentKeys.delete(groupKey);
                        } else {
                            collapsedParentKeys.add(groupKey);
                        }
                        updateGlobalSubtechButtonStates();
                        renderMatrix();
                    });

                    parentCard.appendChild(toggleBtn);
                }

                groupContainer.appendChild(parentCard);

                // Container da Árvore de Subtécnicas
                if (hasSubs && group.matchingChildren.length > 0) {
                    const subContainer = document.createElement('div');
                    subContainer.className = 'subtechniques-container';

                    group.matchingChildren.forEach(child => {
                        const childCard = document.createElement('div');
                        childCard.className = 'subtechnique-card';
                        
                        const cKey = `${tactic.id}_${child.technique_id}`;
                        const cAdData = adherenceMap.get(cKey) || {};
                        const cStatus = cAdData.status || 'nao_avaliado';
                        childCard.classList.add(`status-${cStatus}`);

                        childCard.innerHTML = `
                            <div class="subtechnique-badge">↳ SUBTÉCNICA</div>
                            <div class="subtechnique-name">${getTechniqueName(child)}</div>
                            <div class="technique-id">${child.technique_id}</div>
                        `;

                        childCard.addEventListener('click', () => openDetailPanel(tactic, child));
                        subContainer.appendChild(childCard);
                    });

                    groupContainer.appendChild(subContainer);
                }

                list.appendChild(groupContainer);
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

    function updateObservationCounter() {
        const len = detailObservation.value.length;
        observationCounter.textContent = `${len}/255`;
    }

    function flushPendingObservationSave() {
        if (observationSaveTimer) {
            clearTimeout(observationSaveTimer);
            observationSaveTimer = null;
        }
        if (!currentDetailItem || !currentDetailTactic) return;
        const key = `${currentDetailTactic.id}_${currentDetailItem.technique_id}`;
        const savedObs = (adherenceMap.get(key)?.observation || '').slice(0, 255);
        if (detailObservation.value.slice(0, 255) !== savedObs) {
            saveAdherenceData({ skipRenderMatrix: true, feedbackEl: observationSaveFeedback });
        }
    }

    function openDetailPanel(tactic, item) {
        flushPendingObservationSave();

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

        detailObservation.value = (adData.observation || '').slice(0, 255);
        updateObservationCounter();
        
        adherenceFeedback.textContent = '';
        observationSaveFeedback.textContent = '';
        
        updateDetailPanelContent();

        panelOverlay.classList.add('active');
        detailPanel.classList.add('active');
    }

    function closePanel() {
        flushPendingObservationSave();
        panelOverlay.classList.remove('active');
        detailPanel.classList.remove('active');
    }

    closePanelBtn.addEventListener('click', closePanel);
    panelOverlay.addEventListener('click', closePanel);

    async function saveAdherenceData({ skipRenderMatrix = false, feedbackEl = adherenceFeedback } = {}) {
        if (!currentDetailItem || !currentDetailTactic) return;
        const newStatus = detailAdherence.value;
        const selectedTeams = Array.from(document.querySelectorAll('#detail-teams input[type="checkbox"]:checked')).map(cb => cb.value).join(',');
        const observation = detailObservation.value.slice(0, 255);
        
        const techId = currentDetailItem.technique_id;
        const tacticId = currentDetailTactic.id;
        const key = `${tacticId}_${techId}`;
        
        feedbackEl.textContent = 'Salvando...';
        feedbackEl.style.color = '#666';

        try {
            const response = await fetch('/api/adherence', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    tactic_id: tacticId,
                    technique_id: techId,
                    status: newStatus,
                    teams: selectedTeams,
                    observation
                })
            });

            if (response.ok) {
                adherenceMap.set(key, { status: newStatus, teams: selectedTeams, observation });
                feedbackEl.textContent = 'Salvo!';
                feedbackEl.style.color = 'green';
                if (!skipRenderMatrix) {
                    renderMatrix(); // update colors and potentially filter
                }
                setTimeout(() => { feedbackEl.textContent = ''; }, 2000);
            } else {
                feedbackEl.textContent = 'Erro ao salvar';
                feedbackEl.style.color = 'red';
            }
        } catch (error) {
            console.error("Save error:", error);
            feedbackEl.textContent = 'Erro de conexão';
            feedbackEl.style.color = 'red';
        }
    }

    detailAdherence.addEventListener('change', () => saveAdherenceData());
    document.querySelectorAll('#detail-teams input[type="checkbox"]').forEach(cb => {
        cb.addEventListener('change', () => saveAdherenceData());
    });

    detailObservation.addEventListener('input', () => {
        updateObservationCounter();
        if (observationSaveTimer) {
            clearTimeout(observationSaveTimer);
        }
        observationSaveTimer = setTimeout(() => {
            observationSaveTimer = null;
            flushPendingObservationSave();
        }, 600);
    });
    detailObservation.addEventListener('blur', flushPendingObservationSave);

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

    // Subtechnique Global Toggle Logic
    function collapseAllSubtechniques() {
        tacticsMap.forEach(tactic => {
            const parents = tactic.items.filter(i => !i.parent_technique_id);
            const allSubs = tactic.items.filter(i => i.parent_technique_id);
            parents.forEach(p => {
                const hasSubs = allSubs.some(s => s.parent_technique_id === p.technique_id);
                if (hasSubs) {
                    collapsedParentKeys.add(`${tactic.id}_${p.technique_id}`);
                }
            });
        });
        updateGlobalSubtechButtonStates();
        renderMatrix();
    }

    function expandAllSubtechniques() {
        collapsedParentKeys.clear();
        updateGlobalSubtechButtonStates();
        renderMatrix();
    }

    function updateGlobalSubtechButtonStates() {
        if (!subtechExpandAllBtn || !subtechCollapseAllBtn) return;
        if (collapsedParentKeys.size === 0) {
            subtechExpandAllBtn.classList.add('active');
            subtechCollapseAllBtn.classList.remove('active');
        } else {
            let totalWithSubs = 0;
            tacticsMap.forEach(tactic => {
                const parents = tactic.items.filter(i => !i.parent_technique_id);
                const allSubs = tactic.items.filter(i => i.parent_technique_id);
                parents.forEach(p => {
                    if (allSubs.some(s => s.parent_technique_id === p.technique_id)) {
                        totalWithSubs++;
                    }
                });
            });
            if (collapsedParentKeys.size >= totalWithSubs) {
                subtechCollapseAllBtn.classList.add('active');
                subtechExpandAllBtn.classList.remove('active');
            } else {
                subtechExpandAllBtn.classList.remove('active');
                subtechCollapseAllBtn.classList.remove('active');
            }
        }
    }

    if (subtechExpandAllBtn) {
        subtechExpandAllBtn.addEventListener('click', expandAllSubtechniques);
    }
    if (subtechCollapseAllBtn) {
        subtechCollapseAllBtn.addEventListener('click', collapseAllSubtechniques);
    }
});
