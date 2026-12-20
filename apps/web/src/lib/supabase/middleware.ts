import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getRedirectPath } from "./routes";

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });
  let cacheHeaders: Record<string, string> = {};

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
          // Impede que um proxy guarde a resposta com a sessão de alguém.
          cacheHeaders = headers;
          Object.entries(headers).forEach(([name, value]) =>
            supabaseResponse.headers.set(name, value)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const redirectPath = getRedirectPath(request.nextUrl.pathname, !!user);
  if (!redirectPath) return supabaseResponse;

  const url = request.nextUrl.clone();
  url.pathname = redirectPath;
  url.search = "";
  const response = NextResponse.redirect(url);
  // O redirecionamento precisa levar os cookies renovados, senão a sessão se perde.
  supabaseResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
  Object.entries(cacheHeaders).forEach(([name, value]) => response.headers.set(name, value));
  return response;
}
