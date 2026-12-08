import { createRemoteJWKSet, jwtVerify } from "jose";
import { workspaceApi } from "./api.js";

const keys = new Map();

export default {
  async fetch(request, env) {
    if (!env.TEAM_DOMAIN || !env.POLICY_AUD || !env.ALLOWED_EMAIL) {
      return new Response("Private access is not configured", { status: 503 });
    }
    const token = request.headers.get("cf-access-jwt-assertion");
    if (!token) return new Response("Authentication required", { status: 403 });
    let identity;
    try {
      const issuer = new URL(env.TEAM_DOMAIN);
      if (issuer.protocol !== "https:" || !/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer.hostname) ||
          issuer.origin !== env.TEAM_DOMAIN) throw new Error("Invalid Access team domain");
      if (!keys.has(issuer.origin)) keys.set(issuer.origin, createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer)));
      const verified = await jwtVerify(token, keys.get(issuer.origin), {
        issuer: issuer.origin, audience: env.POLICY_AUD, algorithms: ["RS256"], requiredClaims: ["exp"],
      });
      identity = verified.payload;
    } catch (error) {
      console.error("Access token verification failed", error);
      return new Response("Authentication failed", { status: 403 });
    }
    if (typeof identity.email !== "string" || identity.email.toLowerCase() !== env.ALLOWED_EMAIL.toLowerCase()) {
      return new Response("Access denied", { status: 403 });
    }
    if (new URL(request.url).pathname.startsWith("/api/")) return workspaceApi(request, env.DB);
    return env.ASSETS.fetch(request);
  },
};
