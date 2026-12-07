const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const {
    VALID_ROLES,
    validateStrongPassword,
    hashPassword,
    verifyPassword,
    extractSessionToken,
    setSessionCookie,
    clearSessionCookie,
    createAuthHelpers
} = require('./auth');

const {
    parseStixBundle,
    createSyncService
} = require('./f3_sync');

const app = express();
const port = process.env.PORT || 3001;
const rootDir = path.join(__dirname, '..');

const VALID_STATUSES = new Set([
    'nao_avaliado',
    'aderente',
    'parcial',
    'nao_aderente',
    'implantacao',
    'nao_aplicavel'
]);

// Consolidação Opção A (Cobertura Agregada):
// Ignora nao_aplicavel no cálculo (a menos que todos os times sejam nao_aplicavel);
// mistura de status avaliados resulta em 'parcial'.
function computeConsolidatedStatus(teamEntries, fallbackStatus = 'nao_avaliado') {
    if (!teamEntries || teamEntries.length === 0) {
        return VALID_STATUSES.has(fallbackStatus) ? fallbackStatus : 'nao_avaliado';
    }

    const statuses = teamEntries.map(entry =>
        VALID_STATUSES.has(entry.status) ? entry.status : 'nao_avaliado'
    );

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

// Configuração
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Rota amigável para o painel administrativo
app.get(['/admin', '/admin/'], (req, res) => {
    res.sendFile(path.join(rootDir, 'frontend', 'admin.html'));
});

// Servir os arquivos estáticos da pasta frontend
app.use(express.static(path.join(rootDir, 'frontend')));

// Conectar ao banco de dados SQLite
const dbPath = path.join(__dirname, 'database.sqlite');
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('Erro ao conectar ao banco de dados:', err.message);
        return;
    }
    console.log('Conectado ao banco de dados SQLite.');
    initializeDatabase();
});

// Helpers promisificados
function dbAll(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

function dbGet(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.get(sql, params, (err, row) => {
            if (err) reject(err);
            else resolve(row);
        });
    });
}

function dbRun(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, params, function(err) {
            if (err) reject(err);
            else resolve(this);
        });
    });
}

// Fila de escrita para serializar transações SQLite sem conflito entre requisições simultâneas
let writeQueue = Promise.resolve();
function enqueueWrite(task) {
    const run = writeQueue.then(task, task);
    writeQueue = run.catch(() => {});
    return run;
}

const auth = createAuthHelpers({ dbGet, dbRun });
const syncService = createSyncService({ dbAll, dbGet, dbRun, enqueueWrite, dbPath, rootDir });

let dbReadyResolve;
const dbReady = new Promise((resolve) => {
    dbReadyResolve = resolve;
});

