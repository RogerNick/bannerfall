// Management screens: home, roster, training, market, facilities, league, champions, club.
import { U } from '../core/util.ts';
import { CH, CHAMPS } from '../data/champions.ts';
import { FAC, FAC_COST, TACTICS, TRAITS } from '../data/league.ts';
import { standings, weekLabel, weeklyCosts, weeklyIncome } from '../game/league.ts';
import { ovr, salaryFor, signFee, starters, topChamps } from '../game/players.ts';
import { nextFixture } from '../game/sim.ts';
import { G, PATCH, userTeam, type Player } from '../game/state.ts';
import { champPortrait } from '../render/sprites.ts';
import { audioState } from '../audio/audio.ts';
import { $, avatar, condCol, emblem, icon, roleTag, stars } from './widgets.ts';
import { cloudBadge } from './accountUI.ts';
import { guideHTML } from './guide.ts';

export let screen = 'home';
const NAV = [['home', 'Home'], ['roster', 'Roster'], ['training', 'Training'], ['market', 'Market'], ['facilities', 'Facilities'], ['league', 'League'], ['champions', 'Champions'], ['club', 'Club'], ['guide', 'Guide']];
const por = (id: string, s: number, extra = '') => `<img src="${champPortrait(id)}" width="${s}" height="${s}" alt="${CH[id].name}" ${extra}>`;

export function renderShell() {
  const t = userTeam();
  $('#top').innerHTML = `<div class="brand">BANNERFALL</div>
    <div class="row" style="gap:8px">${emblem(t, 28)}<b class="disp" style="font-size:21px">${U.esc(t.name)}</b><span class="chip">${t.w}–${t.l}</span></div>
    <div style="flex:1"></div>
    <div class="stat"><span>Season ${G.season}</span><b>${weekLabel()}</b></div>
    <div class="stat"><span>Budget</span><b class="${G.money < 0 ? 'bad' : 'gold'}">${U.money(G.money)}</b></div>
    <div class="stat"><span>Fans</span><b>${G.fans.toLocaleString()}</b></div>
    <span id="cloudSlot">${cloudBadge()}</span>
    <button class="btn small" data-act="audio" aria-label="Audio settings">${icon(audioState.muted ? 'mute' : 'sound')}<span>${audioState.muted ? 'Muted' : 'Audio'}</span></button>`;
  $('#nav').innerHTML = NAV.map(([k, n]) => `<button data-act="nav" data-v="${k}" class="${screen === k ? 'on' : ''}" ${screen === k ? 'aria-current="page"' : ''}>${icon(k)}<span>${n}</span></button>`).join('');
}
export function go(s: string) { screen = s; renderShell(); $('#main').innerHTML = SCREENS[s](); window.scrollTo(0, 0); }
export function refresh() { go(screen); }

