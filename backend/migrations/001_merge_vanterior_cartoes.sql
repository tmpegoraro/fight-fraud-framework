-- ============================================================================
-- Migracao 001: Merge das atualizacoes de 01/12/2026 (database_vanterior.sqlite)
-- Regras aplicadas:
--   - Opcao B: 14 observacoes gravadas em adherence_team.observation (time Cartoes)
--   - Opcao 2: 11 atualizacoes de status (nao_aderente -> parcial) aplicadas em Cartoes
--              mantendo demais times intactos nos 4 pares multi-time
--   - 1 remocao de vinculo: TA0042 / T1583.003 (remove Cartoes, mantem Canais)
--   - Recalculo automatico de adherence_v2 (status consolidado Opcao A + teams)
-- Seguranca para producao:
--   - NAO altera users, sessions, catalog_*, framework_versions ou translations
--   - NAO sobrescreve adherence_v2.observation (Observacao Geral)
--   - 100% idempotente e transacional (BEGIN TRANSACTION ... COMMIT)
-- ============================================================================

BEGIN TRANSACTION;

-- FA0001 / F1035 (Mail Theft) [STATUS, OBS]
INSERT INTO adherence_team (tactic_id, technique_id, team, status, observation, updated_at)
VALUES ('FA0001', 'F1035', 'Cartões', 'parcial', 'Embora sejam fatores externos e não estejam integralmente ao alcance dos motores de risco, conseguimos minimizar os impactos por meio de regras preventivas, fatores de autenticação e camadas de segurança aplicadas no front-end.', '2026-12-01 15:20:14')
ON CONFLICT(tactic_id, technique_id, team) DO UPDATE SET
    status = excluded.status,
    observation = excluded.observation,
    updated_at = excluded.updated_at;

-- FA0002 / F1017 (Conversion to Physical Monetary Instruments) [STATUS, OBS]
INSERT INTO adherence_team (tactic_id, technique_id, team, status, observation, updated_at)
VALUES ('FA0002', 'F1017', 'Cartões', 'parcial', 'Ainda que o valor seja convertido para meios digitais ou similares a dinheiro, mantemos capacidade de monitoramento transacional e detecção de anomalias, reduzindo os riscos associados à atividade.', '2026-12-01 15:24:27')
ON CONFLICT(tactic_id, technique_id, team) DO UPDATE SET
    status = excluded.status,
    observation = excluded.observation,
    updated_at = excluded.updated_at;

-- FA0002 / F1017.001 (Conversion to Physical Monetary Instruments: Cash) [STATUS, OBS]
INSERT INTO adherence_team (tactic_id, technique_id, team, status, observation, updated_at)
VALUES ('FA0002', 'F1017.001', 'Cartões', 'parcial', 'Embora o risco exista, controles robustos de acesso, autenticação e validação transacional reduzem significativamente a possibilidade de saques fraudulentos.', '2026-12-01 15:26:55')
ON CONFLICT(tactic_id, technique_id, team) DO UPDATE SET
    status = excluded.status,
    observation = excluded.observation,
    updated_at = excluded.updated_at;

-- TA0001 / F1016 (Compromise Payment Gateway) [STATUS]
INSERT INTO adherence_team (tactic_id, technique_id, team, status, observation, updated_at)
VALUES ('TA0001', 'F1016', 'Cartões', 'parcial', '', '2026-12-01 15:17:56')
ON CONFLICT(tactic_id, technique_id, team) DO UPDATE SET
    status = excluded.status,
    updated_at = excluded.updated_at;

-- TA0002 / F1043 (Reversal of Transaction) [STATUS, OBS]
INSERT INTO adherence_team (tactic_id, technique_id, team, status, observation, updated_at)
VALUES ('TA0002', 'F1043', 'Cartões', 'parcial', 'Embora o risco esteja presente, controles mínimos de chargeback e acompanhamento de volumetria e recorrência permitem mitigar possíveis impactos financeiros e abusos do produto.', '2026-12-01 15:22:21')
ON CONFLICT(tactic_id, technique_id, team) DO UPDATE SET
    status = excluded.status,
    observation = excluded.observation,
    updated_at = excluded.updated_at;

-- TA0042 / F1019 (Create Counterfeit Card) [STATUS, OBS]
INSERT INTO adherence_team (tactic_id, technique_id, team, status, observation, updated_at)
VALUES ('TA0042', 'F1019', 'Cartões', 'parcial', 'O risco é significativamente minimizado pelos elementos criptográficos, criptogramas dinâmicos e validações de segurança do chip, que dificultam a clonagem e a utilização fraudulenta do cartão físico.', '2026-12-01 15:00:06')
ON CONFLICT(tactic_id, technique_id, team) DO UPDATE SET
    status = excluded.status,
    observation = excluded.observation,
    updated_at = excluded.updated_at;

