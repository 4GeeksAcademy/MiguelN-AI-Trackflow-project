"use client";

import ErrorPage from "@/app/error";

/**
 * The same fallback as the app-wide `app/error.tsx`, placed inside the protected group so
 * a page that throws is replaced under the shared header and alert banner instead of
 * taking the whole layout, menus included, down with it.
 */
export default ErrorPage;
