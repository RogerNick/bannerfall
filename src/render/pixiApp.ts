// One shared PixiJS application. Its canvas is moved between the title screen
// and the match stage; rendering is driven manually from the game loops.
import 'pixi.js/unsafe-eval'; // CSP-safe: no runtime eval/new Function
import { Application } from 'pixi.js';

let app: Application = null;
export async function initPixi(): Promise<Application> {
  if (app) return app;
  app = new Application();
  await app.init({
    width: 1000, height: 560, backgroundColor: 0x070912, antialias: true,
    resolution: Math.min(2, window.devicePixelRatio || 1), autoDensity: true,
    preference: 'webgl', autoStart: false, powerPreference: 'high-performance',
  });
  app.ticker.stop();
  app.canvas.classList.add('pixi');
  return app;
}
export function pixi(): Application { return app; }
/** Attach the canvas to a host element and size the renderer to it. */
export function mountPixi(host: HTMLElement) {
  if (!app) return;
  if (app.canvas.parentElement !== host) host.appendChild(app.canvas);
  fitPixi();
}
export function fitPixi() {
  if (!app || !app.canvas.parentElement) return;
  const r = app.canvas.parentElement.getBoundingClientRect();
  app.renderer.resize(Math.max(10, Math.round(r.width)), Math.max(10, Math.round(r.height)));
}
