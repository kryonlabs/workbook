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

export function ratingIcon(set: string, index: number, size: number) {
  if (set === "3Stars") return ratingStar(index, size);
  if (set === "5Boxes") {
    const quarters = ["", "M10 2H18V10H10Z", "M10 2H18V18H10Z", "M10 2H18V18H2V10H10Z", "M2 2H18V18H2Z"];
    return <svg width={size} height={size} viewBox="0 0 20 20">
      <path d="M2 2H18V18H2Z" fill="#ffffff" stroke="#263746" stroke-width={1.5} />
      {index ? <path d={quarters[index]} fill="#263746" /> : null}
    </svg>;
  }
  const disc = "M10 1L15 2.5L18 6L19 10L18 14L15 17.5L10 19L5 17.5L2 14L1 10L2 6L5 2.5Z";
  if (set === "5Quarters") {
    const edge = ["", "L15 2.5L18 6L19 10", "L18 14L15 17.5L10 19", "L5 17.5L2 14L1 10", "L2 6L5 2.5L10 1"];
    return <svg width={size} height={size} viewBox="0 0 20 20">
      <path d={disc} fill="#ffffff" stroke="#263746" stroke-width={1.5} />
      {index ? <path d={`M10 10L10 1${edge.slice(0, index + 1).join("")}Z`} fill="#263746" /> : null}
    </svg>;
  }
  const count = Number(set.charAt(0));
  const color = set === "4RedToBlack" ? ["#171717", "#652222", "#982525", "#e43232"][index]
    : set === "4TrafficLights" ? ["#171717", "#c63c33", "#dda410", "#23864e"][index]
    : set.includes("Gray") ? "#66727c" : index < (count - 1) / 2 ? "#c63c33" : index > (count - 1) / 2 ? "#23864e" : "#dda410";
  let d = "";
  if (set === "3Triangles") d = ["M1 5H19L10 16Z", "M2 8H18V12H2Z", "M1 15H19L10 4Z"][index];
  else if (set === "3Flags") d = "M3 2H5V3L12 1L18 3V12L12 10L5 12V19H3Z";
  else if (set.includes("Arrows")) {
    const arrows = ["M8 1H12V11H18L10 19L2 11H8Z", "M5 3L8 6L14 12V6H18V18H6V14H12L2 6Z", "M1 8H11V2L19 10L11 18V12H1Z", "M2 14L12 6H6V2H18V14H14V8L5 17Z", "M8 19H12V9H18L10 1L2 9H8Z"];
    d = arrows[Math.round(4 * index / (count - 1))];
  } else if (set.includes("Symbols")) d = ["M3 6L6 3L10 7L14 3L17 6L13 10L17 14L14 17L10 13L6 17L3 14L7 10Z", "M8 2H12V13H8ZM8 15H12V19H8Z", "M1 11L4 8L8 12L16 3L19 6L8 18Z"][index];
  else if (set.includes("Rating")) {
    for (let i = 0; i <= index; i++) d += `M${1 + i * 4} 18v-${3 + i * 3}h3V18Z`;
  } else if (set === "3Signs") d = ["M10 1L19 10L10 19L1 10Z", "M1 18L10 2L19 18Z", disc][index];
  else if (set.includes("TrafficLights") || set === "4RedToBlack") d = disc;
  if (!d) return null;
  return <svg width={size} height={size} viewBox="0 0 20 20"><path d={d} fill={color} /></svg>;
}
