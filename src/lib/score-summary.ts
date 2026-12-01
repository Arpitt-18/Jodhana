import type { Player } from './game-events';
import type { RoundState, RoundTieBreak } from './jaipur-rules';

export interface TieBreakSummary {
  kind: Exclude<RoundTieBreak, 'score'>;
  text: string;
}

export function describeTieBreak(
  round: Pick<RoundState, 'scores' | 'tieBreak' | 'winnerUid'>,
  players: Pick<Player, 'uid' | 'displayName'>[]
): TieBreakSummary | null {
  if (!round.scores || !round.winnerUid || !round.tieBreak || round.tieBreak === 'score') {
    return null;
  }
  const winner = players.find(({ uid }) => uid === round.winnerUid);
  const loser = players.find(({ uid }) => uid !== round.winnerUid);
  const winnerScore = winner && round.scores[winner.uid];
  const loserScore = loser && round.scores[loser.uid];
  if (!winner || !loser || !winnerScore || !loserScore) return null;

  if (round.tieBreak === 'bonus-tokens') {
    return {
      kind: round.tieBreak,
      text: `${winnerScore.total} पर बराबरी। ${winner.displayName} ने टाई-ब्रेक ${winnerScore.bonusTokenCount} बोनस टोकन से जीता, ${loser.displayName} के ${loserScore.bonusTokenCount} के मुक़ाबले।`
    };
  }
  if (round.tieBreak === 'goods-tokens') {
    return {
      kind: round.tieBreak,
      text: `${winnerScore.total} पर बराबरी, दोनों के ${winnerScore.bonusTokenCount} बोनस टोकन। ${winner.displayName} ने अगला टाई-ब्रेक ${winnerScore.goodsTokenCount} माल टोकन से जीता, ${loser.displayName} के ${loserScore.goodsTokenCount} के मुक़ाबले।`
    };
  }
  return {
    kind: round.tieBreak,
    text: `${winnerScore.total} पर बराबरी, दोनों के ${winnerScore.bonusTokenCount} बोनस और ${winnerScore.goodsTokenCount} माल टोकन। बिना शुरुआत किए खेलने वाले ${winner.displayName} जीते।`
  };
}
