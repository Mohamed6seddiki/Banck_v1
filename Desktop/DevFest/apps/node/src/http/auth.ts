/**
 * Auth middleware & login route.
 *
 * The middleware verifies the Bearer token (if present) and attaches the
 * authenticated {@link Actor} to the request. Routes then read `req.actor`.
 */
import { Router, type Request, type Response, type NextFunction } from 'express';
import { login, issueToken, verifyToken, type AuthOptions } from '../core/auth.js';
import type { Actor } from '../core/authorize.js';

/** Express request extended with the authenticated actor (if any). */
export interface AuthRequest extends Request {
  actor?: Actor;
}

/**
 * Build the auth middleware. Verifies the Bearer token and attaches `actor`.
 * Public paths (login) are skipped.
 */
export function authMiddleware(auth: AuthOptions) {
  return async (req: AuthRequest, _res: Response, next: NextFunction) => {
    if (req.path === '/api/v1/auth/login') return next(); // public
    const header = req.header('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return next(); // let route-level checks decide
    const claims = await verifyToken(token, auth);
    if (claims) {
      req.actor = {
        userId: claims.sub,
        username: claims.username,
        role: claims.role as Actor['role'],
        department: claims.department,
      };
    }
    next();
  };
}

/**
 * Build the auth router (login).
 */
export function buildAuthRouter(db: Parameters<typeof login>[0], auth: AuthOptions): Router {
  const router = Router();

  router.post('/auth/login', async (req, res) => {
    const { username, password } = req.body ?? {};
    if (!username || !password) return res.status(400).json({ error: 'username and password required' });
    const claims = await login(db, username, password);
    if (!claims) return res.status(401).json({ error: 'invalid credentials' });
    const token = await issueToken(claims, auth);
    res.json({ token, role: claims.role, department: claims.department });
  });

  return router;
}
