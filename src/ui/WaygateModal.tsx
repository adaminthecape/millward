import { useEffect, useRef, useState } from 'react';
import { REGIONS } from '../sim/data/regions';
import type { MenuNavEvents } from '../sim/input/inputManager';
import { CURRENCY_LIST } from '../sim/items/itemData';
import { BOSS_FRAGMENT_ORDER, BOSS_FRAGMENTS } from '../sim/items/waystones';
import type { CurrencyId, UiSnapshot } from '../sim/types';
import { registerWaygateNavHandler } from './store';

type WaygateTab = 'campaign' | 'descent' | 'waystone' | 'pinnacle';
const TAB_ORDER: WaygateTab[] = ['campaign', 'descent', 'waystone', 'pinnacle'];

interface CampaignStageInfo {
  stage: number;
  regionRoman: string;
  regionName: string;
  mapName: string;
  isBoss: boolean;
  bossName?: string;
}

const CAMPAIGN_STAGES: CampaignStageInfo[] = REGIONS.flatMap((r, rIdx) => [
  {
    stage: rIdx * 2 + 1,
    regionRoman: r.roman,
    regionName: r.name,
    mapName: r.mapNames[0],
    isBoss: false,
  },
  {
    stage: rIdx * 2 + 2,
    regionRoman: r.roman,
    regionName: r.name,
    mapName: r.mapNames[1],
    isBoss: true,
    bossName: r.bossName,
  },
]);

interface WaygateModalProps {
  snapshot: UiSnapshot;
  onClose: () => void;
  onLaunchCampaign: (stage: number) => void;
  onLaunchDescent: (depth: number) => void;
  onLaunchWaystone: (waystoneId: string) => void;
  onCraftWaystone: (currencyId: CurrencyId, waystoneId: string) => void;
  onLaunchPinnacle: () => void;
}

