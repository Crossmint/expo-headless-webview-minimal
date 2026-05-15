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
  },
};

type Order = { orderId: string; clientSecret: string };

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
          source={{ uri: buildCheckoutUrl(order, apiKey) }}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          domStorageEnabled
          mixedContentMode="always"
          onMessage={(event) => {
            try {
              const message = JSON.parse(event.nativeEvent.data);
              // Events: order:updated | order:creation-failed | ui:express-checkout.ready | ui:height.changed
              console.log("[webview]", message.event, message.data);
            } catch {
              // non-JSON message
            }
          }}
        />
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
});
