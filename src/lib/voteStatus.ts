export interface VoteStatusInput {
  voteCount: number;
  participantCount: number;
  revealed: boolean;
  isHost: boolean;
}

export function getVoteStatus({
  voteCount,
  participantCount,
  revealed,
  isHost,
}: VoteStatusInput): string {
  const allVoted = participantCount > 0 && voteCount >= participantCount;

  if (voteCount === 0) return "No votes yet. Pick a card to start.";
  if (!revealed && allVoted && !isHost) {
    return "Everyone has voted. Waiting for the host to reveal…";
  }
  return `${voteCount} of ${participantCount} voted`;
}

export function getPersonalVoteStatus(myVote: string | null): string {
  return myVote ? `You voted ${myVote}.` : "You haven't voted yet.";
}
