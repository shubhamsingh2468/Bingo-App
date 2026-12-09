import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import 'react-native-reanimated';
import '../global.css';

export {
  ErrorBoundary,
} from 'expo-router';

export const unstable_settings = {
  initialRouteName: 'index',
};

function WebViewportMeta() {
  useEffect(() => {
    let viewportMeta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (!viewportMeta) {
      viewportMeta = document.createElement('meta');
      viewportMeta.name = 'viewport';
      document.head.appendChild(viewportMeta);
    }
    viewportMeta.content = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';
  }, []);

  return null;
}

export default function RootLayout() {
  const navigator = (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: '#F8FAFC' },
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="admin-login" />
      <Stack.Screen name="admin" />
      <Stack.Screen name="card-selection/[stake]" />
      <Stack.Screen name="game-room" />
      <Stack.Screen name="winner" options={{ presentation: 'modal', animation: 'fade' }} />
    </Stack>
  );

  return Platform.OS === 'web' ? (
    <>
      <WebViewportMeta />
      <View style={styles.webViewport}>{navigator}</View>
    </>
  ) : navigator;
}

const styles = StyleSheet.create({
  webViewport: {
    flex: 1,
    width: '100%',
    maxWidth: 420,
    height: '100%',
    alignSelf: 'center',
    backgroundColor: '#F8FAFC',
  },
});
