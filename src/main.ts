// Bannerfall entry point: boot (renderer, generated art), then the title screen.
import './styles/main.css';
import { initPixi } from './render/pixiApp.ts';
import { warmPortraits } from './render/sprites.ts';
import { tex } from './render/textures.ts';
import { installEvents, refreshAccountViews } from './ui/actions.ts';
import { initAccount, onAccountChange, setConflictHandler } from './net/account.ts';
import { conflictModal } from './ui/accountUI.ts';
import { showTitle } from './ui/title.ts';
import { $ } from './ui/widgets.ts';

const fill = $('#bootFill'), msg = $('#bootMsg');
const step = (k: number, m?: string) => { fill.style.width = Math.round(k * 100) + '%'; if (m) msg.textContent = m; };
const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

async function boot() {
  installEvents();
  onAccountChange(refreshAccountViews);
  setConflictHandler(conflictModal);
  const account = initAccount(); // checks the session in the background while art is generated
  step(0.05, 'Starting the renderer…'); await frame();
  try {
    await initPixi();
  } catch (err) {
    msg.textContent = 'Bannerfall needs WebGL. Please enable hardware acceleration or try another browser.';
    console.error(err); return;
  }
  step(0.15, 'Forging banners…'); await frame();
  tex();
  step(0.25, 'Painting champions…'); await frame();
  await warmPortraits((k) => step(0.25 + k * 0.6));
  step(0.88, 'Lighting the braziers…'); await frame();
  step(1, 'Ready'); await frame();
  $('#boot').classList.add('out');
  setTimeout(() => $('#boot').remove(), 600);
  await Promise.race([account, new Promise((r) => setTimeout(r, 2500))]);
  showTitle();
  (window as any).bfReady = true;
}
boot();
