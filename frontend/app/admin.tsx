import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AdminAlert,
  AdminAuditLog,
  AdminDashboard,
  AdminFairnessPlayer,
  AdminPaymentRequest,
  AdminTransaction,
  AdminUser,
  RoomInfo,
  clearSession,
  getAdminAlerts,
  getAdminAuditLog,
  getAdminDashboard,
  getAdminFairnessReview,
  getAdminPayments,
  getAdminRooms,
  getAdminSettings,
  getAdminTransactions,
  getAdminUserDetails,
  getAdminUsers,
  reviewPayment,
  updateAdminAlert,
  updateAdminSettings,
  updateRoomStake,
  updateUserStatus,
} from '@/src/services/api';
import { connectSocket, disconnectSocket } from '@/src/services/socket';

type Section = 'dashboard' | 'rooms' | 'players' | 'finance' | 'controls' | 'security' | 'marketing' | 'settings';
type NavigationItem = { title: string; section: Section; children?: string[] };

const navigation: NavigationItem[] = [
  { title: 'DASHBOARD', section: 'dashboard', children: ['Active'] },
  { title: 'GAME MANAGEMENT', section: 'rooms', children: ['Rooms', 'Stakes', 'Schedules'] },
  { title: 'USER DIRECTORY', section: 'players', children: ['Search', 'Profiles', 'History'] },
  { title: 'FINANCE & LEDGER', section: 'finance', children: ['Deposits', 'Withdrawals', 'Audits'] },
  { title: 'BOT & WIN RATE CONTROLS', section: 'controls', children: ['Configuration', 'Fairness monitor'] },
  { title: 'ANTI-CHEAT & SECURITY', section: 'security', children: ['Fraud alerts', 'Logs'] },
  { title: 'MARKETING & BONUSES', section: 'marketing', children: ['Promo codes', 'Messages'] },
  { title: 'SETTINGS', section: 'settings', children: ['System', 'API', 'Admins'] },
];

const stakes = [10, 20, 50, 100, 500, 1000];
const palette = {
  background: '#0A1220',
  surface: '#111E2E',
  surfaceRaised: '#172638',
  border: '#26374B',
  text: '#E8EEF5',
  muted: '#94A5B8',
  subtle: '#62758C',
  blue: '#4C9AFF',
  green: '#46C99A',
  yellow: '#E9B84D',
  coral: '#F07878',
};

function money(value: number) {
  return `${Math.round(value).toLocaleString()} ETB`;
}

function columnFor(number: number) {
  if (number <= 15) return 'B';
  if (number <= 30) return 'I';
  if (number <= 45) return 'N';
  if (number <= 60) return 'G';
  return 'O';
}

function Panel({ title, children, style }: { title: string; children: ReactNode; style?: object }) {
  return (
    <View style={[styles.panel, style]}>
      <View style={styles.panelHeading}>
        <Text style={styles.panelTitle}>{title}</Text>
        <Text style={styles.panelMenu}>•••</Text>
      </View>
      {children}
    </View>
  );
}

function ActionButton({
  label,
  onPress,
  tone = 'blue',
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  tone?: 'blue' | 'green' | 'red' | 'neutral';
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.actionButton,
        tone === 'blue' ? styles.actionBlue
          : tone === 'green' ? styles.actionGreen
            : tone === 'red' ? styles.actionRed : styles.actionNeutral,
        disabled && styles.disabled,
      ]}
    >
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

