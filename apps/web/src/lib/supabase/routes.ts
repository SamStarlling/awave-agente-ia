const AUTH_PAGES = ["/login", "/register"];

// Devolve para onde o middleware deve mandar a visita, ou null para deixar passar.
export function getRedirectPath(pathname: string, isAuthenticated: boolean): string | null {
  if (isAuthenticated) return AUTH_PAGES.includes(pathname) ? "/inbox" : null;

  const isPublic =
    pathname === "/" || AUTH_PAGES.includes(pathname) || pathname.startsWith("/auth/");
  return isPublic ? null : "/login";
}
