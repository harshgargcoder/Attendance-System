import crypto from 'node:crypto';

const JWT_SECRET = process.env.JWT_SECRET || 'attendance-app-dev-secret-change-in-prod';
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  const [salt, originalHex] = String(storedHash).split(':');
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input) {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function signToken(user) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
      iat: now,
      exp: now + TOKEN_TTL_SECONDS,
    })
  );
  const signature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${signature}`;
}

export function verifyToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;
  const expectedSig = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url');
  const sigBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(base64UrlDecode(payload));
    if (decoded.exp && decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function isTeamLeaderDesignation(designation) {
  return /\b(team\s*lead(er)?|tl)\b/i.test(String(designation || ''));
}

export function requireAuth(pool) {
  return async (req, res, next) => {
    try {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
      if (!token) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      const decoded = verifyToken(token);
      if (!decoded) {
        return res.status(401).json({ error: 'Invalid or expired token' });
      }
      const [rows] = await pool.execute(
        `SELECT u.id, u.name, u.email, u.role, u.employee_code, u.department, u.designation, u.phone, u.reporting_to,
                tl.name AS reporting_to_name, tl.employee_code AS reporting_to_code,
                EXISTS(SELECT 1 FROM users m WHERE m.reporting_to = u.id) AS has_team_members
         FROM users u
         LEFT JOIN users tl ON tl.id = u.reporting_to
         WHERE u.id = ?`,
        [decoded.sub]
      );
      const user = rows[0];
      if (!user) {
        return res.status(401).json({ error: 'User no longer exists' });
      }
      user.is_team_leader =
        user.role === 'employee' &&
        (isTeamLeaderDesignation(user.designation) || Boolean(user.has_team_members));
      req.user = user;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireHR(req, res, next) {
  if (!req.user || req.user.role !== 'hr') {
    return res.status(403).json({ error: 'HR access required for this action' });
  }
  next();
}
