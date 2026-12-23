import type {
  EquipmentItem,
  EquipSlot,
  GearClassId,
  ItemBaseStats,
  MaterialArchetype,
  MaterialTierId,
} from '../types';

export interface MaterialPalette {
  /** Highlight / bevel edge */
  light: string;
  /** Primary flat-shaded body color */
  mid: string;
  /** Shaded facet / recess */
  dark: string;
  /** Secondary trim, stud, or gem highlight */
  trim: string;
}

export interface MaterialTierDefinition {
  id: MaterialTierId;
  archetype: MaterialArchetype;
  tier: 1 | 2 | 3 | 4 | 5 | 6;
  /** Single-word, bulk-rename-safe original material name */
  name: string;
  minItemLevel: number;
  statMult: number;
  palette: MaterialPalette;
}

/**
 * 2003-era RuneScape-inspired 6-tier material progression using original,
 * bulk-rename-safe names across Metal, Hide, Weave, Wood, and Gem archetypes.
 */
export const MATERIAL_TIERS: Record<MaterialTierId, MaterialTierDefinition> = {
  // Heavy Metal Armor & Melee Weapons (Bronze -> Iron -> Steel -> Mithril -> Adamant -> Rune)
  metal_t1: {
    id: 'metal_t1',
    archetype: 'metal',
    tier: 1,
    name: 'Cuprite',
    minItemLevel: 1,
    statMult: 1.0,
    palette: { light: '#d99a64', mid: '#a86535', dark: '#663818', trim: '#e8c18b' },
  },
  metal_t2: {
    id: 'metal_t2',
    archetype: 'metal',
    tier: 2,
    name: 'Bogiron',
    minItemLevel: 10,
    statMult: 1.16,
    palette: { light: '#9ca3af', mid: '#6b7280', dark: '#3f4550', trim: '#cbd5e1' },
  },
  metal_t3: {
    id: 'metal_t3',
    archetype: 'metal',
    tier: 3,
    name: 'Coldforged',
    minItemLevel: 22,
    statMult: 1.34,
    palette: { light: '#e2e8f0', mid: '#a6b1bf', dark: '#636f7d', trim: '#f8fafc' },
  },
  metal_t4: {
    id: 'metal_t4',
    archetype: 'metal',
    tier: 4,
    name: 'Cobaltite',
    minItemLevel: 36,
    statMult: 1.54,
    palette: { light: '#7588d4', mid: '#4859a6', dark: '#293366', trim: '#a5b4fc' },
  },
  metal_t5: {
    id: 'metal_t5',
    archetype: 'metal',
    tier: 5,
    name: 'Viridian',
    minItemLevel: 52,
    statMult: 1.76,
    palette: { light: '#63a880', mid: '#3b7556', dark: '#1f4531', trim: '#86efac' },
  },
  metal_t6: {
    id: 'metal_t6',
    archetype: 'metal',
    tier: 6,
    name: 'Aetherite',
    minItemLevel: 68,
    statMult: 2.0,
    palette: { light: '#7ad8e8', mid: '#44a8ba', dark: '#236370', trim: '#cffafe' },
  },

  // Ranged Leather & Scaled Hide (Leather -> Hard Leather -> Studded -> Green/Blue/Black Hide)
  hide_t1: {
    id: 'hide_t1',
    archetype: 'hide',
    tier: 1,
    name: 'Rawhide',
    minItemLevel: 1,
    statMult: 1.0,
    palette: { light: '#c48f5c', mid: '#966238', dark: '#5e391c', trim: '#d9b084' },
  },
  hide_t2: {
    id: 'hide_t2',
    archetype: 'hide',
    tier: 2,
    name: 'Boilhide',
    minItemLevel: 10,
    statMult: 1.16,
    palette: { light: '#996444', mid: '#6e4228', dark: '#422515', trim: '#b88a68' },
  },
  hide_t3: {
    id: 'hide_t3',
    archetype: 'hide',
    tier: 3,
    name: 'Rivethide',
    minItemLevel: 22,
    statMult: 1.34,
    palette: { light: '#7a6354', mid: '#524136', dark: '#30241d', trim: '#cbd5e1' },
  },
  hide_t4: {
    id: 'hide_t4',
    archetype: 'hide',
    tier: 4,
    name: 'Mossscale',
    minItemLevel: 36,
    statMult: 1.54,
    palette: { light: '#4e965f', mid: '#2f6b3e', dark: '#1a4024', trim: '#86efac' },
  },
  hide_t5: {
    id: 'hide_t5',
    archetype: 'hide',
    tier: 5,
    name: 'Frostscale',
    minItemLevel: 52,
    statMult: 1.76,
    palette: { light: '#5a8ec2', mid: '#36618a', dark: '#1e3a54', trim: '#93c5fd' },
  },
  hide_t6: {
    id: 'hide_t6',
    archetype: 'hide',
    tier: 6,
    name: 'Cinderscale',
    minItemLevel: 68,
    statMult: 2.0,
    palette: { light: '#574e59', mid: '#352f38', dark: '#1b171f', trim: '#f87171' },
  },

  // Magic Robes & Weave (Wizard -> Dusk -> Mystic -> Bark -> Star -> Astral)
  weave_t1: {
    id: 'weave_t1',
    archetype: 'weave',
    tier: 1,
    name: 'Loomcloth',
    minItemLevel: 1,
    statMult: 1.0,
    palette: { light: '#687fa8', mid: '#45587a', dark: '#27334a', trim: '#cbd5e1' },
  },
  weave_t2: {
    id: 'weave_t2',
    archetype: 'weave',
    tier: 2,
    name: 'Duskweave',
    minItemLevel: 10,
    statMult: 1.16,
    palette: { light: '#6458a3', mid: '#3e3570', dark: '#231d42', trim: '#c4b5fd' },
  },
  weave_t3: {
    id: 'weave_t3',
    archetype: 'weave',
    tier: 3,
    name: 'Runesilk',
    minItemLevel: 22,
    statMult: 1.34,
    palette: { light: '#995cad', mid: '#6b3a7d', dark: '#3e1f4a', trim: '#f0abfc' },
  },
  weave_t4: {
    id: 'weave_t4',
    archetype: 'weave',
    tier: 4,
    name: 'Blightbark',
    minItemLevel: 36,
    statMult: 1.54,
    palette: { light: '#877059', mid: '#5c4a38', dark: '#362a1f', trim: '#5eead4' },
  },
  weave_t5: {
    id: 'weave_t5',
    archetype: 'weave',
    tier: 5,
    name: 'Starcloth',
    minItemLevel: 52,
    statMult: 1.76,
    palette: { light: '#47619c', mid: '#263863', dark: '#141e38', trim: '#e2e8f0' },
  },
  weave_t6: {
    id: 'weave_t6',
    archetype: 'weave',
    tier: 6,
    name: 'Astralweave',
    minItemLevel: 68,
    statMult: 2.0,
    palette: { light: '#73b8c2', mid: '#458591', dark: '#234c54', trim: '#fde047' },
  },

  // Bows & Staves Wood Tiers
  wood_t1: {
    id: 'wood_t1',
    archetype: 'wood',
    tier: 1,
    name: 'Ashbark',
    minItemLevel: 1,
    statMult: 1.0,
    palette: { light: '#c79965', mid: '#94683b', dark: '#5c3c1d', trim: '#e2c89c' },
  },
  wood_t2: {
    id: 'wood_t2',
    archetype: 'wood',
    tier: 2,
    name: 'Yewgrain',
    minItemLevel: 10,
    statMult: 1.16,
    palette: { light: '#ad6d45', mid: '#7d4627', dark: '#4a2612', trim: '#f59e0b' },
  },
  wood_t3: {
    id: 'wood_t3',
    archetype: 'wood',
    tier: 3,
    name: 'Ironbough',
    minItemLevel: 22,
    statMult: 1.34,
    palette: { light: '#8c837a', mid: '#5e5750', dark: '#36312d', trim: '#cbd5e1' },
  },
  wood_t4: {
    id: 'wood_t4',
    archetype: 'wood',
    tier: 4,
    name: 'Gloomwood',
    minItemLevel: 36,
    statMult: 1.54,
    palette: { light: '#69567d', mid: '#453554', dark: '#261b30', trim: '#a78bfa' },
  },
  wood_t5: {
    id: 'wood_t5',
    archetype: 'wood',
    tier: 5,
    name: 'Eldergrove',
    minItemLevel: 52,
    statMult: 1.76,
    palette: { light: '#5e9670', mid: '#3a6949', dark: '#1e3b28', trim: '#86efac' },
  },
  wood_t6: {
    id: 'wood_t6',
    archetype: 'wood',
    tier: 6,
    name: 'Aetherwood',
    minItemLevel: 68,
    statMult: 2.0,
    palette: { light: '#75c4cf', mid: '#3f8a96', dark: '#1e4d57', trim: '#fde047' },
  },

  // Rings & Amulets Gem Tiers
  gem_t1: {
    id: 'gem_t1',
    archetype: 'gem',
    tier: 1,
    name: 'Sunstone',
    minItemLevel: 1,
    statMult: 1.0,
    palette: { light: '#fcd34d', mid: '#d97706', dark: '#78350f', trim: '#d4a64a' },
  },
  gem_t2: {
    id: 'gem_t2',
    archetype: 'gem',
    tier: 2,
    name: 'Lazuli',
    minItemLevel: 10,
    statMult: 1.16,
    palette: { light: '#60a5fa', mid: '#2563eb', dark: '#1e3a8a', trim: '#e2c16b' },
  },
  gem_t3: {
    id: 'gem_t3',
    archetype: 'gem',
    tier: 3,
    name: 'Malachite',
    minItemLevel: 22,
    statMult: 1.34,
    palette: { light: '#4ade80', mid: '#16a34a', dark: '#14532d', trim: '#e2c16b' },
  },
  gem_t4: {
    id: 'gem_t4',
    archetype: 'gem',
    tier: 4,
    name: 'Bloodstone',
    minItemLevel: 36,
    statMult: 1.54,
    palette: { light: '#f87171', mid: '#dc2626', dark: '#7f1d1d', trim: '#facc15' },
  },
  gem_t5: {
    id: 'gem_t5',
    archetype: 'gem',
    tier: 5,
    name: 'Moonquartz',
    minItemLevel: 52,
    statMult: 1.76,
    palette: { light: '#f8fafc', mid: '#cbd5e1', dark: '#64748b', trim: '#facc15' },
  },
  gem_t6: {
    id: 'gem_t6',
    archetype: 'gem',
    tier: 6,
    name: 'Voidshard',
    minItemLevel: 68,
    statMult: 2.0,
    palette: { light: '#c084fc', mid: '#7e22ce', dark: '#3b0764', trim: '#fde047' },
  },
};

