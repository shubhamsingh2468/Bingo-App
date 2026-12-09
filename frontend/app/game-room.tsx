import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BingoCard } from '@/components/BingoCard';
import { bingoColors, colors } from '@/src/constants/theme';
import { apiRequest, GameEntry, RoomInfo } from '@/src/services/api';
import { connectSocket, emitWithAck } from '@/src/services/socket';
import { hasWinningPattern } from '@/src/services/cards';

const letters: BingoColumn[] = ['B', 'I', 'N', 'G', 'O'];
type BingoColumn = 'B' | 'I' | 'N' | 'G' | 'O';

function getColumn(number: number): BingoColumn {
  if (number <= 15) return 'B';
  if (number <= 30) return 'I';
  if (number <= 45) return 'N';
  if (number <= 60) return 'G';
  return 'O';
}

export default function GameRoomScreen() {
  const router = useRouter();
  const { stake: stakeParam, roomId: roomIdParam } = useLocalSearchParams<{ stake: string; roomId: string }>();
  const stake = Number(stakeParam) || 20;
  const roomId = Array.isArray(roomIdParam) ? roomIdParam[0] : roomIdParam;
  const [auto, setAuto] = useState(false);
  const [entry, setEntry] = useState<GameEntry | null>(null);
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [currentNumber, setCurrentNumber] = useState<number | null>(null);
  const [recentCalls, setRecentCalls] = useState<{ column: BingoColumn; number: number }[]>([]);
  const [calledNumbers, setCalledNumbers] = useState<number[]>([]);
  const [markedByCard, setMarkedByCard] = useState<Record<number, number[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [claimMessage, setClaimMessage] = useState('');
  const [autoUpdating, setAutoUpdating] = useState(false);
  const entryRef = useRef(entry);
  const navigatingRef = useRef(false);
  const calledCountRef = useRef(0);

  useEffect(() => {
    entryRef.current = entry;
  }, [entry]);

  const submitMark = useCallback(async (cardNumber: number, number: number, marked: boolean) => {
    if (!roomId) return;
    const socket = await connectSocket();
    const result = await emitWithAck<{ cardNumber: number; numbers: number[] }>(socket, 'game:mark', {
      roomId: String(roomId),
      cardNumber,
      number,
      marked,
    });
    setMarkedByCard((current) => ({ ...current, [cardNumber]: result.numbers }));
  }, [roomId]);

  const toggleDaub = (cardNumber: number, number: number) => {
    if (auto) return;
    if (!calledNumbers.includes(number)) {
      Alert.alert('Number not called', 'Only numbers called by the server can be marked.');
      return;
    }
    const currentlyMarked = markedByCard[cardNumber]?.includes(number) ?? false;
    void submitMark(cardNumber, number, !currentlyMarked).catch((markError) =>
      Alert.alert('Unable to update card', markError instanceof Error ? markError.message : 'Please try again.'));
  };

  useEffect(() => {
    let active = true;
    let socket: Awaited<ReturnType<typeof connectSocket>> | undefined;
    let subscribeToRoom: (() => void) | undefined;
    const load = async () => {
      try {
        if (!roomId) throw new Error('Room information is missing. Return to the lobby and rejoin.');
        const response = await apiRequest<{ entry: GameEntry; room: RoomInfo }>(`/rooms/${roomId}/entry`);
        if (!active) return;
        entryRef.current = response.entry;
        setEntry(response.entry);
        setAuto(Boolean(response.entry.autoMode));
        setRoom(response.room);
        setMarkedByCard(Object.fromEntries(response.entry.markedCells.map((item) => [item.cardNumber, item.numbers])));
        calledCountRef.current = response.room.calledNumbers.length;
        setCalledNumbers(response.room.calledNumbers);
        setCurrentNumber(response.room.currentNumber);
        setRecentCalls(response.room.calledNumbers.slice(-5).reverse().map((number) => ({ number, column: getColumn(number) })));
        if (response.room.status === 'ENDED') {
          const ownWin = response.room.winners.find((winner) => winner.userId === response.entry.userId);
          navigatingRef.current = true;
          router.replace({
            pathname: '/winner',
            params: {
              card: String(ownWin?.cardNumber ?? response.entry.cardNumbers[0] ?? 1),
              payout: String(ownWin?.payout ?? 0),
              won: String(Boolean(ownWin)),
              returnSeconds: String(response.room.countdownSeconds),
              roomId,
            },
          });
        }
        socket = await connectSocket();
        if (!active) return;
        const applyRoomSnapshot = (snapshot: RoomInfo) => {
          if (snapshot.calledNumbers.length < calledCountRef.current) return;
          calledCountRef.current = snapshot.calledNumbers.length;
          setRoom(snapshot);
          setCalledNumbers(snapshot.calledNumbers);
          setCurrentNumber(snapshot.currentNumber);
          setRecentCalls(snapshot.calledNumbers.slice(-5).reverse().map((number) => ({ number, column: getColumn(number) })));
        };
        subscribeToRoom = () => {
          socket?.emit('room:join', { roomId }, (result: { ok: boolean; error?: string; room?: RoomInfo | null }) => {
            if (!active) return;
            if (!result.ok) {
              setError(result.error || 'Unable to subscribe to this room.');
              return;
            }
            if (result.room) applyRoomSnapshot(result.room);
          });
        };
        socket.on('connect', subscribeToRoom);
        subscribeToRoom();
        const updateRoom = (nextRoom: RoomInfo) => setRoom(nextRoom);
        const receiveCall = (call: { current: { number: number; column: BingoColumn }; recent: { number: number; column: BingoColumn }[]; calledNumbers: number[] }) => {
          calledCountRef.current = call.calledNumbers.length;
          setRoom((current) => current ? { ...current, status: 'PLAYING' } : current);
          setCurrentNumber(call.current.number);
          setRecentCalls(call.recent);
          setCalledNumbers(call.calledNumbers);
        };
        const receiveMarks = (update: { userId: string; cardNumber: number; numbers: number[] }) => {
          if (update.userId === entryRef.current?.userId) {
            setMarkedByCard((current) => ({ ...current, [update.cardNumber]: update.numbers }));
          }
        };
        const disqualified = (result: { userId: string; reason: string }) => {
          if (result.userId === entryRef.current?.userId) {
            Alert.alert('Disqualified', result.reason);
            setEntry((current) => current ? { ...current, status: 'DISQUALIFIED' } : current);
          }
        };
        const winners = (result: { winners: { userId: string; username: string; cardNumber: number; payout: number }[]; returnToLobbySeconds: number }) => {
          if (navigatingRef.current) return;
          navigatingRef.current = true;
          const ownWin = result.winners.find((winner) => winner.userId === entryRef.current?.userId);
          const winningCard = ownWin?.cardNumber ?? result.winners[0]?.cardNumber ?? entryRef.current?.cardNumbers[0] ?? 1;
          router.replace({
            pathname: '/winner',
            params: {
              card: String(winningCard),
              payout: String(ownWin?.payout ?? 0),
              won: String(Boolean(ownWin)),
              returnSeconds: String(result.returnToLobbySeconds),
              roomId: String(roomId),
            },
          });
        };
        const roundEnded = (result: { returnToLobbySeconds: number }) => {
          if (navigatingRef.current) return;
          navigatingRef.current = true;
          router.replace({
            pathname: '/winner',
            params: { card: String(entryRef.current?.cardNumbers[0] ?? 1), payout: '0', won: 'false', returnSeconds: String(result.returnToLobbySeconds), roomId: String(roomId) },
          });
        };
        socket.on('room:tick', updateRoom);
        socket.on('room:started', updateRoom);
        socket.on('game:call', receiveCall);
        socket.on('game:marks', receiveMarks);
        socket.on('game:disqualified', disqualified);
        socket.on('game:winners', winners);
        socket.on('game:ended', roundEnded);
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Unable to load the game.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
      if (subscribeToRoom) socket?.off('connect', subscribeToRoom);
      socket?.off('room:tick');
      socket?.off('room:started');
      socket?.off('game:call');
      socket?.off('game:marks');
      socket?.off('game:disqualified');
      socket?.off('game:winners');
      socket?.off('game:ended');
    };
  }, [roomId, router]);

  const updateAutoMode = async (enabled: boolean, clearManualMarks = false) => {
    if (!roomId) return;
    setAutoUpdating(true);
    setError('');
    try {
      if (enabled && clearManualMarks) {
        await Promise.all(Object.entries(markedByCard).flatMap(([cardNumber, numbers]) =>
          numbers.map((number) => submitMark(Number(cardNumber), number, false))));
      }
      const socket = await connectSocket();
      await emitWithAck<{ autoMode: boolean }>(socket, 'game:auto', {
        roomId: String(roomId),
        enabled,
      });
      setAuto(enabled);
      setClaimMessage(enabled ? 'AUTO MODE — NUMBERS AND BINGO ARE AUTOMATIC.' : 'MANUAL MODE — MARK NUMBERS AND CLAIM BINGO.');
    } catch (modeError) {
      setError(modeError instanceof Error ? modeError.message : 'Unable to change game mode.');
    } finally {
      setAutoUpdating(false);
    }
  };

  const handleAutoToggle = (enabled: boolean) => {
    if (!enabled) {
      void updateAutoMode(false);
      return;
    }
    if (Object.values(markedByCard).some((numbers) => numbers.length > 0)) {
      Alert.alert(
        'Switch to auto mode?',
        'Your manual marks will be cleared, then all called numbers will be synced automatically.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Clear and switch', onPress: () => void updateAutoMode(true, true) },
        ],
      );
      return;
    }
    void updateAutoMode(true);
  };

  const claimBingo = async () => {
    if (!roomId || !entry) return;
    try {
      const candidates = entry.boardsData
        .filter(({ cardNumber, board }) => hasWinningPattern(board, markedByCard[cardNumber] ?? [], calledNumbers))
        .map(({ cardNumber }) => cardNumber);
      if (!candidates.length) {
        setClaimMessage('Complete a valid pattern before claiming BINGO.');
        return;
      }
      const socket = await connectSocket();
      const result = await emitWithAck<{ valid: boolean; pending?: boolean; reason?: string }>(socket, 'game:bingo', {
        roomId,
        cardNumbers: candidates,
      });
      setClaimMessage(result.valid ? 'BINGO CLAIM SENT — VERIFYING…' : result.reason || 'BINGO CLAIM REJECTED');
    } catch (claimError) {
      Alert.alert('BINGO not accepted', claimError instanceof Error ? claimError.message : 'Unable to submit your claim.');
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View style={styles.hud}>
        <Pressable onPress={() => router.replace('/(tabs)')} style={styles.close}><Text style={styles.closeText}>×</Text></Pressable>
        <View style={styles.hudStat}><Text style={styles.hudLabel}>PLAYERS</Text><Text style={styles.hudValue}>{room?.players ?? 0}</Text></View>
        <View style={styles.hudStat}><Text style={styles.hudLabel}>PRIZE</Text><Text style={styles.hudValue}>{(room?.prizePool ?? 0).toLocaleString()}</Text></View>
        <View style={styles.hudStat}><Text style={styles.hudLabel}>STAKE</Text><Text style={styles.hudValue}>{stake}</Text></View>
        <View style={styles.hudStat}><Text style={styles.hudLabel}>CALLED</Text><Text style={styles.hudValue}>{calledNumbers.length}</Text></View>
        {room?.status === 'COUNTDOWN' ? (
          <View style={styles.hudStat}><Text style={styles.hudLabel}>STARTS IN</Text><Text style={styles.hudCountdown}>{room.countdownSeconds}s</Text></View>
        ) : null}
      </View>
      <ScrollView className="flex-1 bg-slate-50" contentContainerStyle={styles.content}>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {loading ? <Text style={styles.statusBanner}>Loading your server-issued cards…</Text> : null}
        {room?.status === 'COUNTDOWN' ? <Text style={styles.statusBanner}>ROUND STARTS IN {room.countdownSeconds}s</Text> : null}
        {room?.status === 'WAITING' ? <Text style={styles.statusBanner}>WAITING FOR PLAYERS</Text> : null}
        {claimMessage ? <Text style={styles.statusBanner}>{claimMessage}</Text> : null}
        <View style={styles.mainRow}>
          <View style={styles.board}>
            <Text style={styles.sectionLabel}>CALLED NUMBERS</Text>
            <View style={styles.letters}>
              {letters.map((letter, index) => <Text key={letter} style={[styles.letter, { color: bingoColors[index] }]}>{letter}</Text>)}
            </View>
            {Array.from({ length: 15 }, (_, row) => (
              <View key={row} style={styles.numberRow}>
                {letters.map((_, column) => {
                  const number = [row + 1, row + 16, row + 31, row + 46, row + 61][column];
                  const validNumber = number <= 75;
                  const called = calledNumbers.includes(number);
                  const latest = number === currentNumber;
                  return (
                    <View key={number} style={[styles.boardCell, called && styles.calledCell, latest && styles.latestCalledCell]}>
                      <Text style={[styles.boardNumber, called && styles.calledNumber, latest && styles.latestCalledNumber]}>{validNumber ? number : ''}</Text>
                    </View>
                  );
                })}
              </View>
            ))}
          </View>
          <View style={styles.callPanel}>
            <View style={styles.callHeader}>
              <Text style={styles.currentLabel}>CURRENT</Text>
              <View style={[styles.callBall, currentNumber !== null && styles.latestCallBall]}>
                <Text style={[styles.callLetter, { color: currentNumber ? colors.white : colors.slate400 }]}>{currentNumber ? getColumn(currentNumber) : '—'}</Text>
                <Text style={styles.callNumber}>{currentNumber ?? '—'}</Text>
              </View>
            </View>
            <Text style={styles.recentTitle}>RECENT</Text>
            <View style={styles.recentRow}>
              {recentCalls.map((call) => {
                const latest = call.number === currentNumber;
                return (
                  <View key={call.number} style={[styles.recentChip, latest && styles.latestRecentChip]}>
                    <Text style={[styles.recentLetter, { color: latest ? colors.white : bingoColors[letters.indexOf(call.column)] }]}>{call.column}</Text>
                    <Text style={[styles.recentNumber, latest && styles.latestRecentNumber]}>{call.number}</Text>
                  </View>
                );
              })}
            </View>
            <View style={styles.autoRow}>
              <Text style={styles.autoLabel}>AUTO</Text>
              <Switch
                value={auto}
                disabled={autoUpdating || !entry || entry.status !== 'ACTIVE' || !['COUNTDOWN', 'PLAYING'].includes(room?.status ?? '')}
                onValueChange={handleAutoToggle}
                trackColor={{ false: colors.slate200, true: colors.green }}
                thumbColor={colors.white}
                style={styles.switch}
              />
            </View>
            <Text style={styles.selectedCardsLabel}>MY CARDS</Text>
            {entry?.boardsData.map(({ cardNumber, board }) => (
              <BingoCard
                key={cardNumber}
                compact
                cardNumber={cardNumber}
                board={board}
                calledNumbers={calledNumbers}
                daubed={markedByCard[cardNumber] ?? []}
                onCellPress={auto ? undefined : (number) => toggleDaub(cardNumber, number)}
              />
            ))}
          </View>
        </View>

        <Pressable
          disabled={auto || !entry || room?.status !== 'PLAYING' || entry.status !== 'ACTIVE'}
          style={[styles.bingoButton, auto && styles.autoBingoButton, (auto || !entry || room?.status !== 'PLAYING' || entry.status !== 'ACTIVE') && styles.disabledButton]}
          onPress={() => void claimBingo()}
        >
          <Text style={styles.bingoButtonText}>{auto ? 'AUTO BINGO · CLAIMED AUTOMATICALLY' : '✦　BINGO!'}</Text>
        </Pressable>
        <Pressable
          style={styles.leaveButton}
          onPress={() => Alert.alert('Leave game?', 'Your game will stay active. You can rejoin from the lobby until the round ends.', [
            { text: 'Stay', style: 'cancel' },
            { text: 'Leave', style: 'destructive', onPress: () => router.replace('/(tabs)') },
          ])}
        >
          <Text style={styles.leaveText}>LEAVE GAME</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  hud: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.slate900, paddingTop: 16, paddingBottom: 11, paddingHorizontal: 8 },
  close: { width: 29, height: 29, borderRadius: 9, backgroundColor: colors.slate800, alignItems: 'center', justifyContent: 'center', marginRight: 4 },
  closeText: { color: colors.white, fontSize: 21, lineHeight: 25, fontWeight: '700' },
  hudStat: { flex: 1, alignItems: 'center' },
  hudLabel: { color: colors.slate400, fontSize: 7, fontWeight: '900', letterSpacing: 0.4 },
  hudValue: { color: colors.white, fontSize: 11, fontWeight: '900', marginTop: 3, fontVariant: ['tabular-nums'] },
  hudCountdown: { color: colors.amberLight, fontSize: 11, fontWeight: '900', marginTop: 3, fontVariant: ['tabular-nums'] },
  content: { padding: 12, paddingBottom: 22 },
  mainRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 14 },
  board: { width: '43%', backgroundColor: colors.white, borderRadius: 14, padding: 8, borderColor: colors.slate200, borderWidth: 1 },
  sectionLabel: { textAlign: 'center', color: colors.slate500, fontSize: 8, fontWeight: '900', letterSpacing: 0.7, marginBottom: 8 },
  letters: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 3 },
  letter: { flex: 1, textAlign: 'center', fontSize: 10, fontWeight: '900' },
  numberRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 3 },
  boardCell: { flex: 1, aspectRatio: 1.1, marginHorizontal: 1, justifyContent: 'center', alignItems: 'center', borderRadius: 4, backgroundColor: colors.slate100 },
  calledCell: { backgroundColor: colors.green },
  latestCalledCell: { backgroundColor: colors.red },
  boardNumber: { color: colors.slate700, fontSize: 8, fontWeight: '700', fontVariant: ['tabular-nums'] },
  calledNumber: { color: colors.white, fontWeight: '900' },
  latestCalledNumber: { color: colors.white, fontWeight: '900' },
  callPanel: { flex: 1, alignItems: 'stretch', backgroundColor: colors.white, borderRadius: 14, padding: 8, borderColor: colors.slate200, borderWidth: 1 },
  callHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.blue, borderRadius: 11, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 8 },
  currentLabel: { color: colors.white, fontSize: 10, fontWeight: '900' },
  callBall: { width: 55, height: 55, borderRadius: 28, backgroundColor: colors.slate900, borderWidth: 4, borderColor: colors.amberLight, alignItems: 'center', justifyContent: 'center' },
  latestCallBall: { backgroundColor: colors.red, borderColor: colors.red },
  callLetter: { fontSize: 9, fontWeight: '900' },
  callNumber: { color: colors.white, fontSize: 16, fontWeight: '900', lineHeight: 20, fontVariant: ['tabular-nums'] },
  selectedCardsLabel: { color: colors.slate500, fontSize: 8, fontWeight: '900', letterSpacing: 0.4, marginTop: 8, marginBottom: 5 },
  recentTitle: { color: colors.slate500, fontSize: 7, fontWeight: '900', marginBottom: 4, letterSpacing: 0.6 },
  recentRow: { flexDirection: 'row', gap: 3 },
  recentChip: { flex: 1, alignItems: 'center', paddingVertical: 4, backgroundColor: colors.slate100, borderRadius: 7 },
  latestRecentChip: { backgroundColor: colors.red },
  recentLetter: { fontSize: 6, fontWeight: '900' },
  recentNumber: { color: colors.slate700, fontSize: 8, fontWeight: '900', fontVariant: ['tabular-nums'] },
  latestRecentNumber: { color: colors.white },
  autoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
  autoLabel: { color: colors.slate700, fontSize: 8, fontWeight: '900' },
  switch: { transform: [{ scale: 0.65 }] },
  bingoButton: { backgroundColor: colors.blue, borderRadius: 14, paddingVertical: 15, alignItems: 'center', marginTop: 2 },
  autoBingoButton: { backgroundColor: colors.greenDark },
  bingoButtonText: { color: colors.white, fontSize: 17, fontWeight: '900', letterSpacing: 1 },
  leaveButton: { alignItems: 'center', paddingVertical: 13, marginTop: 5 },
  leaveText: { color: colors.red, fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
  statusBanner: { color: colors.blue, backgroundColor: colors.white, borderRadius: 10, padding: 10, textAlign: 'center', fontSize: 10, fontWeight: '900', marginBottom: 8 },
  error: { color: colors.red, fontSize: 10, fontWeight: '700', marginBottom: 8, textAlign: 'center' },
  disabledButton: { opacity: 0.55 },
});
