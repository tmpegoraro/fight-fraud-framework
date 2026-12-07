const fs = require('fs');
const path = require('path');

const DEFAULT_TACTIC_TRANSLATIONS = {
    'Reconnaissance': 'Reconhecimento',
    'Resource Development': 'Desenvolvimento de Recursos',
    'Initial Access': 'Acesso Inicial',
    'Stealth': 'Ocultação',
    'Defense Impairment': 'Degradação de Defesas',
    'Positioning': 'Posicionamento',
    'Execution': 'Execução',
    'Monetization': 'Monetização'
};

function normalizeExternalUrl(url) {
    if (!url || typeof url !== 'string') return '';
    if (url.startsWith('https://ctid.mitre.org/fraud/techniques/')) {
        return url.replace(
            'https://ctid.mitre.org/fraud/techniques/',
            'https://ctid.mitre.org/fraud/#/technique/'
        );
    }
    return url;
}

function parseStixBundle(bundle) {
    if (!bundle || typeof bundle !== 'object' || !Array.isArray(bundle.objects)) {
        throw new Error('JSON STIX inválido: propriedade "objects" não encontrada ou inválida.');
    }

    const objects = bundle.objects;
    const collection = objects.find(o => o && o.type === 'x-mitre-collection') || {};
    const matrix = objects.find(o => o && o.type === 'x-mitre-matrix') || {};
    const version = String(collection.x_mitre_version || 'unknown').trim();

    // 1. Extrair táticas
    const tacticByStixId = new Map();
    const tacticByShortname = new Map();
    const rawTactics = [];

    for (const obj of objects) {
        if (!obj || obj.type !== 'x-mitre-tactic') continue;
        const extRef = (obj.external_references || []).find(e => e.source_name === 'mitre-f3')
            || (obj.external_references || []).find(e => e.external_id);
        const tacticId = extRef ? String(extRef.external_id).trim() : String(obj.id);
        const shortname = obj.x_mitre_shortname || String(obj.name || '').toLowerCase().replace(/\s+/g, '-');
        const tacticObj = {
            stix_id: obj.id,
            tactic_id: tacticId,
            name: obj.name || tacticId,
            shortname,
            description: obj.description || '',
            sort_order: 999
        };
        tacticByStixId.set(obj.id, tacticObj);
        tacticByShortname.set(shortname, tacticObj);
        rawTactics.push(tacticObj);
    }

    // Ordenação oficial via x-mitre-matrix.tactic_refs
    const tacticRefs = Array.isArray(matrix.tactic_refs) ? matrix.tactic_refs : [];
    tacticRefs.forEach((ref, idx) => {
        const t = tacticByStixId.get(ref);
        if (t) t.sort_order = idx;
    });

    rawTactics.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
    rawTactics.forEach((t, idx) => {
        t.sort_order = idx;
    });

    // 2. Extrair técnicas e subtécnicas
    const techniques = [];
    const tacticTechniques = [];
    const seenTechIds = new Set();

    for (const obj of objects) {
        if (!obj || obj.type !== 'attack-pattern') continue;
        const refs = Array.isArray(obj.external_references) ? obj.external_references : [];
        const f3Ref = refs.find(e => e.source_name === 'mitre-f3') || refs.find(e => e.external_id);
        const techId = f3Ref ? String(f3Ref.external_id).trim() : null;
        if (!techId || seenTechIds.has(techId)) continue;
        seenTechIds.add(techId);

        const sources = refs
            .map(e => normalizeExternalUrl(e.url))
            .filter(Boolean);

        const parentId = techId.includes('.') ? techId.split('.')[0] : '';
        const attackRef = (techId.startsWith('T') || techId.startsWith('TA')) ? techId : '';
        const platforms = Array.isArray(obj.x_mitre_platforms) ? obj.x_mitre_platforms.join(', ') : '';

        const tacticIdsSet = new Set();
        const phases = Array.isArray(obj.kill_chain_phases) ? obj.kill_chain_phases : [];
        for (const phase of phases) {
            const matchedTactic = tacticByShortname.get(phase.phase_name);
            if (matchedTactic) {
                tacticIdsSet.add(matchedTactic.tactic_id);
            }
        }
        const tacticIds = [...tacticIdsSet];

        techniques.push({
            technique_id: techId,
            name: obj.name || techId,
            parent_technique_id: parentId,
            description: obj.description || '',
            platforms,
            sources: sources.join(', '),
            attack_reference: attackRef,
            modified_at: obj.modified || '',
            tactic_ids: tacticIds
        });

        for (const tacticId of tacticIds) {
            tacticTechniques.push({
                tactic_id: tacticId,
                technique_id: techId
            });
        }
    }

    techniques.sort((a, b) => a.technique_id.localeCompare(b.technique_id));

    if (rawTactics.length === 0 || techniques.length === 0) {
        throw new Error('JSON STIX não contém táticas ou técnicas válidas do MITRE F3.');
    }

    return {
        version,
        tactics: rawTactics,
        techniques,
        tacticTechniques
    };
}

