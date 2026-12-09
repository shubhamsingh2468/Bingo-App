import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BingoCard } from '@/components/BingoCard';
import { colors } from '@/src/constants/theme';
import { apiRequest, GameEntry, RoomInfo, UserProfile } from '@/src/services/api';
import { connectSocket } from '@/src/services/socket';
import { getCardBoard } from '@/src/services/cards';

const cardNumbers = Array.from({ length: 1000 }, (_, index) => index + 1);
const columns = ['B', 'I', 'N', 'G', 'O'];
const maximumCards = 3;

export default function CardSelectionScreen() {
  const router = useRouter();
  const { stake: stakeParam, roomId: roomIdParam } = useLocalSearchParams<{ stake: string; roomId: string }>();
  const stake = Number(stakeParam) || 20;
  const roomId = Array.isArray(roomIdParam) ? roomIdParam[0] : roomIdParam;
  const [selected, setSelected] = useState<number[]>([]);
  const selectedRef = useRef<number[]>([]);
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState('');
  const joinKey = useRef('');
  const joinedRef = useRef(false);
  const remainingBalance = useMemo(() => Math.max((user?.walletBalance ?? 0) - selected.length * stake, 0), [selected.length, stake, user]);

  const navigateToGame = useCallback(() => {
    if (!roomId || !joinedRef.current) return;
    joinedRef.current = false;
    setJoined(false);
    router.replace({ pathname: '/game-room', params: { stake: String(stake), roomId } });
  }, [roomId, router, stake]);

  useEffect(() => {
    let active = true;
    let socket: Awaited<ReturnType<typeof connectSocket>> | undefined;
    const load = async () => {
      try {
        if (!roomId) throw new Error('Room information is missing. Return to the lobby and choose a room.');
        const [roomResponse, userResponse] = await Promise.all([
          apiRequest<{ room: RoomInfo }>(`/rooms/${roomId}`),
          apiRequest<{ user: UserProfile }>('/me'),
        ]);
        if (active) {
          setRoom(roomResponse.room);
          setUser(userResponse.user);
          setLoading(false);
        }
        socket = await connectSocket();
        if (!active) return;
        const updateRoom = (nextRoom: RoomInfo) => {
          if (nextRoom.id !== roomId) return;
          setRoom(nextRoom);
          if (nextRoom.status === 'PLAYING' && joinedRef.current) navigateToGame();
        };
        socket.on('lobby:room', updateRoom);
        socket.emit('lobby:join');
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Unable to load card selection.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
      socket?.off('lobby:room');
    };
  }, [navigateToGame, roomId]);

  useEffect(() => {
    if (!joined || !roomId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const checkRoom = async () => {
      try {
        const response = await apiRequest<{ room: RoomInfo }>(`/rooms/${roomId}`);
        if (!active) return;
        setRoom(response.room);
        if (response.room.status === 'PLAYING') {
          navigateToGame();
          return;
        }
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Unable to check the game countdown.');
      }
      if (active) timer = setTimeout(() => void checkRoom(), 1000);
    };
    timer = setTimeout(() => void checkRoom(), 1000);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [joined, navigateToGame, roomId]);

  const updateSelected = (next: number[]) => {
    selectedRef.current = next;
    setSelected(next);
  };

  const toggleCard = (cardNumber: number) => {
    if (room?.takenCards.includes(cardNumber)) return;
    joinKey.current = '';
    const currentSelected = selectedRef.current;
    if (currentSelected.includes(cardNumber)) {
      updateSelected(currentSelected.filter((value) => value !== cardNumber));
      return;
    }
    if (currentSelected.length >= maximumCards) {
      Alert.alert('Card limit reached', `You can select up to ${maximumCards} cards.`);
      return;
    }
    if (stake * (currentSelected.length + 1) > (user?.walletBalance ?? 0)) {
      Alert.alert('Insufficient balance', 'Your wallet does not have enough ETB for these cards.');
      return;
    }
    updateSelected([...currentSelected, cardNumber]);
  };

  const joinGame = async () => {
    const cardsToJoin = selectedRef.current;
    if (!roomId || cardsToJoin.length < 1 || cardsToJoin.length > maximumCards || joined) return;
    setJoining(true);
    setError('');
    try {
      if (!joinKey.current) {
        joinKey.current = `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
      }
      const response = await apiRequest<{ entry: GameEntry; room: RoomInfo; user: UserProfile }>(`/rooms/${roomId}/join`, {
        method: 'POST',
        headers: { 'Idempotency-Key': joinKey.current },
        body: JSON.stringify({ cardNumbers: cardsToJoin }),
      });
      setRoom(response.room);
      setUser(response.user);
      joinedRef.current = true;
      setJoined(true);
      if (response.room.status === 'PLAYING') navigateToGame();
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : 'Unable to join this room.';
      setError(message);
      Alert.alert('Unable to join', message);
    } finally {
      setJoining(false);
    }
  };

  const statusText = room?.status === 'COUNTDOWN'
    ? `${room.countdownSeconds}s`
    : room?.status === 'PLAYING'
      ? 'PLAYING'
      : room?.status === 'ENDED'
        ? 'ENDED'
        : 'WAITING';

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.hud}>
        <Pressable disabled={joined} style={[styles.close, joined && styles.disabledButton]} onPress={() => router.back()}><Text style={styles.closeText}>×</Text></Pressable>
        <View style={styles.stat}><Text style={styles.statLabel}>STATUS</Text><Text style={styles.statValueAmber}>{statusText}</Text></View>
        <View style={styles.stat}><Text style={styles.statLabel}>WALLET</Text><Text style={styles.statValue}>{remainingBalance}</Text></View>
        <View style={styles.stat}><Text style={styles.statLabel}>PLAYERS</Text><Text style={styles.statValue}>{room?.players ?? 0}</Text></View>
        <View style={styles.stat}><Text style={styles.statLabel}>STAKE</Text><Text style={styles.statValue}>{stake}</Text></View>
        {room?.status === 'COUNTDOWN' ? <View style={styles.stat}><Text style={styles.statLabel}>STARTS IN</Text><Text style={styles.statValueAmber}>{room.countdownSeconds}s</Text></View> : null}
      </View>
      <FlatList
        data={cardNumbers}
        keyExtractor={(item) => String(item)}
        numColumns={10}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View style={styles.heading}>
            <Text style={styles.title}>Choose your cards</Text>
            <Text style={styles.subtitle}>{joined ? 'Cards registered · opening the game when the countdown ends.' : `Select up to ${maximumCards} cards · ${selected.length}/${maximumCards} selected`}</Text>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {loading ? <Text style={styles.loading}>Loading room availability…</Text> : null}
            <View style={styles.legend}>
              {columns.map((letter, index) => <Text key={letter} style={[styles.letter, { color: [colors.red, colors.amber, colors.green, colors.blueBright, colors.purple][index] }]}>{letter}</Text>)}
              <Text style={styles.legendText}>CARD NUMBERS</Text>
            </View>
          </View>
        }
        renderItem={({ item }) => {
          const isSelected = selected.includes(item);
          const isTaken = room?.takenCards.includes(item) ?? false;
          return (
            <View style={styles.gridItem}>
              <Pressable disabled={joined || joining || isTaken || loading} onPress={() => toggleCard(item)} style={[styles.numberCell, isTaken && styles.numberTaken, isSelected && styles.numberSelected]}>
                <Text style={[styles.numberText, isTaken && styles.numberTakenText, isSelected && styles.numberSelectedText]}>{item}</Text>
                {isSelected ? <View style={styles.check}><Text style={styles.checkText}>✓</Text></View> : null}
              </Pressable>
              <Text style={styles.selectedCardNumber}>{isSelected ? item : ' '}</Text>
            </View>
          );
        }}
        ListFooterComponent={
          <View style={styles.footer}>
            {selected.length ? selected.map((number) => <BingoCard key={number} cardNumber={number} board={getCardBoard(number)} />) : (
              <View style={styles.empty}><Text style={styles.emptyText}>Tap a card number above to preview it.</Text></View>
            )}
            <View style={styles.footerButtons}>
              <Pressable disabled={joined} onPress={() => router.back()} style={[styles.backButton, joined && styles.disabledButton]}><Text style={styles.backText}>← BACK</Text></Pressable>
              <Pressable
                disabled={selected.length < 1 || selected.length > maximumCards || joining || joined || loading || room?.status === 'PLAYING' || room?.status === 'ENDED'}
                onPress={() => void joinGame()}
                style={[styles.joinButton, (selected.length < 1 || selected.length > maximumCards || joining || joined || loading || room?.status === 'PLAYING' || room?.status === 'ENDED') && styles.disabledButton]}
              >
                <Text style={styles.joinText}>{joining ? 'JOINING…' : joined ? `REGISTERED · ${room?.countdownSeconds ?? 0}s` : 'JOIN GAME　→'}</Text>
              </Pressable>
            </View>
          </View>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  hud: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.slate900, paddingTop: 15, paddingBottom: 10, paddingHorizontal: 8 },
  close: { width: 30, height: 30, borderRadius: 10, backgroundColor: '#1E293B', alignItems: 'center', justifyContent: 'center', marginRight: 5 },
  closeText: { color: colors.white, fontSize: 21, lineHeight: 24, fontWeight: '700' },
  stat: { flex: 1, alignItems: 'center' },
  statLabel: { color: colors.slate400, fontSize: 7, fontWeight: '900', letterSpacing: 0.4 },
  statValue: { color: colors.white, fontSize: 12, fontWeight: '900', marginTop: 3, fontVariant: ['tabular-nums'] },
  statValueAmber: { color: colors.amberLight, fontSize: 12, fontWeight: '900', marginTop: 3, fontVariant: ['tabular-nums'] },
  listContent: { paddingHorizontal: 14, paddingBottom: 24 },
  heading: { paddingTop: 17, paddingBottom: 12 },
  title: { color: colors.slate900, fontSize: 21, fontWeight: '900' },
  subtitle: { color: colors.slate500, fontSize: 11, marginTop: 4, fontWeight: '600' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 13, marginTop: 14, backgroundColor: colors.white, borderRadius: 11, paddingVertical: 9, paddingHorizontal: 12 },
  letter: { fontSize: 12, fontWeight: '900' },
  legendText: { marginLeft: 'auto', color: colors.slate400, fontSize: 8, fontWeight: '900', letterSpacing: 0.6 },
  gridItem: { width: '9.25%', margin: '0.35%' },
  numberCell: { width: '100%', aspectRatio: 0.95, borderRadius: 7, borderColor: colors.slate200, borderWidth: 1, backgroundColor: colors.white, justifyContent: 'center', alignItems: 'center' },
  selectedCardNumber: { height: 9, color: colors.greenDark, fontSize: 6, fontWeight: '900', textAlign: 'center' },
  numberSelected: { backgroundColor: colors.green, borderColor: colors.greenDark },
  numberTaken: { backgroundColor: colors.red, borderColor: colors.red },
  numberTakenText: { color: colors.white },
  numberText: { color: colors.slate700, fontSize: 9, fontWeight: '800', fontVariant: ['tabular-nums'] },
  numberSelectedText: { color: colors.white, fontWeight: '900' },
  check: { position: 'absolute', top: 0, right: 1, width: 10, height: 10, borderRadius: 5, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  checkText: { color: colors.greenDark, fontSize: 7, lineHeight: 9, fontWeight: '900' },
  footer: { paddingTop: 15 },
  empty: { padding: 22, alignItems: 'center', backgroundColor: colors.white, borderRadius: 14 },
  emptyText: { color: colors.slate500, fontSize: 11 },
  error: { color: colors.red, fontSize: 10, fontWeight: '700', marginTop: 6 },
  loading: { color: colors.slate500, fontSize: 10, marginTop: 5 },
  footerButtons: { flexDirection: 'row', gap: 9, marginTop: 4 },
  backButton: { flex: 0.8, alignItems: 'center', justifyContent: 'center', paddingVertical: 14, borderRadius: 12, backgroundColor: colors.red },
  backText: { color: colors.white, fontSize: 11, fontWeight: '900' },
  joinButton: { flex: 1.4, alignItems: 'center', justifyContent: 'center', paddingVertical: 14, borderRadius: 12, backgroundColor: colors.blue },
  disabledButton: { backgroundColor: colors.slate400 },
  joinText: { color: colors.white, fontSize: 11, fontWeight: '900' },
});