function DashboardView({
  data,
  chartWidth,
  onChartLayout,
  navigate,
  compact,
}: {
  data: AdminDashboard;
  chartWidth: number;
  onChartLayout: (width: number) => void;
  navigate: (section: Section) => void;
  compact: boolean;
}) {
  const maxPlayers = Math.max(400, ...data.activity.map((item) => item.players));
  const maxRevenue = Math.max(1, ...data.activity.map((item) => Math.abs(item.revenue)));
  const chartHeight = 142;
  const metrics = [
    { label: 'TOTAL DEPOSITS', value: money(data.finance.totalDeposits), tone: 'green' },
    { label: 'TOTAL WITHDRAWALS', value: money(data.finance.totalWithdrawals), tone: 'white' },
    { label: 'NET HOUSE PROFIT', value: money(data.finance.netHouseProfit), tone: 'green' },
    { label: 'PENDING PAYOUTS', value: money(data.finance.pendingPayouts), tone: 'green' },
  ];

  const drawSeries = (values: number[], maximum: number, color: string, key: string) => {
    if (chartWidth < 10 || values.length < 2) return null;
    const points = values.map((value, index) => ({
      x: (index / (values.length - 1)) * chartWidth,
      y: chartHeight - (Math.min(maximum, Math.max(0, value)) / maximum) * (chartHeight - 8),
    }));
    return (
      <View key={key} pointerEvents="none" style={StyleSheet.absoluteFill}>
        {points.slice(0, -1).map((point, index) => {
          const next = points[index + 1];
          const dx = next.x - point.x;
          const dy = next.y - point.y;
          const length = Math.sqrt(dx * dx + dy * dy);
          const angle = `${Math.atan2(dy, dx) * 180 / Math.PI}deg`;
          return (
            <View
              key={`${key}-line-${index}`}
              style={[
                styles.chartLine,
                {
                  backgroundColor: color,
                  width: length,
                  left: (point.x + next.x - length) / 2,
                  top: (point.y + next.y) / 2,
                  transform: [{ rotate: angle }],
                },
              ]}
            />
          );
        })}
        {points.map((point, index) => (
          <View
            key={`${key}-point-${index}`}
            style={[styles.chartPoint, { backgroundColor: color, left: point.x - 3, top: point.y - 3 }]}
          />
        ))}
      </View>
    );
  };

  return (
    <>
      <View style={styles.metricGrid}>
        {metrics.map((metric) => (
          <View key={metric.label} style={styles.metricCard}>
            <Text style={styles.metricLabel}>{metric.label}</Text>
            <Text style={[styles.metricValue, metric.tone === 'green' && styles.greenText]} numberOfLines={1}>
              {metric.value}
            </Text>
          </View>
        ))}
      </View>
      <Text style={styles.financialNote}>
        Ledger-derived totals. House profit uses stakes minus payouts; no separate commission is currently persisted.
      </Text>

      <Panel title="REAL-TIME GAME MONITOR">
        {data.rooms.length ? data.rooms.map((room, index) => (
          <View key={room.id} style={[styles.roomMonitorRow, compact && styles.roomMonitorRowCompact]}>
            <View style={[styles.roomIndex, { backgroundColor: [palette.blue, palette.green, palette.yellow][index % 3] }]}>
              <Text style={styles.roomIndexText}>{index + 1}</Text>
            </View>
            <View style={[styles.roomTitleBlock, compact && styles.roomTitleBlockCompact]}>
              <Text style={styles.roomTitle}>ROOM {String.fromCharCode(65 + index)}</Text>
              <Text style={styles.roomMeta}>{room.stake} ETB stake · {room.players} players · bots N/A</Text>
            </View>
            <View style={[styles.roomPotBlock, compact && styles.roomPotBlockCompact]}>
              <Text style={styles.tableLabel}>POT</Text>
              <Text style={styles.roomPot}>{money(room.prizePool)}</Text>
            </View>
            <Text style={[styles.calledBalls, compact && styles.calledBallsCompact]} numberOfLines={compact ? 2 : 1}>
              {room.calledNumbers.length
                ? `Live: ${room.calledNumbers.slice(-5).reverse().map((number) => `${columnFor(number)}${number}`).join(', ')}`
                : 'Waiting for first call'}
            </Text>
          </View>
        )) : <EmptyState text="No game rooms are currently available." />}
      </Panel>

      <View style={styles.dashboardLower}>
        <Panel title="USER ACTIVITY & REVENUE (24H)" style={styles.chartPanel}>
          <View style={styles.chartLegend}>
            <View style={[styles.legendDot, { backgroundColor: palette.blue }]} />
            <Text style={styles.legendText}>Players</Text>
            <View style={[styles.legendDot, { backgroundColor: palette.green }]} />
            <Text style={styles.legendText}>Net revenue (normalized)</Text>
          </View>
          <View style={styles.chartArea} onLayout={(event) => onChartLayout(event.nativeEvent.layout.width)}>
            {[0, 100, 200, 300, 400].map((tick) => (
              <View key={tick} style={[styles.chartGridLine, { bottom: `${(tick / 400) * 100}%` }]}>
                <Text style={styles.chartTickLabel}>{tick}</Text>
              </View>
            ))}
            {drawSeries(data.activity.map((item) => item.players), maxPlayers, palette.blue, 'players')}
            {drawSeries(data.activity.map((item) => Math.max(0, item.revenue)), maxRevenue, palette.green, 'revenue')}
          </View>
          <View style={styles.chartHours}>
            <Text style={styles.chartTick}>{data.activity[0]?.hour || '—'}</Text>
            <Text style={styles.chartTick}>{data.activity[12]?.hour || '—'}</Text>
            <Text style={styles.chartTick}>{data.activity[23]?.hour || '—'}</Text>
          </View>
        </Panel>
        <Panel title="SYSTEM HEALTH" style={styles.healthPanel}>
          <HealthMetric label="Server CPU" value={`${data.systemHealth.cpuPercent}%`} percent={data.systemHealth.cpuPercent} color={palette.blue} />
          <HealthMetric label="RAM Usage" value={`${data.systemHealth.memoryPercent}%`} percent={data.systemHealth.memoryPercent} color={palette.green} />
          <HealthMetric label="Database Latency" value={`${data.systemHealth.databaseLatencyMs} ms`} percent={Math.min(100, data.systemHealth.databaseLatencyMs)} color={palette.yellow} />
          <View style={styles.gatewayRow}>
            <Text style={styles.healthLabel}>Payment Gateway</Text>
            <Text style={styles.warningText}>
              {data.systemHealth.paymentGatewayStatus}
            </Text>
          </View>
        </Panel>
      </View>

      <Panel title="FLAGGED USER ALERTS">
        {data.alerts.pendingDepositVerifications > 0 ? (
          <AlertRow
            text={`${data.alerts.pendingDepositVerifications} pending deposit verifications`}
            count={data.alerts.pendingDepositVerifications}
            onPress={() => navigate('finance')}
          />
        ) : null}
        {data.alerts.openFraudAlerts > 0 ? (
          <AlertRow
            text={`${data.alerts.openFraudAlerts} open game-integrity alerts`}
            count={data.alerts.openFraudAlerts}
            onPress={() => navigate('security')}
          />
        ) : null}
        {!data.alerts.pendingDepositVerifications && !data.alerts.openFraudAlerts
          ? <EmptyState text="No open verification or integrity alerts." />
          : null}
      </Panel>
    </>
  );
}

