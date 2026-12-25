import React, { memo, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { initialWindowMetrics, SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';

import { AppProvider, useApp } from './src/state/AppContext';
import { useUnreadTotal } from './src/state/threads';
import { ThreadsScreen } from './src/screens/ThreadsScreen';
import { IncomingCallModal } from './src/components/IncomingCallModal';
import { PromptHost } from './src/promptHost';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { colors } from './src/theme';

// Chi man Tin nhan nap luc mo app. Cac man khac (nang nhat: Chat, va man goi keo theo ca WebRTC) nap khi can -> app len nhanh hon
const chat = () => require('./src/screens/ChatScreen').ChatScreen;
const contacts = () => require('./src/screens/ContactsScreen').ContactsScreen;
const calendar = () => require('./src/screens/CalendarScreen').CalendarScreen;
const report = () => require('./src/screens/ReportScreen').ReportScreen;
const profile = () => require('./src/screens/ProfileScreen').ProfileScreen;
const search = () => require('./src/screens/SearchScreen').SearchScreen;
const threadInfo = () => require('./src/screens/ThreadInfoScreen').ThreadInfoScreen;
const forward = () => require('./src/screens/ForwardScreen').ForwardScreen;
const call = () => require('./src/screens/CallScreen').CallScreen;
const shortcuts = () => require('./src/screens/ShortcutsScreen').ShortcutsScreen;
const shortcutEdit = () => require('./src/screens/ShortcutsScreen').ShortcutEditScreen;
const addAccount = () => require('./src/screens/AddAccountScreen').AddAccountScreen;
const admin = () => require('./src/screens/AdminScreen').AdminScreen;
const userEdit = () => require('./src/screens/AdminScreen').UserEditScreen;
const setup = () => require('./src/screens/SetupScreen').SetupScreen;
// Hien xong danh sach thi nap san lan luot, de bam vao la co ngay
const SOON = [chat, contacts, calendar, profile, search, forward, threadInfo, report];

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
  const { me, api } = useApp();
  const unreadTotal = useUnreadTotal();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    let i = 0;
    const next = () => { SOON[i++](); if (i < SOON.length) t = setTimeout(next, 150); };
    let t = setTimeout(next, 300);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (!api) return;
    const t = setTimeout(() => { require('./src/screens/CalendarScreen').warmCalendar(api).catch(() => {}); }, 3000);
    return () => clearTimeout(t);
  }, [api]);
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
      <Tab.Screen name="Contacts" getComponent={contacts} options={{ tabBarLabel: 'Danh bạ' }} />
      <Tab.Screen name="Calendar" getComponent={calendar} options={{ tabBarLabel: 'Lịch' }} />
      {!me || me.can_report ? <Tab.Screen name="Report" getComponent={report} options={{ tabBarLabel: 'Tổng kết' }} /> : null}
      <Tab.Screen name="Profile" getComponent={profile} options={{ tabBarLabel: 'Cá nhân' }} />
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
        <Stack.Screen name="Chat" getComponent={chat} options={{ headerShown: false }} />
        <Stack.Screen name="Call" getComponent={call} options={{ headerShown: false, presentation: 'fullScreenModal', gestureEnabled: false }} />
        <Stack.Screen
          name="Forward"
          getComponent={forward}
          options={{ presentation: 'modal', headerStyle: { backgroundColor: colors.primary }, headerTintColor: '#fff' }}
        />
        <Stack.Screen
          name="Shortcuts"
          getComponent={shortcuts}
          options={{ headerStyle: { backgroundColor: colors.primary }, headerTintColor: '#fff' }}
        />
        <Stack.Screen
          name="ShortcutEdit"
          getComponent={shortcutEdit}
          options={{ headerStyle: { backgroundColor: colors.primary }, headerTintColor: '#fff' }}
        />
        <Stack.Screen
          name="ThreadInfo"
          getComponent={threadInfo}
          options={{ headerStyle: { backgroundColor: colors.primary }, headerTintColor: '#fff', headerTitleAlign: 'center' }}
        />
        <Stack.Screen
          name="Search"
          getComponent={search}
          options={{ headerShown: false, animation: 'fade' }}
        />
        <Stack.Screen
          name="AddAccount"
          getComponent={addAccount}
          options={{
            title: 'Thêm tài khoản Zalo',
            presentation: 'modal',
            headerStyle: { backgroundColor: colors.primary },
            headerTintColor: '#fff',
          }}
        />
        <Stack.Screen
          name="Admin"
          getComponent={admin}
          options={{ title: 'Quản lý', headerStyle: { backgroundColor: colors.primary }, headerTintColor: '#fff' }}
        />
        <Stack.Screen
          name="UserEdit"
          getComponent={userEdit}
          options={{ headerStyle: { backgroundColor: colors.primary }, headerTintColor: '#fff' }}
        />
        <Stack.Screen
          name="Setup"
          getComponent={setup}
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

// Trong luc doc du lieu luu tren may (rat nhanh): khung giong man Tin nhan nen khong thay nhay man. Cham moi hien vong xoay
function Starting() {
  const { top } = useSafeAreaInsets();
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 1000); return () => clearTimeout(t); }, []);
  return (
    <View style={styles.starting}>
      <View style={{ height: top + 52, backgroundColor: colors.headerBlue }} />
      {slow ? <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} /> : null}
    </View>
  );
}

function RootNavigator() {
  const { ready, needsLogin } = useApp();

  if (!ready) return <Starting />;

  // Chua dang nhap / token het han / bi khoa -> chi man dang nhap
  if (needsLogin) {
    return (
      <NavigationContainer>
        <Stack.Navigator>
          <Stack.Screen name="Login" getComponent={setup} options={{ headerShown: false }} />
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
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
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
  starting: { flex: 1, backgroundColor: colors.bg },
});
