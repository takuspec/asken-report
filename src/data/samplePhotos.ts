/**
 * サンプル用の「食事写真」の代わりのイラスト（SVG）。実際の写真が無くても画面の見え方を確認できるようにする。
 */

interface Dish {
  x: number;
  y: number;
  /** 器の半径 */
  r: number;
  /** 器の色 */
  bowl?: string;
  /** 中身の色（複数でまだら模様にする） */
  food: string[];
  /** 中身の大きさ（器に対する割合） */
  fill?: number;
}

function svgPhoto(dishes: Dish[], table = ['#d9b98f', '#c49a6c']): string {
  const parts = dishes
    .map((d, i) => {
      const fr = d.r * (d.fill ?? 0.78);
      const blobs = d.food
        .map((c, j) => {
          const a = (j / d.food.length) * Math.PI * 2 + i;
          const off = d.food.length > 1 ? fr * 0.35 : 0;
          return `<circle cx="${d.x + Math.cos(a) * off}" cy="${d.y + Math.sin(a) * off}" r="${d.food.length > 1 ? fr * 0.62 : fr}" fill="${c}"/>`;
        })
        .join('');
      return `
      <ellipse cx="${d.x + 4}" cy="${d.y + 7}" rx="${d.r}" ry="${d.r * 0.96}" fill="rgba(0,0,0,.18)"/>
      <circle cx="${d.x}" cy="${d.y}" r="${d.r}" fill="${d.bowl ?? '#fbfbf8'}" stroke="rgba(0,0,0,.08)" stroke-width="2"/>
      <clipPath id="c${i}"><circle cx="${d.x}" cy="${d.y}" r="${fr}"/></clipPath>
      <g clip-path="url(#c${i})">${blobs}</g>`;
    })
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
    <defs><linearGradient id="t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${table[0]}"/><stop offset="1" stop-color="${table[1]}"/></linearGradient></defs>
    <rect width="400" height="300" fill="url(#t)"/>
    ${Array.from({ length: 7 }, (_, i) => `<path d="M0 ${30 + i * 42} Q200 ${20 + i * 42} 400 ${36 + i * 42}" stroke="rgba(90,55,20,.12)" stroke-width="3" fill="none"/>`).join('')}
    ${parts}
    <text x="392" y="292" font-size="12" text-anchor="end" fill="rgba(255,255,255,.85)" font-family="sans-serif">SAMPLE</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const RICE = ['#fbfaf4', '#f1efe4'];

export const samplePhotos = {
  breakfast: svgPhoto([
    { x: 110, y: 110, r: 70, food: RICE },
    { x: 280, y: 105, r: 62, bowl: '#7a2e22', food: ['#a5743a', '#8b5d2a', '#c99b58'] },
    { x: 125, y: 225, r: 52, bowl: '#3b2a22', food: ['#8a5a2c', '#5e7a32'] },
    { x: 285, y: 225, r: 55, food: ['#f2c94c', '#e8b83a'], fill: 0.6 },
  ]),
  lunch: svgPhoto([
    { x: 140, y: 140, r: 105, food: ['#7cb342', '#9ccc65', '#f4f1e8', '#e53935', '#558b2f'] },
    { x: 310, y: 95, r: 62, food: ['#b07a45', '#c8935a'], fill: 0.72 },
    { x: 310, y: 225, r: 55, food: ['#d9553a', '#e57040', '#f0a35e'] },
  ]),
  lunch2: svgPhoto(
    [{ x: 200, y: 150, r: 95, food: ['#fbfbf8', '#f3f1ea'], fill: 0.75 }],
    ['#cfd8dc', '#b0bec5'],
  ),
  dinner: svgPhoto([
    { x: 95, y: 95, r: 62, food: RICE },
    { x: 250, y: 95, r: 78, food: ['#f08a6a', '#f4a184', '#fbe3d6'], fill: 0.7 },
    { x: 85, y: 225, r: 48, bowl: '#2f3b2f', food: ['#2e7d32', '#43a047'] },
    { x: 205, y: 230, r: 55, bowl: '#3b2a22', food: ['#a66a35', '#e0a060', '#8d6e63'] },
    { x: 330, y: 225, r: 48, food: ['#fafaf2'], fill: 0.66 },
  ]),
  snack: svgPhoto(
    [
      { x: 140, y: 150, r: 85, food: ['#fb8c00', '#ffa726', '#f57c00'], fill: 0.7 },
      { x: 300, y: 150, r: 65, food: ['#a1887f', '#8d6e63', '#bcaaa4'], fill: 0.7 },
    ],
    ['#e8dccb', '#d7c4a8'],
  ),
  ramen: svgPhoto([
    { x: 170, y: 150, r: 120, bowl: '#b71c1c', food: ['#c98d3c', '#e6b35a', '#6d8b3a', '#f5d58a'], fill: 0.82 },
    { x: 340, y: 230, r: 48, food: ['#f3d9a8', '#e8c48a'], fill: 0.72 },
  ]),
  gyudon: svgPhoto([
    { x: 160, y: 150, r: 110, bowl: '#e65100', food: ['#7b4a2a', '#9c6136', '#f2efe5'], fill: 0.8 },
    { x: 330, y: 90, r: 50, food: ['#8bc34a', '#cddc39'] },
    { x: 330, y: 215, r: 50, bowl: '#3b2a22', food: ['#8a5a2c'] },
  ]),
};
