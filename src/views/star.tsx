// The three-star rule uses an outline, a half-filled star and a full star.
export function ratingStar(index: number, size: number) {
  const outline = "M10 1 L12.8 6.8 L19 7.6 L14.5 12 L15.6 18.5 L10 15.4 L4.4 18.5 L5.5 12 L1 7.6 L7.2 6.8 Z";
  return (
    <svg width={size} height={size} viewBox="0 0 20 20">
      <path d={outline} fill={index === 2 ? "#ffc328" : "#fff9ec"} stroke="#946100" stroke-width={1} />
      {index === 1 ? <path d="M10 2 V15 L5 17.6 L6 12 L2 8 L7.5 7.2 Z" fill="#ffc328" /> : null}
    </svg>
  );
}