function HealthMetric({ label, value, percent, color }: { label: string; value: string; percent: number; color: string }) {
  return (
    <View style={styles.healthMetric}>
      <View style={styles.healthMetricTop}>
        <Text style={styles.healthLabel}>{label}</Text>
        <Text style={styles.healthValue}>{value}</Text>
      </View>
      <View style={styles.progressTrack}>
        <View style={[styles.progressValue, { width: `${Math.min(100, percent)}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
}

function AlertRow({ text, count, onPress }: { text: string; count: number; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.alertRow}>
      <Text style={styles.alertText}>{text}</Text>
      <Text style={styles.alertBadge}>{count}</Text>
    </Pressable>
  );
}

function EmptyState({ text }: { text: string }) {
  return <Text style={styles.emptyState}>{text}</Text>;
}

function DataRow({ title, subtitle, trailing }: { title: string; subtitle?: string; trailing?: ReactNode }) {
  return (
    <View style={styles.dataRow}>
      <View style={styles.dataRowCopy}>
        <Text style={styles.dataRowTitle}>{title}</Text>
        {subtitle ? <Text style={styles.dataRowSubtitle}>{subtitle}</Text> : null}
      </View>
      {trailing}
    </View>
  );
}

function SectionHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionHeading}>{title}</Text>
      <Text style={styles.sectionSubtitle}>{subtitle}</Text>
    </View>
  );
}

export default function AdminScreen() {
  const router = useRouter();
  const { width: windowWidth } = useWindowDimensions();
  const width = Platform.OS === 'web' ? Math.min(windowWidth, 420) : windowWidth;
  const isWide = width >= 980;
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(true);
  const [section, setSection] = useState<Section>('dashboard');
  const [activeNavLabel, setActiveNavLabel] = useState('Active');
  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [rooms, setRooms] = useState<RoomInfo[]>([]);
  const [stakeEdits, setStakeEdits] = useState<Record<string, string>>({});
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [selectedUser, setSelectedUser] = useState<{
    user: AdminUser;
    transactions: { id: string; type: AdminTransaction['type']; amount: number; description: string; createdAt: string }[];
  } | null>(null);
  const [payments, setPayments] = useState<AdminPaymentRequest[]>([]);
  const [transactions, setTransactions] = useState<AdminTransaction[]>([]);
  const [alerts, setAlerts] = useState<AdminAlert[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [controls, setControls] = useState<AdminDashboard['controls'] | null>(null);
  const [fairnessPlayers, setFairnessPlayers] = useState<AdminFairnessPlayer[]>([]);
  const [threshold, setThreshold] = useState('80');
  const [minimumGames, setMinimumGames] = useState('20');
  const [activeAction, setActiveAction] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [chartWidth, setChartWidth] = useState(0);

  const refreshDashboard = useCallback(async () => {
    const data = await getAdminDashboard();
    setDashboard(data);
    setControls(data.controls);
    setThreshold(String(Math.round(data.controls.winRateAlertThreshold * 100)));
    setMinimumGames(String(data.controls.minimumGamesForWinRateAlert));
  }, []);

  const refreshSection = useCallback(async (target: Section) => {
    if (target === 'rooms') {
      const result = await getAdminRooms();
      setRooms(result.rooms);
      setStakeEdits(Object.fromEntries(result.rooms.map((room) => [room.id, String(room.stake)])));
    }
    if (target === 'players') setUsers((await getAdminUsers()).users);
    if (target === 'finance') {
      const [paymentResult, transactionResult] = await Promise.all([getAdminPayments(), getAdminTransactions()]);
      setPayments(paymentResult.requests);
      setTransactions(transactionResult.transactions);
    }
    if (target === 'security') {
      const [alertResult, auditResult] = await Promise.all([getAdminAlerts(), getAdminAuditLog()]);
      setAlerts(alertResult.alerts);
      setAuditLogs(auditResult.logs);
    }
    if (target === 'controls') {
      const [settings, fairness] = await Promise.all([getAdminSettings(), getAdminFairnessReview()]);
      setControls(settings);
      setThreshold(String(Math.round(settings.winRateAlertThreshold * 100)));
      setMinimumGames(String(settings.minimumGamesForWinRateAlert));
      setFairnessPlayers(fairness.players);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        if (active) setError('');
        await refreshDashboard();
        await refreshSection(section);
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Unable to load super admin data.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [refreshDashboard, refreshSection, section]);

  useEffect(() => {
    let client: Awaited<ReturnType<typeof connectSocket>> | undefined;
    let active = true;
    const connect = async () => {
      try {
        client = await connectSocket();
        if (!active) return;
        const updateRooms = (roomsUpdate: RoomInfo[]) => {
          setDashboard((current) => current ? { ...current, rooms: roomsUpdate } : current);
        };
        const updateRoom = ({ room }: { room: RoomInfo }) => {
          setDashboard((current) => current ? {
            ...current,
            rooms: current.rooms.map((item) => item.id === room.id ? room : item),
          } : current);
        };
        const updateAlert = () => {
          void refreshDashboard().catch((requestError: unknown) => {
            setError(requestError instanceof Error ? requestError.message : 'Dashboard refresh failed.');
          });
          if (section === 'security') {
            void refreshSection('security').catch((requestError: unknown) => {
              setError(requestError instanceof Error ? requestError.message : 'Alert refresh failed.');
            });
          }
        };
        client.on('admin:live', ({ rooms: updatedRooms }: { rooms: RoomInfo[] }) => updateRooms(updatedRooms));
        client.on('admin:room', updateRoom);
        client.on('admin:alert', updateAlert);
      } catch {
        // The dashboard continues to refresh over HTTP when live updates are unavailable.
      }
    };
    void connect();
    const interval = setInterval(() => { void refreshDashboard().catch((requestError: unknown) => {
      setError(requestError instanceof Error ? requestError.message : 'Dashboard refresh failed.');
    }); }, 30000);
    return () => {
      active = false;
      clearInterval(interval);
      client?.off('admin:live');
      client?.off('admin:room');
      client?.off('admin:alert');
    };
  }, [refreshDashboard, refreshSection, section]);

  const navigate = (target: Section, label = target === 'dashboard' ? 'Active' : navigation.find((item) => item.section === target)?.title || target) => {
    setSection(target);
    setActiveNavLabel(label);
    if (!isWide) setMobileMenuOpen(false);
    setLoading(true);
  };

  const runAction = async (key: string, action: () => Promise<void>) => {
    setActiveAction(key);
    setError('');
    try {
      await action();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'The requested action failed.');
    } finally {
      setActiveAction('');
    }
  };

  const searchUsers = async () => {
    await runAction('search-users', async () => setUsers((await getAdminUsers(userSearch)).users));
  };

  const updateStake = (room: RoomInfo) => runAction(`stake-${room.id}`, async () => {
    const stake = Number(stakeEdits[room.id]);
    const result = await updateRoomStake(room.id, stake);
    setRooms((current) => current.map((item) => item.id === room.id ? result.room : item));
    await refreshDashboard();
  });

  const viewUser = (userId: string) => runAction(`user-${userId}`, async () => {
    setSelectedUser(await getAdminUserDetails(userId));
  });

  const changeUserStatus = (user: AdminUser) => runAction(`status-${user.id}`, async () => {
    await updateUserStatus(user.id, user.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE');
    const result = await getAdminUsers(userSearch);
    setUsers(result.users);
    if (selectedUser?.user.id === user.id) setSelectedUser(await getAdminUserDetails(user.id));
  });

  const review = (
    payment: AdminPaymentRequest,
    status: 'APPROVED' | 'REJECTED',
    settlementReference = '',
  ) => runAction(`payment-${payment.id}`, async () => {
    await reviewPayment(payment.id, status, 'Reviewed by super admin.', settlementReference);
    const result = await getAdminPayments();
    setPayments(result.requests);
    await refreshDashboard();
  });

  const resolveAlert = (alert: AdminAlert, status: 'REVIEWED' | 'RESOLVED') => runAction(`alert-${alert.id}`, async () => {
    await updateAdminAlert(alert.id, status);
    const [alertResult, auditResult] = await Promise.all([getAdminAlerts(), getAdminAuditLog()]);
    setAlerts(alertResult.alerts);
    setAuditLogs(auditResult.logs);
    await refreshDashboard();
  });

  const saveControls = () => runAction('save-controls', async () => {
    const settings = await updateAdminSettings({
      winRateAlertThreshold: Number(threshold) / 100,
      minimumGamesForWinRateAlert: Number(minimumGames),
    });
    setControls(settings);
    setFairnessPlayers((await getAdminFairnessReview()).players);
  });

  const signOut = () => {
    disconnectSocket();
    clearSession();
    router.replace('/admin-login');
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Toggle navigation"
          onPress={() => isWide ? setSidebarExpanded((expanded) => !expanded) : setMobileMenuOpen((open) => !open)}
          style={styles.menuButton}
        >
          <Text style={styles.menuGlyph}>☰</Text>
        </Pressable>
        <View style={styles.brandBlock}>
          <Text style={styles.brand}>SUPER ADMIN</Text>
          <Text style={styles.brandCaption}>GLOBAL BINGO OPERATIONS</Text>
        </View>
        {width >= 860 ? <Text style={styles.headerSubtitle}>SUPER ADMIN: GLOBAL BINGO OPERATIONS CONTROL PANEL.</Text> : null}
        <Pressable onPress={signOut} style={styles.headerLogout}>
          <Text style={styles.headerLogoutText}>LOG OUT</Text>
        </Pressable>
      </View>

      <View style={[styles.layout, !isWide && styles.layoutMobile]}>
        {isWide ? (
          <View style={[styles.sidebar, !sidebarExpanded && styles.sidebarCollapsed]}>
            <NavigationList
              section={section}
              activeNavLabel={activeNavLabel}
              onNavigate={navigate}
              expanded={sidebarExpanded}
              onLogout={signOut}
            />
          </View>
        ) : mobileMenuOpen ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.mobileNav}>
            {navigation.map((item) => (
              <Pressable
                key={item.section}
                onPress={() => void navigate(item.section)}
                style={[styles.mobileNavItem, section === item.section && styles.mobileNavItemActive]}
              >
                <Text style={[styles.mobileNavText, section === item.section && styles.mobileNavTextActive]}>{item.title}</Text>
              </Pressable>
            ))}
            <Pressable onPress={signOut} style={styles.mobileNavItem}><Text style={styles.mobileNavText}>LOGOUT</Text></Pressable>
          </ScrollView>
        ) : null}

        <ScrollView
          style={styles.mainScroll}
          contentContainerStyle={[styles.mainContent, isWide && styles.mainContentWide]}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={() => {
            void Promise.all([refreshDashboard(), refreshSection(section)]).catch((requestError: unknown) => {
              setError(requestError instanceof Error ? requestError.message : 'Refresh failed.');
            }).finally(() => setLoading(false));
          }} tintColor={palette.blue} />}
        >
          <View style={styles.pageTitleRow}>
            <View>
              <Text style={styles.pageEyebrow}>GOOD BINGO / OPERATIONS</Text>
              <Text style={styles.pageTitle}>{section === 'dashboard' ? 'DASHBOARD' : activeNavLabel}</Text>
            </View>
            <View style={styles.liveBadge}><View style={styles.liveDot} /><Text style={styles.liveText}>LIVE · 30S POLL</Text></View>
          </View>

          {error ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{error}</Text>
              {(error.includes('Super admin') || error.includes('Authentication') || error.includes('session')) ? (
                <ActionButton label="SIGN IN" onPress={() => router.replace('/admin-login')} tone="neutral" />
              ) : null}
            </View>
          ) : null}
          {loading && !dashboard ? <ActivityIndicator color={palette.blue} style={styles.loader} /> : null}

          {section === 'dashboard' && dashboard ? (
            <DashboardView
              data={dashboard}
              chartWidth={chartWidth}
              onChartLayout={setChartWidth}
              navigate={(target) => void navigate(target)}
              compact={width < 560}
            />
          ) : null}

          {section === 'rooms' ? (
            <RoomsSection
              rooms={rooms}
              stakeEdits={stakeEdits}
              setStakeEdits={setStakeEdits}
              activeAction={activeAction}
              updateStake={(room) => void updateStake(room)}
            />
          ) : null}

          {section === 'players' ? (
            <PlayersSection
              users={users}
              search={userSearch}
              setSearch={setUserSearch}
              selectedUser={selectedUser}
              activeAction={activeAction}
              searchUsers={() => void searchUsers()}
              viewUser={(userId) => void viewUser(userId)}
              updateStatus={(user) => void changeUserStatus(user)}
            />
          ) : null}

          {section === 'finance' ? (
            <FinanceSection
              payments={payments}
              transactions={transactions}
              activeAction={activeAction}
              review={(payment, status, reference) => void review(payment, status, reference)}
            />
          ) : null}

          {section === 'controls' ? (
            <ControlsSection
              controls={controls}
              threshold={threshold}
              minimumGames={minimumGames}
              fairnessPlayers={fairnessPlayers}
              setThreshold={setThreshold}
              setMinimumGames={setMinimumGames}
              activeAction={activeAction}
              save={() => void saveControls()}
            />
          ) : null}

          {section === 'security' ? (
            <SecuritySection
              alerts={alerts}
              logs={auditLogs}
              activeAction={activeAction}
              resolveAlert={(alert, status) => void resolveAlert(alert, status)}
            />
          ) : null}

          {section === 'marketing' ? (
            <IntegrationNotice title="MARKETING & BONUSES" text="Promo codes and broadcast messages are not connected to a persisted campaign service yet." />
          ) : null}

          {section === 'settings' ? (
            <IntegrationNotice title="SYSTEM SETTINGS" text="Admin accounts, API credentials, and payment-provider configuration require production identity and provider integrations. Secrets remain backend-only." />
          ) : null}

          {section === 'finance' ? (
            <Panel title="LEDGER TRANSACTIONS">
              {transactions.length ? transactions.map((transaction) => (
                <DataRow
                  key={transaction.id}
                  title={`${transaction.username} · ${transaction.type}`}
                  subtitle={`${transaction.description} · ${new Date(transaction.createdAt).toLocaleString()}`}
                  trailing={<Text style={[styles.amount, transaction.amount < 0 ? styles.warningText : styles.greenText]}>{money(transaction.amount)}</Text>}
                />
              )) : <EmptyState text="No persisted ledger transactions found." />}
            </Panel>
          ) : null}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

function NavigationList({
  section,
  activeNavLabel,
  onNavigate,
  expanded,
  onLogout,
}: {
  section: Section;
  activeNavLabel: string;
  onNavigate: (section: Section, label?: string) => void;
  expanded: boolean;
  onLogout: () => void;
}) {
  return (
    <ScrollView style={styles.navList} showsVerticalScrollIndicator={false}>
      {navigation.map((item, index) => (
        <View key={item.section} style={styles.navGroup}>
          <Pressable
            onPress={() => onNavigate(item.section, item.section === 'dashboard' ? 'Active' : item.title)}
            style={[styles.navMainItem, section === item.section && styles.navMainItemActive]}
          >
            <Text style={[styles.navGlyph, section === item.section && styles.navTextActive]}>{['⌂', '▦', '♙', '↔', '⚙', '◇', '✦', '☷'][index]}</Text>
            {expanded ? <Text style={[styles.navMainText, section === item.section && styles.navTextActive]}>{item.title}</Text> : null}
          </Pressable>
          {expanded && item.children?.map((child) => (
            <Pressable key={child} onPress={() => onNavigate(item.section, child)} style={styles.navChild}>
              <Text style={[styles.navChildText, section === item.section && child.toLowerCase() === activeNavLabel.toLowerCase() && styles.navChildActive]}>
                {child}
              </Text>
            </Pressable>
          ))}
        </View>
      ))}
      <Pressable onPress={onLogout} style={styles.navLogout}>
        <Text style={styles.navGlyph}>↪</Text>
        {expanded ? <Text style={styles.navMainText}>LOGOUT</Text> : null}
      </Pressable>
    </ScrollView>
  );
}

function RoomsSection({
  rooms,
  stakeEdits,
  setStakeEdits,
  activeAction,
  updateStake,
}: {
  rooms: RoomInfo[];
  stakeEdits: Record<string, string>;
  setStakeEdits: Dispatch<SetStateAction<Record<string, string>>>;
  activeAction: string;
  updateStake: (room: RoomInfo) => void;
}) {
  return (
    <>
      <SectionHeader title="ROOMS & STAKES" subtitle="Stake updates are allowed only before a room's next round has players." />
      <Panel title="ROOM CONFIGURATION">
        {rooms.length ? rooms.map((room) => (
          <View key={room.id} style={styles.operationRow}>
            <View style={styles.operationCopy}>
              <Text style={styles.dataRowTitle}>Room · {room.status}</Text>
              <Text style={styles.dataRowSubtitle}>{room.players} players · Round {room.roundNumber} · Pot {money(room.prizePool)}</Text>
            </View>
            <TextInput
              accessibilityLabel={`Stake for room ${room.id}`}
              keyboardType="number-pad"
              onChangeText={(value) => setStakeEdits((current) => ({ ...current, [room.id]: value.replace(/\D/g, '') }))}
              style={styles.compactInput}
              value={stakeEdits[room.id] || ''}
            />
            <Text style={styles.inputSuffix}>ETB</Text>
            <ActionButton
              label={activeAction === `stake-${room.id}` ? 'SAVING…' : 'SAVE'}
              onPress={() => updateStake(room)}
              disabled={Boolean(activeAction)}
            />
          </View>
        )) : <EmptyState text="No persisted game rooms are available." />}
        <Text style={styles.footnote}>Allowed stakes: {stakes.join(' · ')} ETB</Text>
      </Panel>
      <Panel title="SCHEDULES">
        <EmptyState text="Round countdown and call intervals are server environment settings; live schedule editing is not configured." />
      </Panel>
    </>
  );
}

function PlayersSection({
  users,
  search,
  setSearch,
  selectedUser,
  activeAction,
  searchUsers,
  viewUser,
  updateStatus,
}: {
  users: AdminUser[];
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
  selectedUser: { user: AdminUser; transactions: { id: string; type: AdminTransaction['type']; amount: number; description: string; createdAt: string }[] } | null;
  activeAction: string;
  searchUsers: () => void;
  viewUser: (userId: string) => void;
  updateStatus: (user: AdminUser) => void;
}) {
  return (
    <>
      <SectionHeader title="USER DIRECTORY" subtitle="Search by username or Telegram ID; inspect wallet and game history, then suspend or restore access." />
      <Panel title="PLAYER SEARCH">
        <View style={styles.searchRow}>
          <TextInput
            accessibilityLabel="Search users"
            autoCapitalize="none"
            onChangeText={setSearch}
            onSubmitEditing={searchUsers}
            placeholder="Username or Telegram ID"
            placeholderTextColor={palette.subtle}
            style={[styles.input, styles.searchInput]}
            value={search}
          />
          <ActionButton label={activeAction === 'search-users' ? 'SEARCHING…' : 'SEARCH'} onPress={searchUsers} disabled={Boolean(activeAction)} />
        </View>
        {users.length ? users.map((user) => (
          <View key={user.id} style={styles.operationRow}>
            <View style={styles.operationCopy}>
              <Text style={styles.dataRowTitle}>{user.username} <Text style={user.status === 'ACTIVE' ? styles.greenText : styles.warningText}>· {user.status}</Text></Text>
              <Text style={styles.dataRowSubtitle}>ID {user.telegramId} · {money(user.walletBalance)} · {user.stats.gamesPlayed} games · {user.stats.wins} wins</Text>
            </View>
            <ActionButton label="PROFILE / HISTORY" onPress={() => viewUser(user.id)} tone="neutral" disabled={Boolean(activeAction)} />
            <ActionButton
              label={user.status === 'ACTIVE' ? 'SUSPEND' : 'RESTORE'}
              onPress={() => updateStatus(user)}
              tone={user.status === 'ACTIVE' ? 'red' : 'green'}
              disabled={Boolean(activeAction)}
            />
          </View>
        )) : <EmptyState text="Search for a player to view matching profiles." />}
      </Panel>
      {selectedUser ? (
        <Panel title={`PLAYER HISTORY · ${selectedUser.user.username}`}>
          <Text style={styles.sectionSubtitle}>Wallet {money(selectedUser.user.walletBalance)} · Joined {new Date(selectedUser.user.createdAt).toLocaleDateString()}</Text>
          {selectedUser.transactions.length ? selectedUser.transactions.map((transaction) => (
            <DataRow
              key={transaction.id}
              title={`${transaction.type} · ${money(transaction.amount)}`}
              subtitle={`${transaction.description} · ${new Date(transaction.createdAt).toLocaleString()}`}
            />
          )) : <EmptyState text="No ledger history for this player." />}
        </Panel>
      ) : null}
    </>
  );
}

function FinanceSection({
  payments,
  transactions,
  activeAction,
  review,
}: {
  payments: AdminPaymentRequest[];
  transactions: AdminTransaction[];
  activeAction: string;
  review: (payment: AdminPaymentRequest, status: 'APPROVED' | 'REJECTED', settlementReference?: string) => void;
}) {
  const [settlementReferences, setSettlementReferences] = useState<Record<string, string>>({});
  return (
    <>
      <SectionHeader title="FINANCE & LEDGER" subtitle="Deposit requests require manual provider verification. Withdrawals reserve wallet balance until reviewed." />
      <Panel title="PAYMENT REQUESTS">
        {payments.length ? payments.map((payment) => (
          <View key={payment.id} style={styles.operationRow}>
            <View style={styles.operationCopy}>
              <Text style={styles.dataRowTitle}>{payment.username} · {payment.type} · {money(payment.amount)}</Text>
              <Text style={styles.dataRowSubtitle}>
                {payment.status} · {payment.type === 'DEPOSIT'
                  ? `Payment ref ${payment.providerReference || 'not supplied'}`
                  : `Payout to ${payment.payoutDestination || 'destination missing'}`} · {new Date(payment.createdAt).toLocaleString()}
              </Text>
            </View>
            {payment.status === 'PENDING' ? (
              <>
                {payment.type === 'WITHDRAWAL' ? (
                  <TextInput
                    accessibilityLabel={`Settlement reference for ${payment.username}`}
                    onChangeText={(value) => setSettlementReferences((current) => ({ ...current, [payment.id]: value }))}
                    placeholder="Transfer ref"
                    placeholderTextColor={palette.subtle}
                    style={[styles.input, styles.referenceInput]}
                    value={settlementReferences[payment.id] || ''}
                  />
                ) : null}
                <ActionButton
                  label={payment.type === 'WITHDRAWAL' ? 'MARK PAID' : 'VERIFY & CREDIT'}
                  tone="green"
                  onPress={() => review(payment, 'APPROVED', settlementReferences[payment.id] || '')}
                  disabled={Boolean(activeAction) || (payment.type === 'WITHDRAWAL' && (settlementReferences[payment.id] || '').trim().length < 6)}
                />
                <ActionButton label="REJECT" tone="red" onPress={() => review(payment, 'REJECTED')} disabled={Boolean(activeAction)} />
              </>
            ) : <Text style={styles.statusText}>{payment.status}</Text>}
          </View>
        )) : <EmptyState text="No deposit or withdrawal requests have been recorded." />}
      </Panel>
      <Text style={styles.footnote}>Payments require the user-facing request APIs. No payment gateway is connected in this deployment.</Text>
      {transactions.length ? <Text style={styles.sectionSubtitle}>Recent ledger entries are listed below the dashboard sections.</Text> : null}
    </>
  );
}

function ControlsSection({
  controls,
  threshold,
  minimumGames,
  fairnessPlayers,
  setThreshold,
  setMinimumGames,
  activeAction,
  save,
}: {
  controls: AdminDashboard['controls'] | null;
  threshold: string;
  minimumGames: string;
  fairnessPlayers: AdminFairnessPlayer[];
  setThreshold: Dispatch<SetStateAction<string>>;
  setMinimumGames: Dispatch<SetStateAction<string>>;
  activeAction: string;
  save: () => void;
}) {
  return (
    <>
      <SectionHeader title="BOT & WIN RATE CONTROLS" subtitle="Fairness monitoring settings do not alter random draws or player payout odds." />
      <Panel title="BOT PARTICIPATION">
        <DataRow
          title="Bot seats"
          subtitle="No bot-player implementation or bot seats exist in the game engine."
          trailing={<Text style={styles.warningText}>DISABLED · NOT AVAILABLE</Text>}
        />
      </Panel>
      <Panel title="WIN-RATE ANOMALY MONITOR">
        <Text style={styles.fieldLabel}>Flag a player when win ratio reaches (%)</Text>
        <TextInput
          accessibilityLabel="Win-rate alert threshold percentage"
          keyboardType="decimal-pad"
          onChangeText={(value) => setThreshold(value.replace(/[^\d.]/g, ''))}
          style={styles.input}
          value={threshold}
        />
        <Text style={styles.fieldLabel}>Minimum completed games</Text>
        <TextInput
          accessibilityLabel="Minimum completed games for win-rate alert"
          keyboardType="number-pad"
          onChangeText={(value) => setMinimumGames(value.replace(/\D/g, ''))}
          style={styles.input}
          value={minimumGames}
        />
        <View style={styles.formFooter}>
          <Text style={styles.footnote}>Current server rule: {controls ? `${Math.round(controls.winRateAlertThreshold * 100)}% after ${controls.minimumGamesForWinRateAlert} games` : 'Loading…'}.</Text>
          <ActionButton label={activeAction === 'save-controls' ? 'SAVING…' : 'SAVE MONITOR'} onPress={save} disabled={Boolean(activeAction)} />
        </View>
      </Panel>
      <Panel title="PLAYERS ABOVE ALERT THRESHOLD">
        <Text style={styles.footnote}>Review signal only. Results are random; this metric does not establish misconduct or change a player&apos;s odds.</Text>
        {fairnessPlayers.length ? fairnessPlayers.map((player) => (
          <DataRow
            key={player.id}
            title={`${player.username} · ${(player.winRate * 100).toFixed(1)}% wins`}
            subtitle={`${player.wins} wins in ${player.gamesPlayed} games · Telegram ${player.telegramId}`}
          />
        )) : <EmptyState text="No players currently meet the configured monitor threshold." />}
      </Panel>
    </>
  );
}

function SecuritySection({
  alerts,
  logs,
  activeAction,
  resolveAlert,
}: {
  alerts: AdminAlert[];
  logs: AdminAuditLog[];
  activeAction: string;
  resolveAlert: (alert: AdminAlert, status: 'REVIEWED' | 'RESOLVED') => void;
}) {
  return (
    <>
      <SectionHeader title="ANTI-CHEAT & SECURITY" subtitle="Game-integrity alerts are persisted from false-BINGO disqualifications. IP and collusion monitoring is not yet integrated." />
      <Panel title="FRAUD & GAME-INTEGRITY ALERTS">
        {alerts.length ? alerts.map((alert) => (
          <View key={alert.id} style={styles.operationRow}>
            <View style={styles.operationCopy}>
              <Text style={styles.dataRowTitle}>
                <Text style={styles.warningText}>{alert.severity}</Text> · {alert.category} · {alert.username || 'Player unavailable'}
              </Text>
              <Text style={styles.dataRowSubtitle}>{alert.message} · {new Date(alert.createdAt).toLocaleString()}</Text>
            </View>
            {alert.status === 'OPEN' ? (
              <ActionButton label="MARK REVIEWED" tone="neutral" onPress={() => resolveAlert(alert, 'REVIEWED')} disabled={Boolean(activeAction)} />
            ) : (
              <ActionButton label="RESOLVE" tone="green" onPress={() => resolveAlert(alert, 'RESOLVED')} disabled={Boolean(activeAction)} />
            )}
          </View>
        )) : <EmptyState text="No persisted game-integrity alerts." />}
      </Panel>
      <Panel title="ADMIN AUDIT LOG">
        {logs.length ? logs.map((log) => (
          <DataRow
            key={log.id}
            title={`${log.action} · ${log.actor}`}
            subtitle={`${log.targetType} ${log.targetId} · ${new Date(log.createdAt).toLocaleString()}`}
          />
        )) : <EmptyState text="No admin actions have been logged." />}
      </Panel>
    </>
  );
}

function IntegrationNotice({ title, text }: { title: string; text: string }) {
  return (
    <>
      <SectionHeader title={title} subtitle="Production integrations are not available in the current backend." />
      <Panel title="NOT CONFIGURED"><EmptyState text={text} /></Panel>
    </>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.background },
  header: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
    backgroundColor: '#0C1726',
    gap: 14,
  },
  menuButton: { width: 30, height: 34, justifyContent: 'center' },
  menuGlyph: { color: palette.muted, fontSize: 20 },
  brandBlock: { minWidth: 142 },
  brand: { color: palette.text, fontSize: 18, fontWeight: '900', letterSpacing: 0.6 },
  brandCaption: { color: palette.subtle, fontSize: 8, fontWeight: '800', letterSpacing: 1.1, marginTop: 2 },
  headerSubtitle: { color: '#B1BDCA', fontSize: 10, fontWeight: '700', marginLeft: 'auto', letterSpacing: 0.25 },
  headerLogout: { marginLeft: 8, paddingVertical: 8, paddingHorizontal: 10 },
  headerLogoutText: { color: palette.coral, fontSize: 9, fontWeight: '900' },
  layout: { flex: 1, flexDirection: 'row' },
  layoutMobile: { flexDirection: 'column' },
  sidebar: { width: 232, backgroundColor: '#0E1928', borderRightWidth: 1, borderRightColor: palette.border },
  sidebarCollapsed: { width: 66 },
  navList: { flex: 1 },
  navGroup: { marginBottom: 2, paddingHorizontal: 8, paddingTop: 8 },
  navMainItem: { flexDirection: 'row', alignItems: 'center', minHeight: 32, paddingHorizontal: 9, borderRadius: 5, gap: 10 },
  navMainItemActive: { backgroundColor: '#1C3047' },
  navGlyph: { width: 16, color: palette.muted, fontSize: 14, textAlign: 'center' },
  navMainText: { flex: 1, color: '#BBC7D3', fontSize: 9, fontWeight: '800', letterSpacing: 0.35 },
  navTextActive: { color: palette.blue },
  navChild: { paddingLeft: 35, paddingVertical: 4 },
  navChildText: { color: palette.muted, fontSize: 10 },
  navChildActive: { color: palette.text },
  navLogout: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 17, paddingTop: 14, paddingBottom: 20, gap: 10 },
  mobileNav: { maxHeight: 44, flexGrow: 0, borderBottomWidth: 1, borderBottomColor: palette.border, backgroundColor: '#0E1928' },
  mobileNavItem: { justifyContent: 'center', paddingHorizontal: 14, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  mobileNavItemActive: { borderBottomColor: palette.blue, backgroundColor: '#16273A' },
  mobileNavText: { color: palette.muted, fontSize: 9, fontWeight: '800' },
  mobileNavTextActive: { color: palette.text },
  mainScroll: { flex: 1 },
  mainContent: { padding: 14, paddingBottom: 36, gap: 12 },
  mainContentWide: { padding: 18, maxWidth: 1500, width: '100%', alignSelf: 'center' },
  pageTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 },
  pageEyebrow: { color: palette.subtle, fontSize: 8, fontWeight: '800', letterSpacing: 1 },
  pageTitle: { color: palette.text, fontSize: 17, fontWeight: '900', marginTop: 4 },
  liveBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#12283A', paddingHorizontal: 9, paddingVertical: 6, borderRadius: 20 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: palette.green },
  liveText: { color: palette.green, fontSize: 8, fontWeight: '900', letterSpacing: 0.3 },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metricCard: { flexGrow: 1, flexBasis: '22%', minWidth: 132, minHeight: 78, justifyContent: 'center', backgroundColor: palette.surface, borderRadius: 6, borderWidth: 1, borderColor: palette.border, paddingHorizontal: 12 },
  metricLabel: { color: palette.muted, fontSize: 8, fontWeight: '800', letterSpacing: 0.6 },
  metricValue: { color: palette.text, fontSize: 18, fontWeight: '900', marginTop: 8, fontVariant: ['tabular-nums'] },
  financialNote: { color: palette.subtle, fontSize: 8, marginTop: -4, marginBottom: 2 },
  greenText: { color: palette.green },
  warningText: { color: palette.yellow },
  panel: { backgroundColor: palette.surface, borderRadius: 6, borderWidth: 1, borderColor: palette.border, overflow: 'hidden' },
  panelHeading: { minHeight: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: palette.border },
  panelTitle: { color: palette.text, fontSize: 10, fontWeight: '900', letterSpacing: 0.45 },
  panelMenu: { color: palette.subtle, fontSize: 13, letterSpacing: 1 },
  roomMonitorRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 9, marginHorizontal: 6, marginTop: 5, backgroundColor: palette.surfaceRaised, borderRadius: 4, gap: 10 },
  roomMonitorRowCompact: { flexWrap: 'wrap', paddingVertical: 8, rowGap: 6 },
  roomIndex: { width: 24, height: 24, justifyContent: 'center', alignItems: 'center', borderRadius: 4 },
  roomIndexText: { color: '#07111E', fontSize: 11, fontWeight: '900' },
  roomTitleBlock: { flex: 1, minWidth: 85 },
  roomTitleBlockCompact: { flexGrow: 1, flexBasis: 105 },
  roomTitle: { color: palette.text, fontSize: 10, fontWeight: '800' },
  roomMeta: { color: palette.muted, fontSize: 9, marginTop: 3 },
  roomPotBlock: { minWidth: 90 },
  roomPotBlockCompact: { minWidth: 62 },
  tableLabel: { color: palette.subtle, fontSize: 7, fontWeight: '800', textAlign: 'right' },
  roomPot: { color: palette.green, fontSize: 10, fontWeight: '900', textAlign: 'right', marginTop: 2 },
  calledBalls: { width: 205, color: palette.coral, textAlign: 'right', fontSize: 9, fontWeight: '700' },
  calledBallsCompact: { width: '100%', paddingLeft: 34, textAlign: 'left' },
  dashboardLower: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chartPanel: { flexGrow: 2, flexBasis: 390, minWidth: 280 },
  healthPanel: { flexGrow: 1, flexBasis: 240, minWidth: 240 },
  chartLegend: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingTop: 9 },
  legendDot: { width: 7, height: 7, borderRadius: 4, marginLeft: 8 },
  legendText: { color: palette.muted, fontSize: 8 },
  chartArea: { height: 154, marginHorizontal: 30, marginTop: 6, marginBottom: 2, overflow: 'visible' },
  chartGridLine: { position: 'absolute', width: '100%', height: 1, backgroundColor: '#26374B55' },
  chartTick: { color: palette.subtle, fontSize: 7 },
  chartTickLabel: { position: 'absolute', top: -5, left: -26, color: palette.subtle, fontSize: 7 },
  chartLine: { position: 'absolute', height: 2, marginLeft: 0, marginTop: -1 },
  chartPoint: { position: 'absolute', width: 6, height: 6, borderRadius: 3, borderWidth: 1, borderColor: palette.surface },
  chartHours: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 10, paddingBottom: 9 },
  healthMetric: { paddingHorizontal: 12, paddingTop: 12 },
  healthMetricTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  healthLabel: { color: palette.text, fontSize: 10 },
  healthValue: { color: palette.green, fontSize: 10, fontWeight: '800' },
  progressTrack: { height: 5, borderRadius: 3, backgroundColor: '#25364A', overflow: 'hidden' },
  progressValue: { height: 5, borderRadius: 3 },
  gatewayRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 12, paddingTop: 14, paddingBottom: 12 },
  alertRow: { minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#203146', paddingHorizontal: 12 },
  alertText: { color: '#CAD5E0', fontSize: 10, flex: 1 },
  alertBadge: { minWidth: 20, textAlign: 'center', paddingVertical: 3, paddingHorizontal: 5, overflow: 'hidden', borderRadius: 8, color: '#FFF', backgroundColor: palette.coral, fontSize: 9, fontWeight: '900' },
  emptyState: { color: palette.muted, fontSize: 10, paddingHorizontal: 12, paddingVertical: 16, lineHeight: 16 },
  sectionHeader: { paddingVertical: 5 },
  sectionHeading: { color: palette.text, fontSize: 16, fontWeight: '900' },
  sectionSubtitle: { color: palette.muted, fontSize: 10, lineHeight: 15, marginTop: 4 },
  dataRow: { minHeight: 45, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#203146', gap: 8 },
  dataRowCopy: { flex: 1, minWidth: 0 },
  dataRowTitle: { color: palette.text, fontSize: 10, fontWeight: '800' },
  dataRowSubtitle: { color: palette.muted, fontSize: 9, lineHeight: 13, marginTop: 4 },
  amount: { fontSize: 10, fontWeight: '800' },
  operationRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7, minHeight: 56, padding: 9, borderBottomWidth: 1, borderBottomColor: '#203146' },
  operationCopy: { flex: 1, minWidth: 180, paddingVertical: 4 },
  actionButton: { minHeight: 29, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10, borderRadius: 4 },
  actionBlue: { backgroundColor: '#245A9B' },
  actionGreen: { backgroundColor: '#176A55' },
  actionRed: { backgroundColor: '#853D46' },
  actionNeutral: { backgroundColor: '#34475C' },
  actionText: { color: '#F3F7FA', fontSize: 8, fontWeight: '900', letterSpacing: 0.3 },
  disabled: { opacity: 0.55 },
  compactInput: { width: 64, color: palette.text, backgroundColor: '#0D1826', borderColor: palette.border, borderWidth: 1, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 6, textAlign: 'right', fontSize: 11 },
  inputSuffix: { color: palette.muted, fontSize: 9, marginLeft: -4 },
  referenceInput: { width: 120, minHeight: 30, paddingVertical: 5, fontSize: 9 },
  input: { minHeight: 40, color: palette.text, backgroundColor: '#0D1826', borderColor: palette.border, borderWidth: 1, borderRadius: 5, paddingHorizontal: 10, paddingVertical: 8, fontSize: 11 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10 },
  searchInput: { flex: 1 },
  fieldLabel: { color: palette.muted, fontSize: 10, marginHorizontal: 12, marginTop: 12, marginBottom: 6 },
  formFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, padding: 12 },
  footnote: { color: palette.subtle, fontSize: 9, padding: 10, lineHeight: 14 },
  statusText: { color: palette.muted, fontSize: 9, fontWeight: '800', paddingHorizontal: 8 },
  errorBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: 10, borderWidth: 1, borderColor: '#7D3D47', borderRadius: 5, backgroundColor: '#321E29' },
  errorText: { flex: 1, color: '#FFC2C2', fontSize: 10, lineHeight: 15 },
  loader: { padding: 24 },
});
