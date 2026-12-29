import type { ComponentChildren } from 'preact';

interface Props {
  /** By seat number. `name` may start with the seat's piece or colour; `line` is a score or a card count. */
  seats: readonly { name: ComponentChildren; line?: ComponentChildren }[];
  /** Whose turn it is, or null when the game is over. */
  turn: number | null;
  /** The seat of a bot that is choosing, from useBots. */
  thinking?: number | null;
}

/** Who is playing and whose turn it is. */
export default function Seats({ seats, turn, thinking = null }: Props) {
  return (
    <ol class="seats" aria-label="Players">
      {seats.map(({ name, line }, seat) => (
        <li key={seat} aria-current={seat === turn ? 'true' : undefined}>
          <strong>{name}</strong>
          {line !== undefined && <span>{line}</span>}
          <em>{seat === thinking ? 'Thinking' : seat === turn ? 'To play' : ''}</em>
        </li>
      ))}
    </ol>
  );
}
