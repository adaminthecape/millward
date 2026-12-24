import type { CurrencyId, CurrencyPouch, EquipmentItem } from '../types';
import { SPIRIT_STONE_SUCCESS_RATES } from './itemData';
import { rollModifiersForSlot } from './lootGenerator';

export interface CraftResult {
  consumed: boolean;
  success: boolean;
  message: string;
}

export function getSpiritStoneRate(enhancementLevel: number): number {
  if (enhancementLevel < 0 || enhancementLevel >= SPIRIT_STONE_SUCCESS_RATES.length) {
    return 0;
  }
  return SPIRIT_STONE_SUCCESS_RATES[enhancementLevel];
}

/**
 * Apply one of the 4 crafting currencies to an EquipmentItem.
 * Mutates `item` and decrements `pouch[currencyId]` when valid.
 */
export function applyCurrencyToItem(
  currencyId: CurrencyId,
  item: EquipmentItem,
  pouch: CurrencyPouch,
): CraftResult {
  if ((pouch[currencyId] ?? 0) <= 0) {
    return { consumed: false, success: false, message: 'No stones remaining.' };
  }

  switch (currencyId) {
    case 'spiritStone': {
      if (item.enhancementLevel >= 9) {
        return {
          consumed: false,
          success: false,
          message: `${item.name} is already at maximum +9!`,
        };
      }
      const rate = getSpiritStoneRate(item.enhancementLevel);
      pouch.spiritStone -= 1;
      const roll = Math.random() * 100;
      if (roll < rate) {
        item.enhancementLevel += 1;
        return {
          consumed: true,
          success: true,
          message: `Enhanced ${item.name} to +${item.enhancementLevel}! (${rate}% chance)`,
        };
      }
      return {
        consumed: true,
        success: false,
        message: `Enhancement failed (${rate}% chance). Stone lost; item unchanged.`,
      };
    }

    case 'rejuvenationStone': {
      if (item.rarity !== 'magic') {
        return {
          consumed: false,
          success: false,
          message: 'Rejuvenation Stone only works on Magic (blue) items.',
        };
      }
      pouch.rejuvenationStone -= 1;
      const modCount = Math.random() < 0.35 ? 2 : 1;
      item.modifiers = rollModifiersForSlot(
        item.slot,
        modCount,
        undefined,
        new Set(),
        item.itemLevel ?? 1,
        item.isWeapon,
        item.isWeapon,
      );
      return {
        consumed: true,
        success: true,
        message: `Rerolled Magic modifier on ${item.name}.`,
      };
    }

    case 'transmutationStone': {
      if (item.rarity !== 'rare') {
        return {
          consumed: false,
          success: false,
          message: 'Transmutation Stone only works on Rare (gold) items.',
        };
      }
      pouch.transmutationStone -= 1;
      const itemLevel = item.itemLevel ?? 1;
      const count = Math.random() < 0.3 ? 4 : 3;
      if (item.isWeapon) {
        const dmgMod = rollModifiersForSlot(item.slot, 1, 'damage', new Set(), itemLevel, true, true);
        const used = new Set(dmgMod.map((m) => m.kind));
        const rest = rollModifiersForSlot(item.slot, count - 1, undefined, used, itemLevel, true, true);
        item.modifiers = [...dmgMod, ...rest];
      } else {
        item.modifiers = rollModifiersForSlot(item.slot, count, undefined, new Set(), itemLevel, false, false);
      }
      return {
        consumed: true,
        success: true,
        message: `Rerolled Rare modifiers on ${item.name}.`,
      };
    }

    case 'prayerStone': {
      if (item.rarity === 'unique') {
        return {
          consumed: false,
          success: false,
          message: 'Unique items cannot be re-rolled.',
        };
      }
      if (!item.isWeapon) {
        return {
          consumed: false,
          success: false,
          message: 'Prayer Stone only works on Weapons (Left / Right Hand).',
        };
      }
      const damageCount = item.modifiers.filter((m) => m.category === 'damage').length;
      if (damageCount === 0) {
        return {
          consumed: false,
          success: false,
          message: 'This weapon has no damage modifiers to reroll.',
        };
      }
      pouch.prayerStone -= 1;
      const nonDamage = item.modifiers.filter((m) => m.category !== 'damage');
      const used = new Set(nonDamage.map((m) => m.kind));
      const newDamage = rollModifiersForSlot(
        item.slot,
        damageCount,
        'damage',
        used,
        item.itemLevel ?? 1,
        true,
        item.isWeapon,
      );
      item.modifiers = [...newDamage, ...nonDamage];
      return {
        consumed: true,
        success: true,
        message: `Rerolled ${damageCount} damage modifier(s) on ${item.name}.`,
      };
    }
  }
}
