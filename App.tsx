import React, { useState } from "react";
import { ActivityIndicator, Alert, Button, SafeAreaView, StyleSheet, Text, View } from "react-native";
import { WebView } from "react-native-webview";

const CROSSMINT_ENV = process.env.EXPO_PUBLIC_CROSSMINT_ENV ?? "staging";
const CROSSMINT_BASE_URL =
  CROSSMINT_ENV === "production"
    ? "https://www.crossmint.com"
    : "https://staging.crossmint.com";
const CHECKOUT_URL = `${CROSSMINT_BASE_URL}/sdk/2024-03-05/embedded-checkout`;

const CLIENT_API_KEY = process.env.EXPO_PUBLIC_CROSSMINT_CLIENT_API_KEY;
const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL ?? "http://localhost:3000";

const PAYMENT_CONFIG = {
  crypto: { enabled: false },
  fiat: {
    enabled: true,
    allowedMethods: {
      applePay: true,
      card: false,
      googlePay: false,
    },
  },
};

const APPEARANCE_CONFIG = {
  rules: {
    DestinationInput: { display: "hidden" },
    ReceiptEmailInput: { display: "hidden" },
    // Our error banner: card declines, "Retrieved price exceeds the slippage tolerance.", etc.
    // Hidden by default on Apple Pay / Google Pay layouts, so turn it on explicitly.
    GlobalMessage: { display: "visible" },
  },
};

type Order = { orderId: string; clientSecret: string };

// The parts of the order we read from `order:updated`. The event carries the full order.
type CheckoutMessage = {
  event?: string;
  data?: { order?: { phase?: string; quote?: { status?: string } } };
};

function buildCheckoutUrl(order: Order, apiKey: string): string {
  const params = new URLSearchParams({
    orderId: order.orderId,
    clientSecret: order.clientSecret,
    payment: JSON.stringify(PAYMENT_CONFIG),
    appearance: JSON.stringify(APPEARANCE_CONFIG),
    apiKey,
  });
  return `${CHECKOUT_URL}?${params.toString()}`;
}

export default function App() {
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(false);
  const [quoteUnavailable, setQuoteUnavailable] = useState(false);

  const apiKey = CLIENT_API_KEY;
  if (!apiKey) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <Text style={styles.title}>Missing config</Text>
          <Text style={styles.subtitle}>
            Set EXPO_PUBLIC_CROSSMINT_CLIENT_API_KEY in .env, then restart Expo.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const createOrder = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${BACKEND_URL}/create-order`, { method: "POST" });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`backend ${res.status}: ${text}`);
      }
      const data = (await res.json()) as Order;
      setOrder(data);
      setQuoteUnavailable(false);
    } catch (err: unknown) {
      Alert.alert("order creation failed", err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  if (order) {
    return (
      <SafeAreaView style={styles.container}>
        <WebView
          key={order.orderId}
          source={{ uri: buildCheckoutUrl(order, apiKey) }}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          domStorageEnabled
          mixedContentMode="always"
          onMessage={(event) => {
            let message: CheckoutMessage;
            try {
              message = JSON.parse(event.nativeEvent.data);
            } catch {
              return; // non-JSON message
            }
            // Events: order:updated | order:creation-failed | ui:express-checkout.ready | ui:height.changed
            console.log("[webview]", message.event, message.data);

            // The checkout refreshes the quote every 90s. If a refresh comes back unavailable
            // (for example the price moved past maxSlippageBps), this orderId can't be paid or
            // refreshed again. The GlobalMessage banner shows why; offer the user a new order.
            if (
              message.event === "order:updated" &&
              message.data?.order?.quote?.status === "all-line-items-unavailable"
            ) {
              setQuoteUnavailable(true);
            }
          }}
        />
        {quoteUnavailable && (
          <View style={styles.retry}>
            {loading ? <ActivityIndicator /> : <Button title="get a new price" onPress={createOrder} />}
          </View>
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.center}>
        <Text style={styles.title}>Crossmint Headless WebView (minimal)</Text>
        <Text style={styles.subtitle}>
          Env: {CROSSMINT_ENV}. Tap to create an order and render Apple Pay.
        </Text>
        {loading ? (
          <ActivityIndicator />
        ) : (
          <Button title="create order" onPress={createOrder} />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 16 },
  title: { fontSize: 20, fontWeight: "600", textAlign: "center" },
  subtitle: { fontSize: 14, color: "#666", textAlign: "center" },
  retry: { padding: 16, alignItems: "center" },
});
