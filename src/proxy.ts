import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy-session";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Skip static files, images and the PWA manifest.
  matcher: ["/((?!_next/static|_next/image|icons/|logo.svg|icon.png|manifest.webmanifest|.*\\.(?:png|jpg|svg|webp)$).*)"],
};