async function initializeDatabase() {
    try {
        await dbRun('PRAGMA foreign_keys = ON');

        await dbRun(`
            CREATE TABLE IF NOT EXISTS adherence_v2 (
                tactic_id TEXT NOT NULL,
                technique_id TEXT NOT NULL,
                status TEXT NOT NULL,
                teams TEXT,
                observation TEXT,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (tactic_id, technique_id)
            )
        `);
        await dbRun('ALTER TABLE adherence_v2 ADD COLUMN teams TEXT').catch(() => {});
        await dbRun('ALTER TABLE adherence_v2 ADD COLUMN observation TEXT').catch(() => {});

        await dbRun(`
            CREATE TABLE IF NOT EXISTS adherence_team (
                tactic_id TEXT NOT NULL,
                technique_id TEXT NOT NULL,
                team TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'nao_avaliado',
                observation TEXT DEFAULT '',
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (tactic_id, technique_id, team)
            )
        `);

        await dbRun(`
            CREATE TABLE IF NOT EXISTS translations (
                technique_id TEXT PRIMARY KEY,
                name_pt TEXT,
                description_pt TEXT NOT NULL,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `);
        await dbRun('ALTER TABLE translations ADD COLUMN name_pt TEXT').catch(() => {});

        // Tabelas de catálogo versionado
        await dbRun(`
            CREATE TABLE IF NOT EXISTS framework_versions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                version TEXT NOT NULL,
                source TEXT NOT NULL,
                applied_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                applied_by TEXT,
                backup_file TEXT,
                summary_json TEXT,
                is_current INTEGER NOT NULL DEFAULT 0
            )
        `);

        await dbRun(`
            CREATE TABLE IF NOT EXISTS catalog_tactics (
                tactic_id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                name_pt TEXT,
                shortname TEXT,
                description TEXT DEFAULT '',
                sort_order INTEGER NOT NULL DEFAULT 0,
                introduced_in_version TEXT NOT NULL DEFAULT '1.1',
                is_new INTEGER NOT NULL DEFAULT 0,
                is_deprecated INTEGER NOT NULL DEFAULT 0,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await dbRun(`
            CREATE TABLE IF NOT EXISTS catalog_techniques (
                technique_id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                parent_technique_id TEXT DEFAULT '',
                description TEXT DEFAULT '',
                platforms TEXT DEFAULT '',
                sources TEXT DEFAULT '',
                attack_reference TEXT DEFAULT '',
                introduced_in_version TEXT NOT NULL DEFAULT '1.1',
                updated_in_version TEXT,
                is_new INTEGER NOT NULL DEFAULT 0,
                is_deprecated INTEGER NOT NULL DEFAULT 0,
                deprecated_in_version TEXT,
                modified_at TEXT DEFAULT '',
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await dbRun(`
            CREATE TABLE IF NOT EXISTS catalog_tactic_techniques (
                tactic_id TEXT NOT NULL,
                technique_id TEXT NOT NULL,
                introduced_in_version TEXT NOT NULL DEFAULT '1.1',
                is_new INTEGER NOT NULL DEFAULT 0,
                is_deprecated INTEGER NOT NULL DEFAULT 0,
                deprecated_in_version TEXT,
                PRIMARY KEY (tactic_id, technique_id)
            )
        `);

        // Tabelas de usuários e sessões
        await dbRun(`
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL CHECK(role IN ('ADM', 'User_Comum')),
                active INTEGER NOT NULL DEFAULT 1,
                must_change_password INTEGER NOT NULL DEFAULT 0,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `);
        await dbRun('ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0').catch(() => {});

        await dbRun(`
            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                expires_at DATETIME NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
        `);

        // Migração automática idempotente: popula adherence_team a partir de adherence_v2 se estiver vazia
        const teamCountRow = await dbGet(`SELECT COUNT(*) AS cnt FROM adherence_team`);
        if (teamCountRow && teamCountRow.cnt === 0) {
            const legacyRows = await dbAll(
                `SELECT tactic_id, technique_id, status, teams, updated_at FROM adherence_v2 WHERE teams IS NOT NULL AND TRIM(teams) != ''`
            );
            if (legacyRows.length > 0) {
                await enqueueWrite(async () => {
                    await dbRun('BEGIN TRANSACTION');
                    try {
                        let migratedCount = 0;
                        for (const item of legacyRows) {
                            const teamList = [...new Set(
                                item.teams.split(',').map(t => t.trim()).filter(Boolean)
                            )];
                            const validStatus = VALID_STATUSES.has(item.status) ? item.status : 'nao_avaliado';
                            for (const team of teamList) {
                                await dbRun(
                                    `
                                    INSERT OR IGNORE INTO adherence_team (tactic_id, technique_id, team, status, observation, updated_at)
                                    VALUES (?, ?, ?, ?, '', COALESCE(?, CURRENT_TIMESTAMP))
                                    `,
                                    [item.tactic_id, item.technique_id, team, validStatus, item.updated_at]
                                );
                                migratedCount++;
                            }
                        }
                        await dbRun('COMMIT');
                        console.log(`Migração concluída: ${migratedCount} registros criados em adherence_team.`);
                    } catch (err) {
                        await dbRun('ROLLBACK').catch(() => {});
                        throw err;
                    }
                });
            }
        }

        // Baseline catálogo v1.1 + usuário ADM inicial
        await syncService.seedBaselineCatalogIfEmpty();
        await auth.ensureDefaultAdmin();
    } catch (err) {
        console.error('Erro na inicialização do banco de dados:', err);
    } finally {
        dbReadyResolve();
    }
}

// ============================================================
// AUTENTICAÇÃO
// ============================================================

app.get('/api/auth/me', async (req, res) => {
    try {
        await dbReady;
        const user = await auth.getSessionUser(req);
        if (!user) {
            return res.json({ authenticated: false, user: null });
        }
        res.json({
            authenticated: true,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
                must_change_password: Boolean(user.must_change_password)
            }
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/auth/login', async (req, res) => {
    try {
        await dbReady;
        const { email, password } = req.body || {};
        if (!email || !password) {
            return res.status(400).json({ error: 'E-mail e senha são obrigatórios.' });
        }

        const normalizedEmail = String(email).trim().toLowerCase();
        const userRow = await dbGet(
            `SELECT id, name, email, password_hash, role, active, must_change_password FROM users WHERE LOWER(email) = ?`,
            [normalizedEmail]
        );

        if (!userRow || !verifyPassword(password, userRow.password_hash)) {
            return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
        }

        if (!userRow.active) {
            return res.status(403).json({ error: 'Usuário desativado. Contate um administrador.' });
        }

        const token = await auth.createSession(userRow.id);
        setSessionCookie(res, token);

        res.json({
            message: 'Login realizado com sucesso!',
            user: {
                id: userRow.id,
                name: userRow.name,
                email: userRow.email,
                role: userRow.role,
                must_change_password: Boolean(userRow.must_change_password)
            }
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/auth/logout', async (req, res) => {
    try {
        await dbReady;
        const token = extractSessionToken(req);
        await auth.deleteSession(token);
        clearSessionCookie(res);
        res.json({ message: 'Sessão encerrada com sucesso.' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Troca obrigatória / voluntária de senha com política de senha forte
app.post('/api/auth/change-password', auth.requireAuth, async (req, res) => {
    try {
        await dbReady;
        const { currentPassword, newPassword, confirmPassword } = req.body || {};

        if (!currentPassword || !newPassword) {
            return res.status(400).json({ error: 'Informe a senha atual e a nova senha.' });
        }
        if (confirmPassword !== undefined && newPassword !== confirmPassword) {
            return res.status(400).json({ error: 'A confirmação da nova senha não confere.' });
        }

        const userRow = await dbGet(
            `SELECT id, name, email, role, password_hash FROM users WHERE id = ?`,
            [req.user.id]
        );
        if (!userRow || !verifyPassword(currentPassword, userRow.password_hash)) {
            return res.status(401).json({ error: 'Senha atual incorreta.' });
        }

        if (currentPassword === newPassword) {
            return res.status(400).json({ error: 'A nova senha deve ser diferente da senha atual.' });
        }

        const strength = validateStrongPassword(newPassword);
        if (!strength.valid) {
            return res.status(400).json({ error: strength.error, checks: strength.checks });
        }

        const newHash = hashPassword(newPassword);
        await enqueueWrite(() =>
            dbRun(
                `UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                [newHash, req.user.id]
            )
        );

        res.json({
            message: 'Senha atualizada com sucesso!',
            user: {
                id: userRow.id,
                name: userRow.name,
                email: userRow.email,
                role: userRow.role,
                must_change_password: false
            }
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================================
// MATRIZ, ADERÊNCIA E TRADUÇÕES (LEITURA PÚBLICA / ESCRITA ADM)
// ============================================================

// Endpoint GET: Retorna catálogo vigente (ocultando técnicas/táticas descontinuadas)
app.get('/api/matrix', async (req, res) => {
    try {
        await dbReady;
        const [versionRow, tactics, techniques, links] = await Promise.all([
            dbGet(`SELECT version, applied_at, source FROM framework_versions WHERE is_current = 1 ORDER BY id DESC LIMIT 1`),
            dbAll(`SELECT tactic_id, name, name_pt, shortname, description, sort_order, introduced_in_version, is_new FROM catalog_tactics WHERE is_deprecated = 0 ORDER BY sort_order ASC, name ASC`),
            dbAll(`SELECT technique_id, name, parent_technique_id, description, platforms, sources, attack_reference, introduced_in_version, updated_in_version, is_new, modified_at FROM catalog_techniques WHERE is_deprecated = 0 ORDER BY technique_id ASC`),
            dbAll(`SELECT tactic_id, technique_id, introduced_in_version, is_new FROM catalog_tactic_techniques WHERE is_deprecated = 0`)
        ]);

        const linksByTech = new Map();
        for (const l of links) {
            if (!linksByTech.has(l.technique_id)) linksByTech.set(l.technique_id, []);
            linksByTech.get(l.technique_id).push({
                tactic_id: l.tactic_id,
                introduced_in_version: l.introduced_in_version,
                is_new: Boolean(l.is_new)
            });
        }

        const formattedTechniques = techniques.map(t => ({
            technique_id: t.technique_id,
            technique_name: t.name,
            parent_technique_id: t.parent_technique_id || '',
            description: t.description || '',
            platforms: t.platforms || '',
            sources: t.sources || '',
            attack_reference: t.attack_reference || '',
            introduced_in_version: t.introduced_in_version,
            updated_in_version: t.updated_in_version || null,
            is_new: Boolean(t.is_new),
            modified_at: t.modified_at || '',
            tactics: linksByTech.get(t.technique_id) || []
        }));

        const newLinkCount = links.filter(l => l.is_new).length;
        const newTechCount = techniques.filter(t => t.is_new).length;
        const newTacticCount = tactics.filter(t => t.is_new).length;

        res.json({
            version: versionRow ? versionRow.version : '1.1',
            applied_at: versionRow ? versionRow.applied_at : null,
            new_count: newLinkCount,
            new_techniques_count: newTechCount,
            new_tactics_count: newTacticCount,
            tactics: tactics.map(t => ({
                tactic_id: t.tactic_id,
                name: t.name,
                name_pt: t.name_pt || '',
                shortname: t.shortname || '',
                description: t.description || '',
                sort_order: t.sort_order,
                introduced_in_version: t.introduced_in_version,
                is_new: Boolean(t.is_new)
            })),
            techniques: formattedTechniques
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Endpoint GET: Retorna todas as aderências (consolidadas + detalhamento por time)
app.get('/api/adherence', async (req, res) => {
    try {
        await dbReady;
        const [macroRows, teamRows] = await Promise.all([
            dbAll(`SELECT tactic_id, technique_id, status, teams, observation FROM adherence_v2`),
            dbAll(`SELECT tactic_id, technique_id, team, status, observation FROM adherence_team ORDER BY team ASC`)
        ]);

        const result = {};

        for (const row of macroRows) {
            const key = `${row.tactic_id}_${row.technique_id}`;
            result[key] = {
                status: VALID_STATUSES.has(row.status) ? row.status : 'nao_avaliado',
                teams: row.teams || '',
                observation: row.observation || '',
                team_adherence: {}
            };
        }

        for (const tRow of teamRows) {
            const key = `${tRow.tactic_id}_${tRow.technique_id}`;
            if (!result[key]) {
                result[key] = {
                    status: 'nao_avaliado',
                    teams: '',
                    observation: '',
                    team_adherence: {}
                };
            }
            result[key].team_adherence[tRow.team] = {
                status: VALID_STATUSES.has(tRow.status) ? tRow.status : 'nao_avaliado',
                observation: tRow.observation || ''
            };
        }

        for (const entry of Object.values(result)) {
            const teamNames = Object.keys(entry.team_adherence);
            if (teamNames.length > 0) {
                entry.teams = teamNames.join(',');
                entry.status = computeConsolidatedStatus(
                    teamNames.map(t => entry.team_adherence[t]),
                    entry.status
                );
            } else {
                entry.teams = '';
            }
        }

        res.json(result);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Endpoint POST: Atualiza ou insere aderência (ADM e User_Comum autenticados)
app.post('/api/adherence', auth.requireEditor, async (req, res) => {
    try {
        await dbReady;
        const { tactic_id, technique_id, status, teams, observation, team_adherence } = req.body || {};

        if (!tactic_id || !technique_id) {
            return res.status(400).json({ error: 'tactic_id e technique_id são obrigatórios' });
        }

        if (observation !== undefined && observation !== null && typeof observation !== 'string') {
            return res.status(400).json({ error: 'observation deve ser uma string' });
        }

        const observationValue = observation || '';
        if (observationValue.length > 255) {
            return res.status(400).json({ error: 'observation deve ter no máximo 255 caracteres' });
        }

        const hasTeamAdherencePayload = team_adherence !== undefined;
        let normalizedTeamAdherence = {};
        let teamEntries = [];

        if (hasTeamAdherencePayload) {
            if (team_adherence === null || typeof team_adherence !== 'object' || Array.isArray(team_adherence)) {
                return res.status(400).json({ error: 'team_adherence deve ser um objeto mapeando time -> { status, observation }' });
            }

            for (const [rawTeam, teamData] of Object.entries(team_adherence)) {
                const teamName = String(rawTeam).trim();
                if (!teamName) continue;

                if (!teamData || typeof teamData !== 'object' || Array.isArray(teamData)) {
                    return res.status(400).json({ error: `Dados inválidos para o time '${teamName}'` });
                }

                const tStatus = teamData.status || 'nao_avaliado';
                if (!VALID_STATUSES.has(tStatus)) {
                    return res.status(400).json({ error: `Status inválido '${tStatus}' para o time '${teamName}'` });
                }

                if (teamData.observation !== undefined && teamData.observation !== null && typeof teamData.observation !== 'string') {
                    return res.status(400).json({ error: `Observação inválida para o time '${teamName}'` });
                }

                const tObs = teamData.observation || '';
                if (tObs.length > 255) {
                    return res.status(400).json({ error: `Observação do time '${teamName}' deve ter no máximo 255 caracteres` });
                }

                normalizedTeamAdherence[teamName] = { status: tStatus, observation: tObs };
                teamEntries.push({ team: teamName, status: tStatus, observation: tObs });
            }

            if (teamEntries.length === 0) {
                if (!status || !VALID_STATUSES.has(status)) {
                    return res.status(400).json({ error: 'status válido é obrigatório quando nenhum time está vinculado' });
                }
            }
        } else {
            if (!status || !VALID_STATUSES.has(status)) {
                return res.status(400).json({ error: 'tactic_id, technique_id e status válido são obrigatórios' });
            }
            const parsedTeams = typeof teams === 'string'
                ? [...new Set(teams.split(',').map(t => t.trim()).filter(Boolean))]
                : [];
            for (const teamName of parsedTeams) {
                normalizedTeamAdherence[teamName] = { status, observation: '' };
                teamEntries.push({ team: teamName, status, observation: '' });
            }
        }

        const consolidatedStatus = computeConsolidatedStatus(teamEntries, status || 'nao_avaliado');
        const teamsCsv = teamEntries.map(e => e.team).join(',');

        await enqueueWrite(async () => {
            await dbRun('BEGIN TRANSACTION');
            try {
                await dbRun(
                    `
                    INSERT INTO adherence_v2 (tactic_id, technique_id, status, teams, observation, updated_at)
                    VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                    ON CONFLICT(tactic_id, technique_id)
                    DO UPDATE SET
                        status = excluded.status,
                        teams = excluded.teams,
                        observation = excluded.observation,
                        updated_at = CURRENT_TIMESTAMP
                    `,
                    [tactic_id, technique_id, consolidatedStatus, teamsCsv, observationValue]
                );

                await dbRun(
                    `DELETE FROM adherence_team WHERE tactic_id = ? AND technique_id = ?`,
                    [tactic_id, technique_id]
                );

                for (const entry of teamEntries) {
                    await dbRun(
                        `
                        INSERT INTO adherence_team (tactic_id, technique_id, team, status, observation, updated_at)
                        VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                        `,
                        [tactic_id, technique_id, entry.team, entry.status, entry.observation]
                    );
                }

                await dbRun('COMMIT');
            } catch (txErr) {
                await dbRun('ROLLBACK').catch(() => {});
                throw txErr;
            }
        });

        res.json({
            message: 'Status atualizado com sucesso!',
            tactic_id,
            technique_id,
            status: consolidatedStatus,
            teams: teamsCsv,
            observation: observationValue,
            team_adherence: normalizedTeamAdherence
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Endpoint GET: Retorna todas as traduções
app.get('/api/translations', async (req, res) => {
    try {
        await dbReady;
        const rows = await dbAll(`SELECT technique_id, name_pt, description_pt FROM translations`);
        const result = {};
        rows.forEach(row => {
            result[row.technique_id] = {
                name_pt: row.name_pt || '',
                description_pt: row.description_pt || ''
            };
        });
        res.json(result);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================================
// PAINEL ADMINISTRATIVO (/api/admin/* — RESTRITO A ADM)
// ============================================================

async function resolveStixPayload(body) {
    const { url, stixJson, filename } = body || {};
    if (stixJson) {
        const bundle = typeof stixJson === 'string' ? JSON.parse(stixJson) : stixJson;
        return {
            parsedStix: parseStixBundle(bundle),
            sourceLabel: filename ? `upload:${filename}` : 'upload:local-json'
        };
    }
    if (url && typeof url === 'string' && url.trim()) {
        const cleanUrl = url.trim();
        const bundle = await syncService.fetchStixFromUrl(cleanUrl);
        return {
            parsedStix: parseStixBundle(bundle),
            sourceLabel: cleanUrl
        };
    }
    throw new Error('Informe uma URL válida do STIX JSON ou envie um arquivo .json local.');
}

app.get('/api/admin/overview', auth.requireAdmin, async (req, res) => {
    try {
        await dbReady;
        const [
            currentVersion,
            historyRows,
            tacticStats,
            techStats,
            linkStats,
            usersStats
        ] = await Promise.all([
            dbGet(`SELECT * FROM framework_versions WHERE is_current = 1 ORDER BY id DESC LIMIT 1`),
            dbAll(`SELECT id, version, source, applied_at, applied_by, backup_file, summary_json, is_current FROM framework_versions ORDER BY id DESC LIMIT 20`),
            dbGet(`SELECT COUNT(*) AS active, SUM(CASE WHEN is_new = 1 THEN 1 ELSE 0 END) AS new_cnt FROM catalog_tactics WHERE is_deprecated = 0`),
            dbGet(`SELECT SUM(CASE WHEN is_deprecated = 0 THEN 1 ELSE 0 END) AS active, SUM(CASE WHEN is_deprecated = 0 AND is_new = 1 THEN 1 ELSE 0 END) AS new_cnt, SUM(CASE WHEN is_deprecated = 1 THEN 1 ELSE 0 END) AS deprecated FROM catalog_techniques`),
            dbGet(`SELECT COUNT(*) AS active, SUM(CASE WHEN is_new = 1 THEN 1 ELSE 0 END) AS new_cnt FROM catalog_tactic_techniques WHERE is_deprecated = 0`),
            dbGet(`SELECT COUNT(*) AS total, SUM(CASE WHEN role = 'ADM' AND active = 1 THEN 1 ELSE 0 END) AS active_admins FROM users`)
        ]);

        const backupsDir = path.join(__dirname, 'backups');
        let backups = [];
        if (fs.existsSync(backupsDir)) {
            backups = fs.readdirSync(backupsDir)
                .filter(f => f.endsWith('.sqlite'))
                .map(f => {
                    const st = fs.statSync(path.join(backupsDir, f));
                    return { filename: f, sizeBytes: st.size, createdAt: st.mtime.toISOString() };
                })
                .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        }

        res.json({
            currentVersion: currentVersion ? {
                ...currentVersion,
                summary: currentVersion.summary_json ? JSON.parse(currentVersion.summary_json) : null
            } : null,
            stats: {
                activeTactics: tacticStats?.active || 0,
                newTactics: tacticStats?.new_cnt || 0,
                activeTechniques: techStats?.active || 0,
                newTechniques: techStats?.new_cnt || 0,
                deprecatedTechniques: techStats?.deprecated || 0,
                activeLinks: linkStats?.active || 0,
                newLinks: linkStats?.new_cnt || 0,
                totalUsers: usersStats?.total || 0,
                activeAdmins: usersStats?.active_admins || 0
            },
            history: historyRows.map(h => ({
                ...h,
                summary: h.summary_json ? JSON.parse(h.summary_json) : null
            })),
            backups
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/admin/sync/preview', auth.requireAdmin, async (req, res) => {
    try {
        await dbReady;
        const { parsedStix, sourceLabel } = await resolveStixPayload(req.body);
        const diff = await syncService.analyzeDiff(parsedStix);
        res.json({
            source: sourceLabel,
            diff
        });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

app.post('/api/admin/sync/apply', auth.requireAdmin, async (req, res) => {
    try {
        await dbReady;
        const { retranslateChangedDescriptions = false, skipTranslation = false } = req.body || {};
        const { parsedStix, sourceLabel } = await resolveStixPayload(req.body);

        const result = await syncService.applyStixUpdate({
            parsedStix,
            sourceLabel,
            appliedBy: `${req.user.name} <${req.user.email}>`,
            retranslateChangedDescriptions: Boolean(retranslateChangedDescriptions),
            skipTranslation: Boolean(skipTranslation)
        });

        res.json(result);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

app.post('/api/admin/clear-new-flags', auth.requireAdmin, async (req, res) => {
    try {
        await dbReady;
        await enqueueWrite(async () => {
            await dbRun('BEGIN TRANSACTION');
            try {
                await dbRun(`UPDATE catalog_tactics SET is_new = 0`);
                await dbRun(`UPDATE catalog_techniques SET is_new = 0`);
                await dbRun(`UPDATE catalog_tactic_techniques SET is_new = 0`);
                await dbRun('COMMIT');
            } catch (err) {
                await dbRun('ROLLBACK').catch(() => {});
                throw err;
            }
        });
        res.json({ message: 'Destaques de novidades (NOVO) limpos com sucesso.' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Histórico de Técnicas Descontinuadas com todos os status e observações preservados
app.get('/api/admin/deprecated', auth.requireAdmin, async (req, res) => {
    try {
        await dbReady;
        const [depTechs, allTactics, allLinks, macroRows, teamRows, trRows] = await Promise.all([
            dbAll(`SELECT * FROM catalog_techniques WHERE is_deprecated = 1 ORDER BY deprecated_in_version DESC, technique_id ASC`),
            dbAll(`SELECT tactic_id, name, name_pt FROM catalog_tactics`),
            dbAll(`SELECT tactic_id, technique_id, deprecated_in_version FROM catalog_tactic_techniques`),
            dbAll(`SELECT tactic_id, technique_id, status, teams, observation, updated_at FROM adherence_v2`),
            dbAll(`SELECT tactic_id, technique_id, team, status, observation, updated_at FROM adherence_team ORDER BY team ASC`),
            dbAll(`SELECT technique_id, name_pt, description_pt FROM translations`)
        ]);

        const tacticMap = new Map(allTactics.map(t => [t.tactic_id, t]));
        const trMap = new Map(trRows.map(t => [t.technique_id, t]));

        const teamByPair = new Map();
        for (const r of teamRows) {
            const key = `${r.tactic_id}_${r.technique_id}`;
            if (!teamByPair.has(key)) teamByPair.set(key, {});
            teamByPair.get(key)[r.team] = {
                status: r.status,
                observation: r.observation || '',
                updated_at: r.updated_at
            };
        }

        const macroByTech = new Map();
        for (const r of macroRows) {
            if (!macroByTech.has(r.technique_id)) macroByTech.set(r.technique_id, []);
            macroByTech.get(r.technique_id).push(r);
        }

        const linksByTech = new Map();
        for (const l of allLinks) {
            if (!linksByTech.has(l.technique_id)) linksByTech.set(l.technique_id, new Set());
            linksByTech.get(l.technique_id).add(l.tactic_id);
        }

        const items = depTechs.map(tech => {
            const tr = trMap.get(tech.technique_id) || {};
            const savedMacros = macroByTech.get(tech.technique_id) || [];
            const tacticIds = new Set([
                ...(linksByTech.get(tech.technique_id) || []),
                ...savedMacros.map(m => m.tactic_id)
            ]);

            const records = [...tacticIds].map(tacticId => {
                const tInfo = tacticMap.get(tacticId) || { name: tacticId, name_pt: '' };
                const macro = savedMacros.find(m => m.tactic_id === tacticId);
                const teamAdherence = teamByPair.get(`${tacticId}_${tech.technique_id}`) || {};
                const status = Object.keys(teamAdherence).length > 0
                    ? computeConsolidatedStatus(Object.values(teamAdherence), macro?.status || 'nao_avaliado')
                    : (macro?.status || 'nao_avaliado');

                return {
                    tactic_id: tacticId,
                    tactic_name: tInfo.name,
                    tactic_name_pt: tInfo.name_pt || '',
                    status,
                    observation: macro?.observation || '',
                    updated_at: macro?.updated_at || null,
                    team_adherence: teamAdherence
                };
            });

            return {
                technique_id: tech.technique_id,
                name: tech.name,
                name_pt: tr.name_pt || '',
                parent_technique_id: tech.parent_technique_id || '',
                description: tech.description || '',
                description_pt: tr.description_pt || '',
                introduced_in_version: tech.introduced_in_version,
                deprecated_in_version: tech.deprecated_in_version || '',
                records
            };
        });

        res.json({ items });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Gestão de Traduções PT-BR
app.get('/api/admin/translations', auth.requireAdmin, async (req, res) => {
    try {
        await dbReady;
        const rows = await dbAll(`
            SELECT
                c.technique_id,
                c.name,
                c.description,
                c.parent_technique_id,
                c.introduced_in_version,
                c.updated_in_version,
                c.is_new,
                COALESCE(t.name_pt, '') AS name_pt,
                COALESCE(t.description_pt, '') AS description_pt
            FROM catalog_techniques c
            LEFT JOIN translations t ON t.technique_id = c.technique_id
            WHERE c.is_deprecated = 0
            ORDER BY c.is_new DESC, c.technique_id ASC
        `);
        res.json({ items: rows.map(r => ({ ...r, is_new: Boolean(r.is_new) })) });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/admin/translations/:techniqueId', auth.requireAdmin, async (req, res) => {
    try {
        await dbReady;
        const techniqueId = String(req.params.techniqueId || '').trim();
        const { name_pt, description_pt } = req.body || {};
        if (!techniqueId) {
            return res.status(400).json({ error: 'techniqueId inválido.' });
        }
        const namePtVal = typeof name_pt === 'string' ? name_pt.trim() : '';
        const descPtVal = typeof description_pt === 'string' ? description_pt.trim() : '';

        await enqueueWrite(async () => {
            await dbRun(
                `
                INSERT INTO translations (technique_id, name_pt, description_pt, updated_at)
                VALUES (?, ?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT(technique_id) DO UPDATE SET
                    name_pt = excluded.name_pt,
                    description_pt = excluded.description_pt,
                    updated_at = CURRENT_TIMESTAMP
                `,
                [techniqueId, namePtVal, descPtVal]
            );
        });

        res.json({
            message: 'Tradução atualizada com sucesso!',
            technique_id: techniqueId,
            name_pt: namePtVal,
            description_pt: descPtVal
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Gestão de Usuários (ADM / User_Comum)
app.get('/api/admin/users', auth.requireAdmin, async (req, res) => {
    try {
        await dbReady;
        const users = await dbAll(
            `SELECT id, name, email, role, active, must_change_password, created_at, updated_at FROM users ORDER BY role ASC, name ASC`
        );
        res.json({
            users: users.map(u => ({
                ...u,
                active: Boolean(u.active),
                must_change_password: Boolean(u.must_change_password)
            }))
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/admin/users', auth.requireAdmin, async (req, res) => {
    try {
        await dbReady;
        const { name, email, password, role } = req.body || {};
        const cleanName = String(name || '').trim();
        const cleanEmail = String(email || '').trim().toLowerCase();
        const cleanRole = String(role || 'User_Comum').trim();

        if (!cleanName || !cleanEmail || !password) {
            return res.status(400).json({ error: 'Nome, E-mail e Senha são obrigatórios.' });
        }
        if (!cleanEmail.includes('@')) {
            return res.status(400).json({ error: 'Informe um e-mail válido.' });
        }
        if (String(password).length < 6) {
            return res.status(400).json({ error: 'A senha inicial deve ter no mínimo 6 caracteres.' });
        }
        if (!VALID_ROLES.has(cleanRole)) {
            return res.status(400).json({ error: 'Privilégio inválido. Utilize ADM ou User_Comum.' });
        }

        const existing = await dbGet(`SELECT id FROM users WHERE LOWER(email) = ?`, [cleanEmail]);
        if (existing) {
            return res.status(409).json({ error: 'Já existe um usuário cadastrado com este e-mail.' });
        }

        const passwordHash = hashPassword(password);
        const result = await enqueueWrite(() =>
            dbRun(
                `INSERT INTO users (name, email, password_hash, role, active, must_change_password) VALUES (?, ?, ?, ?, 1, 1)`,
                [cleanName, cleanEmail, passwordHash, cleanRole]
            )
        );

        res.status(201).json({
            message: 'Usuário cadastrado com sucesso! No primeiro acesso será exigida a troca por uma senha forte.',
            user: {
                id: result.lastID,
                name: cleanName,
                email: cleanEmail,
                role: cleanRole,
                active: true,
                must_change_password: true
            }
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/admin/users/:id', auth.requireAdmin, async (req, res) => {
    try {
        await dbReady;
        const userId = Number(req.params.id);
        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(400).json({ error: 'ID de usuário inválido.' });
        }

        const target = await dbGet(`SELECT id, name, email, role, active FROM users WHERE id = ?`, [userId]);
        if (!target) {
            return res.status(404).json({ error: 'Usuário não encontrado.' });
        }

        const { name, email, role, active, password } = req.body || {};
        const newName = name !== undefined ? String(name).trim() : target.name;
        const newEmail = email !== undefined ? String(email).trim().toLowerCase() : target.email;
        const newRole = role !== undefined ? String(role).trim() : target.role;
        const newActive = active !== undefined ? (active ? 1 : 0) : target.active;

        if (!newName || !newEmail || !newEmail.includes('@')) {
            return res.status(400).json({ error: 'Nome e e-mail válidos são obrigatórios.' });
        }
        if (!VALID_ROLES.has(newRole)) {
            return res.status(400).json({ error: 'Privilégio inválido. Utilize ADM ou User_Comum.' });
        }
        if (password !== undefined && password !== '' && String(password).length < 6) {
            return res.status(400).json({ error: 'A nova senha deve ter no mínimo 6 caracteres.' });
        }

        // Impede auto-rebaixamento ou auto-desativação
        if (userId === req.user.id && (newRole !== 'ADM' || newActive === 0)) {
            return res.status(400).json({ error: 'Você não pode remover seu próprio privilégio ADM ou desativar a própria conta.' });
        }

        // Impede deixar o sistema sem nenhum ADM ativo
        if (target.role === 'ADM' && target.active === 1 && (newRole !== 'ADM' || newActive === 0)) {
            const adminCount = await dbGet(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'ADM' AND active = 1 AND id != ?`, [userId]);
            if (!adminCount || adminCount.cnt === 0) {
                return res.status(400).json({ error: 'É necessário manter ao menos um usuário ADM ativo no sistema.' });
            }
        }

        const duplicateEmail = await dbGet(`SELECT id FROM users WHERE LOWER(email) = ? AND id != ?`, [newEmail, userId]);
        if (duplicateEmail) {
            return res.status(409).json({ error: 'Este e-mail já está em uso por outro usuário.' });
        }

        await enqueueWrite(async () => {
            if (password && String(password).length >= 6) {
                const passwordHash = hashPassword(password);
                // Se um ADM redefinir a senha de outro usuário, exige troca de senha forte no próximo acesso
                const forceChange = userId === req.user.id ? 0 : 1;
                if (userId === req.user.id) {
                    const strength = validateStrongPassword(password);
                    if (!strength.valid) {
                        const err = new Error(strength.error);
                        err.statusCode = 400;
                        throw err;
                    }
                }
                await dbRun(
                    `UPDATE users SET name = ?, email = ?, role = ?, active = ?, password_hash = ?, must_change_password = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                    [newName, newEmail, newRole, newActive, passwordHash, forceChange, userId]
                );
            } else {
                await dbRun(
                    `UPDATE users SET name = ?, email = ?, role = ?, active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                    [newName, newEmail, newRole, newActive, userId]
                );
            }
            if (newActive === 0) {
                await dbRun(`DELETE FROM sessions WHERE user_id = ?`, [userId]);
            }
        });

        res.json({
            message: 'Usuário atualizado com sucesso!',
            user: {
                id: userId,
                name: newName,
                email: newEmail,
                role: newRole,
                active: Boolean(newActive)
            }
        });
    } catch (err) {
        res.status(err.statusCode || 500).json({ error: err.message });
    }
});

app.delete('/api/admin/users/:id', auth.requireAdmin, async (req, res) => {
    try {
        await dbReady;
        const userId = Number(req.params.id);
        if (!Number.isInteger(userId) || userId <= 0) {
            return res.status(400).json({ error: 'ID de usuário inválido.' });
        }
        if (userId === req.user.id) {
            return res.status(400).json({ error: 'Você não pode excluir a própria conta.' });
        }

        const target = await dbGet(`SELECT id, role, active FROM users WHERE id = ?`, [userId]);
        if (!target) {
            return res.status(404).json({ error: 'Usuário não encontrado.' });
        }

        if (target.role === 'ADM' && target.active === 1) {
            const adminCount = await dbGet(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'ADM' AND active = 1 AND id != ?`, [userId]);
            if (!adminCount || adminCount.cnt === 0) {
                return res.status(400).json({ error: 'Não é possível excluir o único usuário ADM ativo.' });
            }
        }

        await enqueueWrite(async () => {
            await dbRun(`DELETE FROM sessions WHERE user_id = ?`, [userId]);
            await dbRun(`DELETE FROM users WHERE id = ?`, [userId]);
        });

        res.json({ message: 'Usuário removido com sucesso.' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Inicializar o servidor
app.listen(port, () => {
    console.log(`Servidor rodando em http://localhost:${port}`);
    console.log(`Página principal: http://localhost:${port}/index.html`);
    console.log(`Painel Admin:     http://localhost:${port}/admin`);
});
