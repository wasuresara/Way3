/* eslint-env node */
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "path";
import { GET, OPTIONS as chatOptions, POST as chatPost } from "./api/chat.js";
import {
  OPTIONS as inquiryOptions,
  POST as inquiryPost,
} from "./api/inquiry.js";
import { GET as goGet } from "./api/go.js";
import { POST as webhookPost } from "./api/telegram-webhook.js";
import { GET as adminGet, POST as adminPost } from "./api/admin.js";

const apiRoutes = {
  "/api/chat": { GET, OPTIONS: chatOptions, POST: chatPost },
  "/api/inquiry": { OPTIONS: inquiryOptions, POST: inquiryPost },
  "/api/telegram-webhook": { POST: webhookPost },
  "/api/go": { GET: goGet },
  "/api/admin": { GET: adminGet, POST: adminPost },
};

function rewriteAdminPage(req, res, next) {
  void res;
  const path = req.url?.split("?")[0];
  if (path === "/admin" || path === "/admin/") {
    const query = req.url.includes("?")
      ? req.url.slice(req.url.indexOf("?"))
      : "";
    req.url = `/admin.html${query}`;
  }
  next();
}

function chatApi() {
  const handle = async (req, res, next) => {
    const path = req.url?.split("?")[0];
    const route = apiRoutes[path];
    if (!route) {
      next();
      return;
    }
    const chunks = [];
    if (req.method !== "GET" && req.method !== "HEAD") {
      for await (const chunk of req) chunks.push(chunk);
    }
    const body = Buffer.concat(chunks);
    const request = new Request(
      `http://${req.headers.host || "127.0.0.1"}${req.url}`,
      {
        method: req.method,
        headers: req.headers,
        body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
      },
    );
    const handler =
      req.method === "GET"
        ? route.GET
        : req.method === "OPTIONS"
          ? route.OPTIONS
          : req.method === "POST"
            ? route.POST
            : null;
    const response = handler
      ? await handler(request)
      : new Response(JSON.stringify({ ok: false }), {
          status: 405,
          headers: { "Content-Type": "application/json" },
        });
    res.statusCode = response.status;
    response.headers.forEach((value, key) => res.setHeader(key, value));
    if (!response.body) {
      res.end();
      return;
    }
    const reader = response.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(value);
    }
    res.end();
  };

  return {
    name: "chat-api",
    configureServer(server) {
      server.middlewares.use(rewriteAdminPage);
      server.middlewares.use(handle);
    },
    configurePreviewServer(server) {
      server.middlewares.use(rewriteAdminPage);
      server.middlewares.use(handle);
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [chatApi(), react()],
  base: "/",
  build: {
    assetsInlineLimit: 0, // Disable inlining assets
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        admin: resolve(__dirname, "admin.html"),
      },
    },
  },
  resolve: {
    alias: {
      "@": resolve(__dirname, "src"), // Create an alias for src directory
    },
  },
});
