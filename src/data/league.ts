// League flavour data: names, colours, traits, tactics, facilities, sponsors.
export const FIRST = ['Kai','Rin','Jax','Milo','Sora','Nova','Zed','Ash','Luca','Ivy','Remy','Theo','Yuna','Leo','Mira','Finn','Hana','Axel','Juno','Ezra','Kian','Noa','Tess','Vik','Oren','Lux','Dax','Suki','Bram','Cleo','Niko','Rhea','Toma','Wren','Iker','Ayla','Soren','Mika','Raf','Zoe'];
export const TAGS = ['Blaze','Frosty','Vortex','Echo','Rogue','Kairos','Nyx','Saber','Pulse','Drift','Havoc','Zenith','Raven','Glint','Onyx','Ember','Tempest','Mirage','Specter','Atlas','Quill','Fang','Halo','Comet','Static','Bolt','Lynx','Riot','Sly','Titan','Wisp','Rune','Jolt','Grim','Crux','Nimbus','Viper','Torque','Kestrel','Sable','Flux','Myth','Brick','Lotus','Cinder','Hex','Volt','Shiver','Talon','Prism','Rook','Ghost','Ace','Nomad','Dune','Orbit','Pike','Sprout','Mango','Turbo'];
export const TEAM_NAMES = [
  ['Iron Wolves', 'IWV'], ['Crimson Owls', 'COW'], ['Sky Serpents', 'SKY'], ['Golden Lions', 'GLD'],
  ['Night Ravens', 'NRV'], ['Storm Giants', 'STG'], ['Jade Dragons', 'JDE'], ['Frost Bears', 'FRB'],
  ['Solar Foxes', 'SFX'], ['Void Sharks', 'VSH'], ['Ember Hawks', 'EMB'], ['Thunder Rams', 'TRM'],
];
export const TEAM_COLORS = ['#3d8bff','#ff3d5a','#2ee6a6','#ffc531','#a970ff','#ff7a2e','#22d3ee','#f472b6','#9be15d','#e2e8f0'];
export const EMBLEMS = ['wolf','star','bolt','crown','wing','flame','fang','gem'];

export const TRAITS: Record<string, string> = {
  Clutch: 'Plays 12% better in overtime and deciding games.',
  Aggressive: '+8% damage, -5% defense.',
  Anchor: '+10% defense when playing Tank or Support.',
  Sniper: '+10% damage on Marksman and Mage.',
  Playmaker: 'Skills and ultimates recharge 12% faster.',
  Duelist: '+10% damage on Fighter and Assassin.',
  Ironman: 'Loses less condition from matches and training.',
  Prodigy: 'Trains 40% faster.',
  Shotcaller: 'Teammates deal +4% damage.',
  Veteran: 'Steady: no condition penalty below 60.',
};

export interface Tactic { name: string; retreat: number; crownR: number; cap: number; desc: string }
export const TACTICS: Record<string, Tactic> = {
  balanced: { name: 'Balanced', retreat: 0.22, crownR: 200, cap: 1.0, desc: 'Fights smart and contests the Crown when it is safe.' },
  aggressive: { name: 'Aggressive', retreat: 0.13, crownR: 120, cap: 0.9, desc: 'Chases kills and rarely backs off. Higher risk, higher reward.' },
  objective: { name: 'Objective', retreat: 0.3, crownR: 320, cap: 1.3, desc: 'Plays safe, prioritises Crowns and captures them faster.' },
};

export const REG_WEEKS = 7;
export const FAC: Record<string, { name: string; icon: string; eff: (l: number) => string }> = {
  training: { name: 'Training Center', icon: 'dumbbell', eff: l => `Training gains +${(l - 1) * 30}%` },
  recovery: { name: 'Recovery Lounge', icon: 'heart', eff: l => `+${8 + l * 4} condition recovered each week` },
  analyst: { name: 'Analyst Room', icon: 'chart', eff: l => `Team deals +${l - 1}% damage${l >= 2 ? '; reveals rival comfort picks in draft' : ''}` },
  arena: { name: 'Fan Arena', icon: 'stadium', eff: l => `Fan income +${(l - 1) * 25}%, fan growth +${(l - 1) * 20}%` },
};
export const FAC_COST = [0, 0, 150, 320, 560, 900];
export const SPONSORS = ['Aurora Energy', 'Titan Gear', 'PixelPop Snacks', 'Nebula Bank', 'Quantum Cola', 'Ironclad Motors', 'Lumen Optics', 'Starlight Air', 'Vertex Chairs', 'Moonbrew Coffee'];
