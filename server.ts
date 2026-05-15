const CROSSMINT_ENV =
  Deno.env.get("EXPO_PUBLIC_CROSSMINT_ENV") ?? Deno.env.get("CROSSMINT_ENV") ?? "staging";
const CROSSMINT_BASE_URL =
  CROSSMINT_ENV === "production"
    ? "https://www.crossmint.com"
    : "https://staging.crossmint.com";
const ORDERS_URL = `${CROSSMINT_BASE_URL}/api/2022-06-09/orders`;

const PORT = Number(Deno.env.get("PORT") ?? 3000);
const CROSSMINT_SERVER_API_KEY = Deno.env.get("CROSSMINT_SERVER_API_KEY");
const RECIPIENT_WALLET = Deno.env.get("RECIPIENT_WALLET");
const TOKEN_LOCATOR =
  Deno.env.get("TOKEN_LOCATOR") ?? "base-sepolia:0xc845b7acbcfd132f5b60b39a37683ff734231500";
const AMOUNT_USD = Deno.env.get("AMOUNT_USD") ?? "5";

if (!CROSSMINT_SERVER_API_KEY) {
  console.error("missing CROSSMINT_SERVER_API_KEY");
  Deno.exit(1);
}
if (!RECIPIENT_WALLET) {
  console.error("missing RECIPIENT_WALLET");
  Deno.exit(1);
}

console.log(`crossmint env: ${CROSSMINT_ENV} (${ORDERS_URL})`);

async function createOrder(): Promise<Response> {
  const body = {
    lineItems: [
      {
        tokenLocator: TOKEN_LOCATOR,
        executionParameters: {
          mode: "exact-in",
          amount: AMOUNT_USD,
          maxSlippageBps: "500",
        },
      },
    ],
    payment: { method: "card", receiptEmail: "demo@crossmint.com" },
    recipient: { walletAddress: RECIPIENT_WALLET },
  };

  const r = await fetch(ORDERS_URL, {
    method: "POST",
    headers: {
      "x-api-key": CROSSMINT_SERVER_API_KEY!,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const json = await r.json();

  if (!r.ok) {
    console.error("crossmint POST /orders failed", r.status, json);
    return Response.json(json, { status: r.status });
  }

  const orderId = json.order?.orderId ?? json.orderId;
  const clientSecret = json.clientSecret ?? json.orderClientSecret ?? json.order?.clientSecret;

  if (!orderId || !clientSecret) {
    console.error("unexpected response shape", json);
    return Response.json({ error: "unexpected response shape", raw: json }, { status: 500 });
  }

  return Response.json({ orderId, clientSecret });
}

Deno.serve({ port: PORT }, async (req) => {
  const url = new URL(req.url);

  if (req.method === "POST" && url.pathname === "/create-order") {
    try {
      return await createOrder();
    } catch (err) {
      console.error(err);
      return Response.json({ error: String(err) }, { status: 500 });
    }
  }

  return new Response("not found", { status: 404 });
});
