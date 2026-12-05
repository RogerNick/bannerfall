// The Guide: an in-depth rulebook, available in-game (nav) and from the title screen.
// Champion and trait lists are generated from the game data so they never go stale.
import { CHAMPS, ROLES } from '../data/champions.ts';
import { FAC, FAC_COST, REG_WEEKS, TACTICS, TRAITS } from '../data/league.ts';

const ROLE_INFO: Record<string, string> = {
  Tank: 'Huge health and armor. Soaks damage, stuns and protects allies. Never retreats.',
  Fighter: 'Durable melee damage. Wins extended brawls and dives the back line.',
  Assassin: 'Fragile but deadly. Jumps onto weak targets and finishes kills.',
  Marksman: 'Long-range sustained damage. Strong when protected, weak when caught.',
  Mage: 'Area spells and big ultimates that punish clumped teams.',
  Support: 'Heals, shields and empowers allies. Keeps the team alive through fights.',
};

const SECTIONS: [string, string, string][] = [
  ['basics', 'The basics', `
    <p>You manage a club in the 8-team Bannerfall League. Each week your three starters play a series of 3-on-3 games against another club. You never steer the fighters: they play by themselves, and you win through your decisions:</p>
    <ul><li><b>Who plays</b>: signing, training and choosing starters.</li><li><b>What they play</b>: the champion draft before each game.</li><li><b>How they play</b>: tactics.</li><li><b>How the club runs</b>: sponsors, money and facilities.</li></ul>
    <p>Seasons never end: after the playoffs comes an offseason, then a new season with older players, new rookies and a balance patch.</p>`],
  ['season', 'A season at a glance', `
    <ol><li><b>Choose a sponsor</b> (required before your first match).</li>
    <li><b>Regular season</b>: ${REG_WEEKS} weeks. Each week you play one best-of-3 series, and every team meets every other team once. Standings rank teams by series wins, then by game difference.</li>
    <li><b>Playoffs</b>: the top 4 qualify. Semifinals (best-of-3) are 1st vs 4th and 2nd vs 3rd, and the winners play a <b>best-of-5 Grand Final</b>. Teams that miss out simulate the rounds from Home.</li>
    <li><b>Season review</b>: prize money by final place, the sponsor's title bonus if you won, and the season MVP.</li>
    <li><b>Offseason</b>: ageing, retirements, expiring contracts, a new rookie class and a balance patch. Then the next season begins.</li></ol>
    <table><tr><th>Final place</th><th class="n">Prize</th></tr><tr><td>Champion</td><td class="n">$500K + 3,000 fans</td></tr><tr><td>Runner-up</td><td class="n">$320K</td></tr><tr><td>Semifinalists</td><td class="n">$200K</td></tr><tr><td>5th / 6th / 7th / 8th</td><td class="n">$120K / $100K / $90K / $80K</td></tr></table>`],
  ['matchday', 'Match day', `
    <p>Press <b>Go to match day</b> on Home. Each game of the series goes: <b>draft → battle → result</b>. The first team to 2 game wins (3 in the Grand Final) takes the series. When the series ends you return to Home with a week summary: other results, the training report and finances.</p>
    <p>A series costs each starter <b>10 condition</b> (5 with Ironman), so rotate tired players and plan rest.</p>`],
  ['draft', 'The draft', `
    <ul><li><b>Bans</b>: each team bans 2 champions, alternating. Banned champions can't be picked by either side this game.</li>
    <li><b>Picks</b>: 6 picks in snake order, 1–2–2–1–1–2. The home team drafts first in game 1, and teams alternate going first after that.</li>
    <li><b>One champion per player</b>: click one of your player slots to choose who you're picking for.</li>
    <li><b>Mastery</b> (the number on each card) is the selected player's skill on that champion, from 0 to 100. Each point is worth about +0.2% damage and toughness. Gold numbers are 70+.</li>
    <li><b>Comfort</b> shows each player's best champions. You only see rivals' comfort champions with an Analyst Room at level 2+.</li>
    <li><b>Let assistant choose</b> makes a sensible pick or ban: it targets the rival's comfort champions and the patch's strongest champions, and keeps your roles balanced.</li>
    <li>After the draft you can change the <b>tactic</b> for that game only.</li></ul>
    <p><b>Tips:</b> ban what the opponent is best at; pick high mastery; take a Tank or Fighter; avoid duplicate roles; check the ▲ / ▼ patch marks.</p>`],
  ['battle', 'Battles in detail', `
    <ul><li><b>Length</b>: 60 seconds. <b>Kill = 1 point</b>, <b>Crown = 2 points</b>. Most points wins.</li>
    <li><b>Overtime</b>: if tied at 0:00, the next point wins. After 30 seconds of overtime with no score, the team that dealt more total damage wins.</li>
    <li><b>The Crown</b> appears in the centre at <b>0:40 and 0:16</b>. Stand in its circle with no enemies inside to capture it. Progress grows faster with more teammates inside (about 3.5 s alone, about 2.2 s with three), stops while contested, and slowly decays when nobody is there. Tactics change capture speed (Objective +30%, Aggressive −10%). A capture also gives <b>+20% damage for 15 seconds</b>.</li>
    <li><b>Bases</b> heal champions very quickly (30% of max health per second). Hurt champions retreat to base based on the tactic. Tanks never retreat, and nobody retreats in overtime.</li>
    <li><b>Respawns</b>: defeated champions return to base after 4 seconds early on, rising to 9 seconds late in the game.</li>
    <li><b>Skills and ultimates</b> fire automatically when ready. The S and U lights on each card show readiness.</li>
    <li><b>MVP</b>: the best performer each game. MVP awards decide the season MVP.</li>
    <li><b>Speed</b>: 1×, 2× or 4×, Pause, or Skip to the result. The outcome is identical at any speed.</li></ul>`],
  ['strength', 'What makes a champion strong', `
    <p>Each fighter's power in battle comes from:</p>
    <ul><li><b>Attack</b>: about +0.6% damage per point.</li><li><b>Defense</b>: about −0.6% damage taken per point.</li>
    <li><b>Mastery</b> on the champion being played: about +0.2% damage and toughness per point.</li>
    <li><b>Condition</b>: at 100 there is no penalty, and at 0 a player loses about 15% damage and toughness (a Veteran always plays as if they had at least 60 condition).</li>
    <li><b>Trait</b> bonuses, <b>Analyst Room</b> damage, the <b>Shotcaller</b> aura, the <b>Crown buff</b>, and the champion's own stats after the current patch.</li></ul>
    <p>OVR (overall) is simply the average of Attack and Defense.</p>`],
  ['roles', 'Roles and champions', `__ROLES__`],
  ['players', 'Players', `
    <ul><li><b>Potential</b> (stars) is roughly how high a player's OVR can grow. Players far below it improve quickly, and players near it barely improve.</li>
    <li><b>Age</b>: players develop fastest at 21 and under, normally at 22–25, slower at 26–28 and very slowly after that. In the offseason young players can jump up, players 27+ start to decline, and players 30+ may retire.</li>
    <li><b>Condition</b> is spent by matches (10) and drills (6), and restored by Rest (+25) and your Recovery Lounge every week.</li>
    <li><b>Traits</b> (not every player has one):</li></ul>__TRAITS__`],
  ['training', 'Training', `
    <p>Set a focus per player on the Training screen. It applies when the week ends.</p>
    <table><tr><th>Focus</th><th>Effect</th></tr><tr><td>Balanced</td><td>Attack and Defense both grow (about 55% of a full drill each)</td></tr><tr><td>Attack drills</td><td>Attack grows</td></tr><tr><td>Defense drills</td><td>Defense grows</td></tr><tr><td>Rest</td><td>+25 condition, no growth</td></tr><tr><td>Practice a champion</td><td>Mastery on that champion grows (more with a better Training Center)</td></tr></table>
    <p>Growth is multiplied by the Training Center level (+30% per level), age, the gap to potential, Prodigy (+40%) and a little luck. It is halved below 40 condition. Every non-Rest focus costs 6 condition (3 for Ironman).</p>`],
  ['market', 'The market and contracts', `
    <ul><li><b>Signing</b>: pay the signing fee now and the salary every week. New signings get 2-season contracts. Rosters hold 3–6 players.</li>
    <li><b>Salaries</b> rise steeply with OVR, plus a little for high potential.</li>
    <li>Each week 3 free agents leave the market and 3 arrive. Every offseason brings 8 young rookies and 4 veterans.</li>
    <li><b>Extend</b>: in a player's final season you can add 2 more seasons at their current market salary.</li>
    <li><b>Release</b>: costs two weeks of the player's salary, and they return to the market.</li>
    <li><b>Expiring contracts</b>: in the offseason you must re-sign each expiring player (2 seasons at their new salary) or let them go before the new season can start.</li></ul>`],
  ['money', 'Money and fans', `
    <ul><li><b>Income</b> every week: sponsor pay, the sponsor's win bonus if you won your series, and fan income (about $8K per 1,000 fans, more with a bigger Fan Arena).</li>
    <li><b>Costs</b> every week: all salaries, plus facility upkeep of $3K per facility level.</li>
    <li><b>Fans</b>: +380 per series win (more with a bigger Fan Arena), −140 per loss (never below 500), and +3,000 for winning the title. More fans also mean better sponsor offers.</li>
    <li><b>Debt</b> doesn't end your career, but you can't sign players or upgrade facilities until you're back in the black.</li></ul>`],
  ['facilities', 'Facilities', `__FAC__<p>Upgrade costs: Lv 2 $${FAC_COST[2]}K, Lv 3 $${FAC_COST[3]}K, Lv 4 $${FAC_COST[4]}K, Lv 5 $${FAC_COST[5]}K. Every level adds $3K weekly upkeep.</p>`],
  ['sponsors', 'Sponsors', `
    <p>Each season you choose one of three offers, and the deal lasts the season:</p>
    <ul><li><b>Steady pay</b>: the highest weekly payment.</li><li><b>Win bonus</b>: half the weekly pay, plus a bonus for every series won.</li><li><b>Title chaser</b>: low weekly pay and a small win bonus, but a huge payout if you win the championship.</li></ul>
    <p>Offers grow about 12% each season and with your fan count.</p>`],
  ['tactics', 'Tactics', `__TACTICS__<p>Set the team tactic on the Roster screen, or change it for a single game after the draft.</p>`],
  ['offseason', 'Offseason and patches', `
    <ul><li>Everyone ages one year; development and decline apply.</li><li>Retirements (30+) and contracts tick down. AI clubs re-sign or release their players.</li>
    <li>You decide on each of your expiring contracts.</li><li>A new class of rookies and veterans enters the market.</li>
    <li>A <b>balance patch</b> buffs or nerfs 5 champions' attack or health by 5–10%. Patch notes appear on the Champions screen, and ▲ / ▼ marks appear in the draft.</li>
    <li>Then pick a new sponsor and start the season.</li></ul>`],
  ['saving', 'Saving and accounts', `
    <ul><li>The game <b>saves automatically</b> in this browser after every action and match.</li>
    <li><b>Accounts</b>: sign in or create an account (just a username and password, no email) from the title screen or the top bar. Your account holds up to 5 careers. While you're signed in, the career you're playing saves to your account automatically, so you can continue it on any device.</li>
    <li>If the same career is changed on two devices, you'll be asked which version to keep.</li>
    <li><b>Save codes</b> (Club screen) let you copy a career by hand. Codes from the original single-file Bannerfall also work.</li>
    <li>There is no password reset, so keep your password safe.</li></ul>`],
  ['controls', 'Controls', `
    <ul><li>Everything works with the mouse or touch. On the keyboard, <b>Tab</b> moves between buttons, and <b>Enter</b> or <b>Space</b> activates them and draft cards.</li>
    <li><b>Esc</b> closes most dialogs.</li><li>During the tutorial: <b>→ / Enter</b> next, <b>←</b> back, <b>Esc</b> skip.</li>
    <li>The <b>Audio</b> button sets music and effects volume.</li></ul>`],
];