export const TIERS_BY_ARCHETYPE: Record<MaterialArchetype, MaterialTierDefinition[]> = {
  metal: [
    MATERIAL_TIERS.metal_t1,
    MATERIAL_TIERS.metal_t2,
    MATERIAL_TIERS.metal_t3,
    MATERIAL_TIERS.metal_t4,
    MATERIAL_TIERS.metal_t5,
    MATERIAL_TIERS.metal_t6,
  ],
  hide: [
    MATERIAL_TIERS.hide_t1,
    MATERIAL_TIERS.hide_t2,
    MATERIAL_TIERS.hide_t3,
    MATERIAL_TIERS.hide_t4,
    MATERIAL_TIERS.hide_t5,
    MATERIAL_TIERS.hide_t6,
  ],
  weave: [
    MATERIAL_TIERS.weave_t1,
    MATERIAL_TIERS.weave_t2,
    MATERIAL_TIERS.weave_t3,
    MATERIAL_TIERS.weave_t4,
    MATERIAL_TIERS.weave_t5,
    MATERIAL_TIERS.weave_t6,
  ],
  wood: [
    MATERIAL_TIERS.wood_t1,
    MATERIAL_TIERS.wood_t2,
    MATERIAL_TIERS.wood_t3,
    MATERIAL_TIERS.wood_t4,
    MATERIAL_TIERS.wood_t5,
    MATERIAL_TIERS.wood_t6,
  ],
  gem: [
    MATERIAL_TIERS.gem_t1,
    MATERIAL_TIERS.gem_t2,
    MATERIAL_TIERS.gem_t3,
    MATERIAL_TIERS.gem_t4,
    MATERIAL_TIERS.gem_t5,
    MATERIAL_TIERS.gem_t6,
  ],
};