-- TA0042 / F1020 (Create Fake Materials) [STATUS, OBS]
INSERT INTO adherence_team (tactic_id, technique_id, team, status, observation, updated_at)
VALUES ('TA0042', 'F1020', 'Cartões', 'parcial', 'O risco está presente no mercado, porém é mitigado pelo conjunto de regras de monitoramento aplicadas a estabelecimentos e cartões, considerando o comportamento transacional, o nível de risco e o perfil das operações.', '2026-12-01 15:39:55')
ON CONFLICT(tactic_id, technique_id, team) DO UPDATE SET
    status = excluded.status,
    observation = excluded.observation,
    updated_at = excluded.updated_at;

-- TA0042 / F1038 (PAN/CVV Generation) [STATUS, OBS]
INSERT INTO adherence_team (tactic_id, technique_id, team, status, observation, updated_at)
VALUES ('TA0042', 'F1038', 'Cartões', 'parcial', 'O risco é relevante devido à característica sequencial de parte da base de cartões, que pode favorecer testes automatizados; porém, regras dedicadas identificam e bloqueiam rapidamente esse padrão, reduzindo sua efetividade e o impacto na operação.', '2026-12-01 15:43:41')
ON CONFLICT(tactic_id, technique_id, team) DO UPDATE SET
    status = excluded.status,
    observation = excluded.observation,
    updated_at = excluded.updated_at;

-- TA0042 / T1583 (Acquire Infrastructure) [OBS]
INSERT INTO adherence_team (tactic_id, technique_id, team, status, observation, updated_at)
VALUES ('TA0042', 'T1583', 'Cartões', 'aderente', 'O risco está presente no mercado, porém é mitigado pelo conjunto de regras de monitoramento aplicadas a estabelecimentos e cartões, considerando o comportamento transacional, o nível de risco e o perfil das operações.', '2026-12-01 15:38:44')
ON CONFLICT(tactic_id, technique_id, team) DO UPDATE SET
    observation = excluded.observation,
    updated_at = excluded.updated_at;

-- TA0042 / T1583.003 (Acquire Infrastructure: Virtual Private Network or Server) [TEAMS]
DELETE FROM adherence_team
WHERE tactic_id = 'TA0042' AND technique_id = 'T1583.003' AND team = 'Cartões';

-- TA0042 / T1583.008 (Acquire Infrastructure: Malvertising) [STATUS, OBS]
INSERT INTO adherence_team (tactic_id, technique_id, team, status, observation, updated_at)
VALUES ('TA0042', 'T1583.008', 'Cartões', 'parcial', 'O risco está presente no mercado, porém é mitigado pelo conjunto de regras de monitoramento aplicadas a estabelecimentos e cartões, considerando o comportamento transacional, o nível de risco e o perfil das operações.', '2026-12-01 15:39:24')
ON CONFLICT(tactic_id, technique_id, team) DO UPDATE SET
    status = excluded.status,
    observation = excluded.observation,
    updated_at = excluded.updated_at;

-- TA0043 / F1011 (Card Dump Capture) [OBS]
INSERT INTO adherence_team (tactic_id, technique_id, team, status, observation, updated_at)
VALUES ('TA0043', 'F1011', 'Cartões', 'aderente', 'Mais de 99% das operações são realizadas com tecnologia chip, reduzindo significativamente a exposição a riscos. As ocorrências residuais estão concentradas em casos pontuais de leitura por tarja em terminais POS90 no exterior.', '2026-12-01 13:53:44')
ON CONFLICT(tactic_id, technique_id, team) DO UPDATE SET
    observation = excluded.observation,
    updated_at = excluded.updated_at;

-- TA0043 / F1029 (Gather Customer Information) [STATUS, OBS]
INSERT INTO adherence_team (tactic_id, technique_id, team, status, observation, updated_at)
VALUES ('TA0043', 'F1029', 'Cartões', 'parcial', 'Atualmente, não é possível identificar e interromper 100% dessas ocorrências de forma preventiva, principalmente em razão das características transacionais envolvidas. Em grande parte dos casos, o próprio cliente realiza/autoriza a operação autenticando.', '2026-12-01 14:00:40')
ON CONFLICT(tactic_id, technique_id, team) DO UPDATE SET
    status = excluded.status,
    observation = excluded.observation,
    updated_at = excluded.updated_at;

-- TA0043 / F1035 (Mail Theft) [STATUS, OBS]
INSERT INTO adherence_team (tactic_id, technique_id, team, status, observation, updated_at)
VALUES ('TA0043', 'F1035', 'Cartões', 'parcial', 'Embora a abordagem se inicie externamente, existem controles internos de segurança, inclusive no desbloqueio e na ativação do cartão pelo aplicativo, que exigem credenciais pessoais de acesso e validações exclusivas do associado.', '2026-12-01 14:11:21')
ON CONFLICT(tactic_id, technique_id, team) DO UPDATE SET
    status = excluded.status,
    observation = excluded.observation,
    updated_at = excluded.updated_at;

