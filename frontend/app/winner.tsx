import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BingoCard } from '@/components/BingoCard';
import { colors } from '@/src/constants/theme';
import { connectSocket } from '@/src/services/socket';
import { RoomInfo } from '@/src/services/api';

export default function WinnerModalScreen() {
  const router = useRouter();
  const { card: cardParam, payout: payoutParam, won: wonParam, returnSeconds: returnParam, roomId: roomIdParam } = useLocalSearchParams<{
    card: string;
    payout: string;
    won: string;
    returnSeconds: string;
    roomId?: string;
  }>();
  const card = Number(cardParam) || 1;
  const prize = Number(payoutParam) || 0;
  const won = wonParam === 'true';
  const roomId = Array.isArray(roomIdParam) ? roomIdParam[0] : roomIdParam;
  const [returnSeconds, setReturnSeconds] = useState(Number(returnParam) || 10);
  const [connectionError, setConnectionError] = useState('');

  useEffect(() => {
    let active = true;
    let socket: Awaited<ReturnType<typeof connectSocket>> | undefined;
    const subscribe = async () => {
      try {
        if (!roomId) return;
        socket = await connectSocket();
        if (!active) return;
        socket.emit('room:join', { roomId }, (response: { ok: boolean; error?: string }) => {
          if (!response.ok) setConnectionError(response.error || 'Unable to receive the return countdown.');
        });
        socket.on('room:tick', (room: RoomInfo) => setReturnSeconds(room.countdownSeconds));
        socket.on('room:reset', () => router.replace('/(tabs)'));
      } catch (socketError) {
        if (active) setConnectionError(socketError instanceof Error ? socketError.message : 'Unable to receive live round updates.');
      }
    };
    void subscribe();
    return () => {
      active = false;
      socket?.off('room:tick');
      socket?.off('room:reset');
    };
  }, [roomId, returnParam, router]);

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <View className="flex-1 justify-center px-5" style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.confetti}><Text style={styles.star}>✦</Text><Text style={styles.starSmall}>✦</Text><Text style={styles.star}>✧</Text></View>
          <View style={styles.medal}><Text style={styles.medalText}>🏆</Text></View>
          <Text style={styles.title}>{won ? 'BINGO!' : 'ROUND COMPLETE'}</Text>
          <Text style={styles.subtitle}>{won ? 'You have won the game' : 'Better luck in the next round'}</Text>
          <View style={styles.prizePill}><Text style={styles.prizeText}>+ {prize.toLocaleString()} ETB</Text></View>
          <View style={styles.winningBoard}>
            <Text style={styles.boardLabel}>BOARD NUMBER {card}</Text>
            <BingoCard cardNumber={card} winning />
          </View>
          <View style={styles.timerControl}>
            <Text style={styles.timerText}>RETURNING TO LOBBY IN　<Text style={styles.timerNumber}>{returnSeconds}s</Text></Text>
            {connectionError ? <Text style={styles.connectionError}>{connectionError}</Text> : null}
          </View>
          <Pressable onPress={() => { router.dismissAll(); router.replace('/(tabs)'); }} style={styles.continueButton}>
            <Text style={styles.continueText}>CONTINUE　→</Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#0B1D4B' },
  backdrop: { backgroundColor: 'rgba(11,29,75,0.96)' },
  card: { backgroundColor: colors.blueBright, borderRadius: 25, padding: 19, alignItems: 'center', overflow: 'hidden' },
  confetti: { position: 'absolute', top: 16, left: 18, right: 18, flexDirection: 'row', justifyContent: 'space-between' },
  star: { color: colors.amberLight, fontSize: 22, fontWeight: '900' },
  starSmall: { color: '#BFDBFE', fontSize: 16, marginTop: 18 },
  medal: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF33', marginTop: 7 },
  medalText: { fontSize: 27 },
  title: { color: colors.white, fontSize: 31, fontWeight: '900', marginTop: 8, letterSpacing: 1.5 },
  subtitle: { color: '#DBEAFE', fontSize: 13, fontWeight: '700', marginTop: 2 },
  prizePill: { backgroundColor: colors.amberLight, paddingHorizontal: 17, paddingVertical: 8, borderRadius: 20, marginTop: 12 },
  prizeText: { color: colors.slate900, fontSize: 13, fontWeight: '900', fontVariant: ['tabular-nums'] },
  winningBoard: { width: '100%', backgroundColor: colors.white, borderRadius: 16, padding: 9, marginTop: 15 },
  boardLabel: { color: colors.slate700, textAlign: 'center', fontSize: 9, fontWeight: '900', marginBottom: 6, letterSpacing: 0.7 },
  timerControl: { marginTop: 12 },
  timerText: { color: '#DBEAFE', fontSize: 9, fontWeight: '800', letterSpacing: 0.4 },
  timerNumber: { color: colors.amberLight, fontWeight: '900', fontVariant: ['tabular-nums'] },
  continueButton: { width: '100%', backgroundColor: colors.slate900, borderRadius: 13, alignItems: 'center', paddingVertical: 14, marginTop: 13 },
  continueText: { color: colors.white, fontSize: 11, fontWeight: '900' },
  connectionError: { color: '#FECACA', fontSize: 9, marginTop: 6, textAlign: 'center' },
});
