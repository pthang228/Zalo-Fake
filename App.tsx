import React, { memo } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';

import { AppProvider, useApp } from './src/state/AppContext';
import { useUnreadTotal } from './src/state/threads';
import { SetupScreen } from './src/screens/SetupScreen';
import { AddAccountScreen } from './src/screens/AddAccountScreen';
import { ThreadsScreen } from './src/screens/ThreadsScreen';
import { ContactsScreen } from './src/screens/ContactsScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { ChatScreen } from './src/screens/ChatScreen';
import { ForwardScreen } from './src/screens/ForwardScreen';
import { ShortcutsScreen, ShortcutEditScreen } from './src/screens/ShortcutsScreen';
import { ThreadInfoScreen } from './src/screens/ThreadInfoScreen';
import { SearchScreen } from './src/screens/SearchScreen';
import { ReportScreen } from './src/screens/ReportScreen';
import { CalendarScreen } from './src/screens/CalendarScreen';
import { AdminScreen, UserEditScreen } from './src/screens/AdminScreen';
import { IncomingCallModal } from './src/components/IncomingCallModal';
import { PromptHost } from './src/promptHost';
import { CallScreen } from './src/screens/CallScreen';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { colors } from './src/theme';

const Stack = createNativeStackNavigator();
export const navigationRef = createNavigationContainerRef<any>();
const Tab = createBottomTabNavigator();

const ICONS: Record<string, [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap]> = {
  Messages: ['chatbubble-ellipses', 'chatbubble-ellipses-outline'],
  Contacts: ['people', 'people-outline'],
  Report: ['receipt', 'receipt-outline'],
  Calendar: ['calendar', 'calendar-outline'],
  Profile: ['person', 'person-outline'],
};

function MainTabs() {
  const { me } = useApp();
  const unreadTotal = useUnreadTotal();
  const insets = useSafeAreaInsets();
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        // Chieu cao tinh ca vung an toan (thanh home iPhone / thanh dieu huong Android) -> chu khong bi cat
        tabBarStyle: { height: 56 + Math.max(insets.bottom, 8), paddingBottom: Math.max(insets.bottom, 8), paddingTop: 6, borderTopColor: colors.border, backgroundColor: colors.bg },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600', lineHeight: 14, flexShrink: 0 },
        tabBarItemStyle: { paddingVertical: 2 },
        tabBarIcon: ({ focused, color, size }) => {
          const [on, off] = ICONS[route.name] || ['ellipse', 'ellipse-outline'];
          return <Ionicons name={focused ? on : off} size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen
        name="Messages"
        component={ThreadsScreen}
        options={{ tabBarLabel: 'Tin nhắn', tabBarBadge: unreadTotal > 0 ? (unreadTotal > 99 ? '99+' : unreadTotal) : undefined }}
      />
      <Tab.Screen name="Contacts" component={ContactsScreen} options={{ tabBarLabel: 'Danh bạ' }} />
      <Tab.Screen name="Calendar" component={CalendarScreen} options={{ tabBarLabel: 'Lịch' }} />
      {!me || me.can_report ? <Tab.Screen name="Report" component={ReportScreen} options={{ tabBarLabel: 'Tổng kết' }} /> : null}
      <Tab.Screen name="Profile" component={ProfileScreen} options={{ tabBarLabel: 'Cá nhân' }} />
    </Tab.Navigator>
  );
}

// Man do chuong. Tach rieng de cuoc goi den khong ve lai ca bo dieu huong
function IncomingCall() {
  const { incomingCall, dismissIncomingCall, accounts, canSend, api } = useApp();
  const callAccount = incomingCall ? accounts.find((a) => a.id === incomingCall.accountId) : null;
  const answer = (video: boolean) => {
    const c = incomingCall; dismissIncomingCall();
    if (c && navigationRef.isReady()) navigationRef.navigate('Call', { accountId: c.accountId, direction: 'in', callId: c.id, threadId: c.peerId, name: c.peerName, video });
  };
  const reject = async () => {
    const c = incomingCall;
    if (c && api) { try { await api.rejectCall(c.accountId, c.id); } catch { /* */ } }
    dismissIncomingCall();
  };
  return (
    <IncomingCallModal call={incomingCall} accountName={callAccount?.display_name} canAnswer={canSend(incomingCall?.accountId)}
      onAnswer={answer} onReject={reject} onDismiss={dismissIncomingCall} />
  );
}