function rolesHtml() {
  return Object.keys(ROLES).map((r) => `<h4 style="color:${ROLES[r].color}">${r}</h4><p class="muted" style="margin:2px 0 6px">${ROLE_INFO[r]}</p><ul class="gchamps">${CHAMPS.filter((c) => c.role === r).map((c) => `<li><b>${c.name}</b>: <span class="gold">${c.skill.name}</span> (${c.skill.cd}s): ${c.skill.desc} <span style="color:#ff9ad5">${c.ult.name}</span> (${c.ult.cd}s): ${c.ult.desc}</li>`).join('')}</ul>`).join('');
}
export function guideHTML(inGame: boolean) {
  const body = (s: string) => s
    .replace('__ROLES__', rolesHtml())
    .replace('__TRAITS__', `<table>${Object.entries(TRAITS).map(([k, v]) => `<tr><td><b class="gold">${k}</b></td><td>${v}</td></tr>`).join('')}</table>`)
    .replace('__FAC__', `<ul>${Object.values(FAC).map((f) => `<li><b>${f.name}</b>: at level 1, ${f.eff(1).toLowerCase()}; at level 5, ${f.eff(5).toLowerCase()}.</li>`).join('')}</ul>`)
    .replace('__TACTICS__', `<ul>${Object.values(TACTICS).map((t) => `<li><b>${t.name}</b>: ${t.desc} Retreats below ${Math.round(t.retreat * 100)}% health; Crown capture speed ×${t.cap}.</li>`).join('')}</ul>`);
  return `<div class="guide">
    <div class="g-actions">${inGame ? '<button class="btn primary" data-act="tutreplay">Replay the tutorial</button>' : '<button class="btn" data-act="tutresettitle">Show the tutorial again in my next career</button>'}</div>
    <nav class="g-toc" aria-label="Guide sections">${SECTIONS.map(([id, t]) => `<a href="#g-${id}" data-act="gjump" data-v="${id}">${t}</a>`).join('')}</nav>
    ${SECTIONS.map(([id, t, s]) => `<section id="g-${id}" class="card"><h2>${t}</h2>${body(s)}</section>`).join('')}
  </div>`;
}