function normalizeFraudPtText(text) {
    if (!text) return '';
    return text
        .replace(/atores de fraude/g, 'fraudadores')
        .replace(/Atores de fraude/g, 'Fraudadores')
        .replace(/atores fraudulentos/g, 'fraudadores')
        .replace(/Atores fraudulentos/g, 'Fraudadores')
        .trim();
}

async function translateTextEnToPt(text, retries = 2) {
    if (!text || !text.trim()) return '';
    const cleaned = text.replace(/\u2011/g, '-').trim();
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=pt&dt=t&q=${encodeURIComponent(cleaned)}`;

    let lastErr = null;
    for (let attempt = 0; attempt <= retries; attempt++) {
        try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 10000);
            const resp = await fetch(url, {
                headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
                signal: controller.signal
            });
            clearTimeout(timer);

            if (!resp.ok) {
                throw new Error(`HTTP ${resp.status}`);
            }
            const data = await resp.json();
            if (!Array.isArray(data) || !Array.isArray(data[0])) {
                throw new Error('Formato de resposta de tradução inesperado');
            }
            const joined = data[0].map(part => (part && part[0]) ? part[0] : '').join('');
            return normalizeFraudPtText(joined);
        } catch (err) {
            lastErr = err;
            if (attempt < retries) {
                await new Promise(r => setTimeout(r, 600 * (attempt + 1)));
            }
        }
    }
    throw lastErr || new Error('Falha na tradução automática');
}

async function mapWithConcurrency(items, concurrency, fn) {
    const results = new Array(items.length);
    let idx = 0;
    async function worker() {
        while (idx < items.length) {
            const current = idx++;
            results[current] = await fn(items[current], current);
        }
    }
    const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
    await Promise.all(workers);
    return results;
}

function createDatabaseBackup(dbPath, targetVersion) {
    const backupsDir = path.join(path.dirname(dbPath), 'backups');
    fs.mkdirSync(backupsDir, { recursive: true });
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const safeVersion = String(targetVersion || 'unknown').replace(/[^a-zA-Z0-9._-]/g, '_');
    const filename = `database_pre_v${safeVersion}_${stamp}.sqlite`;
    const destPath = path.join(backupsDir, filename);
    fs.copyFileSync(dbPath, destPath);
    return { filename, fullPath: destPath };
}

function escapeCsvCell(value) {
    const str = String(value == null ? '' : value).replace(/"/g, '""');
    return `"${str}"`;
}

function exportActiveCatalogToCsv({ tactics, techniques, tacticTechniques, outputPaths }) {
    const tacticMap = new Map(tactics.map(t => [t.tactic_id, t]));
    const linksByTech = new Map();
    for (const link of tacticTechniques) {
        if (!linksByTech.has(link.technique_id)) linksByTech.set(link.technique_id, []);
        linksByTech.get(link.technique_id).push(link.tactic_id);
    }

    const header = [
        'tactic_id',
        'tactic_name',
        'technique_id',
        'technique_name',
        'parent_technique_id',
        'description',
        'attack_reference',
        'sources',
        'platforms'
    ].map(escapeCsvCell).join(',');

    const lines = [header];
    const sortedTechs = [...techniques].sort((a, b) => a.technique_id.localeCompare(b.technique_id));

    for (const tech of sortedTechs) {
        const tIds = linksByTech.get(tech.technique_id) || [];
        const tNames = tIds.map(id => (tacticMap.get(id) ? tacticMap.get(id).name : id));
        const row = [
            tIds.join(', '),
            tNames.join(', '),
            tech.technique_id,
            tech.name,
            tech.parent_technique_id || '',
            tech.description || '',
            tech.attack_reference || '',
            tech.sources || '',
            tech.platforms || ''
        ].map(escapeCsvCell).join(',');
        lines.push(row);
    }

    const csvContent = '\uFEFF' + lines.join('\r\n') + '\r\n';
    for (const outPath of outputPaths) {
        try {
            fs.writeFileSync(outPath, csvContent, 'utf8');
        } catch (err) {
            console.warn(`Aviso: não foi possível atualizar CSV em ${outPath}:`, err.message);
        }
    }
}

function createSyncService({ dbAll, dbGet, dbRun, enqueueWrite, dbPath, rootDir }) {
    async function seedBaselineCatalogIfEmpty() {
        const countRow = await dbGet(`SELECT COUNT(*) AS cnt FROM catalog_techniques`);
        if (countRow && countRow.cnt > 0) {
            return;
        }

        const stixV11Path = path.join(rootDir, 'public', 'f3-stix-v1.1.json');
        if (!fs.existsSync(stixV11Path)) {
            console.warn('Baseline STIX v1.1 não encontrado em:', stixV11Path);
            return;
        }

        const raw = JSON.parse(fs.readFileSync(stixV11Path, 'utf8'));
        const parsed = parseStixBundle(raw);

        await enqueueWrite(async () => {
            await dbRun('BEGIN TRANSACTION');
            try {
                for (const t of parsed.tactics) {
                    const namePt = DEFAULT_TACTIC_TRANSLATIONS[t.name] || '';
                    await dbRun(
                        `
                        INSERT OR REPLACE INTO catalog_tactics
                            (tactic_id, name, name_pt, shortname, description, sort_order, introduced_in_version, is_new, is_deprecated, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, CURRENT_TIMESTAMP)
                        `,
                        [t.tactic_id, t.name, namePt, t.shortname, t.description, t.sort_order, parsed.version]
                    );
                }

                for (const tech of parsed.techniques) {
                    await dbRun(
                        `
                        INSERT OR REPLACE INTO catalog_techniques
                            (technique_id, name, parent_technique_id, description, platforms, sources, attack_reference, introduced_in_version, updated_in_version, is_new, is_deprecated, deprecated_in_version, modified_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, 0, NULL, ?, CURRENT_TIMESTAMP)
                        `,
                        [
                            tech.technique_id,
                            tech.name,
                            tech.parent_technique_id,
                            tech.description,
                            tech.platforms,
                            tech.sources,
                            tech.attack_reference,
                            parsed.version,
                            tech.modified_at
                        ]
                    );
                }

                for (const link of parsed.tacticTechniques) {
                    await dbRun(
                        `
                        INSERT OR REPLACE INTO catalog_tactic_techniques
                            (tactic_id, technique_id, introduced_in_version, is_new, is_deprecated, deprecated_in_version)
                        VALUES (?, ?, ?, 0, 0, NULL)
                        `,
                        [link.tactic_id, link.technique_id, parsed.version]
                    );
                }

                const summary = {
                    tactics: parsed.tactics.length,
                    techniques: parsed.techniques.length,
                    links: parsed.tacticTechniques.length,
                    baseline: true
                };

                await dbRun(`UPDATE framework_versions SET is_current = 0`);
                await dbRun(
                    `
                    INSERT INTO framework_versions (version, source, applied_by, backup_file, summary_json, is_current)
                    VALUES (?, ?, 'system-baseline', NULL, ?, 1)
                    `,
                    [parsed.version, 'public/f3-stix-v1.1.json', JSON.stringify(summary)]
                );

                await dbRun('COMMIT');
                console.log(`Catálogo baseline F3 v${parsed.version} inicializado (${parsed.tactics.length} táticas, ${parsed.techniques.length} técnicas).`);
            } catch (err) {
                await dbRun('ROLLBACK').catch(() => {});
                throw err;
            }
        });
    }

    async function fetchStixFromUrl(url) {
        const parsedUrl = new URL(url);
        if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
            throw new Error('URL inválida: utilize protocolo http:// ou https://');
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 20000);
        try {
            const resp = await fetch(url, {
                headers: { 'User-Agent': 'MITRE-F3-Sicredi-Explorer/1.0' },
                signal: controller.signal
            });
            if (!resp.ok) {
                throw new Error(`Falha ao baixar STIX JSON (HTTP ${resp.status})`);
            }
            return await resp.json();
        } finally {
            clearTimeout(timer);
        }
    }

    async function analyzeDiff(parsedStix) {
        const [
            currentVersionRow,
            activeTactics,
            activeTechniques,
            activeLinks,
            adherenceRows,
            teamAdherenceRows
        ] = await Promise.all([
            dbGet(`SELECT version, applied_at FROM framework_versions WHERE is_current = 1 ORDER BY id DESC LIMIT 1`),
            dbAll(`SELECT * FROM catalog_tactics WHERE is_deprecated = 0`),
            dbAll(`SELECT * FROM catalog_techniques WHERE is_deprecated = 0`),
            dbAll(`SELECT * FROM catalog_tactic_techniques WHERE is_deprecated = 0`),
            dbAll(`SELECT tactic_id, technique_id, status, teams, observation FROM adherence_v2`),
            dbAll(`SELECT tactic_id, technique_id, team, status FROM adherence_team`)
        ]);

        const currentVersion = currentVersionRow ? currentVersionRow.version : '1.1';
        const activeTacticsMap = new Map(activeTactics.map(t => [t.tactic_id, t]));
        const activeTechsMap = new Map(activeTechniques.map(t => [t.technique_id, t]));
        const activeLinksSet = new Set(activeLinks.map(l => `${l.tactic_id}__${l.technique_id}`));

        const newTacticsMap = new Map(parsedStix.tactics.map(t => [t.tactic_id, t]));
        const newTechsMap = new Map(parsedStix.techniques.map(t => [t.technique_id, t]));
        const newLinksSet = new Set(parsedStix.tacticTechniques.map(l => `${l.tactic_id}__${l.technique_id}`));

        // Mapa de impacto de aderência por technique_id
        const adherenceByTech = new Map();
        for (const r of adherenceRows) {
            if (!adherenceByTech.has(r.technique_id)) {
                adherenceByTech.set(r.technique_id, []);
            }
            adherenceByTech.get(r.technique_id).push(r);
        }
        const teamsByTech = new Map();
        for (const r of teamAdherenceRows) {
            if (!teamsByTech.has(r.technique_id)) teamsByTech.set(r.technique_id, new Set());
            teamsByTech.get(r.technique_id).add(r.team);
        }

        const newTactics = parsedStix.tactics
            .filter(t => !activeTacticsMap.has(t.tactic_id))
            .map(t => ({ tactic_id: t.tactic_id, name: t.name }));

        const removedTactics = activeTactics
            .filter(t => !newTacticsMap.has(t.tactic_id))
            .map(t => ({ tactic_id: t.tactic_id, name: t.name }));

        const newTechniques = parsedStix.techniques
            .filter(t => !activeTechsMap.has(t.technique_id))
            .map(t => ({
                technique_id: t.technique_id,
                name: t.name,
                parent_technique_id: t.parent_technique_id,
                tactic_ids: t.tactic_ids
            }));

        const removedTechniques = activeTechniques
            .filter(t => !newTechsMap.has(t.technique_id))
            .map(t => {
                const adRows = adherenceByTech.get(t.technique_id) || [];
                const teamSet = teamsByTech.get(t.technique_id) || new Set();
                return {
                    technique_id: t.technique_id,
                    name: t.name,
                    has_adherence: adRows.length > 0,
                    adherence_records: adRows.length,
                    teams: [...teamSet],
                    statuses: [...new Set(adRows.map(r => r.status))]
                };
            });

        const renamedTechniques = [];
        const descriptionChangedTechniques = [];

        for (const newTech of parsedStix.techniques) {
            const oldTech = activeTechsMap.get(newTech.technique_id);
            if (!oldTech) continue;
            if (oldTech.name !== newTech.name) {
                renamedTechniques.push({
                    technique_id: newTech.technique_id,
                    old_name: oldTech.name,
                    new_name: newTech.name
                });
            }
            if ((oldTech.description || '') !== (newTech.description || '')) {
                descriptionChangedTechniques.push({
                    technique_id: newTech.technique_id,
                    name: newTech.name
                });
            }
        }

        const newTacticLinks = [];
        for (const link of parsedStix.tacticTechniques) {
            if (!activeTechsMap.has(link.technique_id)) continue; // já entra em newTechniques
            const key = `${link.tactic_id}__${link.technique_id}`;
            if (!activeLinksSet.has(key)) {
                const tInfo = newTacticsMap.get(link.tactic_id);
                const techInfo = newTechsMap.get(link.technique_id);
                newTacticLinks.push({
                    tactic_id: link.tactic_id,
                    tactic_name: tInfo ? tInfo.name : link.tactic_id,
                    technique_id: link.technique_id,
                    technique_name: techInfo ? techInfo.name : link.technique_id
                });
            }
        }

        const removedTacticLinks = [];
        for (const link of activeLinks) {
            if (!newTechsMap.has(link.technique_id)) continue; // já entra em removedTechniques
            const key = `${link.tactic_id}__${link.technique_id}`;
            if (!newLinksSet.has(key)) {
                const tInfo = activeTacticsMap.get(link.tactic_id);
                const techInfo = activeTechsMap.get(link.technique_id);
                removedTacticLinks.push({
                    tactic_id: link.tactic_id,
                    tactic_name: tInfo ? tInfo.name : link.tactic_id,
                    technique_id: link.technique_id,
                    technique_name: techInfo ? techInfo.name : link.technique_id
                });
            }
        }

        return {
            currentVersion,
            targetVersion: parsedStix.version,
            counts: {
                currentTactics: activeTactics.length,
                targetTactics: parsedStix.tactics.length,
                currentTechniques: activeTechniques.length,
                targetTechniques: parsedStix.techniques.length,
                newTactics: newTactics.length,
                removedTactics: removedTactics.length,
                newTechniques: newTechniques.length,
                removedTechniques: removedTechniques.length,
                removedWithAdherence: removedTechniques.filter(t => t.has_adherence).length,
                renamedTechniques: renamedTechniques.length,
                descriptionChangedTechniques: descriptionChangedTechniques.length,
                newTacticLinks: newTacticLinks.length,
                removedTacticLinks: removedTacticLinks.length
            },
            newTactics,
            removedTactics,
            newTechniques,
            removedTechniques,
            renamedTechniques,
            descriptionChangedTechniques,
            newTacticLinks,
            removedTacticLinks
        };
    }

    async function applyStixUpdate({
        parsedStix,
        sourceLabel,
        appliedBy,
        retranslateChangedDescriptions = false,
        skipTranslation = false
    }) {
        const diff = await analyzeDiff(parsedStix);

        // 1. Backup automático do SQLite antes de alterar qualquer tabela
        const backup = createDatabaseBackup(dbPath, parsedStix.version);

        // 2. Carrega traduções existentes para preservar 100% dos nomes PT-BR e descrições existentes
        const existingTranslationRows = await dbAll(`SELECT technique_id, name_pt, description_pt FROM translations`);
        const existingTranslations = new Map(
            existingTranslationRows.map(r => [r.technique_id, { name_pt: r.name_pt || '', description_pt: r.description_pt || '' }])
        );

        const existingTacticRows = await dbAll(`SELECT tactic_id, name_pt FROM catalog_tactics`);
        const existingTacticPt = new Map(existingTacticRows.map(r => [r.tactic_id, r.name_pt || '']));

        const newTechIdSet = new Set(diff.newTechniques.map(t => t.technique_id));
        const descChangedSet = new Set(diff.descriptionChangedTechniques.map(t => t.technique_id));
        const newTacticIdSet = new Set(diff.newTactics.map(t => t.tactic_id));
        const newLinkKeySet = new Set(diff.newTacticLinks.map(l => `${l.tactic_id}__${l.technique_id}`));

        // 3. Traduções automáticas (apenas o necessário, preservando nomes existentes)
        const tacticPtUpdates = new Map();
        const techTranslationsToUpsert = new Map();
        const translationReport = {
            namesTranslated: 0,
            descriptionsTranslated: 0,
            descriptionsRetranslated: 0,
            failedTechniques: [],
            skipped: Boolean(skipTranslation)
        };

        if (!skipTranslation) {
            // Táticas novas sem nome PT-BR
            for (const tactic of parsedStix.tactics) {
                const existingPt = existingTacticPt.get(tactic.tactic_id) || DEFAULT_TACTIC_TRANSLATIONS[tactic.name];
                if (existingPt) {
                    tacticPtUpdates.set(tactic.tactic_id, existingPt);
                } else {
                    try {
                        const pt = await translateTextEnToPt(tactic.name);
                        tacticPtUpdates.set(tactic.tactic_id, pt || tactic.name);
                    } catch {
                        tacticPtUpdates.set(tactic.tactic_id, tactic.name);
                    }
                }
            }

            // Técnicas que precisam de tradução
            const translationTasks = [];
            for (const tech of parsedStix.techniques) {
                const cur = existingTranslations.get(tech.technique_id) || { name_pt: '', description_pt: '' };
                const needName = !cur.name_pt;
                const needDesc = !cur.description_pt || (retranslateChangedDescriptions && descChangedSet.has(tech.technique_id));
                if (needName || needDesc) {
                    translationTasks.push({
                        tech,
                        existingNamePt: cur.name_pt,
                        existingDescPt: cur.description_pt,
                        needName,
                        needDesc,
                        isRetranslate: Boolean(cur.description_pt && retranslateChangedDescriptions && descChangedSet.has(tech.technique_id))
                    });
                }
            }

            await mapWithConcurrency(translationTasks, 4, async (task) => {
                let namePt = task.existingNamePt;
                let descPt = task.existingDescPt;
                let hadFailure = false;

                if (task.needName) {
                    try {
                        namePt = await translateTextEnToPt(task.tech.name);
                        if (namePt) translationReport.namesTranslated++;
                    } catch {
                        hadFailure = true;
                    }
                }

                if (task.needDesc && task.tech.description) {
                    try {
                        const translatedDesc = await translateTextEnToPt(task.tech.description);
                        if (translatedDesc) {
                            descPt = translatedDesc;
                            if (task.isRetranslate) translationReport.descriptionsRetranslated++;
                            else translationReport.descriptionsTranslated++;
                        }
                    } catch {
                        hadFailure = true;
                    }
                }

                if (hadFailure) {
                    translationReport.failedTechniques.push(task.tech.technique_id);
                }

                if (namePt || descPt) {
                    techTranslationsToUpsert.set(task.tech.technique_id, {
                        name_pt: namePt || '',
                        description_pt: descPt || ''
                    });
                }
            });
        } else {
            for (const tactic of parsedStix.tactics) {
                tacticPtUpdates.set(
                    tactic.tactic_id,
                    existingTacticPt.get(tactic.tactic_id) || DEFAULT_TACTIC_TRANSLATIONS[tactic.name] || tactic.name
                );
            }
        }

        // 4. Merge transacional no SQLite (NUNCA apaga adherence_v2 ou adherence_team!)
        const activeTacticIds = new Set(parsedStix.tactics.map(t => t.tactic_id));
        const activeTechIds = new Set(parsedStix.techniques.map(t => t.technique_id));
        const activeLinkKeys = new Set(parsedStix.tacticTechniques.map(l => `${l.tactic_id}__${l.technique_id}`));

        const summary = {
            fromVersion: diff.currentVersion,
            toVersion: parsedStix.version,
            counts: diff.counts,
            translationReport
        };

        await enqueueWrite(async () => {
            await dbRun('BEGIN TRANSACTION');
            try {
                // Limpa flags is_new da versão anterior para destacar apenas o que entrou nesta atualização
                await dbRun(`UPDATE catalog_tactics SET is_new = 0`);
                await dbRun(`UPDATE catalog_techniques SET is_new = 0`);
                await dbRun(`UPDATE catalog_tactic_techniques SET is_new = 0`);

                // Táticas
                const allPrevTactics = await dbAll(`SELECT tactic_id, introduced_in_version FROM catalog_tactics`);
                const prevTacticsMap = new Map(allPrevTactics.map(r => [r.tactic_id, r]));

                for (const tactic of parsedStix.tactics) {
                    const isNew = newTacticIdSet.has(tactic.tactic_id) ? 1 : 0;
                    const prev = prevTacticsMap.get(tactic.tactic_id);
                    const introducedIn = isNew ? parsedStix.version : (prev ? prev.introduced_in_version : parsedStix.version);
                    const namePt = tacticPtUpdates.get(tactic.tactic_id) || existingTacticPt.get(tactic.tactic_id) || DEFAULT_TACTIC_TRANSLATIONS[tactic.name] || '';

                    await dbRun(
                        `
                        INSERT INTO catalog_tactics
                            (tactic_id, name, name_pt, shortname, description, sort_order, introduced_in_version, is_new, is_deprecated, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, CURRENT_TIMESTAMP)
                        ON CONFLICT(tactic_id) DO UPDATE SET
                            name = excluded.name,
                            name_pt = CASE WHEN catalog_tactics.name_pt IS NOT NULL AND catalog_tactics.name_pt != '' THEN catalog_tactics.name_pt ELSE excluded.name_pt END,
                            shortname = excluded.shortname,
                            description = excluded.description,
                            sort_order = excluded.sort_order,
                            introduced_in_version = excluded.introduced_in_version,
                            is_new = excluded.is_new,
                            is_deprecated = 0,
                            updated_at = CURRENT_TIMESTAMP
                        `,
                        [tactic.tactic_id, tactic.name, namePt, tactic.shortname, tactic.description, tactic.sort_order, introducedIn, isNew]
                    );
                }

                for (const prev of allPrevTactics) {
                    if (!activeTacticIds.has(prev.tactic_id)) {
                        await dbRun(
                            `UPDATE catalog_tactics SET is_deprecated = 1, is_new = 0, updated_at = CURRENT_TIMESTAMP WHERE tactic_id = ?`,
                            [prev.tactic_id]
                        );
                    }
                }

                // Técnicas
                const allPrevTechs = await dbAll(`SELECT technique_id, introduced_in_version FROM catalog_techniques`);
                const prevTechsMap = new Map(allPrevTechs.map(r => [r.technique_id, r]));

                for (const tech of parsedStix.techniques) {
                    const isNew = newTechIdSet.has(tech.technique_id) ? 1 : 0;
                    const prev = prevTechsMap.get(tech.technique_id);
                    const introducedIn = isNew ? parsedStix.version : (prev ? prev.introduced_in_version : parsedStix.version);
                    const updatedIn = descChangedSet.has(tech.technique_id) ? parsedStix.version : null;

                    await dbRun(
                        `
                        INSERT INTO catalog_techniques
                            (technique_id, name, parent_technique_id, description, platforms, sources, attack_reference, introduced_in_version, updated_in_version, is_new, is_deprecated, deprecated_in_version, modified_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, CURRENT_TIMESTAMP)
                        ON CONFLICT(technique_id) DO UPDATE SET
                            name = excluded.name,
                            parent_technique_id = excluded.parent_technique_id,
                            description = excluded.description,
                            platforms = excluded.platforms,
                            sources = excluded.sources,
                            attack_reference = excluded.attack_reference,
                            introduced_in_version = excluded.introduced_in_version,
                            updated_in_version = COALESCE(excluded.updated_in_version, catalog_techniques.updated_in_version),
                            is_new = excluded.is_new,
                            is_deprecated = 0,
                            deprecated_in_version = NULL,
                            modified_at = excluded.modified_at,
                            updated_at = CURRENT_TIMESTAMP
                        `,
                        [
                            tech.technique_id,
                            tech.name,
                            tech.parent_technique_id,
                            tech.description,
                            tech.platforms,
                            tech.sources,
                            tech.attack_reference,
                            introducedIn,
                            updatedIn,
                            isNew,
                            tech.modified_at
                        ]
                    );
                }

                for (const prev of allPrevTechs) {
                    if (!activeTechIds.has(prev.technique_id)) {
                        await dbRun(
                            `
                            UPDATE catalog_techniques
                            SET is_deprecated = 1,
                                is_new = 0,
                                deprecated_in_version = COALESCE(deprecated_in_version, ?),
                                updated_at = CURRENT_TIMESTAMP
                            WHERE technique_id = ?
                            `,
                            [parsedStix.version, prev.technique_id]
                        );
                    }
                }

                // Vínculos Tática <-> Técnica
                const allPrevLinks = await dbAll(`SELECT tactic_id, technique_id, introduced_in_version FROM catalog_tactic_techniques`);
                const prevLinksMap = new Map(allPrevLinks.map(r => [`${r.tactic_id}__${r.technique_id}`, r]));

                for (const link of parsedStix.tacticTechniques) {
                    const key = `${link.tactic_id}__${link.technique_id}`;
                    const isNewLink = (newTechIdSet.has(link.technique_id) || newLinkKeySet.has(key)) ? 1 : 0;
                    const prev = prevLinksMap.get(key);
                    const introducedIn = isNewLink ? parsedStix.version : (prev ? prev.introduced_in_version : parsedStix.version);

                    await dbRun(
                        `
                        INSERT INTO catalog_tactic_techniques
                            (tactic_id, technique_id, introduced_in_version, is_new, is_deprecated, deprecated_in_version)
                        VALUES (?, ?, ?, ?, 0, NULL)
                        ON CONFLICT(tactic_id, technique_id) DO UPDATE SET
                            introduced_in_version = excluded.introduced_in_version,
                            is_new = excluded.is_new,
                            is_deprecated = 0,
                            deprecated_in_version = NULL
                        `,
                        [link.tactic_id, link.technique_id, introducedIn, isNewLink]
                    );
                }

                for (const prev of allPrevLinks) {
                    const key = `${prev.tactic_id}__${prev.technique_id}`;
                    if (!activeLinkKeys.has(key)) {
                        await dbRun(
                            `
                            UPDATE catalog_tactic_techniques
                            SET is_deprecated = 1,
                                is_new = 0,
                                deprecated_in_version = COALESCE(deprecated_in_version, ?)
                            WHERE tactic_id = ? AND technique_id = ?
                            `,
                            [parsedStix.version, prev.tactic_id, prev.technique_id]
                        );
                    }
                }

                // Traduções (preservando sempre name_pt existentes!)
                for (const [techId, tr] of techTranslationsToUpsert.entries()) {
                    await dbRun(
                        `
                        INSERT INTO translations (technique_id, name_pt, description_pt, updated_at)
                        VALUES (?, ?, ?, CURRENT_TIMESTAMP)
                        ON CONFLICT(technique_id) DO UPDATE SET
                            name_pt = CASE WHEN translations.name_pt IS NOT NULL AND translations.name_pt != '' THEN translations.name_pt ELSE excluded.name_pt END,
                            description_pt = CASE WHEN excluded.description_pt != '' THEN excluded.description_pt ELSE translations.description_pt END,
                            updated_at = CURRENT_TIMESTAMP
                        `,
                        [techId, tr.name_pt, tr.description_pt]
                    );
                }

                // Histórico de versão
                await dbRun(`UPDATE framework_versions SET is_current = 0`);
                await dbRun(
                    `
                    INSERT INTO framework_versions (version, source, applied_by, backup_file, summary_json, is_current)
                    VALUES (?, ?, ?, ?, ?, 1)
                    `,
                    [parsedStix.version, sourceLabel, appliedBy || 'ADM', backup.filename, JSON.stringify(summary)]
                );

                await dbRun('COMMIT');
            } catch (err) {
                await dbRun('ROLLBACK').catch(() => {});
                throw err;
            }
        });

        // 5. Atualiza CSV espelho para compatibilidade
        exportActiveCatalogToCsv({
            tactics: parsedStix.tactics,
            techniques: parsedStix.techniques,
            tacticTechniques: parsedStix.tacticTechniques,
            outputPaths: [
                path.join(rootDir, 'frontend', 'f3_matrix_export.csv'),
                path.join(rootDir, 'f3_matrix_export.csv')
            ]
        });

        return {
            message: `Framework atualizado com sucesso para a versão v${parsedStix.version}!`,
            backupFile: backup.filename,
            summary
        };
    }

    return {
        seedBaselineCatalogIfEmpty,
        fetchStixFromUrl,
        analyzeDiff,
        applyStixUpdate
    };
}

module.exports = {
    DEFAULT_TACTIC_TRANSLATIONS,
    parseStixBundle,
    translateTextEnToPt,
    createDatabaseBackup,
    createSyncService
};
