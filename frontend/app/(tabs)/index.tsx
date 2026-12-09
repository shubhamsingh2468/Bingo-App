import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '@/src/constants/theme';
import { ScreenTitle } from '@/components/ScreenTitle';
import { apiRequest, GameEntry, getCurrentUser, getPlayerNotifications, markPlayerNotificationRead, PlayerNotification, RoomInfo, UserProfile } from '@/src/services/api';
import { connectSocket } from '@/src/services/socket';

const tableHeaders = [
  { label: 'STAKE', width: '18%' },
  { label: 'STATUS', width: '18%' },
  { label: 'PLAYERS', width: '17%' },
  { label: 'PRIZE', width: '17%' },
  { label: 'ACTION', width: '30%' },
];

type ActiveGame = { entry: GameEntry; room: RoomInfo };

function formatPrizePlace(rank: number) {
  const suffix = rank === 1 ? 'st' : rank === 2 ? 'nd' : rank === 3 ? 'rd' : 'th';
  return `${rank}${suffix} place`;
}

export default function GamesLobbyScreen() {
  const router = useRouter();
  const [showPrizes, setShowPrizes] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [rooms, setRooms] = useState<RoomInfo[]>([]);
  const [activeGame, setActiveGame] = useState<ActiveGame | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [error, setError] = useState('');
  const [tournamentSeconds, setTournamentSeconds] = useState(0);
  const [prizeLevels, setPrizeLevels] = useState<{ place: string; amount: number }[]>([]);
  const [notifications, setNotifications] = useState<PlayerNotification[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsError, setNotificationsError] = useState('');
  const totalPrizeAwards = prizeLevels.reduce((total, level) => total + level.amount, 0);
  const unreadNotifications = notifications.filter((notification) => !notification.readAt).length;

  const tournamentDigits = [
    String(Math.floor(tournamentSeconds / 86400)).padStart(2, '0'),
    String(Math.floor((tournamentSeconds % 86400) / 3600)).padStart(2, '0'),
    String(Math.floor((tournamentSeconds % 3600) / 60)).padStart(2, '0'),
    String(tournamentSeconds % 60).padStart(2, '0'),
  ];

  const loadLobby = async () => {
    setRefreshing(true);
    setError('');
    try {
      const [roomResponse, userResponse, tournament, activeGameResponse] = await Promise.all([
        apiRequest<{ rooms: RoomInfo[] }>('/rooms'),
        getCurrentUser(),
        apiRequest<{ countdownSeconds: number; awards: { rank: number; amount: number }[] }>('/tournament'),
        apiRequest<{ activeGame: ActiveGame | null }>('/rooms/active'),
      ]);
      setRooms(roomResponse.rooms);
      setUser(userResponse.user);
      setTournamentSeconds(tournament.countdownSeconds);
      setPrizeLevels(tournament.awards.map(({ rank, amount }) => ({ place: formatPrizePlace(rank), amount })));
      setActiveGame(activeGameResponse.activeGame);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load the lobby.');
    } finally {
      setRefreshing(false);
    }
  };

  const openNotifications = async () => {
    setShowNotifications(true);
    setNotificationsLoading(true);
    setNotificationsError('');
    try {
      const result = await getPlayerNotifications();
      setNotifications(result.notifications);
    } catch (requestError) {
      setNotificationsError(requestError instanceof Error ? requestError.message : 'Unable to load notifications.');
    } finally {
      setNotificationsLoading(false);
    }
  };

  const markNotificationRead = async (notification: PlayerNotification) => {
    if (notification.readAt) return;
    try {
      const result = await markPlayerNotificationRead(notification.id);
      setNotifications((current) => current.map((item) =>
        item.id === notification.id ? { ...item, readAt: result.readAt } : item));
    } catch (requestError) {
      setNotificationsError(requestError instanceof Error ? requestError.message : 'Unable to mark the notification as read.');
    }
  };

  useEffect(() => {
    let active = true;
    let socket: Awaited<ReturnType<typeof connectSocket>> | undefined;
    const load = async () => {
      try {
        const [roomResponse, userResponse, tournament, activeGameResponse] = await Promise.all([
          apiRequest<{ rooms: RoomInfo[] }>('/rooms'),
          getCurrentUser(),
          apiRequest<{ countdownSeconds: number; awards: { rank: number; amount: number }[] }>('/tournament'),
          apiRequest<{ activeGame: ActiveGame | null }>('/rooms/active'),
        ]);
        if (active) {
          setRooms(roomResponse.rooms);
          setUser(userResponse.user);
          setTournamentSeconds(tournament.countdownSeconds);
          setPrizeLevels(tournament.awards.map(({ rank, amount }) => ({ place: formatPrizePlace(rank), amount })));
          setActiveGame(activeGameResponse.activeGame);
        }
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Unable to load the lobby.');
      }
      try {
        socket = await connectSocket();
        if (!active) return;
        const updateRooms = (nextRooms: RoomInfo[]) => {
          setRooms(nextRooms);
          setActiveGame((current) => {
            if (!current) return null;
            const updatedRoom = nextRooms.find((room) => room.id === current.room.id);
            return updatedRoom && ['COUNTDOWN', 'PLAYING'].includes(updatedRoom.status)
              ? { ...current, room: updatedRoom }
              : null;
          });
        };
        const updateRoom = (nextRoom: RoomInfo) => {
          setRooms((current) => current.map((room) => room.id === nextRoom.id ? nextRoom : room));
          setActiveGame((current) => {
            if (!current || current.room.id !== nextRoom.id) return current;
            return ['COUNTDOWN', 'PLAYING'].includes(nextRoom.status)
              ? { ...current, room: nextRoom }
              : null;
          });
        };
        const updateTournament = (tournament: { countdownSeconds: number }) => {
          setTournamentSeconds(tournament.countdownSeconds);
        };
        const updateClock = (clock: { countdownSeconds: number }) => setTournamentSeconds(clock.countdownSeconds);
        const updateWallet = (wallet: { walletBalance: number }) => setUser((current) =>
          current ? { ...current, walletBalance: wallet.walletBalance } : current);
        const updateActiveGame = (nextGame: ActiveGame | null) => setActiveGame(nextGame);
        socket.on('lobby:rooms', updateRooms);
        socket.on('lobby:room', updateRoom);
        socket.on('lobby:tournament', updateTournament);
        socket.on('lobby:clock', updateClock);
        socket.on('wallet:update', updateWallet);
        socket.on('game:active', updateActiveGame);
        socket.emit('lobby:join');
      } catch (socketError) {
        if (active) setError(socketError instanceof Error ? socketError.message : 'Live updates are unavailable.');
      }
    };
    void load();
    return () => {
      active = false;
      socket?.off('lobby:rooms');
      socket?.off('lobby:room');
      socket?.off('lobby:tournament');
      socket?.off('lobby:clock');
      socket?.off('wallet:update');
      socket?.off('game:active');
    };
  }, []);

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <ScrollView
        className="flex-1 bg-slate-50"
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadLobby} tintColor={colors.orange} />}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.brand}>GOOD <Text style={styles.brandBlue}>BINGO</Text></Text>
            <Text style={styles.kicker}>LET&apos;S PLAY & WIN</Text>
          </View>
          <View style={styles.headerActions}>
            {user?.role === 'SUPER_ADMIN' ? (
              <Pressable onPress={() => router.push('/admin')} style={styles.adminButton}>
                <Text style={styles.adminButtonText}>SUPER ADMIN</Text>
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="button" accessibilityLabel={`${unreadNotifications} unread notifications`} onPress={() => void openNotifications()} style={styles.inboxButton}>
              <Text style={styles.inboxButtonText}>INBOX{unreadNotifications ? ` ${unreadNotifications}` : ''}</Text>
            </Pressable>
            <View style={styles.avatar}><Text style={styles.avatarText}>{user?.username.slice(0, 1).toUpperCase() ?? 'A'}</Text></View>
          </View>
        </View>

        <LinearGradient
          colors={['#1D4ED8', '#0284C7', '#0EA5E9']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <View style={styles.heroTop}>
            <View style={styles.prizePill}>
              <Text style={styles.prizePillText}>✦  Weekly tournament prize pool</Text>
            </View>
            <Text style={styles.heroSmall}>WEEKLY GRAND TOURNAMENT</Text>
          </View>
          <Text style={styles.heroTitle}>Your next big win starts here.</Text>
          <Text style={styles.heroSub}>Play your cards. Take the prize.</Text>
          <View style={styles.timerBox}>
            {tournamentDigits.map((digit, index) => (
              <View key={index} style={styles.timerUnit}>
                <Text style={styles.timerDigit}>{digit}</Text>
                <Text style={styles.timerLabel}>{['DAYS', 'HRS', 'MIN', 'SEC'][index]}</Text>
              </View>
            ))}
          </View>
          <Pressable onPress={() => setShowPrizes(!showPrizes)} style={styles.detailsToggle}>
            <Text style={styles.detailsText}>{showPrizes ? 'Hide Details' : 'More Details'}　{showPrizes ? '⌃' : '⌄'}</Text>
          </Pressable>
        </LinearGradient>

        {showPrizes ? (
          <View style={styles.prizeDetails}>
            <View style={styles.prizeDetailsTitle}>
              <Text style={styles.detailsHeading}>WEEKLY PRIZE LEVELS</Text>
              <Text style={styles.detailsTotal}>{totalPrizeAwards.toLocaleString()} ETB TOTAL</Text>
            </View>
            {prizeLevels.map((item, index) => (
              <View key={item.place} style={styles.prizeRow}>
                <Text style={styles.prizeRank}>{String(index + 1).padStart(2, '0')}</Text>
                <Text style={styles.prizePlace}>{item.place}</Text>
                <Text style={styles.prizeValue}>{item.amount.toLocaleString()} ETB</Text>
              </View>
            ))}
          </View>
        ) : null}

        <View style={styles.balanceCard}>
          <View style={styles.balanceIcon}><Text style={styles.balanceIconText}>◈</Text></View>
          <View style={styles.balanceCopy}>
            <Text style={styles.balanceLabel}>YOUR BALANCE</Text>
            <Text style={styles.balanceAmount}>{(user?.walletBalance ?? 0).toLocaleString()} <Text style={styles.balanceCurrency}>ETB</Text></Text>
          </View>
          <Pressable
            accessibilityLabel="Add funds"
            style={styles.addButton}
            onPress={() => Alert.alert('Add funds', 'Wallet top-up will be connected in a future update.')}
          >
            <Text style={styles.addText}>+</Text>
          </Pressable>
        </View>

        <View style={styles.sectionHeading}>
          <ScreenTitle title="Choose your room" subtitle="Pick a stake and jump into a live game." />
          <View style={styles.liveBadge}><View style={styles.liveDot} /><Text style={styles.liveText}>LIVE ROOMS</Text></View>
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.table}>
          <View style={styles.tableHead}>
            {tableHeaders.map(({ label, width }) => (
              <Text key={label} style={[styles.tableHeadText, { width }, label === 'ACTION' && styles.actionHead]}>{label}</Text>
            ))}
          </View>
          {rooms.map((room) => (
            <View key={room.stake} style={styles.roomRow}>
              <View style={styles.roomStake}><Text style={styles.stakeAmount}>{room.stake}</Text><Text style={styles.stakeCurrency}>ETB</Text></View>
              <View style={styles.statusColumn}>
                {room.status === 'PLAYING' || room.status === 'ENDED' ? (
                  <Text style={styles.playing}>{room.status}</Text>
                ) : room.status === 'COUNTDOWN' ? (
                  <Text style={styles.countdown}>{room.countdownSeconds}s</Text>
                ) : (
                  <Text style={styles.countdown}>WAITING</Text>
                )}
              </View>
              <Text style={styles.roomNumber}>{room.players}</Text>
              <Text style={styles.roomPrize}>{room.prizePool.toLocaleString()}</Text>
              <Pressable
                disabled={(room.status === 'PLAYING' || room.status === 'ENDED') && activeGame?.room.id !== room.id}
                onPress={() => activeGame?.room.id === room.id
                  ? router.push({ pathname: '/game-room', params: { stake: String(room.stake), roomId: room.id } })
                  : router.push({ pathname: '/card-selection/[stake]', params: { stake: String(room.stake), roomId: room.id } })}
                style={[styles.playButton, (room.status === 'PLAYING' || room.status === 'ENDED') && activeGame?.room.id !== room.id && styles.playDisabled]}
              >
                <Text style={[styles.playText, (room.status === 'PLAYING' || room.status === 'ENDED') && activeGame?.room.id !== room.id && styles.playTextDisabled]}>
                  {activeGame?.room.id === room.id ? 'REJOIN' : 'PLAY'}
                </Text>
              </Pressable>
            </View>
          ))}
          {!rooms.length && !error ? <Text style={styles.emptyRooms}>Loading live rooms…</Text> : null}
        </View>

        <View style={styles.utilityRow}>
          <Pressable style={styles.refreshButton} onPress={loadLobby}>
            <Text style={styles.utilityText}>↻　REFRESH</Text>
          </Pressable>
          <Pressable style={styles.reloadButton} onPress={() => router.replace('/(tabs)')}>
            <Text style={styles.utilityText}>⟳　RELOAD</Text>
          </Pressable>
        </View>
        <Text style={styles.footnote}>ROOM PRIZES ARE BASED ON CURRENT PLAYERS</Text>
      </ScrollView>
      <Modal visible={showNotifications} transparent animationType="slide" onRequestClose={() => setShowNotifications(false)}>
        <View style={styles.modalRoot}>
          <Pressable accessibilityLabel="Close notifications" style={styles.modalBackdrop} onPress={() => setShowNotifications(false)} />
          <View style={styles.notificationPanel}>
            <View style={styles.notificationHeading}>
              <View><Text style={styles.notificationTitle}>Notifications</Text><Text style={styles.notificationSubtitle}>{unreadNotifications} unread</Text></View>
              <Pressable accessibilityRole="button" onPress={() => setShowNotifications(false)} style={styles.modalClose}><Text style={styles.modalCloseText}>CLOSE</Text></Pressable>
            </View>
            {notificationsError ? <Text style={styles.notificationError}>{notificationsError}</Text> : null}
            {notificationsLoading ? <Text style={styles.notificationEmpty}>Loading notifications…</Text> : notifications.length ? (
              <ScrollView style={styles.notificationList}>
                {notifications.map((notification) => (
                  <Pressable key={notification.id} accessibilityRole="button" onPress={() => void markNotificationRead(notification)} style={[styles.notificationItem, !notification.readAt && styles.unreadNotification]}>
                    <View style={styles.notificationItemHeading}>
                      <Text style={styles.notificationItemTitle}>{notification.title}</Text>
                      {!notification.readAt ? <View style={styles.unreadDot} /> : null}
                    </View>
                    <Text style={styles.notificationContent}>{notification.content}</Text>
                    <Text style={styles.notificationDate}>{new Date(notification.publishedAt).toLocaleString()}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : <Text style={styles.notificationEmpty}>No notifications yet.</Text>}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  content: { paddingHorizontal: 17, paddingTop: 18, paddingBottom: 22 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  inboxButton: { backgroundColor: colors.white, borderRadius: 11, paddingHorizontal: 10, paddingVertical: 9, borderWidth: 1, borderColor: colors.slate200 },
  inboxButtonText: { color: colors.slate700, fontSize: 8, fontWeight: '900', letterSpacing: 0.4 },
  modalRoot: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 18 },
  modalBackdrop: { ...StyleSheet.absoluteFill, backgroundColor: '#0F172A99' },
  notificationPanel: { width: '100%', maxWidth: 460, maxHeight: '78%', backgroundColor: colors.white, borderRadius: 18, overflow: 'hidden', padding: 16 },
  notificationHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.slate200 },
  notificationTitle: { color: colors.slate900, fontSize: 17, fontWeight: '900' },
  notificationSubtitle: { color: colors.slate500, fontSize: 10, marginTop: 3 },
  modalClose: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 8, backgroundColor: colors.slate100 },
  modalCloseText: { color: colors.slate700, fontSize: 9, fontWeight: '900' },
  notificationList: { marginTop: 4 },
  notificationItem: { paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: colors.slate100 },
  unreadNotification: { backgroundColor: '#F8FAFF' },
  notificationItemHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  notificationItemTitle: { flex: 1, color: colors.slate900, fontSize: 12, fontWeight: '900' },
  unreadDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.blue },
  notificationContent: { color: colors.slate700, fontSize: 11, lineHeight: 17, marginTop: 6 },
  notificationDate: { color: colors.slate400, fontSize: 9, marginTop: 7 },
  notificationEmpty: { color: colors.slate500, fontSize: 11, textAlign: 'center', paddingVertical: 28 },
  notificationError: { color: colors.red, fontSize: 10, lineHeight: 15, marginTop: 10 },
  brand: { color: colors.slate900, fontSize: 17, fontWeight: '900', letterSpacing: 0.7 },
  brandBlue: { color: colors.blue },
  kicker: { color: colors.slate500, fontSize: 9, fontWeight: '800', letterSpacing: 1.4, marginTop: 2 },
  avatar: { height: 38, width: 38, borderRadius: 14, backgroundColor: colors.slate900, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.white, fontWeight: '900', fontSize: 15 },
  adminButton: { backgroundColor: colors.slate900, borderRadius: 11, paddingHorizontal: 10, paddingVertical: 9 },
  adminButtonText: { color: colors.amberLight, fontSize: 8, fontWeight: '900', letterSpacing: 0.5 },
  hero: { borderRadius: 20, padding: 17, marginBottom: 16, overflow: 'hidden' },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 7 },
  prizePill: { backgroundColor: colors.amberLight, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 7 },
  prizePillText: { color: colors.slate900, fontSize: 9, fontWeight: '900' },
  heroSmall: { color: '#DBEAFE', fontSize: 8, fontWeight: '900', letterSpacing: 0.8 },
  heroTitle: { color: colors.white, fontWeight: '900', fontSize: 20, marginTop: 14 },
  heroSub: { color: '#DBEAFE', fontSize: 11, marginTop: 3, fontWeight: '600' },
  timerBox: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: colors.slate900, borderRadius: 13, paddingVertical: 10, paddingHorizontal: 12, marginTop: 14 },
  timerUnit: { alignItems: 'center', flex: 1 },
  timerDigit: { color: colors.amberLight, fontSize: 19, fontWeight: '900', fontVariant: ['tabular-nums'] },
  timerLabel: { color: colors.slate400, fontSize: 7, fontWeight: '800', marginTop: 2, letterSpacing: 0.8 },
  detailsToggle: { alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 12 },
  detailsText: { color: colors.white, fontSize: 10, fontWeight: '900' },
  prizeDetails: { backgroundColor: colors.white, borderRadius: 16, marginTop: -7, marginBottom: 16, paddingHorizontal: 14, paddingVertical: 13, borderWidth: 1, borderColor: colors.slate200 },
  prizeDetailsTitle: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  detailsHeading: { color: colors.slate700, fontSize: 9, fontWeight: '900' },
  detailsTotal: { color: colors.blue, fontSize: 8, fontWeight: '900' },
  prizeRow: { flexDirection: 'row', alignItems: 'center', borderTopColor: colors.slate100, borderTopWidth: 1, paddingVertical: 7 },
  prizeRank: { width: 32, color: colors.amber, fontSize: 11, fontWeight: '900' },
  prizePlace: { flex: 1, color: colors.slate700, fontSize: 11, fontWeight: '700' },
  prizeValue: { color: colors.slate900, fontSize: 11, fontWeight: '900', fontVariant: ['tabular-nums'] },
  balanceCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white, borderRadius: 17, padding: 13, borderWidth: 1, borderColor: colors.slate200, marginBottom: 20 },
  balanceIcon: { width: 41, height: 41, backgroundColor: colors.orange, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  balanceIconText: { color: colors.white, fontSize: 20, fontWeight: '900' },
  balanceCopy: { marginLeft: 11, flex: 1 },
  balanceLabel: { color: colors.slate500, fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  balanceAmount: { color: colors.slate900, fontSize: 20, fontWeight: '900', marginTop: 1, fontVariant: ['tabular-nums'] },
  balanceCurrency: { color: colors.slate500, fontSize: 11 },
  addButton: { backgroundColor: colors.green, width: 35, height: 35, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  addText: { color: colors.white, fontSize: 25, lineHeight: 28, fontWeight: '500' },
  sectionHeading: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  liveBadge: { flexDirection: 'row', alignItems: 'center', marginTop: 4, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: colors.white, borderRadius: 12, borderWidth: 1, borderColor: colors.slate200 },
  liveDot: { width: 6, height: 6, borderRadius: 4, backgroundColor: colors.green, marginRight: 5 },
  liveText: { color: colors.slate700, fontSize: 7, fontWeight: '900', letterSpacing: 0.4 },
  table: { borderRadius: 15, overflow: 'hidden', backgroundColor: colors.white, borderWidth: 1, borderColor: colors.slate200 },
  tableHead: { height: 34, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, backgroundColor: colors.slate100 },
  tableHeadText: { color: colors.slate500, fontSize: 7, fontWeight: '900', letterSpacing: 0.3 },
  actionHead: { textAlign: 'center' },
  roomRow: { minHeight: 59, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, borderTopWidth: 1, borderTopColor: colors.slate100 },
  roomStake: { width: '18%', flexDirection: 'row', alignItems: 'baseline' },
  stakeAmount: { color: colors.slate900, fontSize: 13, fontWeight: '900', fontVariant: ['tabular-nums'] },
  stakeCurrency: { color: colors.slate500, fontSize: 7, fontWeight: '800', marginLeft: 2 },
  statusColumn: { width: '18%' },
  playing: { color: colors.red, fontSize: 8, fontWeight: '900' },
  countdown: { color: '#D97706', fontSize: 11, fontWeight: '900', fontVariant: ['tabular-nums'] },
  roomNumber: { width: '17%', color: colors.slate700, fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
  roomPrize: { width: '17%', color: colors.slate900, fontSize: 10, fontWeight: '900', fontVariant: ['tabular-nums'] },
  playButton: { width: '30%', paddingVertical: 8, borderRadius: 8, backgroundColor: colors.blue, alignItems: 'center' },
  playDisabled: { backgroundColor: colors.slate200 },
  playText: { color: colors.white, fontSize: 9, fontWeight: '900' },
  playTextDisabled: { color: colors.slate500 },
  utilityRow: { flexDirection: 'row', gap: 9, marginTop: 14 },
  refreshButton: { flex: 1, backgroundColor: colors.orange, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  reloadButton: { flex: 1, backgroundColor: '#4F46E5', borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  utilityText: { color: colors.white, fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  footnote: { textAlign: 'center', color: colors.slate400, fontSize: 8, fontWeight: '700', marginTop: 12, letterSpacing: 0.6 },
  error: { color: colors.red, fontSize: 11, fontWeight: '700', marginBottom: 8, textAlign: 'center' },
  emptyRooms: { color: colors.slate500, textAlign: 'center', padding: 18, fontSize: 11 },
});
