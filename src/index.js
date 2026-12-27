
const ALLOWED_ORIGIN = "https://giphosi.pages.dev";

function json(data, status = 200, origin = ALLOWED_ORIGIN) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin",
      "Cache-Control": "no-store"
    }
  });
}

async function searchKakao(url, key) {
  const response = await fetch(url, {
    headers: {
      Authorization: `KakaoAK ${key}`
    },
    signal: AbortSignal.timeout(8000)
  });

  if (!response.ok) return null;

  const data = await response.json();
  const doc = data.documents?.[0];

  if (!doc) return null;

  const lat = Number(doc.y);
  const lng = Number(doc.x);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  return { lat, lng };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");

    if (origin !== ALLOWED_ORIGIN) {
      return new Response("Forbidden", { status: 403 });
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Max-Age": "86400",
          "Vary": "Origin"
        }
      });
    }

    if (request.method !== "POST") {
      return json({ error: "Method not allowed" }, 405);
    }

    if (!env.KAKAO_REST_KEY) {
      return json({ error: "API key not configured" }, 500);
    }

    try {
      const body = await request.json();
      const address = String(body.address || "").trim();

      if (!address || address.length > 500) {
        return json({ error: "Invalid address" }, 400);
      }

      const withRegion =
        /창원|진해|경남|경상남도/.test(address)
          ? address
          : `경상남도 창원시 진해구 ${address}`;

      const core = withRegion
        .replace(/\s*\d+\s*동(?:\s*\d+\s*호)?/g, " ")
        .replace(/\s*(?:지하\s*)?\d+\s*층(?:\s*\d+\s*호)?/g, " ")
        .replace(/\s*\d+\s*호/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      const search = async (type, query) => {
        if (!query) return null;

        const url = new URL(
          `https://dapi.kakao.com/v2/local/search/${type}.json`
        );

        url.searchParams.set("size", "1");
        url.searchParams.set("query", query);

        return searchKakao(url.toString(), env.KAKAO_REST_KEY);
      };

      const result =
        await search("address", withRegion) ||
        (core !== withRegion ? await search("address", core) : null) ||
        await search("keyword", core) ||
        await search("keyword", withRegion);

      return json({ result });
    } catch (error) {
      return json({ error: "Geocoding failed" }, 502);
    }
  }
};
