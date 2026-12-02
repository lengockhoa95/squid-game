import * as THREE from 'three';

let cached: THREE.Texture | null = null;

/** Thái Cực: a black-and-white yin-yang with a gold rim and eight trigram dashes round it (cached). */
export function taijiTexture(): THREE.Texture {
  if (cached) return cached;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const TAU = Math.PI * 2;
  const R = S * 0.3;
  const yang = '#fffaf0';
  const yin = '#14121c';
  g.translate(S / 2, S / 2);
  // A soft golden glow behind it.
  const glow = g.createRadialGradient(0, 0, R * 0.9, 0, 0, S / 2);
  glow.addColorStop(0, 'rgba(255,210,90,0.55)');
  glow.addColorStop(1, 'rgba(255,210,90,0)');
  g.fillStyle = glow;
  g.fillRect(-S / 2, -S / 2, S, S);
  // Bát quái: eight trigrams (three dashes each, broken or whole) round the circle.
  const trigrams = [0b111, 0b110, 0b101, 0b100, 0b011, 0b010, 0b001, 0b000];
  g.fillStyle = '#ffd36a';
  for (let k = 0; k < 8; k++) {
    g.save();
    g.rotate((k / 8) * TAU);
    for (let line = 0; line < 3; line++) {
      const y = -(R + 14 + line * 9);
      const whole = (trigrams[k]! >> line) & 1;
      if (whole) g.fillRect(-16, y, 32, 5);
      else {
        g.fillRect(-16, y, 13, 5);
        g.fillRect(3, y, 13, 5);
      }
    }
    g.restore();
  }
  // The two halves, the S curve and the dots.
  const disc = (x: number, y: number, r: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  };
  g.fillStyle = yang;
  g.beginPath();
  g.arc(0, 0, R, -Math.PI / 2, Math.PI / 2);
  g.fill();
  g.fillStyle = yin;
  g.beginPath();
  g.arc(0, 0, R, Math.PI / 2, Math.PI * 1.5);
  g.fill();
  disc(0, -R / 2, R / 2, yang);
  disc(0, R / 2, R / 2, yin);
  disc(0, -R / 2, R / 7, yin);
  disc(0, R / 2, R / 7, yang);
  g.strokeStyle = '#ffd36a';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(0, 0, R + 3, 0, TAU);
  g.stroke();
  g.lineWidth = 3;
  g.beginPath();
  g.arc(0, 0, R + 44, 0, TAU);
  g.stroke();
  cached = new THREE.CanvasTexture(c);
  cached.colorSpace = THREE.SRGBColorSpace;
  return cached;
}
