const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const path = require('path');

const app = express();
const port = process.env.PORT || 3001;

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
app.use(express.json());

// Servir os arquivos estáticos da pasta frontend
app.use(express.static(path.join(__dirname, '../frontend')));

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

// Helpers promisificados para transações seguras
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

let dbReadyResolve;
const dbReady = new Promise((resolve) => {
    dbReadyResolve = resolve;
});

function initializeDatabase() {
    db.serialize(() => {
        db.run(`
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
        db.run("ALTER TABLE adherence_v2 ADD COLUMN teams TEXT", () => {});
        db.run("ALTER TABLE adherence_v2 ADD COLUMN observation TEXT", () => {});

        db.run(`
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

        db.run(`
            CREATE TABLE IF NOT EXISTS translations (
                technique_id TEXT PRIMARY KEY,
                name_pt TEXT,
                description_pt TEXT NOT NULL,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `);
        db.run("ALTER TABLE translations ADD COLUMN name_pt TEXT", () => {});

        // Migração automática idempotente: popula adherence_team a partir de adherence_v2 se estiver vazia
        db.get("SELECT COUNT(*) AS cnt FROM adherence_team", [], (countErr, row) => {
            if (countErr) {
                console.error('Erro ao verificar adherence_team:', countErr.message);
                dbReadyResolve();
                return;
            }

            if (row && row.cnt === 0) {
                db.all(
                    "SELECT tactic_id, technique_id, status, teams, updated_at FROM adherence_v2 WHERE teams IS NOT NULL AND TRIM(teams) != ''",
                    [],
                    (selErr, rows) => {
                        if (selErr) {
                            console.error('Erro ao migrar adherence_v2 para adherence_team:', selErr.message);
                            dbReadyResolve();
                            return;
                        }

                        if (!rows || rows.length === 0) {
                            dbReadyResolve();
                            return;
                        }

                        db.serialize(() => {
                            db.run("BEGIN TRANSACTION");
                            const stmt = db.prepare(`
                                INSERT OR IGNORE INTO adherence_team (tactic_id, technique_id, team, status, observation, updated_at)
                                VALUES (?, ?, ?, ?, '', COALESCE(?, CURRENT_TIMESTAMP))
                            `);

                            let migratedCount = 0;
                            for (const item of rows) {
                                const teamList = [...new Set(
                                    item.teams.split(',').map(t => t.trim()).filter(Boolean)
                                )];
                                const validStatus = VALID_STATUSES.has(item.status) ? item.status : 'nao_avaliado';
                                for (const team of teamList) {
                                    stmt.run(item.tactic_id, item.technique_id, team, validStatus, item.updated_at);
                                    migratedCount++;
                                }
                            }

                            stmt.finalize();
                            db.run("COMMIT", (commitErr) => {
                                if (commitErr) {
                                    console.error('Erro no COMMIT da migração adherence_team:', commitErr.message);
                                } else {
                                    console.log(`Migração concluída: ${migratedCount} registros criados em adherence_team.`);
                                }
                                dbReadyResolve();
                            });
                        });
                    }
                );
            } else {
                dbReadyResolve();
            }
        });
    });
}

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

        // Recalcula status consolidado e lista de times de forma consistente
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

// Endpoint POST: Atualiza ou insere aderência (geral + por time)
app.post('/api/adherence', async (req, res) => {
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

            // Se não há times vinculados, exige status válido (ou usa nao_avaliado se informado)
            if (teamEntries.length === 0) {
                if (!status || !VALID_STATUSES.has(status)) {
                    return res.status(400).json({ error: 'status válido é obrigatório quando nenhum time está vinculado' });
                }
            }
        } else {
            // Compatibilidade com payloads legados sem team_adherence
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

// Inicializar o servidor
app.listen(port, () => {
    console.log(`Servidor rodando em http://localhost:${port}`);
    console.log(`Página principal: http://localhost:${port}/index.html`);
});
