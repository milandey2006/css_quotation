import { auth, clerkClient } from '@clerk/nextjs/server';

// Who is calling, and with what role. Roles live in Clerk publicMetadata.role:
// 'super-admin' | 'admin' | anything else (or none) = office staff.
//
// Looking a user up in Clerk costs an API call, so the answer is kept for a short
// time per server instance. A role change therefore takes up to ROLE_CACHE_MS to apply.
const ROLE_CACHE_MS = 30 * 1000;
const cache = new Map(); // userId -> { at, role, name }

export const ADMIN_ROLES = ['admin', 'super-admin'];

export async function lookupUser(userId) {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < ROLE_CACHE_MS) return hit;
  const client = await clerkClient();
  const user = await client.users.getUser(userId);
  const entry = {
    at: Date.now(),
    role: user.publicMetadata?.role || 'user',
    // The same name the web pages use for punches: fullName, else firstName.
    name: String(user.fullName || user.firstName || '').trim(),
  };
  cache.set(userId, entry);
  return entry;
}

// For API routes: null when not signed in, otherwise the caller.
export async function getCaller() {
  const { userId } = await auth();
  if (!userId) return null;
  const { role, name } = await lookupUser(userId);
  return { userId, role, name, isAdmin: ADMIN_ROLES.includes(role), isSuperAdmin: role === 'super-admin' };
}

// The only API calls office staff (non-admins) may make. Everything else under /api
// needs admin or super-admin (enforced in middleware.ts). Each route below still
// limits staff further (own name only, own jobs only), so keep those checks too.
const STAFF_API = [
  ['GET', /^\/api\/works\/?$/],          // their assigned jobs (route filters to own)
  ['PUT', /^\/api\/works\/\d+\/?$/],     // job status after punch in/out (route: own job, status only)
  ['POST', /^\/api\/punch\/?$/],         // punch in/out (route: own name, server time)
  ['GET', /^\/api\/punch\/last-in\/?$/], // own last punch-in, for the worksheet start time
  ['POST', /^\/api\/worksheets\/?$/],    // worksheet line on job punch-out (route: own name)
];

export function staffMayCall(method, pathname) {
  return STAFF_API.some(([m, re]) => m === method && re.test(pathname));
}
