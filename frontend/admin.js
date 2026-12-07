document.addEventListener('DOMContentLoaded', () => {
    const STATUS_LABELS = {
        aderente: '🟢 Aderente',
        parcial: '🟡 Parcialmente aderente',
        nao_aderente: '🔴 Não aderente',
        implantacao: '🔵 Em implantação',
        nao_aplicavel: '⚪ Não aplicável',
        nao_avaliado: 'Não Avaliado'
    };

    const authScreen = document.getElementById('auth-screen');
    const forcePasswordScreen = document.getElementById('force-password-screen');
    const forcePwUserInfo = document.getElementById('force-pw-user-info');
    const forcePasswordForm = document.getElementById('force-password-form');
    const forceCurrentPw = document.getElementById('force-current-pw');
    const forceNewPw = document.getElementById('force-new-pw');
    const forceConfirmPw = document.getElementById('force-confirm-pw');
    const forcePwMatchHint = document.getElementById('force-pw-match-hint');
    const forcePwError = document.getElementById('force-pw-error');
    const forcePwSubmitBtn = document.getElementById('force-pw-submit-btn');
    const forcePwLogoutBtn = document.getElementById('force-pw-logout-btn');
    const adminPwRulesList = document.getElementById('admin-pw-rules');
    const forbiddenScreen = document.getElementById('forbidden-screen');
    const forbiddenUserInfo = document.getElementById('forbidden-user-info');
    const forbiddenLogoutBtn = document.getElementById('forbidden-logout-btn');
    const adminApp = document.getElementById('admin-app');

    const adminLoginForm = document.getElementById('admin-login-form');
    const adminEmailInput = document.getElementById('admin-email');
    const adminPasswordInput = document.getElementById('admin-password');
    const authError = document.getElementById('auth-error');

    const adminVersionPill = document.getElementById('admin-version-pill');
    const adminUserBadge = document.getElementById('admin-user-badge');
    const adminLogoutBtn = document.getElementById('admin-logout-btn');

    // Sync controls
    const sourceUrlBox = document.getElementById('source-url-box');
    const sourceFileBox = document.getElementById('source-file-box');
    const stixUrlInput = document.getElementById('stix-url-input');
    const stixFileInput = document.getElementById('stix-file-input');
    const stixFileStatus = document.getElementById('stix-file-status');
    const retranslateChangedCheckbox = document.getElementById('retranslate-changed-checkbox');
    const btnPreviewSync = document.getElementById('btn-preview-sync');
    const btnApplySync = document.getElementById('btn-apply-sync');
    const syncStatusMsg = document.getElementById('sync-status-msg');
    const diffPreviewBox = document.getElementById('diff-preview-box');
    const diffTitle = document.getElementById('diff-title');
    const diffSourceTag = document.getElementById('diff-source-tag');
    const diffSummaryGrid = document.getElementById('diff-summary-grid');
    const diffDetailsContainer = document.getElementById('diff-details-container');
    const clearNewBtn = document.getElementById('clear-new-btn');

    // Users controls
    const createUserForm = document.getElementById('create-user-form');
    const userFormMsg = document.getElementById('user-form-msg');
    const usersTableBody = document.getElementById('users-table-body');

    // Translations controls
    const trSearchInput = document.getElementById('tr-search-input');
    const trOnlyNewCheckbox = document.getElementById('tr-only-new');
    const trOnlyMissingCheckbox = document.getElementById('tr-only-missing');
    const trCountLabel = document.getElementById('tr-count-label');
    const translationsList = document.getElementById('translations-list');

    // Deprecated controls
    const deprecatedList = document.getElementById('deprecated-list');
    const tabDepCount = document.getElementById('tab-dep-count');

    let currentUser = null;
    let uploadedStixJson = null;
    let uploadedFilename = '';
    let lastPreviewPayload = null;
    let cachedTranslations = [];

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function formatDateTime(isoStr) {
        if (!isoStr) return '—';
        const d = new Date(isoStr.includes('T') ? isoStr : isoStr.replace(' ', 'T') + 'Z');
        if (Number.isNaN(d.getTime())) return isoStr;
        return d.toLocaleString('pt-BR');
    }

    function showAlert(el, type, message) {
        el.className = `alert alert-${type}`;
        el.textContent = message;
        el.style.display = 'block';
    }

    function hideAlert(el) {
        el.style.display = 'none';
        el.textContent = '';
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

    function updateForcePasswordValidation() {
        const ruleLabels = {
            minLength: 'Mínimo de 8 caracteres',
            hasLower: 'Letra minúscula (a-z)',
            hasUpper: 'Letra maiúscula (A-Z)',
            hasNumber: 'Número (0-9)',
            hasSpecial: 'Caractere especial (!@#$%&*...)'
        };
        const { valid, checks } = evaluatePasswordStrength(forceNewPw.value);
        adminPwRulesList.querySelectorAll('li').forEach(li => {
            const key = li.dataset.rule;
            const ok = Boolean(checks[key]);
            li.classList.toggle('rule-ok', ok);
            li.textContent = `${ok ? '✓' : '✗'} ${ruleLabels[key]}`;
        });

        const hasConfirm = forceConfirmPw.value.length > 0;
        const matches = hasConfirm && forceNewPw.value === forceConfirmPw.value;
        if (!hasConfirm) {
            forcePwMatchHint.textContent = '';
        } else if (matches) {
            forcePwMatchHint.textContent = '✓ As senhas conferem.';
            forcePwMatchHint.style.color = '#166534';
        } else {
            forcePwMatchHint.textContent = '✗ As senhas não conferem.';
            forcePwMatchHint.style.color = '#991b1b';
        }

        forcePwSubmitBtn.disabled = !(valid && matches && forceCurrentPw.value.length > 0);
    }

    [forceCurrentPw, forceNewPw, forceConfirmPw].forEach(input => {
        input.addEventListener('input', updateForcePasswordValidation);
    });

    forcePasswordForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        hideAlert(forcePwError);
        forcePwSubmitBtn.disabled = true;
        try {
            const resp = await fetch('/api/auth/change-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    currentPassword: forceCurrentPw.value,
                    newPassword: forceNewPw.value,
                    confirmPassword: forceConfirmPw.value
                })
            });
            const data = await resp.json();
            if (!resp.ok) {
                showAlert(forcePwError, 'error', data.error || 'Não foi possível alterar a senha.');
                updateForcePasswordValidation();
                return;
            }
            forcePasswordForm.reset();
            updateForcePasswordValidation();
            await checkSession();
        } catch {
            showAlert(forcePwError, 'error', 'Erro de conexão com o servidor.');
            updateForcePasswordValidation();
        }
    });

    forcePwLogoutBtn.addEventListener('click', handleLogout);

    async function checkSession() {
        const resp = await fetch('/api/auth/me');
        const data = await resp.json();
        currentUser = data.authenticated ? data.user : null;

        if (!currentUser) {
            authScreen.style.display = 'flex';
            forcePasswordScreen.style.display = 'none';
            forbiddenScreen.style.display = 'none';
            adminApp.style.display = 'none';
            return;
        }

        if (currentUser.must_change_password) {
            authScreen.style.display = 'none';
            forcePasswordScreen.style.display = 'flex';
            forbiddenScreen.style.display = 'none';
            adminApp.style.display = 'none';
            forcePwUserInfo.textContent = `${currentUser.name} (${currentUser.email})`;
            hideAlert(forcePwError);
            updateForcePasswordValidation();
            return;
        }

        if (currentUser.role !== 'ADM') {
            authScreen.style.display = 'none';
            forcePasswordScreen.style.display = 'none';
            forbiddenScreen.style.display = 'flex';
            adminApp.style.display = 'none';
            forbiddenUserInfo.textContent = `${currentUser.name} (${currentUser.email})`;
            return;
        }

        authScreen.style.display = 'none';
        forcePasswordScreen.style.display = 'none';
        forbiddenScreen.style.display = 'none';
        adminApp.style.display = 'block';
        adminUserBadge.textContent = `🛡️ ${currentUser.name} (ADM)`;

        await Promise.all([
            loadOverview(),
            loadUsers(),
            loadTranslations(),
            loadDeprecated()
        ]);
    }

    // Login / Logout
    adminLoginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        hideAlert(authError);
        try {
            const resp = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    email: adminEmailInput.value.trim(),
                    password: adminPasswordInput.value
                })
            });
            const data = await resp.json();
            if (!resp.ok) {
                showAlert(authError, 'error', data.error || 'Credenciais inválidas.');
                return;
            }
            adminPasswordInput.value = '';
            await checkSession();
        } catch {
            showAlert(authError, 'error', 'Erro de conexão com o servidor.');
        }
    });

    async function handleLogout() {
        await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
        currentUser = null;
        await checkSession();
    }

    adminLogoutBtn.addEventListener('click', handleLogout);
    forbiddenLogoutBtn.addEventListener('click', handleLogout);

    // Tabs Navigation
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const tabId = btn.dataset.tab;
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b === btn));
            document.querySelectorAll('.tab-panel').forEach(p => {
                p.classList.toggle('active', p.id === `tab-${tabId}`);
            });
        });
    });

    // Source mode toggle (URL vs Upload local)
    document.querySelectorAll('input[name="stix-source-mode"]').forEach(radio => {
        radio.addEventListener('change', () => {
            const mode = document.querySelector('input[name="stix-source-mode"]:checked').value;
            sourceUrlBox.style.display = mode === 'url' ? 'flex' : 'none';
            sourceFileBox.style.display = mode === 'file' ? 'flex' : 'none';
            lastPreviewPayload = null;
            btnApplySync.disabled = true;
            diffPreviewBox.style.display = 'none';
        });
    });

    stixFileInput.addEventListener('change', async () => {
        const file = stixFileInput.files[0];
        uploadedStixJson = null;
        uploadedFilename = '';
        lastPreviewPayload = null;
        btnApplySync.disabled = true;
        if (!file) {
            stixFileStatus.textContent = '';
            return;
        }
        try {
            const text = await file.text();
            uploadedStixJson = JSON.parse(text);
            uploadedFilename = file.name;
            const count = Array.isArray(uploadedStixJson.objects) ? uploadedStixJson.objects.length : 0;
            stixFileStatus.textContent = `Arquivo carregado: ${file.name} (${count} objetos STIX).`;
        } catch {
            stixFileStatus.textContent = 'Erro: arquivo não é um JSON válido.';
        }
    });

    function buildSyncRequestBody() {
        const mode = document.querySelector('input[name="stix-source-mode"]:checked').value;
        if (mode === 'file') {
            if (!uploadedStixJson) {
                throw new Error('Selecione um arquivo STIX .json válido primeiro.');
            }
            return {
                stixJson: uploadedStixJson,
                filename: uploadedFilename,
                retranslateChangedDescriptions: retranslateChangedCheckbox.checked
            };
        }
        const url = stixUrlInput.value.trim();
        if (!url) {
            throw new Error('Informe a URL do arquivo STIX JSON.');
        }
        return {
            url,
            retranslateChangedDescriptions: retranslateChangedCheckbox.checked
        };
    }

    // Overview & Version History
    async function loadOverview() {
        const resp = await fetch('/api/admin/overview');
        if (!resp.ok) return;
        const data = await resp.json();

        const ver = data.currentVersion ? data.currentVersion.version : '1.1';
        adminVersionPill.textContent = `v${ver}`;
        document.getElementById('stat-version').textContent = `v${ver}`;
        document.getElementById('stat-tactics').textContent = String(data.stats.activeTactics);
        document.getElementById('stat-techniques').textContent = String(data.stats.activeTechniques);
        document.getElementById('stat-new').textContent = String(data.stats.newLinks);
        document.getElementById('stat-deprecated').textContent = String(data.stats.deprecatedTechniques);
        tabDepCount.textContent = String(data.stats.deprecatedTechniques);

        clearNewBtn.style.display = (data.stats.newLinks > 0 || data.stats.newTechniques > 0 || data.stats.newTactics > 0)
            ? 'inline-block'
            : 'none';

        const tbody = document.getElementById('versions-history-body');
        tbody.innerHTML = '';
        (data.history || []).forEach(h => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>v${escapeHtml(h.version)}</strong></td>
                <td>${escapeHtml(h.source)}</td>
                <td>${escapeHtml(h.applied_by || '—')}</td>
                <td>${escapeHtml(formatDateTime(h.applied_at))}</td>
                <td>${h.backup_file ? `<code>${escapeHtml(h.backup_file)}</code>` : '<span class="muted">Baseline</span>'}</td>
                <td>${h.is_current ? '<span class="pill-adm">Vigente</span>' : '<span class="pill-neutral">Anterior</span>'}</td>
            `;
            tbody.appendChild(tr);
        });
    }

    clearNewBtn.addEventListener('click', async () => {
        const resp = await fetch('/api/admin/clear-new-flags', { method: 'POST' });
        const data = await resp.json();
        if (resp.ok) {
            showAlert(syncStatusMsg, 'success', data.message);
            await Promise.all([loadOverview(), loadTranslations()]);
        } else {
            showAlert(syncStatusMsg, 'error', data.error || 'Erro ao limpar destaques.');
        }
    });

    // Step 1: Preview Diff
    btnPreviewSync.addEventListener('click', async () => {
        hideAlert(syncStatusMsg);
        diffPreviewBox.style.display = 'none';
        btnApplySync.disabled = true;

        let body;
        try {
            body = buildSyncRequestBody();
        } catch (err) {
            showAlert(syncStatusMsg, 'error', err.message);
            return;
        }

        btnPreviewSync.disabled = true;
        btnPreviewSync.textContent = 'Analisando STIX...';

        try {
            const resp = await fetch('/api/admin/sync/preview', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            });
            const data = await resp.json();
            if (!resp.ok) {
                showAlert(syncStatusMsg, 'error', data.error || 'Erro ao simular atualização.');
                return;
            }

            lastPreviewPayload = body;
            renderDiffPreview(data.source, data.diff);
            btnApplySync.disabled = false;
        } catch (err) {
            showAlert(syncStatusMsg, 'error', `Erro de conexão: ${err.message}`);
        } finally {
            btnPreviewSync.disabled = false;
            btnPreviewSync.textContent = '1. Simular e Analisar Diferenças (Dry-Run)';
        }
    });

    function renderDiffPreview(source, diff) {
        const c = diff.counts;
        diffTitle.textContent = `Simulação: v${diff.currentVersion} → v${diff.targetVersion}`;
        diffSourceTag.textContent = source;

        diffSummaryGrid.innerHTML = `
            <div class="diff-metric metric-new"><strong>+${c.newTechniques}</strong><span>Novas Técnicas / Subtécnicas</span></div>
            <div class="diff-metric metric-new"><strong>+${c.newTacticLinks}</strong><span>Novos Vínculos Tática–Técnica</span></div>
            <div class="diff-metric metric-info"><strong>${c.renamedTechniques}</strong><span>Renomeadas</span></div>
            <div class="diff-metric metric-info"><strong>${c.descriptionChangedTechniques}</strong><span>Descrições Alteradas</span></div>
            <div class="diff-metric metric-dep"><strong>${c.removedTechniques}</strong><span>Descontinuadas (${c.removedWithAdherence} c/ dados preservados)</span></div>
            <div class="diff-metric"><strong>${c.targetTechniques}</strong><span>Total na v${escapeHtml(diff.targetVersion)}</span></div>
        `;

        const sections = [];

        if (diff.newTactics.length > 0) {
            sections.push(`
                <details open>
                    <summary>✨ Novas Táticas (${diff.newTactics.length})</summary>
                    <ul class="diff-list">${diff.newTactics.map(t => `<li><strong>${escapeHtml(t.tactic_id)}</strong> — ${escapeHtml(t.name)}</li>`).join('')}</ul>
                </details>
            `);
        }

        if (diff.newTechniques.length > 0) {
            sections.push(`
                <details open>
                    <summary>✨ Novas Técnicas e Subtécnicas (${diff.newTechniques.length})</summary>
                    <ul class="diff-list">${diff.newTechniques.map(t => `<li><strong>${escapeHtml(t.technique_id)}</strong> — ${escapeHtml(t.name)} <span class="muted">(${escapeHtml(t.tactic_ids.join(', '))})</span></li>`).join('')}</ul>
                </details>
            `);
        }

        if (diff.newTacticLinks.length > 0) {
            sections.push(`
                <details open>
                    <summary>🔗 Técnicas Existentes com Nova Tática (${diff.newTacticLinks.length})</summary>
                    <ul class="diff-list">${diff.newTacticLinks.map(l => `<li><strong>${escapeHtml(l.technique_id)}</strong> (${escapeHtml(l.technique_name)}) → nova tática <strong>${escapeHtml(l.tactic_id)} (${escapeHtml(l.tactic_name)})</strong></li>`).join('')}</ul>
                </details>
            `);
        }

        if (diff.removedTechniques.length > 0) {
            sections.push(`
                <details open>
                    <summary>🗂️ Técnicas Descontinuadas — serão ocultadas na matriz e preservadas no Histórico (${diff.removedTechniques.length})</summary>
                    <ul class="diff-list">${diff.removedTechniques.map(t => {
                        const adInfo = t.has_adherence
                            ? ` — <strong style="color:#166534;">Dados preservados</strong> (${t.adherence_records} registro(s), times: ${escapeHtml(t.teams.join(', ') || 'sem time')})`
                            : ' — sem avaliações gravadas';
                        return `<li><strong>${escapeHtml(t.technique_id)}</strong> — ${escapeHtml(t.name)}${adInfo}</li>`;
                    }).join('')}</ul>
                </details>
            `);
        }

        if (diff.renamedTechniques.length > 0) {
            sections.push(`
                <details>
                    <summary>✏️ Técnicas Renomeadas (${diff.renamedTechniques.length}) — nomes PT-BR existentes serão preservados</summary>
                    <ul class="diff-list">${diff.renamedTechniques.map(r => `<li><strong>${escapeHtml(r.technique_id)}</strong>: "${escapeHtml(r.old_name)}" → "${escapeHtml(r.new_name)}"</li>`).join('')}</ul>
                </details>
            `);
        }

        if (diff.descriptionChangedTechniques.length > 0) {
            sections.push(`
                <details>
                    <summary>📝 Descrições Alteradas pela MITRE (${diff.descriptionChangedTechniques.length})</summary>
                    <ul class="diff-list">${diff.descriptionChangedTechniques.map(d => `<li><strong>${escapeHtml(d.technique_id)}</strong> — ${escapeHtml(d.name)}</li>`).join('')}</ul>
                </details>
            `);
        }

        if (sections.length === 0) {
            sections.push('<p class="muted">Nenhuma diferença estrutural encontrada em relação à versão vigente.</p>');
        }

        diffDetailsContainer.innerHTML = sections.join('');
        diffPreviewBox.style.display = 'flex';
    }

    // Step 2: Apply Sync
    btnApplySync.addEventListener('click', async () => {
        if (!lastPreviewPayload) return;
        const body = {
            ...lastPreviewPayload,
            retranslateChangedDescriptions: retranslateChangedCheckbox.checked
        };

        btnApplySync.disabled = true;
        btnPreviewSync.disabled = true;
        btnApplySync.textContent = 'Criando backup, atualizando e traduzindo...';
        showAlert(syncStatusMsg, 'info', 'Atualização em andamento: gerando backup automático do SQLite, aplicando catálogo e traduzindo novidades para PT-BR. Aguarde...');

        try {
            const resp = await fetch('/api/admin/sync/apply', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            });
            const data = await resp.json();
            if (!resp.ok) {
                showAlert(syncStatusMsg, 'error', data.error || 'Erro ao aplicar atualização.');
                btnApplySync.disabled = false;
                return;
            }

            const tr = data.summary?.translationReport || {};
            const failedNote = tr.failedTechniques && tr.failedTechniques.length > 0
                ? ` (${tr.failedTechniques.length} item(ns) ficaram pendentes de tradução manual na aba Traduções PT-BR).`
                : '';

            showAlert(
                syncStatusMsg,
                'success',
                `${data.message} Backup: ${data.backupFile}. Traduções: ${tr.namesTranslated || 0} nomes, ${tr.descriptionsTranslated || 0} novas descrições, ${tr.descriptionsRetranslated || 0} descrições re-traduzidas.${failedNote}`
            );

            lastPreviewPayload = null;
            diffPreviewBox.style.display = 'none';
            await Promise.all([loadOverview(), loadTranslations(), loadDeprecated()]);
        } catch (err) {
            showAlert(syncStatusMsg, 'error', `Erro ao aplicar atualização: ${err.message}`);
            btnApplySync.disabled = false;
        } finally {
            btnPreviewSync.disabled = false;
            btnApplySync.textContent = '2. Confirmar Atualização, Backup e Tradução';
        }
    });

    // Users Management
    async function loadUsers() {
        const resp = await fetch('/api/admin/users');
        if (!resp.ok) return;
        const data = await resp.json();
        usersTableBody.innerHTML = '';

        (data.users || []).forEach(user => {
            const isSelf = currentUser && user.id === currentUser.id;
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${escapeHtml(user.name)}</strong> ${isSelf ? '<span class="pill-neutral">Você</span>' : ''}</td>
                <td>${escapeHtml(user.email)}</td>
                <td><span class="${user.role === 'ADM' ? 'pill-adm' : 'pill-user'}">${escapeHtml(user.role)}</span></td>
                <td>
                    ${user.active ? '🟢 Ativo' : '⚪ Inativo'}
                    ${user.must_change_password ? '<span class="pill-pending">🔑 1º acesso pendente</span>' : ''}
                </td>
                <td class="user-actions"></td>
            `;

            const actionsCell = tr.querySelector('.user-actions');

            const roleBtn = document.createElement('button');
            roleBtn.type = 'button';
            roleBtn.className = 'btn btn-secondary btn-sm';
            roleBtn.textContent = user.role === 'ADM' ? 'Tornar User_Comum' : 'Promover a ADM';
            roleBtn.disabled = isSelf;
            roleBtn.addEventListener('click', async () => {
                const nextRole = user.role === 'ADM' ? 'User_Comum' : 'ADM';
                await updateUser(user.id, { role: nextRole });
            });

            const toggleActiveBtn = document.createElement('button');
            toggleActiveBtn.type = 'button';
            toggleActiveBtn.className = 'btn btn-secondary btn-sm';
            toggleActiveBtn.textContent = user.active ? 'Desativar' : 'Ativar';
            toggleActiveBtn.disabled = isSelf;
            toggleActiveBtn.addEventListener('click', async () => {
                await updateUser(user.id, { active: !user.active });
            });

            const resetPwBtn = document.createElement('button');
            resetPwBtn.type = 'button';
            resetPwBtn.className = 'btn btn-secondary btn-sm';
            resetPwBtn.textContent = 'Alterar Senha';
            resetPwBtn.addEventListener('click', async () => {
                const newPw = window.prompt(`Nova senha para ${user.name} (mínimo 6 caracteres):`);
                if (!newPw) return;
                if (newPw.length < 6) {
                    showAlert(userFormMsg, 'error', 'A senha deve ter no mínimo 6 caracteres.');
                    return;
                }
                await updateUser(user.id, { password: newPw });
            });

            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'btn btn-danger-outline';
            delBtn.textContent = 'Excluir';
            delBtn.disabled = isSelf;
            delBtn.addEventListener('click', async () => {
                if (!window.confirm(`Deseja realmente excluir o usuário ${user.name} (${user.email})?`)) return;
                const respDel = await fetch(`/api/admin/users/${user.id}`, { method: 'DELETE' });
                const dataDel = await respDel.json();
                if (respDel.ok) {
                    showAlert(userFormMsg, 'success', dataDel.message);
                    await loadUsers();
                } else {
                    showAlert(userFormMsg, 'error', dataDel.error || 'Erro ao excluir usuário.');
                }
            });

            actionsCell.append(roleBtn, toggleActiveBtn, resetPwBtn, delBtn);
            usersTableBody.appendChild(tr);
        });
    }

    async function updateUser(id, payload) {
        const resp = await fetch(`/api/admin/users/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await resp.json();
        if (resp.ok) {
            showAlert(userFormMsg, 'success', data.message);
            await loadUsers();
        } else {
            showAlert(userFormMsg, 'error', data.error || 'Erro ao atualizar usuário.');
        }
    }

    createUserForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        hideAlert(userFormMsg);

        const payload = {
            name: document.getElementById('new-user-name').value.trim(),
            email: document.getElementById('new-user-email').value.trim(),
            password: document.getElementById('new-user-password').value,
            role: document.getElementById('new-user-role').value
        };

        const resp = await fetch('/api/admin/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await resp.json();
        if (!resp.ok) {
            showAlert(userFormMsg, 'error', data.error || 'Erro ao cadastrar usuário.');
            return;
        }

        createUserForm.reset();
        showAlert(userFormMsg, 'success', data.message);
        await loadUsers();
    });

    // Translations Management
    async function loadTranslations() {
        const resp = await fetch('/api/admin/translations');
        if (!resp.ok) return;
        const data = await resp.json();
        cachedTranslations = data.items || [];
        renderTranslationsList();
    }

    function renderTranslationsList() {
        const q = trSearchInput.value.trim().toLowerCase();
        const onlyNew = trOnlyNewCheckbox.checked;
        const onlyMissing = trOnlyMissingCheckbox.checked;

        const filtered = cachedTranslations.filter(item => {
            if (onlyNew && !item.is_new) return false;
            if (onlyMissing && item.name_pt && item.description_pt) return false;
            if (q) {
                const hay = `${item.technique_id} ${item.name} ${item.name_pt}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });

        trCountLabel.textContent = `${filtered.length} de ${cachedTranslations.length} técnicas`;
        translationsList.innerHTML = '';

        if (filtered.length === 0) {
            translationsList.innerHTML = '<p class="muted">Nenhuma técnica encontrada com os filtros selecionados.</p>';
            return;
        }

        filtered.forEach(item => {
            const card = document.createElement('div');
            card.className = 'tr-card';

            const header = document.createElement('div');
            header.className = 'tr-card-header';
            header.innerHTML = `
                <div>
                    <strong>${escapeHtml(item.technique_id)}</strong> — ${escapeHtml(item.name)}
                    ${item.is_new ? `<span class="pill-new">NOVO v${escapeHtml(item.introduced_in_version)}</span>` : ''}
                </div>
                <span class="muted">Introduzida em v${escapeHtml(item.introduced_in_version)}</span>
            `;

            const origDesc = document.createElement('div');
            origDesc.className = 'tr-orig-desc';
            origDesc.textContent = item.description || '(Sem descrição em inglês)';

            const inputsWrap = document.createElement('div');
            inputsWrap.className = 'tr-inputs';

            const nameInput = document.createElement('input');
            nameInput.type = 'text';
            nameInput.placeholder = 'Nome em Português (PT-BR)';
            nameInput.value = item.name_pt || '';

            const descInput = document.createElement('textarea');
            descInput.rows = 3;
            descInput.placeholder = 'Descrição em Português (PT-BR)';
            descInput.value = item.description_pt || '';

            inputsWrap.append(nameInput, descInput);

            const footer = document.createElement('div');
            footer.className = 'tr-card-footer';

            const feedback = document.createElement('span');
            feedback.className = 'muted';

            const saveBtn = document.createElement('button');
            saveBtn.type = 'button';
            saveBtn.className = 'btn btn-primary btn-sm';
            saveBtn.textContent = 'Salvar Tradução';
            saveBtn.addEventListener('click', async () => {
                feedback.textContent = 'Salvando...';
                const resp = await fetch(`/api/admin/translations/${encodeURIComponent(item.technique_id)}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        name_pt: nameInput.value,
                        description_pt: descInput.value
                    })
                });
                const resData = await resp.json();
                if (resp.ok) {
                    item.name_pt = resData.name_pt;
                    item.description_pt = resData.description_pt;
                    feedback.textContent = 'Salvo com sucesso!';
                    feedback.style.color = '#166534';
                } else {
                    feedback.textContent = resData.error || 'Erro ao salvar.';
                    feedback.style.color = '#dc2626';
                }
            });

            footer.append(feedback, saveBtn);
            card.append(header, origDesc, inputsWrap, footer);
            translationsList.appendChild(card);
        });
    }

    trSearchInput.addEventListener('input', renderTranslationsList);
    trOnlyNewCheckbox.addEventListener('change', renderTranslationsList);
    trOnlyMissingCheckbox.addEventListener('change', renderTranslationsList);

    // Deprecated History
    async function loadDeprecated() {
        const resp = await fetch('/api/admin/deprecated');
        if (!resp.ok) return;
        const data = await resp.json();
        const items = data.items || [];
        deprecatedList.innerHTML = '';

        if (items.length === 0) {
            deprecatedList.innerHTML = '<p class="muted">Nenhuma técnica descontinuada até o momento.</p>';
            return;
        }

        items.forEach(item => {
            const card = document.createElement('div');
            card.className = 'dep-card';

            const header = document.createElement('div');
            header.className = 'dep-card-header';
            header.innerHTML = `
                <div>
                    <strong>${escapeHtml(item.technique_id)}</strong> — ${escapeHtml(item.name)}
                    ${item.name_pt ? `<span class="muted">(${escapeHtml(item.name_pt)})</span>` : ''}
                </div>
                <span class="pill-neutral">v${escapeHtml(item.introduced_in_version)} → descontinuada na v${escapeHtml(item.deprecated_in_version || '?')}</span>
            `;
            card.appendChild(header);

            if (item.records && item.records.length > 0) {
                item.records.forEach(rec => {
                    const recBox = document.createElement('div');
                    recBox.className = 'dep-record';

                    const teamEntries = Object.entries(rec.team_adherence || {});
                    const teamsHtml = teamEntries.length > 0
                        ? `<div class="dep-team-list">${teamEntries.map(([team, td]) => `
                            <div class="dep-team-item">
                                <strong>${escapeHtml(team)}:</strong>
                                <span class="status-chip status-${escapeHtml(td.status)}">${escapeHtml(STATUS_LABELS[td.status] || td.status)}</span>
                                ${td.observation ? `<span class="muted">— "${escapeHtml(td.observation)}"</span>` : ''}
                            </div>
                        `).join('')}</div>`
                        : '<span class="muted">Nenhum time atribuído.</span>';

                    recBox.innerHTML = `
                        <div>
                            <strong>Tática:</strong> ${escapeHtml(rec.tactic_id)} — ${escapeHtml(rec.tactic_name)}
                            ${rec.tactic_name_pt ? `(${escapeHtml(rec.tactic_name_pt)})` : ''}
                            &nbsp;|&nbsp;
                            <strong>Consolidado:</strong>
                            <span class="status-chip status-${escapeHtml(rec.status)}">${escapeHtml(STATUS_LABELS[rec.status] || rec.status)}</span>
                        </div>
                        ${rec.observation ? `<div><strong>Observação Geral:</strong> ${escapeHtml(rec.observation)}</div>` : ''}
                        ${teamsHtml}
                    `;
                    card.appendChild(recBox);
                });
            } else {
                const empty = document.createElement('p');
                empty.className = 'muted';
                empty.textContent = 'Sem registros de aderência vinculados.';
                card.appendChild(empty);
            }

            deprecatedList.appendChild(card);
        });
    }

    checkSession();
});
