import { Pressable, StyleSheet, Text, View } from 'react-native';
import { bingoColors, colors } from '@/src/constants/theme';
import { getCardBoard } from '@/src/services/cards';

type Props = {
  cardNumber: number;
  daubed?: number[];
  calledNumbers?: number[];
  winning?: boolean;
  compact?: boolean;
  onCellPress?: (number: number) => void;
  board?: (number | null)[][];
};

const columns = ['B', 'I', 'N', 'G', 'O'];

export function BingoCard({ cardNumber, daubed = [], calledNumbers = [], winning = false, compact = false, onCellPress, board }: Props) {
  const numbers = board ?? getCardBoard(cardNumber);
  return (
    <View style={[styles.card, compact && styles.compactCard]}>
      <View style={styles.cardHeading}>
        <Text style={styles.cardTitle}>CARD NO {cardNumber}</Text>
        <Text style={styles.cardHint}>{onCellPress ? 'TAP TO DAUB' : 'BINGO CARD'}</Text>
      </View>
      <View style={styles.columnHeading}>
        {columns.map((letter, index) => (
          <Text key={letter} style={[styles.columnLetter, { color: bingoColors[index] }]}>
            {letter}
          </Text>
        ))}
      </View>
      {[0, 1, 2, 3, 4].map((row) => (
        <View key={row} style={styles.row}>
          {[0, 1, 2, 3, 4].map((column) => {
            const number = numbers[row][column];
            const isFree = column === 2 && row === 2;
            const isCalled = number !== null && calledNumbers.includes(number);
            const isDaubed = isFree || (number !== null && daubed.includes(number));
            return (
              <Pressable
                key={`${row}-${column}`}
                disabled={isFree || !onCellPress}
                onPress={() => number !== null && onCellPress?.(number)}
                style={[
                  styles.cell,
                  isCalled && styles.called,
                  isDaubed && styles.daubed,
                  winning && (row === 2 || column === 2) && styles.winningCell,
                ]}
              >
                <Text style={[styles.cellText, isCalled && styles.calledText, isDaubed && styles.daubedText]}>
                  {isFree ? '★' : number}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: 16,
    borderColor: colors.slate200,
    borderWidth: 1,
    padding: 12,
    marginBottom: 12,
  },
  compactCard: { width: '100%', padding: 8, marginBottom: 8 },
  cardHeading: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  cardTitle: { color: colors.slate900, fontWeight: '900', fontSize: 13, letterSpacing: 0.6 },
  cardHint: { color: colors.slate500, fontSize: 9, fontWeight: '800', letterSpacing: 0.6 },
  columnHeading: { flexDirection: 'row', justifyContent: 'space-around', marginBottom: 5 },
  columnLetter: { width: '19%', textAlign: 'center', fontWeight: '900', fontSize: 13 },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  cell: {
    width: '19%',
    aspectRatio: 1.2,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 7,
    backgroundColor: colors.slate100,
  },
  cellText: { fontSize: 12, color: colors.slate800, fontWeight: '800', fontVariant: ['tabular-nums'] },
  called: { backgroundColor: colors.green },
  calledText: { color: colors.white },
  daubed: { backgroundColor: colors.greenDark },
  daubedText: { color: colors.white },
  winningCell: { backgroundColor: colors.amberLight },
});
