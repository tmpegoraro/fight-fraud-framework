document.addEventListener('DOMContentLoaded', () => {
    const AVAILABLE_TEAMS = [
        'Cartões',
        'Canais',
        'Uso Ilícito',
        'Onboarding',
        'Compliance',
        'Conta Corrente'
    ];

    const STATUS_OPTIONS = [
        { value: 'nao_avaliado', label: 'Não Avaliado', shortLabel: 'Não Avaliado' },
        { value: 'aderente', label: '🟢 Aderente', shortLabel: 'Aderente' },
        { value: 'parcial', label: '🟡 Parcialmente aderente', shortLabel: 'Parcialmente aderente' },
        { value: 'nao_aderente', label: '🔴 Não aderente', shortLabel: 'Não aderente' },
        { value: 'implantacao', label: '🔵 Em implantação', shortLabel: 'Em implantação' },
        { value: 'nao_aplicavel', label: '⚪ Não aplicável', shortLabel: 'Não aplicável' }
    ];

    const STATUS_MAP = Object.fromEntries(STATUS_OPTIONS.map(opt => [opt.value, opt]));

    // DOM Elements
    const loadingEl = document.getElementById('loading');
    const matrixWrapper = document.querySelector('.matrix-wrapper');
    const matrixContainer = document.getElementById('matrix-container');
    const headerVersionBadge = document.getElementById('header-version-badge');

    // Auth Elements
    const openLoginBtn = document.getElementById('open-login-btn');
    const headerAdminLink = document.getElementById('header-admin-link');
    const headerUserPill = document.getElementById('header-user-pill');
    const headerLogoutBtn = document.getElementById('header-logout-btn');
    const loginModalOverlay = document.getElementById('login-modal-overlay');
    const closeLoginModalBtn = document.getElementById('close-login-modal');
    const quickLoginForm = document.getElementById('quick-login-form');
    const loginEmailInput = document.getElementById('login-email');
    const loginPasswordInput = document.getElementById('login-password');
    const loginErrorMsg = document.getElementById('login-error-msg');
    const changePwModalOverlay = document.getElementById('change-password-modal-overlay');
    const forceChangePwForm = document.getElementById('force-change-pw-form');
    const modalCurrentPw = document.getElementById('modal-current-pw');
    const modalNewPw = document.getElementById('modal-new-pw');
    const modalConfirmPw = document.getElementById('modal-confirm-pw');
    const modalPwRules = document.getElementById('modal-pw-rules');
    const modalPwMatchHint = document.getElementById('modal-pw-match-hint');
    const modalPwError = document.getElementById('modal-pw-error');
    const modalPwSubmitBtn = document.getElementById('modal-pw-submit-btn');
    const modalPwLogoutBtn = document.getElementById('modal-pw-logout-btn');
    const readonlyNotice = document.getElementById('readonly-notice');
    const readonlyNoticeText = document.getElementById('readonly-notice-text');
    const readonlyLoginBtn = document.getElementById('readonly-login-btn');

    // Panel Elements
    const panelOverlay = document.getElementById('panel-overlay');
    const detailPanel = document.getElementById('detail-panel');
    const closePanelBtn = document.getElementById('close-panel');
    const detailTitle = document.getElementById('detail-title');
    const detailId = document.getElementById('detail-id');
    const detailTactic = document.getElementById('detail-tactic');
    const detailNewTag = document.getElementById('detail-new-tag');
    const detailDescription = document.getElementById('detail-description');
    const detailParentContainer = document.getElementById('detail-parent-container');
    const detailParent = document.getElementById('detail-parent');
    const detailPlatformsContainer = document.getElementById('detail-platforms-container');
    const detailPlatforms = document.getElementById('detail-platforms');
    const detailSourcesContainer = document.getElementById('detail-sources-container');
    const detailSources = document.getElementById('detail-sources');
    const detailVersionMeta = document.getElementById('detail-version-meta');
    const detailAdherence = document.getElementById('detail-adherence');
    const detailTeamsContainer = document.getElementById('detail-teams');
    const adherenceConsolidatedTag = document.getElementById('adherence-consolidated-tag');
    const consolidatedStatusDisplay = document.getElementById('consolidated-status-display');
    const consolidatedStatusBadge = document.getElementById('consolidated-status-badge');
    const consolidatedStatusHint = document.getElementById('consolidated-status-hint');
    const adherenceFeedback = document.getElementById('adherence-save-feedback');
    const detailObservation = document.getElementById('detail-observation');
    const observationCounter = document.getElementById('observation-counter');
    const observationSaveFeedback = document.getElementById('observation-save-feedback');

    // Filter Elements
    const statusFilter = document.getElementById('status-filter');
    const teamFilter = document.getElementById('team-filter');
    const filterBar = document.getElementById('filter-bar');
    const newFilterGroup = document.getElementById('new-filter-group');
    const onlyNewBtn = document.getElementById('only-new-btn');
    const onlyNewCountEl = document.getElementById('only-new-count');

    // Translation Elements
    const langEngBtn = document.getElementById('lang-eng');
    const langPtBtn = document.getElementById('lang-pt');
    const descriptionEngContainer = document.getElementById('description-eng-container');
    const descriptionPtContainer = document.getElementById('description-pt-container');
    const descPtReadonly = document.getElementById('detail-description-pt');

    const subtechExpandAllBtn = document.getElementById('subtech-expand-all');
    const subtechCollapseAllBtn = document.getElementById('subtech-collapse-all');

    let currentUser = null;
    let currentMatrixVersion = '1.1';
    let currentMatrixAppliedAt = null;
    let currentDetailItem = null;
    let currentDetailTactic = null;
    let panelTeamAdherence = {};
    let panelManualStatus = 'nao_avaliado';
    let observationSaveTimer = null;
    let pendingObservationFeedbackEl = null;
    let currentStatusFilter = 'todos';
    let currentTeamFilter = 'todos';
    let onlyShowNew = false;
    let currentLanguage = 'ENG';
    let collapsedParentKeys = new Set();

    // Data Storage
    let tacticsMap = new Map(); // id -> { id, name, name_pt, sort_order, is_new, introduced_in_version, items: [] }
    let techniquesMap = new Map(); // tech_id -> item_data
    let pairMetaMap = new Map(); // `${tactic_id}_${technique_id}` -> { is_new, introduced_in_version }
    let adherenceMap = new Map(); // `${tactic_id}_${technique_id}` -> { status, teams, observation, team_adherence }
    let translationsMap = new Map(); // tech_id -> { name_pt, description_pt }

    function isAdminUser() {
        return Boolean(currentUser && currentUser.role === 'ADM' && !currentUser.must_change_password);
    }

    function canEditAdherence() {
        return Boolean(
            currentUser &&
            !currentUser.must_change_password &&
            (currentUser.role === 'ADM' || currentUser.role === 'User_Comum')
        );
    }

    function evaluatePasswordStrength(pw) {
        const str = pw || '';
        const checks = {
            minLength: str.length >= 8,
            hasLower: /[a-z]/.test(str),
            hasUpper: /[A-Z]/.test(str),
            hasNumber: /[0-9]/.test(str),
            hasSpecial: /[^A-Za-z0-9]/.test(str)
        };
        return { valid: Object.values(checks).every(Boolean), checks };
    }

    function updateModalPasswordValidation() {
        const labels = {
            minLength: 'Mínimo de 8 caracteres',
            hasLower: 'Letra minúscula (a-z)',
            hasUpper: 'Letra maiúscula (A-Z)',
            hasNumber: 'Número (0-9)',
            hasSpecial: 'Caractere especial (!@#$%&*...)'
        };
        const { valid, checks } = evaluatePasswordStrength(modalNewPw.value);
        modalPwRules.querySelectorAll('li').forEach(li => {
            const key = li.dataset.rule;
            const ok = Boolean(checks[key]);
            li.classList.toggle('rule-ok', ok);
            li.textContent = `${ok ? '✓' : '✗'} ${labels[key]}`;
        });

        const hasConfirm = modalConfirmPw.value.length > 0;
        const matches = hasConfirm && modalNewPw.value === modalConfirmPw.value;
        if (!hasConfirm) {
            modalPwMatchHint.textContent = '';
        } else if (matches) {
            modalPwMatchHint.textContent = '✓ As senhas conferem.';
            modalPwMatchHint.style.color = '#166534';
        } else {
            modalPwMatchHint.textContent = '✗ As senhas não conferem.';
            modalPwMatchHint.style.color = '#991b1b';
        }

        modalPwSubmitBtn.disabled = !(valid && matches && modalCurrentPw.value.length > 0);
    }

    function syncForcedPasswordModal() {
        if (currentUser && currentUser.must_change_password) {
            modalPwError.style.display = 'none';
            modalPwError.textContent = '';
            updateModalPasswordValidation();
            changePwModalOverlay.style.display = 'flex';
        } else {
            changePwModalOverlay.style.display = 'none';
        }
    }

    function computeConsolidatedStatus(teamAdherenceObj, fallbackStatus = 'nao_avaliado') {
        const entries = teamAdherenceObj ? Object.values(teamAdherenceObj) : [];
        if (entries.length === 0) {
            return STATUS_MAP[fallbackStatus] ? fallbackStatus : 'nao_avaliado';
        }

        const statuses = entries.map(e => (STATUS_MAP[e.status] ? e.status : 'nao_avaliado'));
        const applicable = statuses.filter(s => s !== 'nao_aplicavel');
        if (applicable.length === 0) {
            return 'nao_aplicavel';
        }

        const evaluated = applicable.filter(s => s !== 'nao_avaliado');
        if (evaluated.length === 0) {
            return 'nao_avaliado';
        }

        const uniqueEval = new Set(evaluated);
        if (uniqueEval.size === 1) {
            const only = [...uniqueEval][0];
            if (only === 'aderente' && evaluated.length < applicable.length) {
                return 'parcial';
            }
            return only;
        }

        return 'parcial';
    }

    function cloneTeamAdherence(teamAdherenceObj) {
        const copy = {};
        if (!teamAdherenceObj || typeof teamAdherenceObj !== 'object') return copy;
        for (const [team, val] of Object.entries(teamAdherenceObj)) {
            copy[team] = {
                status: STATUS_MAP[val?.status] ? val.status : 'nao_avaliado',
                observation: (val?.observation || '').slice(0, 255)
            };
        }
        return copy;
    }

    function getOrderedTeamNames(teamAdherenceObj) {
        if (!teamAdherenceObj) return [];
        const keys = Object.keys(teamAdherenceObj);
        const known = AVAILABLE_TEAMS.filter(t => Object.prototype.hasOwnProperty.call(teamAdherenceObj, t));
        const extra = keys.filter(t => !AVAILABLE_TEAMS.includes(t)).sort();
        return [...known, ...extra];
    }

    function getAdherenceRecord(tacticId, techniqueId) {
        const key = `${tacticId}_${techniqueId}`;
        return adherenceMap.get(key) || {
            status: 'nao_avaliado',
            teams: '',
            observation: '',
            team_adherence: {}
        };
    }

    function getEffectiveStatus(adData) {
        const teamAdherence = adData.team_adherence || {};
        if (currentTeamFilter !== 'todos') {
            const teamData = teamAdherence[currentTeamFilter];
            return teamData ? (teamData.status || 'nao_avaliado') : 'nao_avaliado';
        }
        return computeConsolidatedStatus(teamAdherence, adData.status || 'nao_avaliado');
    }

    function isPairNew(tacticId, item) {
        const pairMeta = pairMetaMap.get(`${tacticId}_${item.technique_id}`);
        return Boolean(item.is_new || (pairMeta && pairMeta.is_new));
    }

    function getPairNewVersion(tacticId, item) {
        const pairMeta = pairMetaMap.get(`${tacticId}_${item.technique_id}`);
        return (pairMeta && pairMeta.introduced_in_version) || item.introduced_in_version || currentMatrixVersion;
    }

    function updateAuthUI() {
        if (currentUser) {
            openLoginBtn.style.display = 'none';
            headerLogoutBtn.style.display = 'inline-flex';
            headerUserPill.style.display = 'inline-flex';
            const roleIcon = currentUser.role === 'ADM' ? '🛡️' : '👤';
            headerUserPill.textContent = `${roleIcon} ${currentUser.name} (${currentUser.role})`;
            headerAdminLink.style.display = currentUser.role === 'ADM' ? 'inline-flex' : 'none';
        } else {
            openLoginBtn.style.display = 'inline-flex';
            headerLogoutBtn.style.display = 'none';
            headerUserPill.style.display = 'none';
            headerAdminLink.style.display = 'none';
        }

        syncForcedPasswordModal();

        // Atualiza permissões caso o painel lateral esteja aberto
        if (detailPanel.classList.contains('active') && currentDetailItem && currentDetailTactic) {
            applyPanelEditPermissions();
            renderTeamAdherenceControls();
            updateConsolidatedStatusUI();
        }
    }

    function applyPanelEditPermissions() {
        const canEdit = canEditAdherence();
        detailAdherence.disabled = !canEdit;
        detailObservation.disabled = !canEdit;

        if (canEdit) {
            readonlyNotice.style.display = 'none';
        } else {
            readonlyNotice.style.display = 'flex';
            if (currentUser && currentUser.must_change_password) {
                readonlyNoticeText.textContent = '🔒 Altere sua senha no primeiro acesso para editar aderências.';
                readonlyLoginBtn.style.display = 'none';
            } else {
                readonlyNoticeText.textContent = '🔒 Modo visualização — faça login para editar aderências.';
                readonlyLoginBtn.style.display = 'inline-flex';
            }
        }
    }

    // Inicialização
    async function initApp() {
        try {
            const [matrixData] = await Promise.all([
                fetchMatrix(),
                fetchAdherence(),
                fetchTranslations(),
                fetchCurrentUser()
            ]);

            processMatrixData(matrixData);
            updateAuthUI();
            collapseAllSubtechniques();

            loadingEl.style.display = 'none';
            matrixWrapper.style.display = 'block';
            filterBar.style.display = 'flex';
        } catch (error) {
            console.error('Erro ao inicializar matriz:', error);
            loadingEl.innerHTML = `<p style="color:red">Erro ao carregar dados da matriz: ${error.message}</p>`;
        }
    }

    async function fetchMatrix() {
        const response = await fetch('/api/matrix');
        if (!response.ok) {
            throw new Error(`Falha ao consultar /api/matrix (HTTP ${response.status})`);
        }
        return response.json();
    }

    async function fetchCurrentUser() {
        try {
            const response = await fetch('/api/auth/me');
            const data = await response.json();
            currentUser = data.authenticated ? data.user : null;
        } catch (err) {
            console.error('Erro ao consultar sessão:', err);
            currentUser = null;
        }
    }

    async function fetchAdherence() {
        try {
            const response = await fetch('/api/adherence');
            const data = await response.json();
            adherenceMap.clear();
            for (const [key, value] of Object.entries(data)) {
                if (typeof value === 'string') {
                    adherenceMap.set(key, {
                        status: value,
                        teams: '',
                        observation: '',
                        team_adherence: {}
                    });
                } else {
                    let teamAdherence = cloneTeamAdherence(value.team_adherence);
                    if (Object.keys(teamAdherence).length === 0 && value.teams) {
                        const fallbackStatus = value.status || 'nao_avaliado';
                        value.teams.split(',').map(t => t.trim()).filter(Boolean).forEach(team => {
                            teamAdherence[team] = { status: fallbackStatus, observation: '' };
                        });
                    }
                    const consolidated = computeConsolidatedStatus(teamAdherence, value.status || 'nao_avaliado');
                    adherenceMap.set(key, {
                        status: consolidated,
                        teams: Object.keys(teamAdherence).join(','),
                        observation: value.observation || '',
                        team_adherence: teamAdherence
                    });
                }
            }
        } catch (error) {
            console.error('Error fetching adherence:', error);
        }
    }

    async function fetchTranslations() {
        try {
            const response = await fetch('/api/translations');
            const data = await response.json();
            translationsMap.clear();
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
            console.error('Error fetching translations:', error);
        }
    }

    const tacticFallbackTranslations = {
        "Reconnaissance": "Reconhecimento",
        "Resource Development": "Desenvolvimento de Recursos",
        "Initial Access": "Acesso Inicial",
        "Stealth": "Ocultação",
        "Defense Impairment": "Degradação de Defesas",
        "Positioning": "Posicionamento",
        "Execution": "Execução",
        "Monetization": "Monetização"
    };

    function getTacticName(tactic) {
        if (currentLanguage === 'PT-BR') {
            return tactic.name_pt || tacticFallbackTranslations[tactic.name] || tactic.name;
        }
        return tactic.name;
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

    function processMatrixData(matrixData) {
        tacticsMap.clear();
        techniquesMap.clear();
        pairMetaMap.clear();

        currentMatrixVersion = matrixData.version || '1.1';
        currentMatrixAppliedAt = matrixData.applied_at || null;
        if (headerVersionBadge) {
            headerVersionBadge.textContent = `v${currentMatrixVersion}`;
        }

        const newCount = Number(matrixData.new_count || 0);
        if (newCount > 0) {
            newFilterGroup.style.display = 'flex';
            onlyNewCountEl.textContent = String(newCount);
        } else {
            newFilterGroup.style.display = 'none';
            onlyShowNew = false;
        }

        (matrixData.tactics || []).forEach(t => {
            tacticsMap.set(t.tactic_id, {
                id: t.tactic_id,
                name: t.name,
                name_pt: t.name_pt || '',
                sort_order: Number(t.sort_order || 0),
                is_new: Boolean(t.is_new),
                introduced_in_version: t.introduced_in_version || currentMatrixVersion,
                items: []
            });
        });

        (matrixData.techniques || []).forEach(tech => {
            techniquesMap.set(tech.technique_id, tech);
            (tech.tactics || []).forEach(link => {
                const tactic = tacticsMap.get(link.tactic_id);
                if (!tactic) return;
                pairMetaMap.set(`${link.tactic_id}_${tech.technique_id}`, {
                    is_new: Boolean(link.is_new),
                    introduced_in_version: link.introduced_in_version || tech.introduced_in_version || currentMatrixVersion
                });
                tactic.items.push(tech);
            });
        });

        tacticsMap.forEach(tactic => {
            const sorted = [];
            const parents = tactic.items.filter(i => !i.parent_technique_id);
            const subs = tactic.items.filter(i => i.parent_technique_id);

            parents.sort((a, b) => a.technique_name.localeCompare(b.technique_name));

            parents.forEach(p => {
                sorted.push(p);
                const children = subs.filter(s => s.parent_technique_id === p.technique_id);
                children.sort((a, b) => a.technique_id.localeCompare(b.technique_id));
                sorted.push(...children);
            });

            tactic.items = sorted;
        });
    }

    function createCardTeamIndicators(adData) {
        const teamAdherence = adData.team_adherence || {};
        const teamNames = getOrderedTeamNames(teamAdherence);
        if (teamNames.length <= 1) {
            return null;
        }

        const container = document.createElement('div');
        container.className = 'card-team-indicators';

        teamNames.forEach(team => {
            const info = teamAdherence[team] || { status: 'nao_avaliado', observation: '' };
            const status = STATUS_MAP[info.status] ? info.status : 'nao_avaliado';
            const statusLabel = STATUS_MAP[status].shortLabel;

            const pill = document.createElement('span');
            pill.className = `card-team-pill team-status-${status}`;
            if (currentTeamFilter === team) {
                pill.classList.add('is-filtered');
            }
            pill.title = info.observation
                ? `${team}: ${statusLabel} — ${info.observation}`
                : `${team}: ${statusLabel}`;

            const dot = document.createElement('span');
            dot.className = 'team-status-dot';

            const label = document.createElement('span');
            label.className = 'team-pill-name';
            label.textContent = team;

            pill.appendChild(dot);
            pill.appendChild(label);
            container.appendChild(pill);
        });

        return container;
    }

    function renderMatrix() {
        matrixContainer.innerHTML = '';

        const tacticsList = Array.from(tacticsMap.values()).sort(
            (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)
        );

        tacticsList.forEach(tactic => {
            function itemMatchesFilter(item) {
                if (onlyShowNew && !isPairNew(tactic.id, item)) {
                    return false;
                }

                const adData = getAdherenceRecord(tactic.id, item.technique_id);
                const teamAdherence = adData.team_adherence || {};
                const matchTeam =
                    currentTeamFilter === 'todos' ||
                    Object.prototype.hasOwnProperty.call(teamAdherence, currentTeamFilter);
                if (!matchTeam) return false;

                const effectiveStatus = getEffectiveStatus(adData);
                const matchStatus =
                    currentStatusFilter === 'todos' ||
                    effectiveStatus === currentStatusFilter;

                return matchStatus;
            }

            const parents = tactic.items.filter(i => !i.parent_technique_id);
            const allSubs = tactic.items.filter(i => i.parent_technique_id);

            const groups = [];
            let totalTechniquesCount = 0;

            parents.forEach(p => {
                const children = allSubs.filter(s => s.parent_technique_id === p.technique_id);
                const parentMatches = itemMatchesFilter(p);
                const matchingChildren = children.filter(itemMatchesFilter);

                if (!parentMatches && matchingChildren.length === 0) {
                    return;
                }

                groups.push({
                    parent: p,
                    children,
                    matchingChildren,
                    parentMatches
                });

                totalTechniquesCount++;
                totalTechniquesCount += matchingChildren.length;
            });

            if (groups.length === 0) return;

            const col = document.createElement('div');
            col.className = 'tactic-column';

            const header = document.createElement('div');
            header.className = 'tactic-header';
            if (tactic.is_new) {
                header.classList.add('tactic-is-new');
            }

            const nameEl = document.createElement('div');
            nameEl.className = 'tactic-name';
            nameEl.textContent = getTacticName(tactic);

            const idEl = document.createElement('div');
            idEl.className = 'tactic-id';
            idEl.textContent = tactic.id;

            const countEl = document.createElement('div');
            countEl.className = 'tactic-count';
            countEl.textContent = `${totalTechniquesCount} técnicas`;

            header.append(nameEl, idEl, countEl);
            if (tactic.is_new) {
                const newTacticBadge = document.createElement('div');
                newTacticBadge.className = 'new-version-badge';
                newTacticBadge.textContent = `NOVO v${tactic.introduced_in_version}`;
                header.appendChild(newTacticBadge);
            }
            col.appendChild(header);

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

                const parentCard = document.createElement('div');
                parentCard.className = 'technique-card';

                const pAdData = getAdherenceRecord(tactic.id, p.technique_id);
                const pStatus = getEffectiveStatus(pAdData);
                parentCard.classList.add(`status-${pStatus}`);

                const parentIsNew = isPairNew(tactic.id, p);
                if (parentIsNew) {
                    parentCard.classList.add('card-is-new');
                }

                const cardBody = document.createElement('div');
                cardBody.className = 'technique-card-body';

                if (parentIsNew) {
                    const newBadge = document.createElement('div');
                    newBadge.className = 'new-card-badge';
                    newBadge.textContent = `NOVO v${getPairNewVersion(tactic.id, p)}`;
                    cardBody.appendChild(newBadge);
                }

                const techNameEl = document.createElement('div');
                techNameEl.className = 'technique-name';
                techNameEl.textContent = getTechniqueName(p);

                const techIdEl = document.createElement('div');
                techIdEl.className = 'technique-id';
                techIdEl.textContent = p.technique_id;

                cardBody.append(techNameEl, techIdEl);

                const pIndicators = createCardTeamIndicators(pAdData);
                if (pIndicators) {
                    cardBody.appendChild(pIndicators);
                }

                cardBody.addEventListener('click', () => openDetailPanel(tactic, p));
                parentCard.appendChild(cardBody);

                if (hasSubs) {
                    const visibleSubCount = group.matchingChildren.length;
                    const toggleBtn = document.createElement('button');
                    toggleBtn.className = 'subtech-toggle-btn';
                    toggleBtn.type = 'button';
                    toggleBtn.title = isCollapsed ? `Expandir ${visibleSubCount} subtécnica(s)` : `Recolher ${visibleSubCount} subtécnica(s)`;

                    const symbolSpan = document.createElement('span');
                    symbolSpan.className = 'toggle-symbol';
                    symbolSpan.textContent = isCollapsed ? '+' : '−';

                    const countSpan = document.createElement('span');
                    countSpan.className = 'toggle-count';
                    countSpan.textContent = String(visibleSubCount);

                    toggleBtn.append(symbolSpan, countSpan);

                    toggleBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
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

                if (hasSubs && group.matchingChildren.length > 0) {
                    const subContainer = document.createElement('div');
                    subContainer.className = 'subtechniques-container';

                    group.matchingChildren.forEach(child => {
                        const childCard = document.createElement('div');
                        childCard.className = 'subtechnique-card';

                        const cAdData = getAdherenceRecord(tactic.id, child.technique_id);
                        const cStatus = getEffectiveStatus(cAdData);
                        childCard.classList.add(`status-${cStatus}`);

                        const childIsNew = isPairNew(tactic.id, child);
                        if (childIsNew) {
                            childCard.classList.add('card-is-new');
                        }

                        const badgesRow = document.createElement('div');
                        badgesRow.className = 'subtech-badges-row';

                        const badge = document.createElement('div');
                        badge.className = 'subtechnique-badge';
                        badge.textContent = '↳ SUBTÉCNICA';
                        badgesRow.appendChild(badge);

                        if (childIsNew) {
                            const newBadge = document.createElement('span');
                            newBadge.className = 'new-card-badge';
                            newBadge.textContent = `NOVO v${getPairNewVersion(tactic.id, child)}`;
                            badgesRow.appendChild(newBadge);
                        }

                        const subName = document.createElement('div');
                        subName.className = 'subtechnique-name';
                        subName.textContent = getTechniqueName(child);

                        const subId = document.createElement('div');
                        subId.className = 'technique-id';
                        subId.textContent = child.technique_id;

                        childCard.append(badgesRow, subName, subId);

                        const cIndicators = createCardTeamIndicators(cAdData);
                        if (cIndicators) {
                            childCard.appendChild(cIndicators);
                        }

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

    function formatDatePtBr(isoStr) {
        if (!isoStr) return '—';
        const d = new Date(isoStr);
        if (Number.isNaN(d.getTime())) return isoStr;
        return d.toLocaleDateString('pt-BR');
    }

    // Panel Interactions
    function updateDetailPanelContent() {
        if (!currentDetailItem || !currentDetailTactic) return;
        const item = currentDetailItem;
        const tactic = currentDetailTactic;

        detailTitle.textContent = getTechniqueName(item);
        detailId.textContent = item.technique_id;
        detailTactic.textContent = getTacticName(tactic) || 'Desconhecido';

        if (isPairNew(tactic.id, item)) {
            detailNewTag.style.display = 'inline-block';
            detailNewTag.textContent = `NOVO v${getPairNewVersion(tactic.id, item)}`;
        } else {
            detailNewTag.style.display = 'none';
        }

        detailDescription.textContent = item.description || 'Nenhuma descrição fornecida.';

        const tr = translationsMap.get(item.technique_id);
        const ptText = (tr && tr.description_pt) ? tr.description_pt : (item.description || 'Nenhuma descrição fornecida.');
        descPtReadonly.textContent = ptText;

        updateLanguageView();

        if (item.parent_technique_id) {
            const parent = techniquesMap.get(item.parent_technique_id);
            if (parent) {
                detailParent.textContent = `${getTechniqueName(parent)} (${item.parent_technique_id})`;
            } else {
                detailParent.textContent = item.parent_technique_id;
            }
            detailParentContainer.style.display = 'block';
        } else {
            detailParentContainer.style.display = 'none';
        }

        if (item.platforms) {
            detailPlatforms.textContent = item.platforms;
            detailPlatformsContainer.style.display = 'block';
        } else {
            detailPlatformsContainer.style.display = 'none';
        }

        if (item.sources) {
            detailSources.innerHTML = '';
            const urls = item.sources.split(',').map(s => s.trim());
            urls.forEach(url => {
                if (!url) return;
                const li = document.createElement('li');
                const a = document.createElement('a');
                a.href = url;
                a.target = '_blank';
                a.rel = 'noopener noreferrer';
                a.textContent = url;
                li.appendChild(a);
                detailSources.appendChild(li);
            });
            const modifiedDate = formatDatePtBr(item.modified_at || currentMatrixAppliedAt);
            detailVersionMeta.innerHTML = '';
            detailVersionMeta.append(
                document.createTextNode(`Última atualização: ${modifiedDate}`),
                document.createElement('br'),
                document.createTextNode(`Versão vigente: v${currentMatrixVersion} (introduzida em v${item.introduced_in_version || '1.1'})`)
            );
            detailSourcesContainer.style.display = 'block';
        } else {
            detailSourcesContainer.style.display = 'none';
        }
    }

    function updateConsolidatedStatusUI() {
        const teamNames = getOrderedTeamNames(panelTeamAdherence);
        const hasTeams = teamNames.length > 0;

        if (hasTeams) {
            const consolidated = computeConsolidatedStatus(panelTeamAdherence, panelManualStatus);
            const meta = STATUS_MAP[consolidated] || STATUS_MAP.nao_avaliado;
            const ignoredNaCount = teamNames.filter(t => panelTeamAdherence[t].status === 'nao_aplicavel').length;
            const totalTeams = teamNames.length;

            adherenceConsolidatedTag.style.display = 'inline-block';
            consolidatedStatusDisplay.style.display = 'block';
            detailAdherence.style.display = 'none';

            consolidatedStatusBadge.className = `consolidated-status-badge status-${consolidated}`;
            consolidatedStatusBadge.textContent = meta.label;

            const teamWord = totalTeams === 1 ? '1 time' : `${totalTeams} times`;
            let hintText = `Calculado automaticamente a partir de ${teamWord}`;
            if (ignoredNaCount > 0 && ignoredNaCount < totalTeams) {
                hintText += ` (${ignoredNaCount} marcado como Não aplicável ignorado no cálculo)`;
            }
            consolidatedStatusHint.textContent = hintText;
        } else {
            adherenceConsolidatedTag.style.display = 'none';
            consolidatedStatusDisplay.style.display = 'none';
            detailAdherence.style.display = 'block';
            detailAdherence.value = panelManualStatus;
        }
    }

    function renderTeamAdherenceControls() {
        detailTeamsContainer.innerHTML = '';
        const canEdit = canEditAdherence();

        const allTeams = [
            ...AVAILABLE_TEAMS,
            ...Object.keys(panelTeamAdherence).filter(t => !AVAILABLE_TEAMS.includes(t)).sort()
        ];

        allTeams.forEach(team => {
            const isAssigned = Object.prototype.hasOwnProperty.call(panelTeamAdherence, team);
            const teamData = isAssigned ? panelTeamAdherence[team] : null;
            const teamStatus = teamData ? teamData.status : 'nao_avaliado';
            const teamObs = teamData ? (teamData.observation || '') : '';

            const itemEl = document.createElement('div');
            itemEl.className = 'team-adherence-item';
            if (isAssigned) {
                itemEl.classList.add('is-selected', `team-item-status-${teamStatus}`);
            }

            const rowEl = document.createElement('div');
            rowEl.className = 'team-adherence-row';

            const labelEl = document.createElement('label');
            labelEl.className = 'team-checkbox-label';

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.value = team;
            checkbox.checked = isAssigned;
            checkbox.disabled = !canEdit;

            const nameSpan = document.createElement('span');
            nameSpan.textContent = team;

            labelEl.append(checkbox, nameSpan);
            rowEl.appendChild(labelEl);

            if (isAssigned) {
                const selectEl = document.createElement('select');
                selectEl.className = `team-status-select status-select-${teamStatus}`;
                selectEl.disabled = !canEdit;
                selectEl.setAttribute('aria-label', `Status de aderência para ${team}`);

                STATUS_OPTIONS.forEach(opt => {
                    const optionEl = document.createElement('option');
                    optionEl.value = opt.value;
                    optionEl.textContent = opt.label;
                    if (opt.value === teamStatus) {
                        optionEl.selected = true;
                    }
                    selectEl.appendChild(optionEl);
                });

                selectEl.addEventListener('change', () => {
                    if (!canEditAdherence()) return;
                    panelTeamAdherence[team].status = selectEl.value;
                    itemEl.className = `team-adherence-item is-selected team-item-status-${selectEl.value}`;
                    selectEl.className = `team-status-select status-select-${selectEl.value}`;
                    updateConsolidatedStatusUI();
                    saveAdherenceData();
                });

                rowEl.appendChild(selectEl);
            } else {
                const unassignedSpan = document.createElement('span');
                unassignedSpan.className = 'team-unassigned-label';
                unassignedSpan.textContent = 'Não atribuído';
                rowEl.appendChild(unassignedSpan);
            }

            checkbox.addEventListener('change', () => {
                if (!canEditAdherence()) return;
                if (checkbox.checked) {
                    const hadNoTeams = Object.keys(panelTeamAdherence).length === 0;
                    const initialStatus = hadNoTeams && panelManualStatus !== 'nao_avaliado'
                        ? panelManualStatus
                        : 'nao_avaliado';
                    panelTeamAdherence[team] = {
                        status: initialStatus,
                        observation: ''
                    };
                } else {
                    const prevConsolidated = computeConsolidatedStatus(panelTeamAdherence, panelManualStatus);
                    delete panelTeamAdherence[team];
                    if (Object.keys(panelTeamAdherence).length === 0) {
                        panelManualStatus = prevConsolidated;
                    }
                }
                renderTeamAdherenceControls();
                updateConsolidatedStatusUI();
                saveAdherenceData();
            });

            itemEl.appendChild(rowEl);

            if (isAssigned) {
                const obsBox = document.createElement('div');
                obsBox.className = 'team-observation-box';

                const obsTextarea = document.createElement('textarea');
                obsTextarea.className = 'team-observation-textarea';
                obsTextarea.maxLength = 255;
                obsTextarea.rows = 2;
                obsTextarea.disabled = !canEdit;
                obsTextarea.placeholder = canEdit
                    ? `Observação de ${team} (máx. 255 caracteres)...`
                    : `Sem observação registrada para ${team}.`;
                obsTextarea.value = teamObs;

                const obsFooter = document.createElement('div');
                obsFooter.className = 'team-observation-footer';

                const obsCounter = document.createElement('span');
                obsCounter.className = 'observation-counter';
                obsCounter.textContent = `${teamObs.length}/255`;

                const obsFeedback = document.createElement('span');
                obsFeedback.className = 'save-feedback';

                obsTextarea.addEventListener('input', () => {
                    if (!canEditAdherence()) return;
                    const val = obsTextarea.value.slice(0, 255);
                    panelTeamAdherence[team].observation = val;
                    obsCounter.textContent = `${val.length}/255`;
                    scheduleObservationSave(obsFeedback);
                });

                obsTextarea.addEventListener('blur', () => {
                    if (!canEditAdherence()) return;
                    flushPendingObservationSave(obsFeedback);
                });

                obsFooter.append(obsCounter, obsFeedback);
                obsBox.append(obsTextarea, obsFooter);
                itemEl.appendChild(obsBox);
            }

            detailTeamsContainer.appendChild(itemEl);
        });
    }

    function updateObservationCounter() {
        const len = detailObservation.value.length;
        observationCounter.textContent = `${len}/255`;
    }

    function hasUnsavedObservationChanges() {
        if (!canEditAdherence() || !currentDetailItem || !currentDetailTactic) return false;
        const saved = getAdherenceRecord(currentDetailTactic.id, currentDetailItem.technique_id);

        const currentGeneralObs = detailObservation.value.slice(0, 255);
        const savedGeneralObs = (saved.observation || '').slice(0, 255);
        if (currentGeneralObs !== savedGeneralObs) {
            return true;
        }

        const savedTeams = saved.team_adherence || {};
        for (const [team, data] of Object.entries(panelTeamAdherence)) {
            const curObs = (data.observation || '').slice(0, 255);
            const prevObs = (savedTeams[team]?.observation || '').slice(0, 255);
            if (curObs !== prevObs) {
                return true;
            }
        }
        return false;
    }

    function scheduleObservationSave(feedbackEl) {
        if (observationSaveTimer) {
            clearTimeout(observationSaveTimer);
        }
        pendingObservationFeedbackEl = feedbackEl;
        observationSaveTimer = setTimeout(() => {
            observationSaveTimer = null;
            flushPendingObservationSave(feedbackEl);
        }, 600);
    }

    function flushPendingObservationSave(feedbackEl = pendingObservationFeedbackEl || observationSaveFeedback) {
        if (observationSaveTimer) {
            clearTimeout(observationSaveTimer);
            observationSaveTimer = null;
        }
        pendingObservationFeedbackEl = null;

        if (!canEditAdherence() || !currentDetailItem || !currentDetailTactic) return;
        if (hasUnsavedObservationChanges()) {
            saveAdherenceData({ skipRenderMatrix: true, feedbackEl });
        }
    }

    function openDetailPanel(tactic, item) {
        flushPendingObservationSave();

        currentDetailItem = item;
        currentDetailTactic = tactic;

        const adData = getAdherenceRecord(tactic.id, item.technique_id);
        panelTeamAdherence = cloneTeamAdherence(adData.team_adherence);
        panelManualStatus = adData.status || 'nao_avaliado';

        detailObservation.value = (adData.observation || '').slice(0, 255);
        updateObservationCounter();

        adherenceFeedback.textContent = '';
        observationSaveFeedback.textContent = '';

        applyPanelEditPermissions();
        renderTeamAdherenceControls();
        updateConsolidatedStatusUI();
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
        if (!canEditAdherence() || !currentDetailItem || !currentDetailTactic) return;

        const techId = currentDetailItem.technique_id;
        const tacticId = currentDetailTactic.id;
        const key = `${tacticId}_${techId}`;
        const teamSnapshot = cloneTeamAdherence(panelTeamAdherence);
        const manualStatusSnapshot = panelManualStatus;
        const observationSnapshot = detailObservation.value.slice(0, 255);
        const consolidatedSnapshot = computeConsolidatedStatus(teamSnapshot, manualStatusSnapshot);
        const teamsCsvSnapshot = getOrderedTeamNames(teamSnapshot).join(',');

        const isSamePanelOpen = () =>
            currentDetailItem &&
            currentDetailTactic &&
            currentDetailItem.technique_id === techId &&
            currentDetailTactic.id === tacticId;

        if (feedbackEl && isSamePanelOpen()) {
            feedbackEl.textContent = 'Salvando...';
            feedbackEl.style.color = '#666';
        }

        try {
            const response = await fetch('/api/adherence', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    tactic_id: tacticId,
                    technique_id: techId,
                    status: consolidatedSnapshot,
                    teams: teamsCsvSnapshot,
                    observation: observationSnapshot,
                    team_adherence: teamSnapshot
                })
            });

            if (response.ok) {
                const savedData = await response.json();
                adherenceMap.set(key, {
                    status: savedData.status || consolidatedSnapshot,
                    teams: savedData.teams !== undefined ? savedData.teams : teamsCsvSnapshot,
                    observation: savedData.observation !== undefined ? savedData.observation : observationSnapshot,
                    team_adherence: cloneTeamAdherence(savedData.team_adherence || teamSnapshot)
                });

                if (feedbackEl && isSamePanelOpen()) {
                    feedbackEl.textContent = 'Salvo!';
                    feedbackEl.style.color = 'green';
                    setTimeout(() => {
                        if (feedbackEl.textContent === 'Salvo!') {
                            feedbackEl.textContent = '';
                        }
                    }, 2000);
                }

                if (!skipRenderMatrix) {
                    renderMatrix();
                }
            } else {
                const errPayload = await response.json().catch(() => ({}));
                if (response.status === 401 || response.status === 403) {
                    await fetchCurrentUser();
                    updateAuthUI();
                }
                if (feedbackEl && isSamePanelOpen()) {
                    feedbackEl.textContent = errPayload.error || 'Erro ao salvar';
                    feedbackEl.style.color = 'red';
                }
            }
        } catch (error) {
            console.error('Save error:', error);
            if (feedbackEl && isSamePanelOpen()) {
                feedbackEl.textContent = 'Erro de conexão';
                feedbackEl.style.color = 'red';
            }
        }
    }

    detailAdherence.addEventListener('change', () => {
        if (!canEditAdherence()) return;
        panelManualStatus = detailAdherence.value;
        saveAdherenceData();
    });

    detailObservation.addEventListener('input', () => {
        if (!canEditAdherence()) return;
        updateObservationCounter();
        scheduleObservationSave(observationSaveFeedback);
    });
    detailObservation.addEventListener('blur', () => {
        if (!canEditAdherence()) return;
        flushPendingObservationSave(observationSaveFeedback);
    });

    // Filters
    statusFilter.addEventListener('change', (e) => {
        currentStatusFilter = e.target.value;
        renderMatrix();
    });

    teamFilter.addEventListener('change', (e) => {
        currentTeamFilter = e.target.value;
        renderMatrix();
    });

    onlyNewBtn.addEventListener('click', () => {
        onlyShowNew = !onlyShowNew;
        onlyNewBtn.classList.toggle('active', onlyShowNew);
        renderMatrix();
    });

    // Quick Login Modal
    function openLoginModal() {
        loginErrorMsg.style.display = 'none';
        loginErrorMsg.textContent = '';
        loginPasswordInput.value = '';
        loginModalOverlay.style.display = 'flex';
        loginEmailInput.focus();
    }

    function closeLoginModal() {
        loginModalOverlay.style.display = 'none';
    }

    openLoginBtn.addEventListener('click', openLoginModal);
    readonlyLoginBtn.addEventListener('click', openLoginModal);
    closeLoginModalBtn.addEventListener('click', closeLoginModal);
    loginModalOverlay.addEventListener('click', (e) => {
        if (e.target === loginModalOverlay) closeLoginModal();
    });

    quickLoginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        loginErrorMsg.style.display = 'none';
        try {
            const resp = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    email: loginEmailInput.value.trim(),
                    password: loginPasswordInput.value
                })
            });
            const data = await resp.json();
            if (!resp.ok) {
                loginErrorMsg.textContent = data.error || 'Falha ao autenticar.';
                loginErrorMsg.style.display = 'block';
                return;
            }
            currentUser = data.user;
            closeLoginModal();
            updateAuthUI();
        } catch {
            loginErrorMsg.textContent = 'Erro de conexão com o servidor.';
            loginErrorMsg.style.display = 'block';
        }
    });

    headerLogoutBtn.addEventListener('click', async () => {
        flushPendingObservationSave();
        await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
        currentUser = null;
        forceChangePwForm.reset();
        updateAuthUI();
    });

    [modalCurrentPw, modalNewPw, modalConfirmPw].forEach(input => {
        input.addEventListener('input', updateModalPasswordValidation);
    });

    modalPwLogoutBtn.addEventListener('click', async () => {
        await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
        currentUser = null;
        forceChangePwForm.reset();
        updateAuthUI();
    });

    forceChangePwForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        modalPwError.style.display = 'none';
        modalPwSubmitBtn.disabled = true;
        try {
            const resp = await fetch('/api/auth/change-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    currentPassword: modalCurrentPw.value,
                    newPassword: modalNewPw.value,
                    confirmPassword: modalConfirmPw.value
                })
            });
            const data = await resp.json();
            if (!resp.ok) {
                modalPwError.textContent = data.error || 'Não foi possível alterar a senha.';
                modalPwError.style.display = 'block';
                updateModalPasswordValidation();
                return;
            }
            currentUser = data.user;
            forceChangePwForm.reset();
            updateAuthUI();
        } catch {
            modalPwError.textContent = 'Erro de conexão com o servidor.';
            modalPwError.style.display = 'block';
            updateModalPasswordValidation();
        }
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

    initApp();
});