// memo: khong co props -> khong ve lai khi trang thai chung cua app doi
const MainNavigator = memo(function MainNavigator() {
  return (
    <NavigationContainer ref={navigationRef}>
      <Stack.Navigator>
        <Stack.Screen name="Main" component={MainTabs} options={{ headerShown: false }} />
        <Stack.Screen name="Chat" component={ChatScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Call" component={CallScreen} options={{ headerShown: false, presentation: 'fullScreenModal', gestureEnabled: false }} />
        <Stack.Screen
          name="Forward"
          component={ForwardScreen}
          options={{ presentation: 'modal', headerStyle: { backgroundColor: colors.primary }, headerTintColor: '#fff' }}
        />
        <Stack.Screen
          name="Shortcuts"
          component={ShortcutsScreen}
          options={{ headerStyle: { backgroundColor: colors.primary }, headerTintColor: '#fff' }}
        />
        <Stack.Screen
          name="ShortcutEdit"
          component={ShortcutEditScreen}
          options={{ headerStyle: { backgroundColor: colors.primary }, headerTintColor: '#fff' }}
        />
        <Stack.Screen
          name="ThreadInfo"
          component={ThreadInfoScreen}
          options={{ headerStyle: { backgroundColor: colors.primary }, headerTintColor: '#fff', headerTitleAlign: 'center' }}
        />
        <Stack.Screen
          name="Search"
          component={SearchScreen}
          options={{ headerShown: false, animation: 'fade' }}
        />
        <Stack.Screen
          name="AddAccount"
          component={AddAccountScreen}
          options={{
            title: 'Thêm tài khoản Zalo',
            presentation: 'modal',
            headerStyle: { backgroundColor: colors.primary },
            headerTintColor: '#fff',
          }}
        />
        <Stack.Screen
          name="Admin"
          component={AdminScreen}
          options={{ title: 'Quản lý', headerStyle: { backgroundColor: colors.primary }, headerTintColor: '#fff' }}
        />
        <Stack.Screen
          name="UserEdit"
          component={UserEditScreen}
          options={{ headerStyle: { backgroundColor: colors.primary }, headerTintColor: '#fff' }}
        />
        <Stack.Screen
          name="Setup"
          component={SetupScreen}
          options={{
            title: 'Đăng nhập / máy chủ',
            presentation: 'modal',
            headerShown: true,
            headerStyle: { backgroundColor: colors.primary },
            headerTintColor: '#fff',
          }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
});

function RootNavigator() {
  const { ready, needsLogin } = useApp();

  if (!ready) {
    return (
      <View style={styles.splash}>
        <Text style={styles.logo}>ZaloFake</Text>
        <ActivityIndicator color={colors.primary} style={{ marginTop: 16 }} />
        <Text style={styles.build}>build 21 · goi dien, tim kiem, tra loi tin</Text>
      </View>
    );
  }

  // Chua dang nhap / token het han / bi khoa -> chi man dang nhap
  if (needsLogin) {
    return (
      <NavigationContainer>
        <Stack.Navigator>
          <Stack.Screen name="Login" component={SetupScreen} options={{ headerShown: false }} />
        </Stack.Navigator>
      </NavigationContainer>
    );
  }

  return (
    <>
      <MainNavigator />
      <IncomingCall />
    </>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <ErrorBoundary>
        <AppProvider>
          <RootNavigator />
          <PromptHost />
        </AppProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  logo: { fontSize: 36, fontWeight: '800', color: colors.primary },
  build: { position: 'absolute', bottom: 40, fontSize: 12, color: colors.textMuted },
});
