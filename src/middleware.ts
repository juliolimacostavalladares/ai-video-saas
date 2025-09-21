import { authMiddleware } from "@clerk/nextjs";

export default authMiddleware({
  // Rotas que podem ser acessadas sem login
  publicRoutes: [
    "/",
    "/api/public(.*)",
    "/api/webhooks(.*)",
    "/bull-dashboard",
    "/bull",
  ],
});

export const config = {
  matcher: [
    // Aplica o middleware em todas as rotas, exceto arquivos estáticos e _next
    "/((?!_next|.*\\..*).*)",
  ],
};
