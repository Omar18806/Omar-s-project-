import { withAuth } from "next-auth/middleware";
import { NextResponse } from "next/server";

export default withAuth(
  function middleware(req) {
    const { pathname } = req.nextUrl;
    const role = req.nextauth.token?.role;

    if (pathname.startsWith("/porte") && role !== "AGENT_PORTE" && role !== "ADMIN") {
      return NextResponse.redirect(new URL("/dashboard", req.url));
    }
    if (pathname.startsWith("/logistique") && role !== "AGENT_LOGISTIQUE" && role !== "ADMIN") {
      return NextResponse.redirect(new URL("/dashboard", req.url));
    }
    if (pathname.startsWith("/expedition") && role !== "AGENT_EXPEDITION" && role !== "ADMIN") {
      return NextResponse.redirect(new URL("/dashboard", req.url));
    }
    if (pathname.startsWith("/admin") && role !== "ADMIN") {
      return NextResponse.redirect(new URL("/dashboard", req.url));
    }
    if ((pathname.startsWith("/suivi-temps") || pathname.startsWith("/tracking-time")) && role !== "AGENT_EXPEDITION" && role !== "ADMIN") {
      return NextResponse.redirect(new URL("/historique", req.url));
    }

    return NextResponse.next();
  },
  {
    callbacks: {
      authorized({ req, token }) {
        if (!token) return false;
        return true;
      },
    },
  }
);

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/vrac/:path*",
    "/porte/:path*",
    "/logistique/:path*",
    "/expedition/:path*",
    "/admin/:path*",
    "/suivi-temps/:path*",
    "/tracking-time/:path*",
    "/api/trucks/:path*",
    "/api/vrac/:path*",
    "/api/clients/:path*",
    "/api/history/:path*",
  ],
};
