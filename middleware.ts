import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { lookupUser, ADMIN_ROLES, staffMayCall } from "./app/lib/access";

const isPublicRoute = createRouteMatcher([
    '/sign-in(.*)',
    '/sign-up(.*)',
    '/api/webhooks(.*)',
    '/share(.*)',
    '/api/public(.*)',
    // Public APK download for field employees to install the mobile app.
    '/downloads(.*)',
    // Field-employee mobile app: authenticates via its own device bearer token, not a Clerk session.
    '/api/mobile(.*)',
    // Installable PWA for iPhone field staff (served from public/app/). It pairs
    // with its own device token like the Android app — no Clerk session.
    '/app(.*)',
    // Scheduled cleanup jobs invoked by Vercel Cron (no Clerk session); guarded by CRON_SECRET.
    '/api/cron(.*)',
    // Pretty public-viewer URLs for shared documents, e.g. /quotation/dura-exports-css-jun-2026-261-a8f3k9b2.
    // Must exclude the "create" and "bin" pages of each section, which stay behind auth.
    /^\/quotation\/(?!(?:create|bin)\/?$)[^/]+\/?$/,
    /^\/proforma\/(?!(?:create|bin)\/?$)[^/]+\/?$/,
    /^\/estimate\/(?!(?:create|bin)\/?$)[^/]+\/?$/,
]);

export default clerkMiddleware(async (auth, request) => {
    if (isPublicRoute(request)) return;

    const { userId } = await auth.protect();

    // Default-deny for the API: every /api route needs admin or super-admin, except the
    // few calls office staff need (see staffMayCall in app/lib/access.js). This also covers
    // any route added later, so a new route is admin-only until it is deliberately opened.
    const { pathname } = request.nextUrl;
    if (!pathname.startsWith('/api/')) return;

    let role;
    try {
        ({ role } = await lookupUser(userId));
    } catch (error) {
        console.error('Role lookup failed:', error);
        return NextResponse.json({ error: 'Could not check your access. Please try again.' }, { status: 503 });
    }
    if (ADMIN_ROLES.includes(role)) return;
    if (staffMayCall(request.method, pathname)) return;
    return NextResponse.json({ error: 'You do not have permission to do this.' }, { status: 403 });
}, { clockSkewInMs: 60000 });

export const config = {
    matcher: [
        // Skip Next.js internals and all static files, unless found in search params
        '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
        // Always run for API routes
        '/(api|trpc)(.*)',
    ],
};
