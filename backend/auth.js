const crypto = require('crypto');

const SESSION_COOKIE_NAME = 'f3_session';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas
const VALID_ROLES = new Set(['ADM', 'User_Comum']);

function validateStrongPassword(password) {
    const str = typeof password === 'string' ? password : '';
    const checks = {
        minLength: str.length >= 8,
        hasLower: /[a-z]/.test(str),
        hasUpper: /[A-Z]/.test(str),
        hasNumber: /[0-9]/.test(str),
        hasSpecial: /[^A-Za-z0-9]/.test(str)
    };
    const valid = Object.values(checks).every(Boolean);
    if (!valid) {
        return {
            valid: false,
            checks,
            error: 'A senha deve ter no mínimo 8 caracteres, contendo letras minúsculas, maiúsculas, números e caracteres especiais.'
        };
    }
    return { valid: true, checks };
}

function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
    return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
    if (!storedHash || !storedHash.includes(':')) return false;
    const [salt, keyHex] = storedHash.split(':');
    const derived = crypto.scryptSync(String(password), salt, 64);
    const storedBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
}

function generateSessionToken() {
    return crypto.randomBytes(32).toString('hex');
}

function parseCookies(cookieHeader) {
    const cookies = {};
    if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
    cookieHeader.split(';').forEach(part => {
        const idx = part.indexOf('=');
        if (idx === -1) return;
        const name = part.slice(0, idx).trim();
        const val = part.slice(idx + 1).trim();
        if (name) {
            try {
                cookies[name] = decodeURIComponent(val);
            } catch {
                cookies[name] = val;
            }
        }
    });
    return cookies;
}

function extractSessionToken(req) {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[SESSION_COOKIE_NAME]) {
        return cookies[SESSION_COOKIE_NAME];
    }
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
        return authHeader.slice(7).trim();
    }
    return null;
}

function setSessionCookie(res, token) {
    const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
    res.setHeader(
        'Set-Cookie',
        `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}`
    );
}

function clearSessionCookie(res) {
    res.setHeader(
        'Set-Cookie',
        `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`
    );
}

function createAuthHelpers({ dbGet, dbRun }) {
    async function ensureDefaultAdmin() {
        const countRow = await dbGet(`SELECT COUNT(*) AS cnt FROM users`);
        if (countRow && countRow.cnt > 0) {
            return;
        }

        const defaultName = (process.env.ADMIN_NAME || 'Administrador').trim();
        const defaultEmail = (process.env.ADMIN_EMAIL || 'admin@sicredi.com.br').trim().toLowerCase();
        const defaultPassword = process.env.ADMIN_PASSWORD || 'Admin@123';
        const passwordHash = hashPassword(defaultPassword);

        await dbRun(
            `INSERT INTO users (name, email, password_hash, role, active, must_change_password) VALUES (?, ?, ?, 'ADM', 1, 1)`,
            [defaultName, defaultEmail, passwordHash]
        );
        console.log(`Usuário ADM inicial criado: ${defaultEmail} (troca de senha obrigatória no primeiro acesso).`);
    }

    async function getSessionUser(req) {
        const token = extractSessionToken(req);
        if (!token) return null;

        const row = await dbGet(
            `
            SELECT u.id, u.name, u.email, u.role, u.active, u.must_change_password, s.expires_at
            FROM sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token = ?
            `,
            [token]
        );

        if (!row) return null;
        if (!row.active || new Date(row.expires_at).getTime() <= Date.now()) {
            await dbRun(`DELETE FROM sessions WHERE token = ?`, [token]).catch(() => {});
            return null;
        }

        return {
            id: row.id,
            name: row.name,
            email: row.email,
            role: row.role,
            must_change_password: Boolean(row.must_change_password),
            token
        };
    }

    async function createSession(userId) {
        const token = generateSessionToken();
        const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
        await dbRun(
            `INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)`,
            [token, userId, expiresAt]
        );
        dbRun(`DELETE FROM sessions WHERE expires_at <= ?`, [new Date().toISOString()]).catch(() => {});
        return token;
    }

    async function deleteSession(token) {
        if (!token) return;
        await dbRun(`DELETE FROM sessions WHERE token = ?`, [token]);
    }

    function requireAuth(req, res, next) {
        getSessionUser(req)
            .then(user => {
                if (!user) {
                    return res.status(401).json({ error: 'Autenticação necessária. Faça login para continuar.' });
                }
                req.user = user;
                next();
            })
            .catch(err => res.status(500).json({ error: err.message }));
    }

    function requireEditor(req, res, next) {
        getSessionUser(req)
            .then(user => {
                if (!user) {
                    return res.status(401).json({ error: 'Autenticação necessária. Faça login para editar aderências.' });
                }
                if (!VALID_ROLES.has(user.role)) {
                    return res.status(403).json({ error: 'Perfil sem permissão para edição.' });
                }
                if (user.must_change_password) {
                    return res.status(403).json({
                        error: 'É obrigatório alterar sua senha no primeiro acesso antes de realizar alterações.',
                        code: 'PASSWORD_CHANGE_REQUIRED'
                    });
                }
                req.user = user;
                next();
            })
            .catch(err => res.status(500).json({ error: err.message }));
    }

    function requireAdmin(req, res, next) {
        getSessionUser(req)
            .then(user => {
                if (!user) {
                    return res.status(401).json({ error: 'Autenticação necessária. Faça login como ADM.' });
                }
                if (user.role !== 'ADM') {
                    return res.status(403).json({ error: 'Acesso negado. Apenas usuários com privilégio ADM podem realizar esta ação.' });
                }
                if (user.must_change_password) {
                    return res.status(403).json({
                        error: 'É obrigatório alterar sua senha no primeiro acesso antes de realizar alterações.',
                        code: 'PASSWORD_CHANGE_REQUIRED'
                    });
                }
                req.user = user;
                next();
            })
            .catch(err => res.status(500).json({ error: err.message }));
    }

    return {
        ensureDefaultAdmin,
        getSessionUser,
        createSession,
        deleteSession,
        requireAuth,
        requireEditor,
        requireAdmin
    };
}

module.exports = {
    SESSION_COOKIE_NAME,
    VALID_ROLES,
    validateStrongPassword,
    hashPassword,
    verifyPassword,
    extractSessionToken,
    setSessionCookie,
    clearSessionCookie,
    createAuthHelpers
};
