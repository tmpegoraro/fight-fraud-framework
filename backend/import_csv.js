const sqlite3 = require('sqlite3').verbose();
const fs = require('fs');
const path = require('path');
const Papa = require('papaparse');

const dbPath = path.join(__dirname, 'database.sqlite');
const csvPath = path.join(__dirname, '../temp/exemplo.csv');

const db = new sqlite3.Database(dbPath);

const csvContent = fs.readFileSync(csvPath, 'utf8');

const parsed = Papa.parse(csvContent, {
    header: true,
    skipEmptyLines: true,
    delimiter: ';'
});

const statusMap = {
    'Aderente': 'aderente',
    'Parcialmente aderente': 'parcial',
    'Não aderente': 'nao_aderente',
    'Em implantação': 'implantacao',
    'Não aplicável': 'nao_aplicavel'
};

const validTeams = ["Cartões", "Canais", "Uso Ilícito", "Onboarding", "Compliance", "Conta Corrente"];

function cleanTeamsList(teamStr) {
    if (!teamStr) return [];
    
    // Normaliza a string (ex: corrige Uso Ilicito para Uso Ilícito)
    let str = teamStr.replace(/Uso Ilicito/gi, "Uso Ilícito");
    
    const found = [];
    for (const valid of validTeams) {
        const regex = new RegExp(valid, 'i');
        if (regex.test(str)) {
            found.push(valid);
        }
    }
    return found;
}

let updatedCount = 0;
let updatedTeamCount = 0;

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

    db.run("BEGIN TRANSACTION");
    
    const stmtMacro = db.prepare(`
        INSERT INTO adherence_v2 (tactic_id, technique_id, status, teams, updated_at) 
        VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(tactic_id, technique_id) 
        DO UPDATE SET status=excluded.status, teams=excluded.teams, updated_at=CURRENT_TIMESTAMP
    `);

    const stmtDeleteTeams = db.prepare(`
        DELETE FROM adherence_team WHERE tactic_id = ? AND technique_id = ?
    `);

    const stmtInsertTeam = db.prepare(`
        INSERT INTO adherence_team (tactic_id, technique_id, team, status, observation, updated_at)
        VALUES (?, ?, ?, ?, '', CURRENT_TIMESTAMP)
    `);

    for (const row of parsed.data) {
        const techniqueId = row['Technique ID'];
        const tacticIdsRaw = row['Tactic ID'];
        const coberturaRaw = row['Cobertura'] ? row['Cobertura'].trim() : '';
        const timeRaw = row['Time'] ? row['Time'].trim() : '';
        
        if (!techniqueId || !tacticIdsRaw) continue;
        
        // Se a cobertura não existir no mapa ou vier vazia, não atualizamos a técnica no banco
        const status = statusMap[coberturaRaw];
        if (!status) {
            continue;
        }

        const teamList = cleanTeamsList(timeRaw);
        const teamsCsv = teamList.join(',');
        
        const tactics = tacticIdsRaw.split(',').map(s => s.trim()).filter(Boolean);
        for (const tacticId of tactics) {
            stmtMacro.run(tacticId, techniqueId, status, teamsCsv);
            stmtDeleteTeams.run(tacticId, techniqueId);
            for (const team of teamList) {
                stmtInsertTeam.run(tacticId, techniqueId, team, status);
                updatedTeamCount++;
            }
            updatedCount++;
        }
    }
    
    stmtMacro.finalize();
    stmtDeleteTeams.finalize();
    stmtInsertTeam.finalize();
    db.run("COMMIT", () => {
        console.log(`Importação concluída com sucesso! ${updatedCount} pares Tática-Técnica e ${updatedTeamCount} registros por time inseridos/atualizados.`);
        db.close();
    });
});
