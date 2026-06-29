import type { FastifyInstance } from "fastify";
import { config } from "../config.js";

const BLOCKED_IP_RANGES: Array<[number, number]> = [
  [0x7f000000, 0x7fffffff], // 127.0.0.0/8  — loopback
  [0x0a000000, 0x0affffff], // 10.0.0.0/8   — private
  [0xac100000, 0xac1fffff], // 172.16.0.0/12 — private
  [0xc0a80000, 0xc0a8ffff], // 192.168.0.0/16 — private
  [0xa9fe0000, 0xa9feffff], // 169.254.0.0/16 — link-local
  [0xe0000000, 0xefffffff], // 224.0.0.0/4   — multicast
];

function ipToNumber(ip: string): number {
  const parts = ip.split(".").map(Number);
  return (parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3];
}

function isBlockedIp(ip: string): boolean {
  const num = ipToNumber(ip);
  return BLOCKED_IP_RANGES.some(([start, end]) => num >= start && num <= end);
}

function isAllowedUrl(rawUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  const hostname = url.hostname.toLowerCase();

  // Block numeric IPv4 loopback / private / link-local / multicast
  if (/^\d+\.\d+\.\d+\.\d+$/.test(hostname)) {
    return !isBlockedIp(hostname);
  }

  // Block IPv6 loopback / link-local / multicast
  if (hostname === "::1" || hostname.startsWith("fe80:") || hostname === "ff00::") {
    return false;
  }

  // Block localhost alias
  if (hostname === "localhost") return false;

  // Block bare hostnames that might resolve to private IPs via DNS —
  // we can't resolve DNS here without a lib, so we block known private suffixes
  // and rely on network-level firewalling for the rest.
  // NOTE: This filter is best-effort; a DNS-rebinding-capable attacker who
  // controls the upstream DNS could still route an allowed hostname to a
  // private IP. Run this service in a network-restricted environment for
  // untrusted deployments.
  const privateSuffixes = [".local", ".internal", ".intranet", ".private"];
  if (privateSuffixes.some((s) => hostname.endsWith(s))) return false;

  // Block URLs that include an explicit port (common internal services, APIs)
  if (url.port && url.port !== "80" && url.port !== "443") return false;

  // Must be https (preferred) or http
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;

  return true;
}

async function firecrawlSearch(
  query: string,
  max: number
): Promise<{ title: string; url: string; snippet: string }[]> {
  const base = config.firecrawlBaseUrl;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (config.firecrawlApiKey) {
    headers["Authorization"] = `Bearer ${config.firecrawlApiKey}`;
  }
  const res = await fetch(`${base}/v1/search`, {
    method: "POST",
    headers,
    body: JSON.stringify({ query, limit: max }),
  });
  if (!res.ok) throw new Error(`firecrawl ${res.status}`);
  const data = await res.json();
  return (data.data ?? []).map(
    (r: { title?: string; url?: string; description?: string }) => ({
      title: r.title ?? "",
      url: r.url ?? "",
      snippet: r.description ?? "",
    })
  );
}

async function firecrawlScrape(url: string): Promise<string> {
  const base = config.firecrawlBaseUrl;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (config.firecrawlApiKey) {
    headers["Authorization"] = `Bearer ${config.firecrawlApiKey}`;
  }
  const res = await fetch(`${base}/v1/scrape`, {
    method: "POST",
    headers,
    body: JSON.stringify({ url, formats: ["markdown"] }),
  });
  if (!res.ok) throw new Error(`firecrawl ${res.status}`);
  const data = await res.json();
  return data.data?.markdown ?? data.data?.content ?? "";
}

export function searchRoutes(app: FastifyInstance, _: unknown, done: () => void) {
  app.post<{ Body: { query: string; max?: number } }>(
    "/search",
    async (req, reply) => {
      const { query, max = 5 } = req.body;
      try {
        return await firecrawlSearch(query, max);
      } catch (e) {
        req.log.warn({ err: e }, "firecrawl search failed");
        return [];
      }
    }
  );

  app.post<{ Body: { url: string; maxChars?: number } }>(
    "/scrape",
    async (req, reply) => {
      const { url, maxChars = 4000 } = req.body;
      if (!isAllowedUrl(url)) {
        return reply.status(400).send({ error: "URL not allowed" });
      }
      try {
        const text = await firecrawlScrape(url);
        return text.slice(0, maxChars);
      } catch (e) {
        req.log.warn({ err: e }, "firecrawl scrape failed");
        return "";
      }
    }
  );

  done();
}
