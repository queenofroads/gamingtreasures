/** A coin, a compass or a plain dot. The page must pass MARKS to TableArt. */
export default function Mark({ kind }: { kind: 'coin' | 'compass' | 'none' }) {
  return (
    <svg class="mark" data-mark={kind} viewBox="-20 -20 40 40" aria-hidden="true">
      <use href={`#mark-${kind}`} />
    </svg>
  );
}