-- TA0043 / F1040 (Phone Number Spoofing) [OBS]
INSERT INTO adherence_team (tactic_id, technique_id, team, status, observation, updated_at)
VALUES ('TA0043', 'F1040', 'Cartões', 'parcial', 'Mesmo sendo um vetor externo, contamos com controles internos que reduzem a exposição e mitigam possíveis ações fraudulentas.', '2026-12-01 14:41:35')
ON CONFLICT(tactic_id, technique_id, team) DO UPDATE SET
    observation = excluded.observation,
    updated_at = excluded.updated_at;

-- TA0043 / T1598 (Phishing for Information) [OBS]
INSERT INTO adherence_team (tactic_id, technique_id, team, status, observation, updated_at)
VALUES ('TA0043', 'T1598', 'Cartões', 'aderente', 'Embora sejam ameaças externas, contamos com alternativas de mitigação, como bloqueios junto às operadoras de telefonia para campanhas via SMS, controles on-call, bloqueios por voz e outras medidas de contenção.', '2026-12-01 14:25:34')
ON CONFLICT(tactic_id, technique_id, team) DO UPDATE SET
    observation = excluded.observation,
    updated_at = excluded.updated_at;

-- Recalcula status consolidado (Opcao A - Cobertura Agregada) e lista de times em adherence_v2
-- preservando adherence_v2.observation e quaisquer ajustes feitos em outros times na producao
WITH affected(tactic_id, technique_id) AS (
    VALUES
    ('FA0001', 'F1035'),
    ('FA0002', 'F1017'),
    ('FA0002', 'F1017.001'),
    ('TA0001', 'F1016'),
    ('TA0002', 'F1043'),
    ('TA0042', 'F1019'),
    ('TA0042', 'F1020'),
    ('TA0042', 'F1038'),
    ('TA0042', 'T1583'),
    ('TA0042', 'T1583.003'),
    ('TA0042', 'T1583.008'),
    ('TA0043', 'F1011'),
    ('TA0043', 'F1029'),
    ('TA0043', 'F1035'),
    ('TA0043', 'F1040'),
    ('TA0043', 'T1598')
),
agg AS (
    SELECT
        a.tactic_id,
        a.technique_id,
        COALESCE((SELECT GROUP_CONCAT(team, ',') FROM (
            SELECT team FROM adherence_team t2
            WHERE t2.tactic_id = a.tactic_id AND t2.technique_id = a.technique_id
            ORDER BY team ASC
        )), '') AS teams_csv,
        COUNT(t.team) AS total_teams,
        SUM(CASE WHEN t.status != 'nao_aplicavel' THEN 1 ELSE 0 END) AS applicable_cnt,
        SUM(CASE WHEN t.status NOT IN ('nao_aplicavel', 'nao_avaliado') THEN 1 ELSE 0 END) AS eval_cnt,
        COUNT(DISTINCT CASE WHEN t.status NOT IN ('nao_aplicavel', 'nao_avaliado') THEN t.status END) AS distinct_eval_cnt,
        MAX(CASE WHEN t.status NOT IN ('nao_aplicavel', 'nao_avaliado') THEN t.status END) AS single_eval_status
    FROM affected a
    LEFT JOIN adherence_team t
        ON t.tactic_id = a.tactic_id AND t.technique_id = a.technique_id
    GROUP BY a.tactic_id, a.technique_id
)
UPDATE adherence_v2
SET
    teams = (SELECT agg.teams_csv FROM agg WHERE agg.tactic_id = adherence_v2.tactic_id AND agg.technique_id = adherence_v2.technique_id),
    status = (
        SELECT CASE
            WHEN agg.total_teams = 0 THEN adherence_v2.status
            WHEN agg.applicable_cnt = 0 THEN 'nao_aplicavel'
            WHEN agg.eval_cnt = 0 THEN 'nao_avaliado'
            WHEN agg.distinct_eval_cnt > 1 THEN 'parcial'
            WHEN agg.single_eval_status = 'aderente' AND agg.eval_cnt < agg.applicable_cnt THEN 'parcial'
            ELSE agg.single_eval_status
        END
        FROM agg
        WHERE agg.tactic_id = adherence_v2.tactic_id AND agg.technique_id = adherence_v2.technique_id
    ),
    updated_at = CURRENT_TIMESTAMP
WHERE EXISTS (
    SELECT 1 FROM affected a
    WHERE a.tactic_id = adherence_v2.tactic_id AND a.technique_id = adherence_v2.technique_id
);

COMMIT;
