# Crossmint Headless Checkout - Expo Minimal

The smallest possible React Native (Expo) example of Crossmint's headless checkout. Renders Apple Pay in a bare `<WebView>` with no SDK dependency.

Stack: Expo + TypeScript on the client, Deno + TypeScript on the backend.

## How it works

1. The Expo app calls the Deno backend at `${EXPO_PUBLIC_BACKEND_URL}/create-order`
2. The backend calls Crossmint's `POST /orders` with your **server** API key
3. Backend returns `orderId` + `clientSecret` to the app
4. The app builds the checkout URL with `orderId`, `clientSecret`, `payment` (URL-encoded JSON, Apple Pay only), `appearance` (URL-encoded JSON, hides email + destination inputs, shows the error banner), and `apiKey` (client key):
   ```
   https://staging.crossmint.com/sdk/2024-03-05/embedded-checkout?orderId=<...>&clientSecret=<...>&payment=<...>&appearance=<...>&apiKey=<...>
   ```
5. A `<WebView>` renders that URL, the Apple Pay button appears, the user taps to pay
6. The app listens to `onMessage` for state changes (`order:updated`, `order:creation-failed`, `ui:express-checkout.ready`, `ui:height.changed`)
7. If the quote becomes unavailable, the checkout shows why and the app offers a new order (see [When the quote becomes unavailable](#when-the-quote-becomes-unavailable))

This mirrors what our public RN SDK does internally:
- WebView wrapping: https://github.com/Crossmint/crossmint-sdk/blob/main/packages/client/ui/react-native/src/components/embed/v3/EmbeddedCheckoutV3WebView.tsx
- Mobile userAgent helper: https://github.com/Crossmint/crossmint-sdk/blob/main/packages/client/ui/react-native/src/utils/embed/userAgent.ts

## Setup

### 1. Crossmint console

1. Create a project: https://staging.crossmint.com/console (or https://www.crossmint.com/console for production)
2. Generate two API keys:
   - **Server** key (`sk_staging_...` or `sk_production_...`) with scopes: `orders.create`, `orders.read`
   - **Client** key (`ck_staging_...` or `ck_production_...`) with scopes: `orders.read`
3. The repo defaults to testing with our base-sepolia memecoin: `0xC845B7ACbcFD132F5b60b39a37683fF734231500`

### 2. Install client deps

```bash
pnpm install
```

### 3. Configure env

```bash
cp .env.example .env
```

Fill in `.env`:
- `EXPO_PUBLIC_CROSSMINT_ENV` - `staging` or `production`. Toggles the checkout URL between `staging.crossmint.com` and `www.crossmint.com`. Read by both the client and the server.
- `CROSSMINT_SERVER_API_KEY` - your `sk_..._...` server key
- `EXPO_PUBLIC_CROSSMINT_CLIENT_API_KEY` - **required**. Your `ck_..._...` client key. Passed to the checkout URL so it can resolve project context. The app shows a config-error screen if this is missing.
- `RECIPIENT_WALLET` - EVM wallet that receives the test memecoin
- `EXPO_PUBLIC_BACKEND_URL` - URL the app uses to reach the backend (`http://localhost:3000` for simulator, or your LAN IP for physical device)

### 4. Run the Deno backend

Install Deno if you don't have it: https://docs.deno.com/runtime/getting_started/installation/

```bash
deno task server
```

Equivalent to: `deno run --allow-net --allow-env --env-file=.env server.ts`

### 5. Run the Expo app

In a second terminal:

```bash
pnpm ios
```

Tap _create order_ to fetch an `orderId` + `clientSecret` from the backend, then render the Apple Pay button.

## Query params we send to the checkout URL

| Param | Required | Source | Purpose |
|---|---|---|---|
| `orderId` | yes | server response | order to render |
| `clientSecret` | yes | server response | scoped auth token for the order |
| `payment` | yes (for Apple Pay only) | client constant | url-encoded JSON, `fiat.allowedMethods.applePay: true` only |
| `appearance` | yes (to hide inputs) | client constant | url-encoded JSON, `rules` hide email + destination inputs and set `GlobalMessage: { display: "visible" }` so errors show on the Apple Pay screen |
| `apiKey` | yes | env var | client key, lets the iframe resolve project context |

Optional extras supported by the embedded checkout URL: `lineItems`, `recipient`, `locale`, `sdkMetadata` (all url-encoded JSON). Not needed for this minimal flow since the order already carries them.

## Events emitted via postMessage

The hosted checkout posts messages to `window.ReactNativeWebView.postMessage`. Format:

```json
{
  "event": "order:updated",
  "data": {
    "order": { "phase": "delivery", "payment": { "status": "completed" } },
    "orderClientSecret": "..."
  }
}
```

Events to handle:
- `order:updated` - order state changes. `order.phase === "delivery"` means Apple Pay succeeded
- `order:creation-failed` - order creation failed
- `ui:express-checkout.ready` - Apple Pay button rendered (useful to hide a loading state)
- `ui:height.changed` - WebView content height changed, payload `{ "data": { "height": 74 } }`

Handle them in the `onMessage` prop on `<WebView>`. See `App.tsx`.

## When the quote becomes unavailable

Memecoin quotes last 90 seconds. While the checkout is open, it refreshes the quote 2 seconds before it expires. If a refresh comes back unavailable (for example `"Retrieved price exceeds the slippage tolerance."` when the price moved more than `maxSlippageBps`), that `orderId` can't be paid or refreshed again.

What happens:
- `order:updated` fires with `order.quote.status === "all-line-items-unavailable"` and the reason in `order.lineItems[0].quote.unavailabilityReason.message`
- the checkout shows that reason in its error banner (`GlobalMessage`, turned on in `appearance`), and the order can't be paid
- there is no separate error event

What the app does: shows a _get a new price_ button that creates a new order. See `App.tsx`:

```tsx
onMessage={(event) => {
  const message = JSON.parse(event.nativeEvent.data);
  if (
    message.event === "order:updated" &&
    message.data?.order?.quote?.status === "all-line-items-unavailable"
  ) {
    setQuoteUnavailable(true); // render a button that calls createOrder()
  }
}}
```

## Error fields on the order

Human-readable messages live on the order object, no code map needed:
- `order.payment.failureReason.message`
- `order.lineItems[0].quote.unavailabilityReason.message`
- `order.quote.status` (values: `"valid"`, `"expired"`, `"all-line-items-unavailable"`). `expired` is normal, the checkout refreshes it. `all-line-items-unavailable` is final for that order

For server-side tracking, subscribe to webhooks: `orders.payment.failed`, `orders.delivery.failed`.

## Docs

- Create order: https://docs.crossmint.com/api-reference/headless/create-order
- Webhooks: https://docs.crossmint.com/payments/advanced/webhooks#webhooks
