import type { OverworldZoneId, QuestId, QuestProgressMap, Vec2 } from '../types';

export interface QuestDefinition {
  id: QuestId;
  title: string;
  giverNpcId: string;
  giverName: string;
  giverLocation: string;
  targetCount: number;
  summary: string;
  objectiveText: string;
  rewardSummary: string;
  acceptLines: string[];
  progressLines: string[];
  completeLines: string[];
}

export const QUEST_LIST: QuestDefinition[] = [
  {
    id: 'stolen_millstone',
    title: 'The Stolen Millstone',
    giverNpcId: 'npc-mara-innkeeper',
    giverName: 'Innkeeper Mara',
    giverLocation: 'Hearth & Hound Inn (Havenbrook)',
    targetCount: 1,
    summary:
      'Captain Morrik raided Havenbrook before the Ashfall and hauled off the village’s enchanted millstone to Old Millwatch.',
    objectiveText: 'Defeat Captain Morrik, Ironclad in Old Millwatch (East)',
    rewardSummary: 'Millward Signet (Unique Ring) · 3 Spirit Stones · 220 XP',
    acceptLines: [
      'Bless you! Captain Morrik holds the southeastern yard of Old Millwatch, past Whispering Woods.',
      'Bring back that runed millstone and I have an old family signet with your name on it.',
    ],
    progressLines: [
      'No luck with Captain Morrik yet? Head east through Whispering Woods until the grass turns to old stone.',
    ],
    completeLines: [
      'You actually brought it back! The whole village will be grinding grain by sundown.',
      'Take this Millward Signet and these Spirit Stones—you’ve earned a permanent seat by my hearth.',
    ],
  },
  {
    id: 'mistfen_remedies',
    title: 'Mistfen Remedies',
    giverNpcId: 'npc-maren-healer',
    giverName: 'Sister Maren',
    giverLocation: 'Apothecary (Havenbrook)',
    targetCount: 6,
    summary:
      'Sister Maren needs fresh glow-moss spores from Mistfen Bog, but the marsh creatures swarm anyone who steps onto the boardwalks.',
    objectiveText: 'Slay 6 creatures in Mistfen Bog (West) to gather Glow-Moss',
    rewardSummary: 'Permanent +35% Out-of-Combat Regen · 2 Prayer Stones · 180 XP',
    acceptLines: [
      'Thank you kindly! Cross the west road into Mistfen Bog and thin out six of the bog creatures so I can harvest their glow-moss.',
    ],
    progressLines: [
      'The mist in the western bog is thick today—bring back six samples of glow-moss whenever you are able.',
    ],
    completeLines: [
      'Marvelous—still shimmering with bog-light! Drink a draught of this tonic; it will mend your wounds faster whenever you rest between fights.',
    ],
  },
  {
    id: 'watchmans_ledger',
    title: "The Watchman's Ledger",
    giverNpcId: 'npc-alden-ranger',
    giverName: 'Alden',
    giverLocation: 'Old Millwatch Gate',
    targetCount: 1,
    summary:
      'When Old Millwatch fell, Alden left his garrison ledger locked inside the supply cache in the ruined watchtower.',
    objectiveText: 'Enter the Millwatch Watchtower & open the supply cache inside',
    rewardSummary: '2 Transmutation Stones · 2 Rejuvenation Stones · 200 XP',
    acceptLines: [
      'The old slate-roofed watchtower stands just northeast of my campfire. Step right through the southern doorway and crack open the chest inside.',
    ],
    progressLines: [
      'The ledger is still inside the Millwatch Watchtower—just walk right through the doorway to see inside.',
    ],
    completeLines: [
      'Ha! Every patrol log and cellar cipher, dry as bone. Take these stones from my pack—you’ve done the old Watch proud.',
    ],
  },
  {
    id: 'echoes_of_cragspire',
    title: 'Echoes of Cragspire',
    giverNpcId: 'npc-rowan-havenbrook',
    giverName: 'Rowan',
    giverLocation: 'Havenbrook Square',
    targetCount: 1,
    summary:
      'Varkor, Cragbreaker has claimed the eastern overlook of Cragspire Pass, cutting off scouts from the Obsidian Vault.',
    objectiveText: 'Defeat Varkor, Cragbreaker in Cragspire Pass (North)',
    rewardSummary: 'Tier 3 Rare Waystone · 3 Spirit Stones · 320 XP',
    acceptLines: [
      'Take the north road out of Havenbrook and follow the switchbacks up Cragspire Pass. Varkor holds the eastern ridge.',
    ],
    progressLines: [
      'Varkor still prowls the eastern cliffs of Cragspire Pass. Watch his heavy slam!',
    ],
    completeLines: [
      'Varkor is down? That clears the whole highland ridge! Here—take this Tier 3 Waystone we recovered from the summit.',
    ],
  },
];

export const QUEST_BY_ID: Record<QuestId, QuestDefinition> = Object.fromEntries(
  QUEST_LIST.map((q) => [q.id, q]),
) as Record<QuestId, QuestDefinition>;

export function getQuestForNpc(npcId: string): QuestDefinition | null {
  return QUEST_LIST.find((q) => q.giverNpcId === npcId) ?? null;
}

export function getQuestStatus(progress: QuestProgressMap, id: QuestId) {
  return progress[id]?.status ?? 'available';
}

export interface QuestWayfindingMeta {
  objectiveZoneId: OverworldZoneId;
  objectivePos: Vec2;
  turnInZoneId: OverworldZoneId;
}

export const QUEST_WAYFINDING: Record<QuestId, QuestWayfindingMeta> = {
  stolen_millstone: {
    objectiveZoneId: 'ruined_watchpost',
    objectivePos: { x: 236.0, y: 130.0 },
    turnInZoneId: 'havenbrook',
  },
  mistfen_remedies: {
    objectiveZoneId: 'mistfen_bog',
    objectivePos: { x: 42.0, y: 108.0 },
    turnInZoneId: 'havenbrook',
  },
  watchmans_ledger: {
    objectiveZoneId: 'ruined_watchpost',
    objectivePos: { x: 224.0, y: 91.5 },
    turnInZoneId: 'ruined_watchpost',
  },
  echoes_of_cragspire: {
    objectiveZoneId: 'cragspire_pass',
    objectivePos: { x: 136.0, y: 42.0 },
    turnInZoneId: 'havenbrook',
  },
};

export interface BountyWayfindingMeta {
  id: string;
  name: string;
  zoneId: OverworldZoneId;
  pos: Vec2;
}

export const BOUNTY_WAYFINDING: BountyWayfindingMeta[] = [
  {
    id: 'bounty-grimfang',
    name: 'Grimfang, Timberstalker',
    zoneId: 'ashwood_road',
    pos: { x: 184.0, y: 131.0 },
  },
  {
    id: 'bounty-morrik',
    name: 'Captain Morrik, Ironclad',
    zoneId: 'ruined_watchpost',
    pos: { x: 236.0, y: 130.0 },
  },
  {
    id: 'bounty-vex',
    name: 'Broodmother Vex',
    zoneId: 'mistfen_bog',
    pos: { x: 20.0, y: 130.0 },
  },
  {
    id: 'bounty-kaelgor',
    name: 'Kaelgor, Runestone Colossus',
    zoneId: 'sunken_causeway',
    pos: { x: 116.0, y: 184.0 },
  },
  {
    id: 'bounty-varkor',
    name: 'Varkor, Cragbreaker',
    zoneId: 'cragspire_pass',
    pos: { x: 136.0, y: 42.0 },
  },
];