export function WaygateModal({
  snapshot,
  onClose,
  onLaunchCampaign,
  onLaunchDescent,
  onLaunchWaystone,
  onCraftWaystone,
  onLaunchPinnacle,
}: WaygateModalProps) {
  const [tab, setTab] = useState<WaygateTab>(snapshot.waygateInitialTab);
  const [selectedStage, setSelectedStage] = useState<number>(
    Math.min(6, snapshot.campaignCleared + 1),
  );
  const [selectedDepth, setSelectedDepth] = useState<number>(
    Math.max(1, snapshot.descentBestDepth + 1),
  );
  const [selectedWsId, setSelectedWsId] = useState<string | null>(
    snapshot.waystones[0]?.id ?? null,
  );

  // Sync selected Waystone if list changes
  useEffect(() => {
    if (!snapshot.waystones.some((w) => w.id === selectedWsId)) {
      setSelectedWsId(snapshot.waystones[0]?.id ?? null);
    }
  }, [snapshot.waystones, selectedWsId]);

  // Esc key to close
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const maxUnlockedStage = Math.min(6, snapshot.campaignCleared + 1);
  const maxUnlockedDepth = snapshot.descentBestDepth + 1;
  const canSummonPinnacle =
    snapshot.bossFragments.emberCrown >= 1 &&
    snapshot.bossFragments.abyssalCore >= 1 &&
    snapshot.bossFragments.voidKey >= 1;

  // Controller navigation support (LB/RB tabs, D-Pad select, A launch, B close)
  const navRef = useRef({
    tab,
    selectedStage,
    selectedDepth,
    selectedWsId,
    maxUnlockedStage,
    maxUnlockedDepth,
    canSummonPinnacle,
    waystones: snapshot.waystones,
    onClose,
    onLaunchCampaign,
    onLaunchDescent,
    onLaunchWaystone,
    onLaunchPinnacle,
  });
  navRef.current = {
    tab,
    selectedStage,
    selectedDepth,
    selectedWsId,
    maxUnlockedStage,
    maxUnlockedDepth,
    canSummonPinnacle,
    waystones: snapshot.waystones,
    onClose,
    onLaunchCampaign,
    onLaunchDescent,
    onLaunchWaystone,
    onLaunchPinnacle,
  };

  useEffect(() => {
    const handler = (ev: MenuNavEvents) => {
      const s = navRef.current;
      if (ev.cancel) {
        s.onClose();
        return;
      }
      if (ev.lb || ev.rb) {
        const idx = TAB_ORDER.indexOf(s.tab);
        const next = TAB_ORDER[(idx + (ev.rb ? 1 : -1) + TAB_ORDER.length) % TAB_ORDER.length];
        setTab(next);
        return;
      }
      if (s.tab === 'campaign') {
        if (ev.up || ev.left) setSelectedStage((v) => Math.max(1, v - 1));
        if (ev.down || ev.right) setSelectedStage((v) => Math.min(s.maxUnlockedStage, v + 1));
        if (ev.confirm) s.onLaunchCampaign(s.selectedStage);
      } else if (s.tab === 'descent') {
        if (ev.left || ev.down) setSelectedDepth((v) => Math.max(1, v - 1));
        if (ev.right || ev.up) setSelectedDepth((v) => Math.min(s.maxUnlockedDepth, v + 1));
        if (ev.confirm) s.onLaunchDescent(s.selectedDepth);
      } else if (s.tab === 'waystone') {
        if (s.waystones.length > 0 && (ev.up || ev.down || ev.left || ev.right)) {
          const curIdx = Math.max(
            0,
            s.waystones.findIndex((w) => w.id === s.selectedWsId),
          );
          const delta = ev.down || ev.right ? 1 : -1;
          const nextWs = s.waystones[(curIdx + delta + s.waystones.length) % s.waystones.length];
          if (nextWs) setSelectedWsId(nextWs.id);
        }
        if (ev.confirm && s.selectedWsId) s.onLaunchWaystone(s.selectedWsId);
      } else if (s.tab === 'pinnacle') {
        if (ev.confirm && s.canSummonPinnacle) s.onLaunchPinnacle();
      }
    };
    registerWaygateNavHandler(handler);
    return () => registerWaygateNavHandler(null);
  }, []);

  const isGamepad = snapshot.inputMode === 'gamepad';
  const selectedWs = snapshot.waystones.find((w) => w.id === selectedWsId) ?? null;

  return (
    <div className="waygate-backdrop" onClick={onClose}>
      <div className="waygate-modal ornate-panel" onClick={(e) => e.stopPropagation()}>
        <div className="waygate-header">
          <div>
            <p className="eyebrow">THE ASHEN SANCTUARY · MAP DEVICE</p>
            <h2>The Waygate</h2>
          </div>
          <button type="button" className="inv-close-btn" onClick={onClose} title="Close">
            ✕
          </button>
        </div>

        {/* 4 Progression Mode Tabs */}
        <div className="waygate-tabs">
          <button
            type="button"
            className={`waygate-tab ${tab === 'campaign' ? 'active' : ''}`}
            onClick={() => setTab('campaign')}
          >
            Campaign Trail
            <span className="tab-sub">{snapshot.campaignCleared}/6</span>
          </button>
          <button
            type="button"
            className={`waygate-tab ${tab === 'descent' ? 'active' : ''}`}
            onClick={() => setTab('descent')}
          >
            Sunken Descent
            <span className="tab-sub">Depth {snapshot.descentBestDepth}</span>
          </button>
          <button
            type="button"
            className={`waygate-tab ${tab === 'waystone' ? 'active' : ''}`}
            onClick={() => setTab('waystone')}
          >
            Waystones
            <span className="tab-sub">{snapshot.waystones.length}</span>
          </button>
          <button
            type="button"
            className={`waygate-tab pinnacle-tab ${tab === 'pinnacle' ? 'active' : ''} ${
              canSummonPinnacle ? 'ready' : ''
            }`}
            onClick={() => setTab('pinnacle')}
          >
            Pinnacle Altar
            <span className="tab-sub">
              {Number(snapshot.bossFragments.emberCrown > 0) +
                Number(snapshot.bossFragments.abyssalCore > 0) +
                Number(snapshot.bossFragments.voidKey > 0)}
              /3
            </span>
          </button>
        </div>

        <div className="waygate-body">
          {/* === TRACK 1: CAMPAIGN TRAIL === */}
          {tab === 'campaign' && (
            <div className="track-pane">
              <p className="track-desc">
                Journey through Regions I–III. Defeating <strong>Ignis Rex</strong> at the end of
                Region III awards the{' '}
                <span style={{ color: '#fb923c' }}>♛ Ember Crown Fragment</span>.
              </p>
              <div className="campaign-grid">
                {CAMPAIGN_STAGES.map((st) => {
                  const unlocked = st.stage <= maxUnlockedStage;
                  const cleared = st.stage <= snapshot.campaignCleared;
                  const active = selectedStage === st.stage;
                  return (
                    <button
                      key={st.stage}
                      type="button"
                      disabled={!unlocked}
                      className={`campaign-card ${active ? 'selected' : ''} ${
                        cleared ? 'cleared' : ''
                      } ${!unlocked ? 'locked' : ''}`}
                      onClick={() => setSelectedStage(st.stage)}
                    >
                      <div className="cc-top">
                        <span>
                          Region {st.regionRoman} · Stage {st.stage}
                        </span>
                        {cleared && <span className="cc-badge done">Cleared</span>}
                        {!unlocked && <span className="cc-badge locked">Locked</span>}
                        {unlocked && !cleared && st.isBoss && (
                          <span className="cc-badge boss">Boss</span>
                        )}
                      </div>
                      <div className="cc-title">{st.mapName}</div>
                      <div className="cc-sub">
                        {st.isBoss ? `Boss: ${st.bossName}` : st.regionName}
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="track-actions">
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => onLaunchCampaign(selectedStage)}
                >
                  Enter Stage {selectedStage}: {CAMPAIGN_STAGES[selectedStage - 1]?.mapName}
                  <span className="btn-glyph">{isGamepad ? 'A' : 'Enter'}</span>
                </button>
              </div>
            </div>
          )}

          {/* === TRACK 2: SUNKEN DESCENT === */}
          {tab === 'descent' && (
            <div className="track-pane">
              <p className="track-desc">
                An endless subterranean delve with tighter caverns and scaling monster toughness.
                Every 5th Depth houses a <strong>Vault Boss</strong> guarding extra Ornate Caches
                and the <span style={{ color: '#2dd4bf' }}>◈ Abyssal Core Fragment</span>.
              </p>

              <div className="descent-picker ornate-panel">
                <div className="descent-depth-readout">
                  <span className="eyebrow">SELECTED DEPTH</span>
                  <div className="descent-big-num">
                    Depth {selectedDepth}
                    {selectedDepth % 5 === 0 && (
                      <span className="cc-badge boss" style={{ marginLeft: 10 }}>
                        Vault Boss
                      </span>
                    )}
                  </div>
                  <div className="descent-meta">
                    Deepest Cleared: <strong>Depth {snapshot.descentBestDepth}</strong> · Next
                    Vault Boss: <strong>Depth {Math.ceil(selectedDepth / 5) * 5}</strong>
                  </div>
                </div>

                <div className="descent-controls">
                  <button
                    type="button"
                    className="hud-small-btn"
                    onClick={() => setSelectedDepth((d) => Math.max(1, d - 1))}
                  >
                    − Depth
                  </button>
                  <button
                    type="button"
                    className="hud-small-btn"
                    onClick={() => setSelectedDepth((d) => Math.min(maxUnlockedDepth, d + 1))}
                  >
                    + Depth
                  </button>
                  <button
                    type="button"
                    className="hud-small-btn"
                    onClick={() => setSelectedDepth(maxUnlockedDepth)}
                  >
                    Deepest ({maxUnlockedDepth})
                  </button>
                </div>
              </div>

              <div className="track-actions">
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => onLaunchDescent(selectedDepth)}
                >
                  Descend to Depth {selectedDepth}
                  <span className="btn-glyph">{isGamepad ? 'A' : 'Enter'}</span>
                </button>
              </div>
            </div>
          )}

          {/* === TRACK 3: CRAFTABLE WAYSTONES === */}
          {tab === 'waystone' && (
            <div className="track-pane">
              <p className="track-desc">
                Craft itemized <strong>Waystones (T1–T16)</strong> with your Stones to juice
                modifiers and rewards. Clearing a <strong>Tier 3+ Waystone Boss</strong> drops the{' '}
                <span style={{ color: '#c084fc' }}>⚷ Void Key Fragment</span>.
              </p>

              {snapshot.craftFeedback && (
                <div
                  key={snapshot.craftFeedback.seq}
                  className={`craft-toast ${snapshot.craftFeedback.success ? 'ok' : 'fail'}`}
                >
                  {snapshot.craftFeedback.text}
                </div>
              )}

              {snapshot.waystones.length === 0 ? (
                <div className="waystone-empty">
                  No Waystones in pouch. Defeat Rare Elites, Bosses, or open Ornate Caches in
                  Campaign or Sunken Descent to find more Waystones!
                </div>
              ) : (
                <div className="waystone-layout">
                  <div className="waystone-list">
                    {snapshot.waystones.map((ws) => (
                      <button
                        key={ws.id}
                        type="button"
                        className={`ws-card rarity-${ws.rarity} ${
                          selectedWs?.id === ws.id ? 'selected' : ''
                        }`}
                        onClick={() => setSelectedWsId(ws.id)}
                      >
                        <div className="ws-card-top">
                          <span className="ws-tier">T{ws.tier}</span>
                          <span className="ws-name">{ws.name}</span>
                        </div>
                        <div className="ws-card-sub">
                          {ws.mods.length} mods · +{ws.summary.quantityBonus}% Qty · +
                          {ws.summary.currencyBonus}% Cur
                        </div>
                      </button>
                    ))}
                  </div>

                  {selectedWs && (
                    <div className={`ws-inspector ornate-panel rarity-${selectedWs.rarity}`}>
                      <div className="ws-insp-header">
                        <span className="ws-tier-lg">TIER {selectedWs.tier}</span>
                        <h3>{selectedWs.name}</h3>
                        <div className="ws-insp-region">
                          {REGIONS[selectedWs.regionIndex]?.name} · Boss Encounter
                        </div>
                      </div>

                      <div className="ws-insp-rewards">
                        <span>+{selectedWs.summary.quantityBonus}% Quantity</span>
                        <span>+{selectedWs.summary.currencyBonus}% Currency</span>
                        <span>+{selectedWs.summary.packSizeBonus}% Pack Size</span>
                      </div>

                      <div className="ws-insp-mods">
                        {selectedWs.mods.length === 0 ? (
                          <div className="ws-no-mods">
                            No modifiers (Common). Craft with a Transmutation Stone to add
                            modifiers and boost rewards!
                          </div>
                        ) : (
                          selectedWs.mods.map((m) => (
                            <div key={m.id} className={`map-mod-item cat-${m.category}`}>
                              <span className="map-mod-dot" />
                              <span>{m.label}</span>
                            </div>
                          ))
                        )}
                      </div>

                      <div className="ws-craft-bar">
                        <div className="ws-craft-title">CRAFT WAYSTONE</div>
                        <div className="ws-craft-buttons">
                          {CURRENCY_LIST.map((cur) => {
                            const count = snapshot.currencies[cur.id] ?? 0;
                            const actionLabel =
                              cur.id === 'spiritStone'
                                ? '+1 Tier'
                                : cur.id === 'transmutationStone'
                                  ? 'Forge Rare'
                                  : cur.id === 'rejuvenationStone'
                                    ? 'Reroll Mods'
                                    : 'Bless (5 Mods)';
                            return (
                              <button
                                key={cur.id}
                                type="button"
                                disabled={count <= 0}
                                className="ws-craft-btn"
                                style={{ '--cur-color': cur.color } as React.CSSProperties}
                                onClick={() => onCraftWaystone(cur.id, selectedWs.id)}
                              >
                                <span>
                                  {cur.glyph} {actionLabel}
                                </span>
                                <span className="ws-cur-cnt">{count}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <button
                        type="button"
                        className="primary-btn"
                        style={{ width: '100%', marginTop: 10 }}
                        onClick={() => onLaunchWaystone(selectedWs.id)}
                      >
                        Open Tier {selectedWs.tier} Portal
                        <span className="btn-glyph">{isGamepad ? 'A' : 'Enter'}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* === TRACK 4: PINNACLE ALTAR === */}
          {tab === 'pinnacle' && (
            <div className="track-pane">
              <p className="track-desc">
                Combine all three <strong>Boss Fragments</strong> gathered across the Campaign,
                Sunken Descent, and Waystone Portals to open{' '}
                <strong>The Sovereign&apos;s Crucible</strong> and face{' '}
                <strong style={{ color: '#fb923c' }}>The Ashen Sovereign</strong>.
              </p>

              <div className="fragment-grid">
                {BOSS_FRAGMENT_ORDER.map((fid) => {
                  const def = BOSS_FRAGMENTS[fid];
                  const count = snapshot.bossFragments[fid] ?? 0;
                  return (
                    <div
                      key={fid}
                      className={`fragment-card ornate-panel ${count > 0 ? 'owned' : 'missing'}`}
                      style={{ '--frag-color': def.color } as React.CSSProperties}
                    >
                      <div className="frag-glyph">{def.glyph}</div>
                      <div className="frag-name">{def.name}</div>
                      <div className="frag-count">Owned: {count}</div>
                      <div className="frag-source">{def.source}</div>
                    </div>
                  );
                })}
              </div>

              <div className="pinnacle-footer">
                <div className="pinnacle-trophy">
                  Ashen Sovereign Defeated: <strong>{snapshot.pinnacleClears}</strong>
                </div>
                <button
                  type="button"
                  className="primary-btn"
                  disabled={!canSummonPinnacle}
                  onClick={onLaunchPinnacle}
                >
                  {canSummonPinnacle
                    ? 'Consume 3 Fragments · Summon The Ashen Sovereign'
                    : 'Collect All 3 Boss Fragments to Summon'}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="waygate-footer-hint">
          {isGamepad ? (
            <>
              <kbd>LB/RB</kbd> Switch Track · <kbd>D-Pad</kbd> Select · <kbd>A</kbd> Open Portal ·{' '}
              <kbd>B</kbd> Close
            </>
          ) : (
            <>
              Select a track above to launch an expedition · <kbd>Esc</kbd> Close
            </>
          )}
        </div>
      </div>
    </div>
  );
}