export interface GearClassDefinition {
  id: GearClassId;
  label: string;
  slot: EquipSlot;
  archetype: MaterialArchetype;
  isWeapon: boolean;
  iconGlyph: string;
  baseStats: ItemBaseStats;
}

export const GEAR_CLASS_LIST: GearClassDefinition[] = [
  // Helmets
  { id: 'med_helm', label: 'Med Helm', slot: 'helmet', archetype: 'metal', isWeapon: false, iconGlyph: '🪖', baseStats: { maxHp: 14, armor: 7 } },
  { id: 'full_helm', label: 'Full Helm', slot: 'helmet', archetype: 'metal', isWeapon: false, iconGlyph: '🪖', baseStats: { maxHp: 18, armor: 9 } },
  { id: 'coif', label: 'Coif', slot: 'helmet', archetype: 'hide', isWeapon: false, iconGlyph: '🪖', baseStats: { maxHp: 13, armor: 5, power: 3 } },
  { id: 'cowl', label: 'Cowl', slot: 'helmet', archetype: 'weave', isWeapon: false, iconGlyph: '🪖', baseStats: { maxHp: 11, armor: 4, power: 4 } },

  // Body
  { id: 'chainbody', label: 'Chainbody', slot: 'body', archetype: 'metal', isWeapon: false, iconGlyph: '🦺', baseStats: { maxHp: 26, armor: 12 } },
  { id: 'platebody', label: 'Platebody', slot: 'body', archetype: 'metal', isWeapon: false, iconGlyph: '🦺', baseStats: { maxHp: 32, armor: 15 } },
  { id: 'jerkin', label: 'Jerkin', slot: 'body', archetype: 'hide', isWeapon: false, iconGlyph: '🦺', baseStats: { maxHp: 24, armor: 10, power: 4 } },
  { id: 'robe_top', label: 'Robe Top', slot: 'body', archetype: 'weave', isWeapon: false, iconGlyph: '🦺', baseStats: { maxHp: 20, armor: 7, power: 6 } },

  // Legs
  { id: 'platelegs', label: 'Platelegs', slot: 'pants', archetype: 'metal', isWeapon: false, iconGlyph: '👖', baseStats: { maxHp: 20, armor: 10 } },
  { id: 'chaps', label: 'Chaps', slot: 'pants', archetype: 'hide', isWeapon: false, iconGlyph: '👖', baseStats: { maxHp: 14, armor: 7, moveSpeed: 0.25 } },
  { id: 'robe_bottoms', label: 'Robe Bottoms', slot: 'pants', archetype: 'weave', isWeapon: false, iconGlyph: '👖', baseStats: { maxHp: 13, armor: 5, power: 4 } },

  // Gloves
  { id: 'gauntlets', label: 'Gauntlets', slot: 'gloves', archetype: 'metal', isWeapon: false, iconGlyph: '🧤', baseStats: { armor: 7, power: 4 } },
  { id: 'vambraces', label: 'Vambraces', slot: 'gloves', archetype: 'hide', isWeapon: false, iconGlyph: '🧤', baseStats: { armor: 5, power: 4, attackSpeed: 0.04 } },
  { id: 'wraps', label: 'Wraps', slot: 'gloves', archetype: 'weave', isWeapon: false, iconGlyph: '🧤', baseStats: { maxHp: 10, power: 5 } },

  // Boots
  { id: 'sabatons', label: 'Sabatons', slot: 'boots', archetype: 'metal', isWeapon: false, iconGlyph: '🥾', baseStats: { maxHp: 14, armor: 10, moveSpeed: 0.25 } },
  { id: 'treads', label: 'Treads', slot: 'boots', archetype: 'hide', isWeapon: false, iconGlyph: '🥾', baseStats: { armor: 6, moveSpeed: 0.45 } },
  { id: 'slippers', label: 'Slippers', slot: 'boots', archetype: 'weave', isWeapon: false, iconGlyph: '🥾', baseStats: { maxHp: 8, power: 4, moveSpeed: 0.35 } },

  // Left Hand (Weapons)
  { id: 'scimitar', label: 'Scimitar', slot: 'leftHand', archetype: 'metal', isWeapon: true, iconGlyph: '⚔', baseStats: { power: 8, attackSpeed: 0.08 } },
  { id: 'longsword', label: 'Longsword', slot: 'leftHand', archetype: 'metal', isWeapon: true, iconGlyph: '⚔', baseStats: { power: 9 } },
  { id: 'battleaxe', label: 'Battleaxe', slot: 'leftHand', archetype: 'metal', isWeapon: true, iconGlyph: '⚔', baseStats: { power: 11 } },
  { id: 'shortbow', label: 'Shortbow', slot: 'leftHand', archetype: 'wood', isWeapon: true, iconGlyph: '🏹', baseStats: { power: 8, attackSpeed: 0.1 } },
  { id: 'longbow', label: 'Longbow', slot: 'leftHand', archetype: 'wood', isWeapon: true, iconGlyph: '🏹', baseStats: { power: 10, attackSpeed: 0.04 } },
  { id: 'battlestaff', label: 'Battlestaff', slot: 'leftHand', archetype: 'wood', isWeapon: true, iconGlyph: '🪄', baseStats: { power: 10 } },

  // Right Hand (Offhand)
  { id: 'kite_shield', label: 'Kite Shield', slot: 'rightHand', archetype: 'metal', isWeapon: false, iconGlyph: '🛡', baseStats: { maxHp: 22, armor: 12 } },
  { id: 'sq_shield', label: 'Sq Shield', slot: 'rightHand', archetype: 'metal', isWeapon: false, iconGlyph: '🛡', baseStats: { maxHp: 16, armor: 10, power: 3 } },
  { id: 'quiver', label: 'Quiver', slot: 'rightHand', archetype: 'hide', isWeapon: true, iconGlyph: '🗡', baseStats: { power: 7, attackSpeed: 0.06 } },
  { id: 'spellbook', label: 'Spellbook', slot: 'rightHand', archetype: 'weave', isWeapon: true, iconGlyph: '🔮', baseStats: { power: 8 } },

  // Jewelry
  { id: 'signet', label: 'Signet', slot: 'ring', archetype: 'gem', isWeapon: false, iconGlyph: '💍', baseStats: { maxHp: 10, power: 3 } },
  { id: 'amulet', label: 'Amulet', slot: 'amulet', archetype: 'gem', isWeapon: false, iconGlyph: '📿', baseStats: { maxHp: 14, power: 4 } },
];

