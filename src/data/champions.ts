// Champion roster and role data (balance values unchanged from the original game).
export interface Ability { name: string; cd: number; desc: string }
export interface Look { body: string; acc: string; weapon: string; hat: string }
export interface Champ {
  id: string; name: string; role: RoleName; hp: number; atk: number; range: number; ai: number; spd: number; armor: number;
  look: Look; skill: Ability; ult: Ability;
}
export type RoleName = 'Tank' | 'Fighter' | 'Assassin' | 'Marksman' | 'Mage' | 'Support';

export const ROLES: Record<RoleName, { color: string; icon: string }> = {
  Tank: { color: '#5aa9ff', icon: 'shield' },
  Fighter: { color: '#ff8a3d', icon: 'sword' },
  Assassin: { color: '#c46bff', icon: 'dagger' },
  Marksman: { color: '#ffd23d', icon: 'bow' },
  Mage: { color: '#ff4f7a', icon: 'orb' },
  Support: { color: '#4fe0a8', icon: 'cross' },
};

// ===== Champions =====

export const CHAMPS: Champ[] = [
  { id: 'bulwark', name: 'Bulwark', role: 'Tank', hp: 1350, atk: 46, range: 42, ai: 1.1, spd: 88, armor: 40,
    look: { body: '#6f8fb5', acc: '#e8eef7', weapon: 'shield', hat: 'helm' },
    skill: { name: 'Shield Bash', cd: 7, desc: 'Dashes into an enemy, dealing damage and stunning for 1.2s.' },
    ult: { name: 'Rally Wall', cd: 22, desc: 'Gains a huge shield, taunts nearby enemies and shields nearby allies.' } },
  { id: 'golem', name: 'Golem', role: 'Tank', hp: 1500, atk: 50, range: 45, ai: 1.3, spd: 78, armor: 36,
    look: { body: '#8a7b68', acc: '#5ef0c8', weapon: 'fist', hat: 'rock' },
    skill: { name: 'Quake Slam', cd: 8, desc: 'Slams the ground, damaging and slowing nearby enemies.' },
    ult: { name: 'Landslide', cd: 24, desc: 'Leaps onto the largest enemy cluster, stunning everyone hit.' } },
  { id: 'berserker', name: 'Berserker', role: 'Fighter', hp: 1080, atk: 70, range: 46, ai: 0.9, spd: 96, armor: 20,
    look: { body: '#b5452f', acc: '#f2c28a', weapon: 'axe', hat: 'horns' },
    skill: { name: 'Whirlwind', cd: 7, desc: 'Spins, hitting all nearby enemies and healing for part of the damage.' },
    ult: { name: 'Bloodrage', cd: 22, desc: 'For 6s gains attack speed, lifesteal and move speed.' } },
  { id: 'lancer', name: 'Lancer', role: 'Fighter', hp: 920, atk: 72, range: 62, ai: 1.0, spd: 100, armor: 22,
    look: { body: '#2f7a6b', acc: '#ffd36b', weapon: 'lance', hat: 'plume' },
    skill: { name: 'Piercing Dash', cd: 6, desc: 'Dashes forward, damaging every enemy in the path.' },
    ult: { name: 'Dragon Charge', cd: 24, desc: 'A long charge that knocks up and heavily damages enemies in a line.' } },
  { id: 'duelist', name: 'Duelist', role: 'Fighter', hp: 980, atk: 60, range: 48, ai: 0.8, spd: 104, armor: 18,
    look: { body: '#d9d2c3', acc: '#d93a4a', weapon: 'rapier', hat: 'tricorn' },
    skill: { name: 'Riposte', cd: 8, desc: 'Parries for 1.5s, ignoring attacks and striking back.' },
    ult: { name: 'Blade Storm', cd: 22, desc: 'Unleashes five lightning-fast strikes on one target.' } },
  { id: 'shade', name: 'Shade', role: 'Assassin', hp: 730, atk: 82, range: 40, ai: 0.8, spd: 116, armor: 10,
    look: { body: '#2a2340', acc: '#9d7bff', weapon: 'scythe', hat: 'hood' },
    skill: { name: 'Shadowstep', cd: 6, desc: 'Blinks behind the weakest enemy; next hit deals bonus damage.' },
    ult: { name: 'Reaper', cd: 20, desc: 'Executes a wounded enemy. A kill resets Shadowstep.' } },
  { id: 'viper', name: 'Viper', role: 'Assassin', hp: 840, atk: 72, range: 44, ai: 0.7, spd: 112, armor: 16,
    look: { body: '#3f6b2a', acc: '#c6ff4a', weapon: 'daggers', hat: 'mask' },
    skill: { name: 'Venom Fang', cd: 6, desc: 'Poisons the target, dealing heavy damage over 5s.' },
    ult: { name: 'Smoke Veil', cd: 22, desc: 'Vanishes for 4s, becoming untargetable and dealing +50% damage.' } },
  { id: 'ranger', name: 'Ranger', role: 'Marksman', hp: 690, atk: 63, range: 260, ai: 1.0, spd: 96, armor: 8,
    look: { body: '#4f7d3a', acc: '#e9d8a6', weapon: 'bow', hat: 'feather' },
    skill: { name: 'Volley', cd: 7, desc: 'Fires three arrows at enemies in range.' },
    ult: { name: 'Hawkeye Shot', cd: 22, desc: 'Aims, then fires a map-wide shot at the weakest enemy.' } },
  { id: 'gunner', name: 'Gunner', role: 'Marksman', hp: 710, atk: 47, range: 230, ai: 0.55, spd: 92, armor: 10,
    look: { body: '#7a5634', acc: '#ffb13d', weapon: 'gun', hat: 'goggles' },
    skill: { name: 'Tumble', cd: 5, desc: 'Rolls away from an attacker; next shot deals bonus damage.' },
    ult: { name: 'Rocket Barrage', cd: 24, desc: 'Fires six explosive rockets at the enemy team.' } },
  { id: 'pyro', name: 'Pyro', role: 'Mage', hp: 660, atk: 58, range: 220, ai: 1.2, spd: 90, armor: 8,
    look: { body: '#8c2a1e', acc: '#ff9a2e', weapon: 'staff_fire', hat: 'wizard' },
    skill: { name: 'Fireball', cd: 5, desc: 'Hurls a fireball that explodes on impact.' },
    ult: { name: 'Meteor', cd: 24, desc: 'Calls a meteor onto the enemy cluster after a short delay.' } },
  { id: 'frost', name: 'Frost', role: 'Mage', hp: 690, atk: 58, range: 220, ai: 1.2, spd: 90, armor: 10,
    look: { body: '#3c6ea8', acc: '#bff3ff', weapon: 'staff_ice', hat: 'crown_ice' },
    skill: { name: 'Ice Lance', cd: 6, desc: 'Pierces a target, dealing damage and slowing it.' },
    ult: { name: 'Blizzard', cd: 24, desc: 'Creates a storm zone that damages and slows heavily.' } },
  { id: 'storm', name: 'Storm', role: 'Mage', hp: 650, atk: 56, range: 230, ai: 1.1, spd: 92, armor: 8,
    look: { body: '#3b3f8f', acc: '#7fe8ff', weapon: 'staff_storm', hat: 'spikes' },
    skill: { name: 'Chain Lightning', cd: 6, desc: 'Lightning that bounces between up to four enemies.' },
    ult: { name: 'Thunderstrike', cd: 24, desc: 'Strikes every enemy with lightning, stunning briefly.' } },
  { id: 'hexer', name: 'Hexer', role: 'Mage', hp: 700, atk: 58, range: 210, ai: 1.15, spd: 92, armor: 10,
    look: { body: '#4a2a4f', acc: '#ff5fd2', weapon: 'staff_hex', hat: 'witch' },
    skill: { name: 'Curse', cd: 6, desc: 'Curses a target: damage, and it takes +25% damage for 4s.' },
    ult: { name: 'Doom', cd: 22, desc: 'Marks an enemy; after 2.5s the mark detonates for huge damage.' } },
  { id: 'cleric', name: 'Cleric', role: 'Support', hp: 820, atk: 40, range: 200, ai: 1.2, spd: 90, armor: 15,
    look: { body: '#e9e2cf', acc: '#ffd84a', weapon: 'mace', hat: 'halo' },
    skill: { name: 'Mend', cd: 4, desc: 'Heals the most wounded ally.' },
    ult: { name: 'Sanctuary', cd: 26, desc: 'Heals all allies and cleanses their debuffs.' } },
  { id: 'bard', name: 'Bard', role: 'Support', hp: 830, atk: 42, range: 210, ai: 1.1, spd: 96, armor: 15,
    look: { body: '#b0577e', acc: '#ffe08a', weapon: 'lute', hat: 'beret' },
    skill: { name: 'Tempo', cd: 7, desc: 'Allies nearby gain speed and attack speed and heal a little.' },
    ult: { name: 'Lullaby', cd: 26, desc: 'Puts nearby enemies to sleep for 1.6s.' } },
  { id: 'warden', name: 'Warden', role: 'Support', hp: 920, atk: 45, range: 180, ai: 1.2, spd: 90, armor: 22,
    look: { body: '#5b6b4a', acc: '#9ff0ff', weapon: 'totem', hat: 'antlers' },
    skill: { name: 'Aegis', cd: 6, desc: 'Shields the most wounded ally.' },
    ult: { name: 'Bastion', cd: 26, desc: 'Makes an ally invulnerable for 2.5s and shields the team.' } },
];
export const CH: Record<string, Champ> = Object.fromEntries(CHAMPS.map(c => [c.id, c]));
