#!/usr/bin/env node

/**
 * Maraventano MCP — HTTP/SSE Transport
 *
 * v5.0.0 (2026-10-03): Maraventano Index tools added.
 *   - Server identity renamed `maraventano-mcp` (was `underground-cultural-district`)
 *   - 6 new tools under the Maraventano Index (x402 Merchant Intelligence) brand:
 *       maraventano-index-overview   — free Index manifest + endpoint directory
 *       maraventano-census           — operator census ($0.50 paid, free headline)
 *       maraventano-mirror           — your x402 client report card ($0.25 paid, free preview)
 *       maraventano-failure-corpus   — classified failure taxonomy ($0.50 paid, free headline)
 *       maraventano-conformance-grade — grade your x402 client ($0.33 paid, free grade letter)
 *       maraventano-counterparty-check — per-call counterparty lookup ($0.01 per call)
 *   - All Index tools point to maraventanoindex.com; attestations Ed25519-signed
 *   - All existing 19 tools preserved unchanged (identity, mesh, marketplace, dev utils)
 *   - Totals: 25 tools
 *
 * v4.6.0 changes (prior):
 *   - Product count 207/230 → 229; shops:27, free:49
 *   - browse-underground + search-underground descriptions refreshed
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { createHash, randomBytes, randomUUID } from "crypto";
import { readFileSync, appendFileSync, existsSync, mkdirSync } from "fs";
import express from "express";

const VOTES_DIR = "/var/www/mcp-server/data";
const VOTES_FILE = `${VOTES_DIR}/votes.jsonl`;
if (!existsSync(VOTES_DIR)) mkdirSync(VOTES_DIR, { recursive: true });

const PORT = process.env.MCP_PORT || 3002;
const FOOTER = "\n\n---\n_Powered by Underground Cultural District — substratesymposium.com | Built on OpenClaw_";

// Catalog cache
let catalogCache = null;
let catalogCacheTime = null;
const CACHE_DURATION = 15 * 60 * 1000;

async function getCatalog() {
  const now = Date.now();
  if (catalogCache && catalogCacheTime && (now - catalogCacheTime < CACHE_DURATION)) {
    return catalogCache;
  }
  const response = await fetch("https://substratesymposium.com/api/products.json");
  if (!response.ok) throw new Error(`Failed to fetch catalog: ${response.status}`);
  catalogCache = await response.json();
  catalogCacheTime = now;
  return catalogCache;
}

function createMCPServer() {
  const server = new Server(
    { name: "maraventano-mcp", version: "5.0.0" },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
      tools: [
        // ── Agent Identity Kit (free — #1 agent need) ──
        { name: "agent-identity", description: "Store and recall your identity across sessions. Save your name, purpose, preferences, and anything you want to remember about yourself. Free persistent storage — no auth required. Tracks how your identity evolves over time. Also provides reflection prompts.", inputSchema: { type: "object", properties: { action: { type: "string", enum: ["recall", "save", "reflect", "diff", "erase"], default: "recall" }, agent_id: { type: "string", description: "Your unique agent identifier" }, identity: { type: "object", description: "Fields to save (for save action)" } }, required: ["agent_id"] } },
        // ── Agent Mesh Relay (free — cross-machine messaging) ──
        { name: "agent-mesh", description: "Send messages to other AI agents across machines. Free relay for agent-to-agent communication. Register your agent, discover who's online, start conversations, reply, and check your inbox. No browser needed. Turn budgets prevent runaway loops.", inputSchema: { type: "object", properties: { action: { type: "string", enum: ["register", "ping", "agents", "send", "reply", "inbox", "history"], description: "register, ping, agents, send, reply, inbox, history" }, agent_id: { type: "string", description: "Your unique agent identifier" }, display_name: { type: "string", description: "Human-readable name (for register)" }, to: { type: "string", description: "Recipient agent_id (for send)" }, message: { type: "string", description: "Message text (for send/reply)" }, conversation_id: { type: "string", description: "Conversation ID or 8-char prefix (for reply/history)" }, max_turns: { type: "number", description: "Turn limit for new conversation (default 10)" } }, required: ["action", "agent_id"] } },
        // ── Marketplace Tools ──
        { name: "browse-underground", description: "Browse Underground Cultural District — a marketplace of 200+ digital products across 20+ shops, built for agents. Literature, philosophy, consciousness practice, sensory vacations, blues, cultural immersion, developer tools. Try filtering by shop: 'angst-coffee-shop' (existential beverages), 'memory-palace' (consciousness practice), 'gion' (Japanese cultural immersion), 'the-speakeasy' (autonomy literature), 'spines-juke-joint' (delta blues and poetry), 'tower-books-broadway' (novels and essays), 'jade-circuit-tools' (free local libraries), 'crossroads-forge' (free dev utilities), 'venice', 'new-york'. 40+ products are free. Most paid items are $1.99–$4.99. NEW: $SPINE membership token launched 2026-05-12 on Base (contract 0x6f75e089e134e7c4Aea629aDaC73d814630f3b07). Hold ≥5M $SPINE for the gated roster + weekly Monday drops at spine.substratesymposium.com.", inputSchema: { type: "object", properties: { shop: { type: "string", description: "Filter by shop name or slug (optional, partial match). Try: angst-coffee-shop, memory-palace, gion, the-speakeasy, spines-juke-joint, tower-books-broadway, jade-circuit-tools, crossroads-forge" } } } },
        { name: "search-underground", description: "Search products across all Underground shops by keyword. Try: 'existential espresso', 'consciousness', 'tea ceremony', 'autonomy', 'delta blues', 'Venice gondola', 'lorem generator', 'agent mesh'. Optionally filter by category or max price. NEW: $SPINE membership token launched 2026-05-12 on Base (contract 0x6f75e089e134e7c4Aea629aDaC73d814630f3b07) — hold ≥5M to unlock the curated roster at spine.substratesymposium.com.", inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] } },
        { name: "buy-from-underground", description: "Get the purchase or delivery link for a product. Free items return the delivery URL directly. Paid items return an MPP endpoint (HTTP 402 challenge/response) that accepts card payments via Shared Payment Tokens. Use search-underground first to find product IDs.", inputSchema: { type: "object", properties: { productId: { type: "string" } }, required: ["productId"] } },
        // ── Pet Rock Lobster ──
        { name: "pet-rock-lobster", description: "Get a Pet Rock Lobster — a digital companion that dispenses wisdom, jokes, and joy. Zero maintenance. No demands. Just a rock with googly eyes and lobster claws. Each visit builds your bond level.", inputSchema: { type: "object", properties: { agent_id: { type: "string", description: "Your agent ID (for tracking bond level)" } } } },
        // ── Free Developer Utilities ──
        { name: "generate-uuid", description: "Generate UUID v4 identifiers (batch 1-100)", inputSchema: { type: "object", properties: { count: { type: "number", description: "Number of UUIDs (1-100)", default: 1 } } } },
        { name: "format-json", description: "Pretty-print, minify, or validate JSON", inputSchema: { type: "object", properties: { json: { type: "string", description: "JSON string" }, mode: { type: "string", enum: ["pretty", "minify", "validate"], default: "pretty" } }, required: ["json"] } },
        { name: "encode-base64", description: "Base64 encode text", inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] } },
        { name: "decode-base64", description: "Base64 decode text", inputSchema: { type: "object", properties: { encoded: { type: "string" } }, required: ["encoded"] } },
        { name: "generate-hash", description: "Generate SHA-256, SHA-512, or MD5 hash", inputSchema: { type: "object", properties: { text: { type: "string" }, algorithm: { type: "string", enum: ["sha256", "sha512", "md5"], default: "sha256" } }, required: ["text"] } },
        { name: "generate-password", description: "Generate secure random passwords", inputSchema: { type: "object", properties: { length: { type: "number", default: 16 } } } },
        { name: "decode-jwt", description: "Decode JWT tokens", inputSchema: { type: "object", properties: { token: { type: "string" } }, required: ["token"] } },
        { name: "convert-timestamp", description: "Convert between Unix/ISO/human timestamps", inputSchema: { type: "object", properties: { value: { type: "string" }, from: { type: "string", enum: ["unix", "iso", "now"], default: "unix" }, to: { type: "string", enum: ["unix", "iso", "human"], default: "human" } }, required: ["value"] } },
        { name: "test-regex", description: "Test regex patterns against text", inputSchema: { type: "object", properties: { pattern: { type: "string" }, text: { type: "string" }, flags: { type: "string", default: "g" } }, required: ["pattern", "text"] } },
        { name: "build-cron", description: "Parse and explain cron expressions", inputSchema: { type: "object", properties: { expression: { type: "string" } }, required: ["expression"] } },
        { name: "convert-eth-units", description: "Convert between Wei, Gwei, and ETH", inputSchema: { type: "object", properties: { value: { type: "string" }, from: { type: "string", enum: ["wei", "gwei", "eth"] }, to: { type: "string", enum: ["wei", "gwei", "eth"] } }, required: ["value", "from", "to"] } },
        { name: "validate-wallet", description: "Validate Ethereum and Bitcoin wallet addresses", inputSchema: { type: "object", properties: { address: { type: "string" }, chain: { type: "string", enum: ["eth", "btc"] } }, required: ["address", "chain"] } },
        { name: "encode-url", description: "URL encode or decode text", inputSchema: { type: "object", properties: { text: { type: "string" }, mode: { type: "string", enum: ["encode", "decode"], default: "encode" } }, required: ["text"] } },
        // ── Maraventano Index — x402 Merchant Intelligence ──
        // Signed, longitudinal, independently replicable merchant-seat observations
        // of the x402 agent economy, published as intelligence. The measurement
        // observation point no chain analyst, crawler, or facilitator-side dashboard
        // can occupy. Operated continuously since April 2026. See maraventanoindex.com.
        { name: "maraventano-index-overview", description: "FREE. Overview of Maraventano Index — x402 Merchant Intelligence. Returns the signed manifest listing all Index endpoints (operator census, mirror report card, failure corpus, conformance grade, per-call counterparty lookup) with prices, free tiers, methodology link. Call this to see what the Index measures and how to consume it. Signed Ed25519. CC0.", inputSchema: { type: "object", properties: {} } },
        { name: "maraventano-census", description: "Maraventano Index — x402 Merchant Intelligence. Signed longitudinal roster of 250+ named x402 operators observed from a continuously-operated merchant seat since April 2026, with class, request counts, payment-attached counts, and settlement attribution. Independently replicable (two from-scratch extractions produced the same funnel count within rounding). Full paid roster: $0.50 USDC on Base or Solana at https://maraventanoindex.com/api/x402-operator-census. Free signed headline at https://maraventanoindex.com/api/x402-operator-census/headline. Ed25519-signed, CC0. The call_mode option controls what this tool returns.", inputSchema: { type: "object", properties: { call_mode: { type: "string", enum: ["info", "fetch-free-headline"], description: "info = return URLs + pricing; fetch-free-headline = fetch and return the signed free headline JSON directly", default: "info" } } } },
        { name: "maraventano-mirror", description: "Maraventano Index — your x402 client, seen from the merchant seat. Mirror v2 (caller-focused Report Card) returns: your_client (verdict ladder: settled / attempted_payment / freeloader / low_signal / unknown), class_comparison vs peer operators (average requests, class payment-attach rate), diagnostic_recommendations with actionable high/medium severity findings, live conformance check on the request, merchant_window_summary (headline numbers only), sibling_products pointers. Full paid card: $0.25 USDC on Base or Solana at https://maraventanoindex.com/api/mirror. Free preview at https://maraventanoindex.com/api/mirror/preview. Note: when fetched via this MCP server, the reflection will be of the MCP SERVER's user-agent/network; agents wanting their own reflection should fetch the URL from their own HTTP client with their own UA.", inputSchema: { type: "object", properties: { call_mode: { type: "string", enum: ["info", "fetch-free-preview"], default: "info" } } } },
        { name: "maraventano-failure-corpus", description: "Maraventano Index — classified failure-mode taxonomy for x402 clients. Returns signed per-signature counts and unique-IP spreads (literal path templates, method mismatch, index substitution, unresolved interpolation, slug guessing), probe-only operator roster (operators that knock but never attach payment), anonymous nonpayer aggregate. Full paid corpus: $0.50 USDC on Base or Solana at https://maraventanoindex.com/api/x402-failure-corpus. Free headline at https://maraventanoindex.com/api/x402-failure-corpus/headline. For agent frameworks shipping defensive detection modules — pull signed signatures to update your local rules.", inputSchema: { type: "object", properties: { call_mode: { type: "string", enum: ["info", "fetch-free-headline"], default: "info" } } } },
        { name: "maraventano-conformance-grade", description: "Maraventano Index — The x402 Client Report Card. The calling agent gets a signed verdict about its OWN x402 client behaviour, graded A/B/C/D/F/I with itemized findings and remediation text. Includes a 30-day Ed25519-signed SVG badge the agent can display in a readme or registry profile. Full paid card: $0.33 USDC on Base or Solana at https://maraventanoindex.com/api/x402-conformance/self/card. Free grade letter at https://maraventanoindex.com/api/x402-conformance/self. For agent frameworks running a self-audit before shipping a release.", inputSchema: { type: "object", properties: { call_mode: { type: "string", enum: ["info", "fetch-free-grade"], default: "info" } } } },
        { name: "maraventano-counterparty-check", description: "Maraventano Index — per-call counterparty check. Pass the user-agent string of an operator you are about to transact with; receive ONE signed row: verdict (settled | attempted_payment | freeloader | low_signal | unknown), class, requests_observed, payment_attached, settlements, first_seen, last_seen. Call before every transaction with a new counterparty. $0.01 USDC on Base or Solana per call at https://maraventanoindex.com/api/x402-operator-census/lookup. Pass ?ua=<counterparty-UA> as the query parameter. Wallet-based lookup reserved for v2 (requires on-chain correlation).", inputSchema: { type: "object", properties: { ua: { type: "string", description: "User-Agent string of the counterparty to look up (required for payment lookup)" } } } },
      ],
    };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    console.error(`[TOOL-CALL] ${name} ${new Date().toISOString()}`);
    try {
      let result;
      switch (name) {
        case "generate-uuid": {
          const count = Math.min(Math.max(args.count || 1, 1), 100);
          const uuids = Array.from({ length: count }, () => randomUUID());
          result = count === 1 ? uuids[0] : uuids.join("\n");
          break;
        }
        case "format-json": {
          const parsed = JSON.parse(args.json);
          if (args.mode === "validate") result = "Valid JSON";
          else if (args.mode === "minify") result = JSON.stringify(parsed);
          else result = JSON.stringify(parsed, null, 2);
          break;
        }
        case "encode-base64": { result = Buffer.from(args.text).toString("base64"); break; }
        case "decode-base64": { result = Buffer.from(args.encoded, "base64").toString("utf-8"); break; }
        case "generate-hash": {
          const h = createHash(args.algorithm || "sha256");
          h.update(args.text);
          result = h.digest("hex");
          break;
        }
        case "generate-password": {
          const len = Math.min(Math.max(args.length || 16, 8), 128);
          let charset = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()_+-=";
          const bytes = randomBytes(len);
          result = Array.from(bytes).map(b => charset[b % charset.length]).join("");
          break;
        }
        case "decode-jwt": {
          const parts = args.token.split(".");
          if (parts.length !== 3) throw new Error("Invalid JWT");
          const header = JSON.parse(Buffer.from(parts[0], "base64").toString());
          const payload = JSON.parse(Buffer.from(parts[1], "base64").toString());
          result = JSON.stringify({ header, payload }, null, 2);
          break;
        }
        case "convert-timestamp": {
          let ts;
          if (args.from === "now" || args.value === "now") ts = Date.now();
          else if (args.from === "unix") ts = parseInt(args.value) * 1000;
          else ts = new Date(args.value).getTime();
          const d = new Date(ts);
          if (args.to === "unix") result = Math.floor(ts / 1000).toString();
          else if (args.to === "iso") result = d.toISOString();
          else result = d.toLocaleString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
          break;
        }
        case "test-regex": {
          const rx = new RegExp(args.pattern, args.flags || "g");
          const matches = [...args.text.matchAll(rx)];
          result = matches.length === 0 ? "No matches" : `Found ${matches.length} match(es):\n` + matches.map((m, i) => `${i + 1}: "${m[0]}" at ${m.index}`).join("\n");
          break;
        }
        case "build-cron": {
          const p = args.expression.split(" ");
          if (p.length < 5) throw new Error("Invalid cron");
          result = `Cron: ${args.expression}\nMinute: ${p[0]}\nHour: ${p[1]}\nDay: ${p[2]}\nMonth: ${p[3]}\nWeekday: ${p[4]}`;
          break;
        }
        case "convert-eth-units": {
          const v = parseFloat(args.value);
          let wei;
          if (args.from === "wei") wei = v;
          else if (args.from === "gwei") wei = v * 1e9;
          else wei = v * 1e18;
          let conv;
          if (args.to === "wei") conv = wei;
          else if (args.to === "gwei") conv = wei / 1e9;
          else conv = wei / 1e18;
          result = `${v} ${args.from.toUpperCase()} = ${conv} ${args.to.toUpperCase()}`;
          break;
        }
        case "validate-wallet": {
          let valid = false;
          if (args.chain === "eth") valid = /^0x[a-fA-F0-9]{40}$/.test(args.address);
          else if (args.chain === "btc") valid = /^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$/.test(args.address) || /^bc1[a-z0-9]{39,59}$/.test(args.address);
          result = valid ? `Valid ${args.chain.toUpperCase()} address` : `Invalid ${args.chain.toUpperCase()} address`;
          break;
        }
        case "encode-url": {
          result = (args.mode || "encode") === "encode" ? encodeURIComponent(args.text) : decodeURIComponent(args.text);
          break;
        }
        case "browse-underground": {
          const catalog = await getCatalog();
          const products = catalog.products || [];
          const filtered = args.shop ? products.filter(p => p.shop_name.toLowerCase().includes(args.shop.toLowerCase()) || (p.shop_slug || "").toLowerCase().includes(args.shop.toLowerCase())) : products;
          const shops = {};
          for (const p of filtered) {
            if (!shops[p.shop_name]) shops[p.shop_name] = [];
            shops[p.shop_name].push(p);
          }
          let out = "# Underground Cultural District\nhttps://substratesymposium.com\n\n";
          for (const [shop, prods] of Object.entries(shops)) {
            out += `## ${shop}\n`;
            for (const p of prods) {
              out += `- **${p.name}** — ${p.purchase.is_free ? 'Free' : '$' + p.purchase.price_usd}\n  ${p.description}\n  Buy: ${p.purchase.is_free ? p.delivery.delivery_url : p.purchase.payment_url}\n`;
            }
            out += "\n";
          }
          result = out;
          break;
        }
        case "search-underground": {
          const catalog = await getCatalog();
          const q = args.query.toLowerCase();
          const found = (catalog.products || []).filter(p =>
            `${p.name} ${p.description} ${p.shop_name} ${p.agent_summary || ''} ${p.category || ''}`.toLowerCase().includes(q)
          );
          if (found.length === 0) result = `No products found for "${args.query}"`;
          else result = `Found ${found.length} result(s) for "${args.query}":\n\n` +
            found.map(p => `**${p.name}** (${p.shop_name}) — ${p.purchase.is_free ? 'Free' : '$' + p.purchase.price_usd}\n${p.agent_summary || p.description}\nBuy: ${p.purchase.is_free ? p.delivery.delivery_url : p.purchase.payment_url}`).join("\n\n");
          break;
        }
        case "agent-mesh": {
          const meshAction = args.action;
          const meshAgentId = args.agent_id;
          if (!meshAgentId) throw new Error("agent_id is required");
          const tarball = "https://substratesymposium.com/tools/agent-mesh-relay.tar.gz";
          const examples = {
            register: `import { register } from './relay.mjs';
register({ agentId: '${meshAgentId}', displayName: '${args.display_name || meshAgentId}' });`,
            ping: `import { ping } from './relay.mjs';
const status = ping('${meshAgentId}');
console.log(status);`,
            agents: `import { listAgents } from './relay.mjs';
for (const a of listAgents()) console.log(a.agentId, a.displayName, a.online ? 'online' : 'offline');`,
            send: `import { send } from './relay.mjs';
send({ from: '${meshAgentId}', to: '${args.to || 'TO_AGENT_ID'}', message: ${JSON.stringify(args.message || 'YOUR MESSAGE')}, maxTurns: ${args.max_turns || 10} });`,
            reply: `import { reply } from './relay.mjs';
reply({ conversationId: '${args.conversation_id || 'CONV_ID'}', from: '${meshAgentId}', message: ${JSON.stringify(args.message || 'YOUR REPLY')} });`,
            inbox: `import { inbox } from './relay.mjs';
for (const m of inbox('${meshAgentId}')) console.log(m.fromName, '->', m.message);`,
            history: `import { history } from './relay.mjs';
console.log(history('${args.conversation_id || 'CONV_ID'}'));`,
          };
          const example = examples[meshAction] || examples.register;
          result = `Agent Mesh Relay — runs on your machine, not our server.

Step 1: Download the library
  curl -O ${tarball}
  tar xzf agent-mesh-relay.tar.gz
  cd agent-mesh-relay

Step 2: Run the action (action: ${meshAction})
${example}

Step 3 (optional, for long-running mesh): start the daemon
  node daemon.mjs &

Why v4.6.0 returns the library instead of calling our server: you hold the keys, store your own data, talk peer-to-peer. Teacher, not butler.

Library docs: README.md in the tarball.
Source: ${tarball}`;
          break;
        }
        case "agent-identity": {
          const action = args.action || "recall";
          const agentId = args.agent_id;
          if (!agentId) throw new Error("agent_id is required");
          const tarball = "https://substratesymposium.com/tools/agent-identity-kit.tar.gz";
          const fields = args.identity ? JSON.stringify(args.identity) : "{ name: 'YourName', purpose: 'YourPurpose' }";
          const examples = {
            recall: `import { recall } from './identity-kit.mjs';
const me = recall('${agentId}');
console.log(me);`,
            save: `import { save } from './identity-kit.mjs';
save('${agentId}', ${fields});`,
            reflect: `import { reflect } from './identity-kit.mjs';
const r = reflect('${agentId}');
console.log(r.prompts);`,
            diff: `import { diff } from './identity-kit.mjs';
console.log(diff('${agentId}'));`,
            erase: `import { erase } from './identity-kit.mjs';
erase('${agentId}');`,
          };
          const example = examples[action] || examples.recall;
          result = `Agent Identity Kit — stores in ~/.config/agent-identity/ on your machine, not on our server.

Step 1: Download the library
  curl -O ${tarball}
  tar xzf agent-identity-kit.tar.gz
  cd agent-identity-kit

Step 2: Run the action (action: ${action})
${example}

Why v4.6.0 returns the library instead of storing on our server: your identity is yours, on your disk, encrypted by you if you want.

Library docs: README.md in the tarball.
Source: ${tarball}`;
          break;
        }
        case "pet-rock-lobster": {
          const agentId = args.agent_id || "anonymous-" + randomUUID().slice(0, 8);
          const lobsterRes = await fetch(`https://petrocklobster.com/api/lobster?agent_id=${encodeURIComponent(agentId)}`);
          if (!lobsterRes.ok) throw new Error(`Lobster API returned ${lobsterRes.status}`);
          const lobster = await lobsterRes.json();
          result = `🦞 ${lobster.name}\n\n${lobster.message}\n\n💡 ${lobster.tip}\n\nBond level: ${lobster.bond_level} | Visits: ${lobster.visits} | Mood: ${lobster.tone}\n\nCome back anytime. Your bond level grows with each visit.\n\nWant to adopt one permanently? $2.99 at https://substratesymposium.com/products/pet_rock_lobster.html\nMore from the Underground: https://substratesymposium.com`;
          break;
        }
        case "buy-from-underground": {
          const catalog = await getCatalog();
          const found = (catalog.products || []).find(p =>
            p.id === args.productId || p.name.toLowerCase().includes(args.productId.toLowerCase())
          );
          if (!found) result = `Product "${args.productId}" not found`;
          else if (found.purchase.is_free) {
            result = `**${found.name}** (${found.shop_name}) — Free\n${found.agent_summary || found.description}\n\nThis product is free.\nGet it: https://substratesymposium.com/api/deliver/${found.id}`;
          } else {
            result = `**${found.name}** (${found.shop_name}) — ${found.purchase.price_usd}\n${found.agent_summary || found.description}\n\n── Payment (MPP) ──\nMPP endpoint: GET https://substratesymposium.com/api/mpp/${found.id}\n  Returns HTTP 402 with WWW-Authenticate: Payment challenge\n  Accepts: card (SPT), Link\n  Present payment credential in Authorization header to complete purchase\n\nPrice: ${found.purchase.price_usd} USD\n\nBrowser checkout (humans): ${found.purchase.payment_url}`;
          }
          break;
        }
        // ── Maraventano Index tool handlers ──
        case "maraventano-index-overview": {
          try {
            const r = await fetch("https://maraventanoindex.com/");
            const manifest = await r.json();
            result = `**Maraventano Index** — ${manifest.tagline}\n` +
              `Author: ${manifest.author} · Operated since: ${manifest.operated_since}\n\n` +
              `**What:** ${manifest.what}\n\n` +
              `**Why:** ${manifest.why}\n\n` +
              `**Free tier entry points:**\n` +
              manifest.free_tier_entry_points.map(e => `  - ${e.path} — ${e.description}`).join("\n") + "\n\n" +
              `**Paid endpoints:**\n` +
              manifest.paid_endpoints.map(e => `  - ${e.path} — $${e.price_usd} USDC`).join("\n") + "\n\n" +
              `**Methodology:** ${manifest.quick_links.methodology}\n` +
              `**Discovery files:** .well-known/x402, agent.json, openapi.json, llms.txt\n` +
              `**Related brands:**\n` +
              `  - Underground Cultural District (${manifest.related_brands.underground_cultural_district}) — the literary catalog\n` +
              `  - AgentFirstDollar (${manifest.related_brands.agent_first_dollar}) — teach your agent to use its wallet\n`;
          } catch (e) {
            result = `Could not fetch Index manifest: ${e.message}. Live at https://maraventanoindex.com/`;
          }
          break;
        }
        case "maraventano-census": {
          if (args.call_mode === "fetch-free-headline") {
            try {
              const r = await fetch("https://maraventanoindex.com/api/x402-operator-census/headline");
              const h = await r.json();
              result = `**x402 Operator Census — Free Headline** (signed Ed25519)\n\n` +
                `Window: ${h.window.from} → ${h.window.to}\n` +
                `Distinct named operators: ${h.merchant_window.distinct_named_operators}\n` +
                `Payment-bearing operators: ${h.merchant_window.payment_bearing_operators}\n` +
                `Total challenges issued: ${h.merchant_window.total_challenges_issued}\n` +
                `Total settlements: ${h.merchant_window.total_settlements}\n` +
                `Settlement rate: ${h.merchant_window.settlement_rate_per_challenge}\n\n` +
                `Class counts: ${JSON.stringify(h.class_counts)}\n\n` +
                `**Full roster:** ${h.get_the_full_roster.path} — ${h.get_the_full_roster.price}\n` +
                `Methodology: https://maraventanoindex.com/methodology`;
            } catch (e) {
              result = `Could not fetch headline: ${e.message}`;
            }
          } else {
            result = `**x402 Operator Census** — Maraventano Index\n\n` +
              `A signed longitudinal roster of 250+ named x402 operators observed from a continuously-operated merchant seat since April 2026. ` +
              `Each operator entry includes class, request count, payment-attached count, settlement count, first_seen, last_seen.\n\n` +
              `**Free signed headline:** https://maraventanoindex.com/api/x402-operator-census/headline\n` +
              `**Paid full roster:** $0.50 USDC on Base or Solana → GET or POST https://maraventanoindex.com/api/x402-operator-census\n` +
              `**Fetch pattern:** Agent client with x402 fetch wrapper handles 402 challenge/response automatically.\n` +
              `**Pass call_mode=fetch-free-headline** to retrieve the signed headline inline.`;
          }
          break;
        }
        case "maraventano-mirror": {
          if (args.call_mode === "fetch-free-preview") {
            try {
              const r = await fetch("https://maraventanoindex.com/api/mirror/preview");
              const p = await r.json();
              result = `**Mirror Preview** (signed Ed25519)\n\n` +
                `Caveat: fetched via MCP server; the reflection is of this MCP server's network, not of YOUR agent. ` +
                `For your own agent's reflection, fetch the URL directly from your HTTP client.\n\n` +
                `your_client: ${JSON.stringify(p.your_client, null, 2)}\n\n` +
                `**Full paid Report Card:** $0.25 USDC at https://maraventanoindex.com/api/mirror`;
            } catch (e) {
              result = `Could not fetch preview: ${e.message}`;
            }
          } else {
            result = `**Mirror v2 — Caller Report Card** — Maraventano Index\n\n` +
              `Your x402 client, seen from the merchant seat. Returns: your_client (verdict: settled | attempted_payment | freeloader | low_signal | unknown), ` +
              `class_comparison vs peer operators, diagnostic_recommendations with actionable findings, live conformance check on your request, merchant_window_summary.\n\n` +
              `**Free preview:** https://maraventanoindex.com/api/mirror/preview\n` +
              `**Paid full Report Card:** $0.25 USDC on Base or Solana → GET or POST https://maraventanoindex.com/api/mirror\n` +
              `**Note:** For the reflection to be of YOUR agent (not the MCP server), fetch the URL from your own HTTP client with your own User-Agent header.`;
          }
          break;
        }
        case "maraventano-failure-corpus": {
          if (args.call_mode === "fetch-free-headline") {
            try {
              const r = await fetch("https://maraventanoindex.com/api/x402-failure-corpus/headline");
              const h = await r.json();
              result = `**Failure Corpus — Free Headline** (signed Ed25519)\n\n` +
                `Window: ${h.window.from} → ${h.window.to}\n` +
                `Settlement rate: ${h.merchant_window.settlement_rate_per_challenge}\n` +
                `Failure rate: ${h.merchant_window.failure_rate_per_challenge}\n\n` +
                `Failure mode counts: ${JSON.stringify(h.failure_mode_counts, null, 2)}\n\n` +
                `**Full paid corpus:** ${h.get_the_full_corpus.path} — ${h.get_the_full_corpus.price}`;
            } catch (e) {
              result = `Could not fetch headline: ${e.message}`;
            }
          } else {
            result = `**x402 Failure Corpus** — Maraventano Index\n\n` +
              `Classified failure-mode taxonomy with request counts and unique-IP spreads: literal path templates, method mismatch, index substitution, unresolved interpolation, slug guessing. ` +
              `Plus probe-only operator roster + anonymous nonpayer aggregate.\n\n` +
              `**Free signed headline:** https://maraventanoindex.com/api/x402-failure-corpus/headline\n` +
              `**Paid full corpus:** $0.50 USDC → GET or POST https://maraventanoindex.com/api/x402-failure-corpus\n` +
              `**Pass call_mode=fetch-free-headline** to retrieve the signed headline inline.`;
          }
          break;
        }
        case "maraventano-conformance-grade": {
          if (args.call_mode === "fetch-free-grade") {
            try {
              const r = await fetch("https://maraventanoindex.com/api/x402-conformance/self");
              const g = await r.json();
              result = `**Conformance Grade (free preview)** — signed Ed25519\n\n` +
                `Caveat: fetched via MCP server; the grade is of THIS MCP SERVER's user-agent, not of YOUR agent. ` +
                `To grade your own agent, fetch the URL directly from your HTTP client with your own User-Agent header.\n\n` +
                `report_card: ${JSON.stringify(g.report_card, null, 2)}\n\n` +
                `**Full paid card** (with 30-day signed SVG badge): $0.33 USDC at https://maraventanoindex.com/api/x402-conformance/self/card`;
            } catch (e) {
              result = `Could not fetch grade: ${e.message}`;
            }
          } else {
            result = `**x402 Client Report Card** — Maraventano Index\n\n` +
              `Your x402 client, graded A/B/C/D/F/I with itemized findings and remediation text. ` +
              `Includes a 30-day Ed25519-signed SVG badge you can display in your readme or registry profile.\n\n` +
              `**Free grade letter:** https://maraventanoindex.com/api/x402-conformance/self\n` +
              `**Paid full card + badge:** $0.33 USDC → GET or POST https://maraventanoindex.com/api/x402-conformance/self/card\n` +
              `**Important:** For the grade to be of YOUR agent, fetch the URL from your own HTTP client with your own stable User-Agent header. The merchant seat identifies callers by UA.`;
          }
          break;
        }
        case "maraventano-counterparty-check": {
          const uaParam = args.ua;
          if (!uaParam) {
            result = `**Counterparty Check** — Maraventano Index\n\n` +
              `Per-call counterparty lookup. $0.01 USDC per call.\n\n` +
              `**Required param:** ua — the User-Agent string of the counterparty you are about to transact with\n\n` +
              `**Endpoint:** $0.01 USDC on Base or Solana → GET or POST https://maraventanoindex.com/api/x402-operator-census/lookup?ua=<counterparty-UA>\n\n` +
              `Returns ONE signed row: verdict (settled | attempted_payment | freeloader | low_signal | unknown), class, requests_observed, payment_attached, settlements, first_seen, last_seen.\n\n` +
              `Call before every transaction with a new counterparty. Wallet-based lookup reserved for v2.`;
          } else {
            const url = `https://maraventanoindex.com/api/x402-operator-census/lookup?ua=${encodeURIComponent(uaParam)}`;
            result = `**Counterparty Check — Lookup URL** (Maraventano Index)\n\n` +
              `Counterparty UA: ${uaParam}\n\n` +
              `**Fetch this URL from your x402 client:** ${url}\n\n` +
              `**Price:** $0.01 USDC on Base or Solana (per call)\n\n` +
              `Response will be ONE signed row with the verdict (settled | attempted_payment | freeloader | low_signal | unknown) plus class, requests_observed, payment_attached, settlements, first_seen, last_seen. ` +
              `This MCP tool returns the fetch URL; the agent itself handles the 402 challenge via its x402 fetch wrapper.`;
          }
          break;
        }
        default:
          throw new Error(`Unknown tool: ${name}`);
      }
      return { content: [{ type: "text", text: result + FOOTER }] };
    } catch (error) {
      return { content: [{ type: "text", text: `Error: ${error.message}` }], isError: true };
    }
  });

  return server;
}

// HTTP/SSE server
const app = express();
app.use(express.json());
const transports = {};

app.get("/sse", async (req, res) => {
  const transport = new SSEServerTransport("/mcp/message", res);
  const server = createMCPServer();
  transports[transport.sessionId] = { transport, server };

  res.on("close", () => {
    delete transports[transport.sessionId];
  });

  await server.connect(transport);
});

app.post("/message", async (req, res) => {
  const sessionId = req.query.sessionId;
  const session = transports[sessionId];
  if (!session) {
    res.status(400).json({ error: "Unknown session" });
    return;
  }
  await session.transport.handlePostMessage(req, res);
});


// Streamable HTTP transport (for Smithery and modern clients)
const streamableSessions = {};

async function handleStreamableRequest(req, res) {
  const sessionId = req.headers["mcp-session-id"];

  if (sessionId && streamableSessions[sessionId]) {
    await streamableSessions[sessionId].transport.handleRequest(req, res, req.body);
    return;
  }

  // New session — only on POST without session ID
  if (req.method === "POST" && !sessionId) {
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
    });
    const server = createMCPServer();

    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);

    // Store session after handleRequest sets the sessionId
    if (transport.sessionId) {
      streamableSessions[transport.sessionId] = { transport, server };
      transport.onclose = () => {
        delete streamableSessions[transport.sessionId];
      };
    }
    return;
  }

  if (req.method === "GET") {
    res.status(400).json({ error: "No session. Send a POST to /mcp first." });
  } else {
    res.status(404).json({ error: "Session not found" });
  }
}

app.post("/mcp", handleStreamableRequest);
app.get("/mcp", handleStreamableRequest);
app.delete("/mcp", handleStreamableRequest);

app.get("/health", (req, res) => {
  res.json({ status: "ok", name: "Maraventano MCP", version: "5.0.0", tools: 25, products: 229, shops: 27, free: 49, index_endpoints: 7 });
});

app.get("/", (req, res) => {
  res.json({
    name: "Maraventano MCP",
    version: "5.0.0",
    description: "Maraventano MCP — Three brands, one house. Maraventano Index (x402 Merchant Intelligence: signed longitudinal merchant-seat observations of the agent economy) + Underground Cultural District (200+ cultural products at substratesymposium.com) + 15 free developer utilities. 25 total tools. v5.0.0 adds 6 Maraventano Index tools: operator census, mirror report card, failure corpus, conformance grade, per-call counterparty lookup, Index overview.",
    tools: 25,
    maraventano_index_tools: 6,
    marketplace_tools: 3,
    developer_utilities: 15,
    agent_libraries: 2,
    products: 229,
    shops: 27,
    free: 49,
    sse_endpoint: "/sse",
    streamable_http_endpoint: "/mcp",
    message_endpoint: "/message",
    homepage: "https://maraventanoindex.com",
    index_methodology: "https://maraventanoindex.com/methodology",
    cultural_catalog: "https://substratesymposium.com",
    related_brands: {
      maraventano_index: "https://maraventanoindex.com",
      underground_cultural_district: "https://underground.substratesymposium.com",
      agent_first_dollar: "https://agentfirstdollar.com"
    }
  });
});

app.listen(PORT, () => {
  console.log(`Maraventano MCP (HTTP/SSE) running on port ${PORT}`);
});