/**
 * Fallback visual resolver for legacy saved items that predate `gearClass` / `materialTier`.
 */
export function resolveGearVisuals(item: EquipmentItem): {
  gearClass: GearClassId;
  materialTier: MaterialTierId;
  palette: MaterialPalette;
} {
  if (item.gearClass && item.materialTier && MATERIAL_TIERS[item.materialTier]) {
    return {
      gearClass: item.gearClass,
      materialTier: item.materialTier,
      palette: MATERIAL_TIERS[item.materialTier].palette,
    };
  }

  const bt = item.baseType.toLowerCase();
  let gearClass: GearClassId = item.gearClass ?? 'longsword';
  let archetype: MaterialArchetype = 'metal';

  if (!item.gearClass) {
    if (item.name.includes('Crown') || item.iconGlyph === '👑') {
      gearClass = 'crown';
      archetype = 'metal';
    } else if (bt.includes('longbow')) {
      gearClass = 'longbow';
      archetype = 'wood';
    } else if (bt.includes('bow') || item.iconGlyph === '🏹') {
      gearClass = 'shortbow';
      archetype = 'wood';
    } else if (bt.includes('staff') || bt.includes('wand') || item.iconGlyph === '🪄') {
      gearClass = 'battlestaff';
      archetype = 'wood';
    } else if (bt.includes('focus') || bt.includes('book') || item.iconGlyph === '🔮') {
      gearClass = 'spellbook';
      archetype = 'weave';
    } else if (bt.includes('quiver') || item.iconGlyph === '🗡') {
      gearClass = 'quiver';
      archetype = 'hide';
    } else if (bt.includes('buckler') || bt.includes('shield') || item.iconGlyph === '🛡') {
      gearClass = bt.includes('sq') ? 'sq_shield' : 'kite_shield';
      archetype = 'metal';
    } else if (bt.includes('scimitar')) {
      gearClass = 'scimitar';
      archetype = 'metal';
    } else if (bt.includes('axe')) {
      gearClass = 'battleaxe';
      archetype = 'metal';
    } else if (item.slot === 'leftHand') {
      gearClass = 'longsword';
      archetype = 'metal';
    } else if (item.slot === 'helmet') {
      gearClass = bt.includes('hood') || bt.includes('cowl') ? 'cowl' : bt.includes('coif') ? 'coif' : 'full_helm';
      archetype = gearClass === 'cowl' ? 'weave' : gearClass === 'coif' ? 'hide' : 'metal';
    } else if (item.slot === 'body') {
      gearClass = bt.includes('robe') ? 'robe_top' : bt.includes('jerkin') ? 'jerkin' : 'platebody';
      archetype = gearClass === 'robe_top' ? 'weave' : gearClass === 'jerkin' ? 'hide' : 'metal';
    } else if (item.slot === 'pants') {
      gearClass = bt.includes('legging') || bt.includes('chaps') ? 'chaps' : bt.includes('robe') ? 'robe_bottoms' : 'platelegs';
      archetype = gearClass === 'chaps' ? 'hide' : gearClass === 'robe_bottoms' ? 'weave' : 'metal';
    } else if (item.slot === 'gloves') {
      gearClass = bt.includes('wrap') || bt.includes('silk') ? 'wraps' : bt.includes('vambrace') ? 'vambraces' : 'gauntlets';
      archetype = gearClass === 'wraps' ? 'weave' : gearClass === 'vambraces' ? 'hide' : 'metal';
    } else if (item.slot === 'boots') {
      gearClass = bt.includes('strider') || bt.includes('tread') ? 'treads' : bt.includes('slipper') ? 'slippers' : 'sabatons';
      archetype = gearClass === 'treads' ? 'hide' : gearClass === 'slippers' ? 'weave' : 'metal';
    } else if (item.slot === 'ring') {
      gearClass = 'signet';
      archetype = 'gem';
    } else {
      gearClass = 'amulet';
      archetype = 'gem';
    }
  } else {
    const found = GEAR_CLASS_LIST.find((g) => g.id === gearClass);
    archetype = found?.archetype ?? 'metal';
  }

  let materialTier = item.materialTier;
  if (!materialTier) {
    const ilvl = item.itemLevel ?? 1;
    const tiers = TIERS_BY_ARCHETYPE[archetype];
    let picked = tiers[0];
    for (const t of tiers) {
      if (ilvl >= t.minItemLevel) picked = t;
    }
    materialTier = picked.id;
  }

  return {
    gearClass,
    materialTier,
    palette: MATERIAL_TIERS[materialTier].palette,
  };
}
