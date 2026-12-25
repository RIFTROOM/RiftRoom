/** A cover drawn from three colours: soft shapes on a gradient, as an inline SVG — the demo asks the network for nothing. */
export function demoCover([low, middle, high]: readonly [string, string, string], turn: number): string {
  const at = (index: number, spread: number) => Math.round(50 + spread * Math.cos(turn * 1.7 + index * 2.1));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="a" gradientTransform="rotate(${(turn * 53) % 90})"><stop stop-color="${low}"/><stop offset="1" stop-color="${middle}"/></linearGradient><radialGradient id="b"><stop stop-color="${high}"/><stop offset="1" stop-color="${high}" stop-opacity="0"/></radialGradient></defs><rect width="100" height="100" fill="url(#a)"/><circle cx="${at(0, 34)}" cy="${at(1, 30)}" r="46" fill="url(#b)"/><path d="M0 ${at(2, 16) + 12}C25 ${at(3, 26)} 60 ${at(4, 30) + 20} 100 ${at(5, 20)}V100H0Z" fill="${low}" fill-opacity=".62"/><circle cx="${at(6, 26)}" cy="${at(7, 20) - 8}" r="${8 + (turn % 4) * 3}" fill="${high}" fill-opacity=".85"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
