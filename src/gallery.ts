// Dev page: renders every champion in every animation frame (open /gallery.html in dev).
import { CHAMPS } from './data/champions.ts';
import { ANIM_FRAMES, ANIM_START, FRAME, poseFor, renderFrameInto, renderPortrait, type AnimName } from './render/champArt.ts';

const res = 1.2, fw = FRAME.W * res * 0.62, fh = FRAME.H * res;
const anims: AnimName[] = ['idle', 'walk', 'attack', 'cast', 'hurt'];
const cols = 21, cv = document.getElementById('g') as HTMLCanvasElement;
cv.width = 90 + cols * fw; cv.height = CHAMPS.length * fh + 30;
const x = cv.getContext('2d');
x.fillStyle = '#1a2040'; x.fillRect(0, 0, cv.width, cv.height);
x.fillStyle = '#9aa4cc'; x.font = '12px system-ui';
anims.forEach((a) => x.fillText(a, 90 + ANIM_START[a] * fw + 4, 14));
CHAMPS.forEach((c, r) => {
  const y = 20 + r * fh;
  x.drawImage(renderPortrait(c.id, 80), 4, y + 10);
  for (const a of anims) for (let i = 0; i < ANIM_FRAMES[a]; i++) {
    const col = ANIM_START[a] + i, px = 90 + col * fw - FRAME.W * res * 0.19;
    renderFrameInto(x, px, y, c.id, poseFor(c.id, a, i), res, r % 2 ? '#ff3d5a' : '#3d8bff', false);
    x.globalCompositeOperation = 'lighter'; renderFrameInto(x, px, y, c.id, poseFor(c.id, a, i), res, '#fff', true); x.globalCompositeOperation = 'source-over';
  }
});
(window as any).galleryReady = true;