export const SCREENS: Record<string, () => string> = {
  home() {
    const t = userTeam(), fx = nextFixture();
    let hero = '';
    if (fx && fx.opp != null) {
      const o = G.teams[fx.opp], ov = Math.round(starters(o).reduce((a, p) => a + ovr(p), 0) / 3), my = Math.round(starters(t).reduce((a, p) => a + ovr(p), 0) / 3);
      hero = `<div class="card hero glow" style="background:linear-gradient(120deg,${t.color}38,transparent 42%,transparent 58%,${o.color}38),linear-gradient(180deg,#1a2142,#121831);padding:24px">
        <div class="muted" style="font-weight:700;text-transform:uppercase;letter-spacing:.1em;font-size:12px">${fx.label} · Best of ${fx.bo}</div>
        <div style="display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;margin:16px 0">
          <div class="row" style="gap:14px">${emblem(t, 70)}<div><h2 style="font-size:clamp(22px,3vw,36px)">${U.esc(t.name)}</h2><div class="muted">${t.w}–${t.l} · Team rating <b class="gold">${my}</b></div></div></div>
          <div class="vs">VS</div>
          <div class="row" style="gap:14px;justify-content:flex-end;text-align:right"><div><h2 style="font-size:clamp(22px,3vw,36px)">${U.esc(o.name)}</h2><div class="muted">${o.w}–${o.l} · Team rating <b>${ov}</b> · ${TACTICS[o.tactic].name}</div></div>${emblem(o, 70)}</div>
        </div>
        <div class="row"><button class="btn primary" data-act="play" ${G.sponsorOffers ? 'disabled' : ''}>Go to match day</button>${G.sponsorOffers ? '<span class="muted">Choose a sponsor first.</span>' : `<span class="muted">Starters: ${starters(t).map((p) => U.esc(p.tag)).join(', ')}</span>`}</div></div>`;
    } else if (fx && fx.sim) {
      hero = `<div class="card hero"><h2 style="font-size:32px">${fx.label}</h2><p class="muted">${U.esc(t.name)} ${fx.why}</p><button class="btn primary" data-act="simstage">Simulate ${fx.label}</button></div>`;
    } else if (G.phase === 'done') {
      hero = `<div class="card hero glow"><h2 style="font-size:32px">Season ${G.season} complete</h2><p class="muted">Champions: <b class="gold">${U.esc(G.teams[G.playoffs.champion].name)}</b></p><button class="btn primary" data-act="seasonend">Season review &amp; offseason</button></div>`;
    }
    const sp = G.sponsorOffers ? `<div class="card glow"><h3 style="font-size:26px">Choose a season sponsor</h3><p class="muted">One deal for the whole season. Income is paid weekly.</p><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">${G.sponsorOffers.map((s, i) => `<div class="card" style="background:var(--bg2)"><b class="disp" style="font-size:24px">${s.name}</b><div class="muted">${s.style}</div><div style="margin:8px 0">${U.money(s.weekly)}/week${s.win ? `<br>+${U.money(s.win)} per series win` : ''}${s.title ? `<br>+${U.money(s.title)} if you win the title` : ''}</div><button class="btn small" data-act="sponsor" data-v="${i}">Sign deal</button></div>`).join('')}</div></div>` : '';
    const st = standings();
    const inc = weeklyIncome(), cost = weeklyCosts(), net = inc.sponsor + inc.fans - cost.salaries - cost.upkeep;
    return `<div class="ptitle"><h1>Command center</h1><span class="muted">Season ${G.season} · ${weekLabel()}</span></div>
      <div class="grid">${sp}${hero}
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr))">
        <div class="card"><h3 style="font-size:22px;margin-bottom:8px">Standings</h3><table><tr><th>#</th><th>Team</th><th class="n">W–L</th><th class="n">Games</th></tr>${st.map((x, i) => `<tr style="${x.user ? 'background:rgba(255,207,90,.08)' : ''}"><td>${i + 1}</td><td><div class="row" style="gap:6px">${emblem(x, 18)}${U.esc(x.name)}</div></td><td class="n">${x.w}–${x.l}</td><td class="n">${x.gw}–${x.gl}</td></tr>`).join('')}</table><div class="muted" style="font-size:13px;margin-top:6px">Top 4 reach the playoffs.</div></div>
        <div class="card"><h3 style="font-size:22px;margin-bottom:8px">Squad readiness</h3>${starters(t).map((p) => `<div class="row" style="margin:8px 0">${avatar(p, 38)}<div style="flex:1"><b>${U.esc(p.tag)}</b> <span class="muted">${ovr(p)} OVR</span><div class="bar"><i style="width:${p.cond}%;background:${condCol(p.cond)}"></i></div></div><span class="num" style="font-size:18px">${Math.round(p.cond)}%</span></div>`).join('')}
          <hr class="hr"><div class="row" style="justify-content:space-between"><span class="muted">Est. weekly net</span><b class="num ${net >= 0 ? 'good' : 'bad'}" style="font-size:22px">${net >= 0 ? '+' : ''}${U.money(net)}</b></div><div class="muted" style="font-size:13px">Income ${U.money(inc.sponsor + inc.fans)} · Salaries ${U.money(cost.salaries)} · Upkeep ${U.money(cost.upkeep)}</div></div>
        <div class="card"><h3 style="font-size:22px;margin-bottom:8px">League news</h3><ul class="news">${G.news.slice(0, 8).map((n) => `<li><span class="muted" style="font-size:12px">${n.when}</span><br>${n.type === 'big' ? '<b>' + U.esc(n.s) + '</b>' : U.esc(n.s)}</li>`).join('')}</ul></div>
      </div></div>`;
  },
  roster() {
    const t = userTeam(), st = t.starters;
    return `<div class="ptitle"><h1>Roster</h1><span class="muted">${t.roster.length}/6 players · pick exactly 3 starters</span></div>
      <div class="card" style="margin-bottom:14px"><div class="row"><b>Team tactic</b>${Object.entries(TACTICS).map(([k, v]) => `<button class="btn small ${t.tactic === k ? 'primary' : ''}" data-act="tactic" data-v="${k}">${v.name}</button>`).join('')}<span class="muted">${TACTICS[t.tactic].desc}</span></div></div>
      <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(300px,1fr))">${t.roster.map((p) => playerCard(p, st.includes(p.id))).join('')}</div>`;
  },
  training() {
    const t = userTeam(), lv = G.facilities.training;
    return `<div class="ptitle"><h1>Training</h1><span class="muted">${FAC.training.eff(lv)} · plans apply when the week ends</span></div>
      <div class="card scroll"><table><tr><th>Player</th><th class="n">ATK</th><th class="n">DEF</th><th>Potential</th><th>Condition</th><th>Focus this week</th><th>Last week</th></tr>
      ${t.roster.map((p) => { const f = G.training[p.id] || 'bal'; return `<tr><td><div class="row" style="gap:8px">${avatar(p, 32)}<div><b>${U.esc(p.tag)}</b><div class="muted" style="font-size:12px">Age ${p.age}${p.trait ? ' · ' + p.trait : ''}</div></div></div></td><td class="n num" style="font-size:19px">${Math.round(p.atk)}</td><td class="n num" style="font-size:19px">${Math.round(p.def)}</td><td>${stars(p.pot)}</td><td><div class="bar" style="width:90px"><i style="width:${p.cond}%;background:${condCol(p.cond)}"></i></div></td>
        <td><select data-act="trainsel" data-v="${p.id}" aria-label="Training focus for ${U.esc(p.tag)}"><option value="bal" ${f === 'bal' ? 'selected' : ''}>Balanced</option><option value="atk" ${f === 'atk' ? 'selected' : ''}>Attack drills</option><option value="def" ${f === 'def' ? 'selected' : ''}>Defense drills</option><option value="rest" ${f === 'rest' ? 'selected' : ''}>Rest (+condition)</option>${CHAMPS.map((c) => `<option value="c:${c.id}" ${f === 'c:' + c.id ? 'selected' : ''}>Practice ${c.name} (${Math.round(p.mastery[c.id])})</option>`).join('')}</select></td>
        <td class="muted" style="font-size:13px">${p.lastGain || '—'}</td></tr>`; }).join('')}</table></div>
      <div class="card" style="margin-top:14px"><h3 style="font-size:20px">How training works</h3><p class="muted" style="margin:6px 0 0">Young players with high potential grow fastest; players near their potential barely move. Drills cost a little condition, Rest restores a lot. Champion practice raises mastery, which boosts damage and toughness on that champion. Playing a champion in matches also builds mastery.</p></div>`;
  },
  market() {
    const t = userTeam(), fa = G.freeAgents.slice().sort((a, b) => ovr(b) - ovr(a));
    return `<div class="ptitle"><h1>Transfer market</h1><span class="muted">Budget ${U.money(G.money)} · roster ${t.roster.length}/6 · new free agents arrive weekly</span></div>
      <div class="card scroll"><table><tr><th>Player</th><th class="n">OVR</th><th class="n">ATK</th><th class="n">DEF</th><th>Pot.</th><th>Best champions</th><th class="n">Salary</th><th class="n">Signing fee</th><th></th></tr>
      ${fa.map((p) => `<tr><td><div class="row" style="gap:8px">${avatar(p, 32)}<div><b>${U.esc(p.tag)}</b><div class="muted" style="font-size:12px">${U.esc(p.name)} · Age ${p.age}${p.trait ? ' · ' + p.trait : ''}</div></div></div></td><td class="n num" style="font-size:21px">${ovr(p)}</td><td class="n">${Math.round(p.atk)}</td><td class="n">${Math.round(p.def)}</td><td>${stars(p.pot)}</td>
        <td><div class="row" style="gap:4px">${topChamps(p).map((c) => por(c, 32, `title="${CH[c].name} ${Math.round(p.mastery[c])}" style="border-radius:8px"`)).join('')}</div></td>
        <td class="n">${U.money(salaryFor(p))}/wk</td><td class="n">${U.money(signFee(p))}</td><td><button class="btn small" data-act="sign" data-v="${p.id}" ${t.roster.length >= 6 || G.money < signFee(p) ? 'disabled' : ''}>Sign</button></td></tr>`).join('')}</table></div>`;
  },
  facilities() {
    return `<div class="ptitle"><h1>Facilities</h1><span class="muted">Upkeep ${U.money(weeklyCosts().upkeep)}/week (3K per level)</span></div>
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(260px,1fr))">${Object.entries(FAC).map(([k, f]) => { const l = G.facilities[k], cost = FAC_COST[l + 1]; return `<div class="card"><div class="row" style="justify-content:space-between"><h3 style="font-size:25px">${f.name}</h3><span class="num gold" style="font-size:23px">Lv ${l}</span></div>
        <div class="row" style="gap:4px;margin:8px 0">${[1, 2, 3, 4, 5].map((i) => `<i style="flex:1;height:9px;border-radius:4px;background:${i <= l ? 'linear-gradient(90deg,#f0b43a,#ffe08c)' : '#28305a'};${i <= l ? 'box-shadow:0 0 8px rgba(255,207,90,.4)' : ''}"></i>`).join('')}</div>
        <p style="margin:6px 0">${f.eff(l)}</p>${l < 5 ? `<p class="muted" style="margin:6px 0">Next: ${f.eff(l + 1)}</p><button class="btn" data-act="upgrade" data-v="${k}" ${G.money < cost ? 'disabled' : ''}>Upgrade · ${U.money(cost)}</button>` : '<p class="good">Maxed out</p>'}</div>`; }).join('')}</div>`;
  },
  league() {
    const st = standings(), po = G.playoffs;
    const allP = G.teams.flatMap((t) => t.roster.map((p) => ({ p, t }))).filter((x) => x.p.stats.games > 0);
    const lead = (k: string) => allP.slice().sort((a, b) => b.p.stats[k] - a.p.stats[k]).slice(0, 5);
    const weeks = [...new Set(G.results.filter((r) => r.season === G.season).map((r) => r.week))].sort((a, b) => b - a);
    return `<div class="ptitle"><h1>League</h1><span class="muted">Season ${G.season}</span></div>
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr))">
      <div class="card"><h3 style="font-size:22px">Standings</h3><div class="scroll"><table><tr><th>#</th><th>Team</th><th class="n">W</th><th class="n">L</th><th class="n">Game diff</th><th>Tactic</th></tr>${st.map((x, i) => `<tr style="${x.user ? 'background:rgba(255,207,90,.08)' : ''}"><td>${i + 1}</td><td><div class="row" style="gap:6px">${emblem(x, 18)}${U.esc(x.name)}</div></td><td class="n">${x.w}</td><td class="n">${x.l}</td><td class="n">${x.gw - x.gl > 0 ? '+' : ''}${x.gw - x.gl}</td><td class="muted">${TACTICS[x.tactic].name}</td></tr>`).join('')}</table></div></div>
      ${po ? `<div class="card"><h3 style="font-size:22px;margin-bottom:8px">Playoffs</h3><div class="bracket"><div>${po.semis.map((s, i) => seriesRow(s, po.semiRes[i], 'Semifinal')).join('')}</div><div>${po.final ? seriesRow(po.final, po.finalRes, 'Grand Final') : '<div class="muted">Final awaits</div>'}${po.champion != null ? `<div class="gold disp" style="font-size:23px;margin-top:8px">Champions: ${U.esc(G.teams[po.champion].name)}</div>` : ''}</div></div></div>` : ''}
      <div class="card"><h3 style="font-size:22px">League leaders</h3><div class="grid" style="grid-template-columns:1fr 1fr">${[['k', 'Kills'], ['mvp', 'MVPs']].map(([k, n]) => `<div><b class="muted">${n}</b>${lead(k).map((x) => `<div class="row" style="justify-content:space-between;margin:4px 0"><span>${U.esc(x.p.tag)} <span class="muted" style="font-size:12px">${x.t.abbr}</span></span><b class="num">${x.p.stats[k]}</b></div>`).join('') || '<div class="muted">No games yet</div>'}</div>`).join('')}</div></div>
      <div class="card"><h3 style="font-size:22px">Results</h3>${weeks.length ? weeks.map((w) => `<div style="margin-top:8px"><b class="muted">${w >= 100 ? (w === 100 ? 'Semifinals' : 'Grand Final') : 'Week ' + (w + 1)}</b>${G.results.filter((r) => r.season === G.season && r.week === w).map((r) => resultRow(r)).join('')}</div>`).join('') : '<p class="muted">No results yet.</p>'}</div>
      </div>`;
  },
  champions() {
    return `<div class="ptitle"><h1>Champions</h1><span class="muted">${U.esc(G.patch.notes[0] || '')}</span></div>
      <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(310px,1fr))">${CHAMPS.map((c) => { const s = G.champStats[c.id], pm = PATCH[c.id];
        return `<div class="card"><div class="cdet">${por(c.id, 72)}<div><div class="row" style="justify-content:space-between"><h3 style="font-size:27px">${c.name}</h3>${roleTag(c.role)}</div>
        ${pm ? `<div class="${pm.atk * pm.hp >= 1 ? 'good' : 'bad'}" style="font-size:13px;font-weight:700">${pm.atk * pm.hp >= 1 ? '▲ Buffed' : '▼ Nerfed'} this patch</div>` : ''}
        <div class="muted" style="font-size:13px">HP ${Math.round(c.hp * (pm ? pm.hp : 1))} · ATK ${Math.round(c.atk * (pm ? pm.atk : 1))} · Range ${c.range} · Armor ${c.armor}</div></div></div>
        <p style="margin:10px 0 4px"><b class="gold">${c.skill.name}</b> <span class="muted">(${c.skill.cd}s)</span> — ${c.skill.desc}</p><p style="margin:4px 0"><b style="color:#ff9ad5">${c.ult.name}</b> <span class="muted">(${c.ult.cd}s)</span> — ${c.ult.desc}</p>
        <div class="stats3" style="margin-top:10px"><div><b>${s.pick}</b><span>Picks</span></div><div><b>${s.ban}</b><span>Bans</span></div><div><b>${s.games ? Math.round((s.win / s.games) * 100) + '%' : '–'}</b><span>Win rate</span></div></div></div>`; }).join('')}</div>`;
  },
  guide() {
    return `<div class="ptitle"><h1>Guide</h1><span class="muted">Everything about how Bannerfall works</span></div>${guideHTML(true)}`;
  },
  club() {
    const f = G.finance.slice(-6).reverse();
    return `<div class="ptitle"><h1>Club</h1><span class="muted">Sponsor: ${G.sponsor ? U.esc(G.sponsor.name) : 'none yet'}</span></div>
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr))">
      <div class="card"><h3 style="font-size:22px">Finances</h3>${f.length ? `<table><tr><th>When</th><th class="n">Income</th><th class="n">Costs</th><th class="n">Net</th></tr>${f.map((x) => `<tr><td>${x.when}</td><td class="n good">${U.money(x.inc)}</td><td class="n bad">${U.money(x.exp)}</td><td class="n">${U.money(x.inc - x.exp)}</td></tr>`).join('')}</table>` : '<p class="muted">No weeks played yet.</p>'}</div>
      <div class="card"><h3 style="font-size:22px">Trophy room</h3>${G.history.length ? `<table><tr><th>Season</th><th>Champion</th><th>Your finish</th></tr>${G.history.map((h) => `<tr><td>${h.season}</td><td>${U.esc(h.champ)}</td><td>${h.place}${h.place === 1 ? ' 🏆' : ''}</td></tr>`).join('')}</table>` : '<p class="muted">Your first season is under way.</p>'}</div>
      <div class="card"><h3 style="font-size:22px">Save game</h3><p class="muted">The game saves automatically in this browser. Sign in to an account to keep this career in the cloud and continue it on any device. You can also move it by hand with a save code. Codes from the original single-file Bannerfall work too.</p>
        <div class="row"><button class="btn primary" data-act="account">${icon('cloud')}<span>Account &amp; cloud saves</span></button><button class="btn" data-act="export">Copy save code</button><button class="btn" data-act="import">Import save code</button><button class="btn danger" data-act="wipe">Quit to title</button></div></div>
      </div>`;
  },
};
export function playerCard(p: Player, isStarter: boolean) {
  const t = userTeam();
  return `<div class="card pcard" style="${isStarter ? 'border-color:#6b5a26;box-shadow:inset 0 0 0 1px rgba(255,207,90,.25),0 10px 30px rgba(0,0,0,.25)' : ''}">
    <div class="hd">${avatar(p, 56)}<div style="flex:1"><div class="row" style="gap:6px"><h3 style="font-size:25px">${U.esc(p.tag)}</h3>${isStarter ? '<span class="tag gold">Starter</span>' : '<span class="tag muted">Sub</span>'}</div><div class="muted" style="font-size:13px">${U.esc(p.name)} · Age ${p.age} · ${stars(p.pot)}</div></div><div class="ovr">${ovr(p)}</div></div>
    <div class="stats3"><div><b>${Math.round(p.atk)}</b><span>Attack</span></div><div><b>${Math.round(p.def)}</b><span>Defense</span></div><div><b style="color:${condCol(p.cond)}">${Math.round(p.cond)}</b><span>Condition</span></div></div>
    ${p.trait ? `<div style="font-size:13px"><b class="gold">${p.trait}</b> <span class="muted">${TRAITS[p.trait]}</span></div>` : ''}
    <div class="mast">${topChamps(p).map((c) => `<div>${por(c, 38)}<b>${CH[c].name}</b><div class="muted">${Math.round(p.mastery[c])}</div></div>`).join('')}</div>
    <div class="muted" style="font-size:13px">Season: ${p.stats.games} games · ${p.stats.k}/${p.stats.d}/${p.stats.a} KDA · ${p.stats.mvp} MVP</div>
    <div class="muted" style="font-size:13px">Contract: ${U.money(p.salary)}/wk · ${p.years} season${p.years === 1 ? '' : 's'} left</div>
    <div class="row"><button class="btn small" data-act="starter" data-v="${p.id}">${isStarter ? 'Bench' : 'Make starter'}</button>${p.years <= 1 ? `<button class="btn small" data-act="extend" data-v="${p.id}">Extend 2y · ${U.money(salaryFor(p))}/wk</button>` : ''}<button class="btn small danger" data-act="release" data-v="${p.id}" ${t.roster.length <= 3 ? 'disabled' : ''}>Release</button></div></div>`;
}
export function seriesRow(s: number[], res: any, label: string) {
  const [a, b] = s;
  return `<div class="muted" style="font-size:12px;margin-top:6px">${label}</div>${[a, b].map((x, i) => `<div class="mrow" style="${res && res.winner === x ? 'outline:1px solid var(--gold)' : ''}"><span class="row" style="gap:6px">${emblem(G.teams[x], 18)}${U.esc(G.teams[x].name)}</span><b class="num">${res ? res.score[i] : ''}</b></div>`).join('')}`;
}
export function resultRow(r: { a: number; b: number; wa: number; wb: number }) {
  const A = G.teams[r.a], B = G.teams[r.b];
  return `<div class="mrow"><span class="row" style="gap:6px;${r.wa > r.wb ? 'font-weight:700' : 'opacity:.7'}">${emblem(A, 16)}${U.esc(A.abbr)}</span><b class="num">${r.wa} – ${r.wb}</b><span class="row" style="gap:6px;${r.wb > r.wa ? 'font-weight:700' : 'opacity:.7'}">${U.esc(B.abbr)}${emblem(B, 16)}</span></div>`;
}
