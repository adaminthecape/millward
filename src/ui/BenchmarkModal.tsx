import { useEffect, useRef, useState } from 'react';
import type { IsoRenderer } from '../render/isoRenderer';
import { GameEngine } from '../sim/gameEngine';
import type { InputIntent } from '../sim/types';
import {
  type AppSettings,
  type CombatParticlesSetting,
  type ResolutionScaleSetting,
  type TerrainDetailSetting,
} from '../storage/appSettings';

const BENCHMARK_DURATION_SEC = 8;

interface PerformanceMemoryLike {
  usedJSHeapSize: number;
  totalJSHeapSize: number;
}

function readJsHeapMb(): number | null {
  const perf = performance as Performance & { memory?: PerformanceMemoryLike };
  if (!perf.memory || typeof perf.memory.usedJSHeapSize !== 'number') return null;
  return perf.memory.usedJSHeapSize / (1024 * 1024);
}

interface LiveStats {
  elapsed: number;
  fps: number;
  frameMs: number;
  simMs: number;
  renderCpuMs: number;
  cpuBudgetPct: number;
  heapMb: number | null;
}

interface BenchmarkSummary {
  avgFps: number;
  low1Fps: number;
  estMaxFps: number;
  avgFrameMs: number;
  p95FrameMs: number;
  avgSimMs: number;
  avgRenderCpuMs: number;
  cpuBudgetPct: number;
  heapPeakMb: number | null;
  heapDeltaMb: number | null;
  bottleneck: 'Smooth (60+ FPS)' | 'CPU-Bound (Sim / Draw Prep)' | 'GPU / Fillrate-Bound';
  frameCount: number;
}

interface BenchmarkRunRecord {
  id: number;
  label: string;
  settings: AppSettings;
  summary: BenchmarkSummary;
}

let nextBenchRunId = 1;
const benchmarkHistory: BenchmarkRunRecord[] = [];

function formatSettingsLabel(s: AppSettings): string {
  const terrain =
    s.terrainDetail === 'base' ? 'Base' : s.terrainDetail === 'rounded' ? 'Rounded' : 'Full 3D';
  const light = s.ambientLighting ? 'Lit' : 'Unlit';
  return `${terrain} · ${s.resolutionScale} · ${s.combatParticles} · ${light}`;
}

interface BenchmarkModalProps {
  initialSettings: AppSettings;
  renderer: IsoRenderer | null;
  onActiveChange?: (active: boolean) => void;
  onApplySettings: (patch: Partial<AppSettings>) => void;
  onClose: () => void;
}

export function BenchmarkModal({
  initialSettings,
  renderer,
  onActiveChange,
  onApplySettings,
  onClose,
}: BenchmarkModalProps) {
  const [benchSettings, setBenchSettings] = useState<AppSettings>(() => ({
    ...initialSettings,
  }));
  const [runKey, setRunKey] = useState(0);
  const [phase, setPhase] = useState<'running' | 'done'>('running');
  const [live, setLive] = useState<LiveStats>({
    elapsed: 0,
    fps: 0,
    frameMs: 0,
    simMs: 0,
    renderCpuMs: 0,
    cpuBudgetPct: 0,
    heapMb: readJsHeapMb(),
  });
  const [summary, setSummary] = useState<BenchmarkSummary | null>(null);
  const [history, setHistory] = useState<BenchmarkRunRecord[]>(() => [...benchmarkHistory]);
  const [baselineId, setBaselineId] = useState<number | null>(() => benchmarkHistory[0]?.id ?? null);

  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !renderer) return;

    let cancelled = false;
    let rafId = 0;

    onActiveChange?.(true);
    renderer.attachToHost(host);
    renderer.applySettings({ ...benchSettings, soundEnabled: false });
    renderer.forceRebuildMap();

    const engine = new GameEngine();
    engine.setupBenchmarkScene();

    const frameTimes: number[] = [];
    const simTimes: number[] = [];
    const renderCpuTimes: number[] = [];
    const startHeapMb = readJsHeapMb();
    let peakHeapMb = startHeapMb;

    let lastTs = performance.now();
    let elapsed = 0;
    let uiEmitAccum = 0;

    const tick = (now: number) => {
      if (cancelled) return;
      const rawDtMs = now - lastTs;
      lastTs = now;
      const clampedDt = Math.min(0.05, Math.max(0.001, rawDtMs / 1000));
      elapsed += clampedDt;

      // Scripted combat & traversal intent
      engine.player.hp = engine.player.maxHp;
      let nearest = engine.enemies[0] ?? null;
      let bestDist = Infinity;
      for (const e of engine.enemies) {
        const d = Math.hypot(e.pos.x - engine.player.pos.x, e.pos.y - engine.player.pos.y);
        if (d < bestDist) {
          bestDist = d;
          nearest = e;
        }
      }
      const orbitAngle = elapsed * 1.15;
      const moveVec = nearest && bestDist > 5.5
        ? {
            x: (nearest.pos.x - engine.player.pos.x) / Math.max(0.01, bestDist),
            y: (nearest.pos.y - engine.player.pos.y) / Math.max(0.01, bestDist),
          }
        : { x: Math.cos(orbitAngle), y: Math.sin(orbitAngle) };

      const aimTarget = nearest ? nearest.pos : { x: engine.player.pos.x + 3, y: engine.player.pos.y };
      const intent: InputIntent = {
        mode: 'keyboard',
        gamepadConnected: false,
        gamepadName: null,
        moveVector: moveVec,
        clickMoveWorldPos: null,
        clickMoveJustPressed: false,
        aimStickVector: null,
        mouseWorldPos: aimTarget,
        standStill: false,
        skillsPressed: {
          primary: true,
          secondary: Math.floor(elapsed * 2) % 3 === 0,
          heavy: Math.floor(elapsed) % 2 === 1,
          dash: Math.floor(elapsed * 1.5) % 4 === 2,
        },
        interactPressed: false,
        interactHeld: false,
        portalEnterPressed: false,
        returnToSanctuaryPressed: false,
        toggleInventoryPressed: false,
        toggleMinimapPressed: false,
        toggleOptionsMenuPressed: false,
        zoomDelta: 0,
        zoomReset: false,
      };

      const tSim0 = performance.now();
      engine.step(clampedDt, intent);
      const simMs = performance.now() - tSim0;

      const tRen0 = performance.now();
      renderer.render(engine, clampedDt);
      renderer.renderFrameNow();
      const renderCpuMs = performance.now() - tRen0;

      if (rawDtMs > 0 && rawDtMs < 250) {
        frameTimes.push(rawDtMs);
        simTimes.push(simMs);
        renderCpuTimes.push(renderCpuMs);
      }

      const curHeap = readJsHeapMb();
      if (curHeap !== null && (peakHeapMb === null || curHeap > peakHeapMb)) {
        peakHeapMb = curHeap;
      }

      uiEmitAccum += clampedDt;
      if (uiEmitAccum >= 0.1 || elapsed >= BENCHMARK_DURATION_SEC) {
        uiEmitAccum = 0;
        const recent = frameTimes.slice(-12);
        const avgRecentMs =
          recent.length > 0 ? recent.reduce((a, b) => a + b, 0) / recent.length : rawDtMs;
        const cpuMs = simMs + renderCpuMs;
        setLive({
          elapsed: Math.min(BENCHMARK_DURATION_SEC, elapsed),
          fps: avgRecentMs > 0 ? Math.round(1000 / avgRecentMs) : 0,
          frameMs: avgRecentMs,
          simMs,
          renderCpuMs,
          cpuBudgetPct: (cpuMs / 16.667) * 100,
          heapMb: curHeap,
        });
      }

      if (elapsed >= BENCHMARK_DURATION_SEC) {
        const n = Math.max(1, frameTimes.length);
        const avgFrameMs = frameTimes.reduce((a, b) => a + b, 0) / n;
        const avgSimMs = simTimes.reduce((a, b) => a + b, 0) / n;
        const avgRenderCpuMs = renderCpuTimes.reduce((a, b) => a + b, 0) / n;
        const sorted = [...frameTimes].sort((a, b) => a - b);
        const p95FrameMs = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? avgFrameMs;
        const p99FrameMs = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))] ?? p95FrameMs;
        const avgFps = avgFrameMs > 0 ? 1000 / avgFrameMs : 0;
        const low1Fps = p99FrameMs > 0 ? 1000 / p99FrameMs : 0;
        const cpuTotal = avgSimMs + avgRenderCpuMs;
        const cpuBudgetPct = (cpuTotal / 16.667) * 100;

        const bottleneck: BenchmarkSummary['bottleneck'] =
          avgFps >= 55
            ? 'Smooth (60+ FPS)'
            : cpuTotal / Math.max(0.01, avgFrameMs) > 0.65
              ? 'CPU-Bound (Sim / Draw Prep)'
              : 'GPU / Fillrate-Bound';

        const nextSummary: BenchmarkSummary = {
          avgFps: Math.round(avgFps),
          low1Fps: Math.round(low1Fps),
          estMaxFps: Math.round(1000 / Math.max(0.05, cpuTotal)),
          avgFrameMs,
          p95FrameMs,
          avgSimMs,
          avgRenderCpuMs,
          cpuBudgetPct,
          heapPeakMb: peakHeapMb,
          heapDeltaMb:
            peakHeapMb !== null && startHeapMb !== null ? Math.max(0, peakHeapMb - startHeapMb) : null,
          bottleneck,
          frameCount: frameTimes.length,
        };
        const record: BenchmarkRunRecord = {
          id: nextBenchRunId++,
          label: formatSettingsLabel(benchSettings),
          settings: { ...benchSettings },
          summary: nextSummary,
        };
        benchmarkHistory.unshift(record);
        if (benchmarkHistory.length > 8) benchmarkHistory.pop();
        setHistory([...benchmarkHistory]);
        setBaselineId((prev) => prev ?? record.id);
        setSummary(nextSummary);
        setPhase('done');
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      renderer.applySettings(initialSettings);
      renderer.forceRebuildMap();
      renderer.restoreMainHost();
      onActiveChange?.(false);
    };
  }, [runKey, benchSettings, renderer, initialSettings, onActiveChange]);

  const restartWith = (patch: Partial<AppSettings>) => {
    setBenchSettings((prev) => ({ ...prev, ...patch }));
    setSummary(null);
    setPhase('running');
    setRunKey((k) => k + 1);
  };

  const applySettingsPatch = (s: AppSettings) => {
    onApplySettings({
      resolutionScale: s.resolutionScale,
      terrainDetail: s.terrainDetail,
      ambientLighting: s.ambientLighting,
      ambientParticles: s.ambientParticles,
      combatParticles: s.combatParticles,
      screenShake: s.screenShake,
      floatingDamageNumbers: s.floatingDamageNumbers,
      fpsCap: s.fpsCap,
    });
    onClose();
  };

  const applyTransientToApp = () => applySettingsPatch(benchSettings);

  const clearHistory = () => {
    benchmarkHistory.length = 0;
    setHistory([]);
    setBaselineId(null);
  };

  const baselineRun = history.find((r) => r.id === baselineId) ?? history[history.length - 1] ?? null;

  const progressPct = Math.min(100, (live.elapsed / BENCHMARK_DURATION_SEC) * 100);

  return (
    <div className="modal-backdrop" style={{ zIndex: 1200 }}>
      <div
        className="modal-card settings-modal"
        style={{ width: 'min(860px, 95vw)', maxHeight: '92vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2>Graphics Benchmark</h2>
            <p className="modal-subtitle">
              8-second transient simulation — does not alter saved runs or settings unless applied.
            </p>
          </div>
          <button type="button" className="hud-small-btn" onClick={onClose}>
            Close (Esc)
          </button>
        </div>

        {/* Transient Benchmark Settings */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))',
            gap: '8px',
            marginBottom: '10px',
            padding: '8px 10px',
            background: 'rgba(10, 12, 18, 0.72)',
            border: '1px solid rgba(180, 140, 75, 0.25)',
            borderRadius: '6px',
          }}
        >
          <div>
            <div style={{ fontSize: '11px', opacity: 0.75, marginBottom: '4px' }}>Terrain Detail</div>
            <div className="setting-segmented">
              {(['base', 'rounded', 'full'] as TerrainDetailSetting[]).map((v) => (
                <button
                  key={v}
                  type="button"
                  className={`seg-btn ${benchSettings.terrainDetail === v ? 'active' : ''}`}
                  onClick={() => restartWith({ terrainDetail: v })}
                >
                  {v === 'base' ? 'Base' : v === 'rounded' ? 'Rounded' : 'Full 3D'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '11px', opacity: 0.75, marginBottom: '4px' }}>Resolution</div>
            <div className="setting-segmented">
              {(['native', '1x', '0.75x'] as ResolutionScaleSetting[]).map((v) => (
                <button
                  key={v}
                  type="button"
                  className={`seg-btn ${benchSettings.resolutionScale === v ? 'active' : ''}`}
                  onClick={() => restartWith({ resolutionScale: v })}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '11px', opacity: 0.75, marginBottom: '4px' }}>Particles</div>
            <div className="setting-segmented">
              {(['full', 'reduced', 'off'] as CombatParticlesSetting[]).map((v) => (
                <button
                  key={v}
                  type="button"
                  className={`seg-btn ${benchSettings.combatParticles === v ? 'active' : ''}`}
                  onClick={() => restartWith({ combatParticles: v })}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '11px', opacity: 0.75, marginBottom: '4px' }}>Lighting</div>
            <button
              type="button"
              className={`toggle-pill ${benchSettings.ambientLighting ? 'on' : ''}`}
              onClick={() => restartWith({ ambientLighting: !benchSettings.ambientLighting })}
            >
              {benchSettings.ambientLighting ? 'On' : 'Off'}
            </button>
          </div>
        </div>

        {/* Live Benchmark Canvas + Telemetry Overlay */}
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '320px',
            borderRadius: '6px',
            overflow: 'hidden',
            border: '1px solid rgba(180, 140, 75, 0.35)',
            background: '#090b10',
          }}
        >
          <div
            ref={hostRef}
            className="canvas-host"
            style={{ width: '100%', height: '100%', position: 'relative' }}
          />

          {/* Live HUD Readout */}
          <div
            style={{
              position: 'absolute',
              top: 8,
              left: 8,
              padding: '6px 10px',
              background: 'rgba(8, 10, 16, 0.82)',
              border: '1px solid rgba(180, 140, 75, 0.35)',
              borderRadius: '5px',
              fontSize: '12px',
              lineHeight: 1.45,
              pointerEvents: 'none',
            }}
          >
            <div>
              <strong>{live.fps} FPS</strong> ({live.frameMs.toFixed(1)} ms)
            </div>
            <div>
              CPU Budget: <strong>{live.cpuBudgetPct.toFixed(0)}%</strong>{' '}
              <span style={{ opacity: 0.75 }}>
                (Sim {live.simMs.toFixed(1)}ms + Draw {live.renderCpuMs.toFixed(1)}ms)
              </span>
            </div>
            <div>
              JS Heap:{' '}
              <strong>{live.heapMb !== null ? `${live.heapMb.toFixed(1)} MB` : 'N/A'}</strong>
            </div>
          </div>

          {/* Progress Bar */}
          {phase === 'running' && (
            <div
              style={{
                position: 'absolute',
                bottom: 0,
                left: 0,
                right: 0,
                height: '5px',
                background: 'rgba(0,0,0,0.6)',
              }}
            >
              <div
                style={{
                  width: `${progressPct}%`,
                  height: '100%',
                  background: '#eab308',
                  transition: 'width 0.1s linear',
                }}
              />
            </div>
          )}
        </div>

        {/* Summary Card */}
        {phase === 'done' && summary && (
          <div
            style={{
              marginTop: '12px',
              padding: '12px',
              background: 'rgba(15, 18, 28, 0.9)',
              border: '1px solid rgba(234, 179, 8, 0.4)',
              borderRadius: '6px',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '8px',
                flexWrap: 'wrap',
                gap: '8px',
              }}
            >
              <strong style={{ fontSize: '15px', color: '#fde68a' }}>
                Summary — {summary.bottleneck}
              </strong>
              <span style={{ fontSize: '12px', opacity: 0.75 }}>
                {summary.frameCount} frames over {BENCHMARK_DURATION_SEC}s
              </span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                gap: '8px',
                fontSize: '13px',
                marginBottom: '12px',
              }}
            >
              <div>
                <div style={{ opacity: 0.7, fontSize: '11px' }}>Display / Est. Max FPS</div>
                <strong>
                  {summary.avgFps} (1% Low {summary.low1Fps}) / ~{summary.estMaxFps}
                </strong>
              </div>
              <div>
                <div style={{ opacity: 0.7, fontSize: '11px' }}>Frame / CPU Work (Sim + Draw)</div>
                <strong>
                  {summary.avgFrameMs.toFixed(1)} ms ({(summary.avgSimMs + summary.avgRenderCpuMs).toFixed(2)} ms CPU)
                </strong>
              </div>
              <div>
                <div style={{ opacity: 0.7, fontSize: '11px' }}>CPU Frame Budget (60 FPS)</div>
                <strong>
                  {summary.cpuBudgetPct.toFixed(0)}% ({(summary.avgSimMs + summary.avgRenderCpuMs).toFixed(1)} ms)
                </strong>
              </div>
              <div>
                <div style={{ opacity: 0.7, fontSize: '11px' }}>JS Heap (Peak / Delta)</div>
                <strong>
                  {summary.heapPeakMb !== null
                    ? `${summary.heapPeakMb.toFixed(1)} MB (+${(summary.heapDeltaMb ?? 0).toFixed(1)})`
                    : 'N/A (Browser restricted)'}
                </strong>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button type="button" className="hud-small-btn" onClick={() => restartWith({})}>
                Run Again
              </button>
              <button type="button" className="hud-small-btn" onClick={onClose}>
                Back to Settings
              </button>
              <button
                type="button"
                className="hud-small-btn accent-btn"
                onClick={applyTransientToApp}
              >
                Apply These Settings
              </button>
            </div>
          </div>
        )}

        {/* Run Comparison Table */}
        {history.length > 0 && (
          <div
            style={{
              marginTop: '12px',
              padding: '10px 12px',
              background: 'rgba(10, 12, 18, 0.85)',
              border: '1px solid rgba(180, 140, 75, 0.3)',
              borderRadius: '6px',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '8px',
              }}
            >
              <strong style={{ fontSize: '13px', color: '#e2e8f0' }}>
                Run Comparison ({history.length} {history.length === 1 ? 'run' : 'runs'})
              </strong>
              <button type="button" className="hud-small-btn" onClick={clearHistory}>
                Clear History
              </button>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '12px',
                  textAlign: 'left',
                }}
              >
                <thead>
                  <tr style={{ opacity: 0.7, borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
                    <th style={{ padding: '4px 6px' }}>Run</th>
                    <th style={{ padding: '4px 6px' }}>Settings</th>
                    <th style={{ padding: '4px 6px' }}>Display FPS</th>
                    <th style={{ padding: '4px 6px' }}>Est. Max</th>
                    <th style={{ padding: '4px 6px' }}>CPU ms</th>
                    <th style={{ padding: '4px 6px' }}>CPU %</th>
                    <th style={{ padding: '4px 6px' }}>Heap</th>
                    <th style={{ padding: '4px 6px', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((run) => {
                    const isBase = baselineRun?.id === run.id;
                    const fpsDelta =
                      baselineRun && !isBase ? run.summary.avgFps - baselineRun.summary.avgFps : 0;
                    const cpuMs = run.summary.avgSimMs + run.summary.avgRenderCpuMs;
                    const baseCpuMs = baselineRun
                      ? baselineRun.summary.avgSimMs + baselineRun.summary.avgRenderCpuMs
                      : cpuMs;
                    const msDelta = baselineRun && !isBase ? cpuMs - baseCpuMs : 0;
                    const estDelta =
                      baselineRun && !isBase ? run.summary.estMaxFps - baselineRun.summary.estMaxFps : 0;
                    const cpuDelta =
                      baselineRun && !isBase
                        ? run.summary.cpuBudgetPct - baselineRun.summary.cpuBudgetPct
                        : 0;
                    return (
                      <tr
                        key={run.id}
                        style={{
                          borderBottom: '1px solid rgba(255,255,255,0.06)',
                          background: isBase ? 'rgba(234, 179, 8, 0.08)' : 'transparent',
                        }}
                      >
                        <td style={{ padding: '5px 6px', whiteSpace: 'nowrap' }}>
                          #{run.id} {isBase && <span style={{ color: '#fde68a' }}>(Base)</span>}
                        </td>
                        <td style={{ padding: '5px 6px' }}>{run.label}</td>
                        <td style={{ padding: '5px 6px', whiteSpace: 'nowrap' }}>
                          <strong>{run.summary.avgFps}</strong> / {run.summary.low1Fps}
                          {!isBase && baselineRun && fpsDelta !== 0 && (
                            <span
                              style={{
                                marginLeft: '5px',
                                color: fpsDelta > 0 ? '#4ade80' : '#f87171',
                              }}
                            >
                              ({fpsDelta > 0 ? `+${fpsDelta}` : fpsDelta})
                            </span>
                          )}
                        </td>
                        <td style={{ padding: '5px 6px', whiteSpace: 'nowrap' }}>
                          ~{run.summary.estMaxFps}
                          {!isBase && baselineRun && estDelta !== 0 && (
                            <span
                              style={{
                                marginLeft: '5px',
                                color: estDelta > 0 ? '#4ade80' : '#f87171',
                              }}
                            >
                              ({estDelta > 0 ? `+${estDelta}` : estDelta})
                            </span>
                          )}
                        </td>
                        <td style={{ padding: '5px 6px', whiteSpace: 'nowrap' }}>
                          {cpuMs.toFixed(2)}
                          {!isBase && baselineRun && Math.abs(msDelta) >= 0.05 && (
                            <span
                              style={{
                                marginLeft: '5px',
                                color: msDelta < 0 ? '#4ade80' : '#f87171',
                              }}
                            >
                              ({msDelta > 0 ? `+${msDelta.toFixed(2)}` : msDelta.toFixed(2)})
                            </span>
                          )}
                        </td>
                        <td style={{ padding: '5px 6px', whiteSpace: 'nowrap' }}>
                          {run.summary.cpuBudgetPct.toFixed(0)}%
                          {!isBase && baselineRun && Math.abs(cpuDelta) >= 1 && (
                            <span
                              style={{
                                marginLeft: '5px',
                                color: cpuDelta < 0 ? '#4ade80' : '#f87171',
                              }}
                            >
                              ({cpuDelta > 0 ? `+${cpuDelta.toFixed(0)}%` : `${cpuDelta.toFixed(0)}%`})
                            </span>
                          )}
                        </td>
                        <td style={{ padding: '5px 6px', whiteSpace: 'nowrap' }}>
                          {run.summary.heapPeakMb !== null
                            ? `${run.summary.heapPeakMb.toFixed(0)} MB`
                            : 'N/A'}
                        </td>
                        <td
                          style={{
                            padding: '5px 6px',
                            textAlign: 'right',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {!isBase && (
                            <button
                              type="button"
                              className="hud-small-btn"
                              style={{ marginRight: '4px', padding: '2px 6px', fontSize: '11px' }}
                              onClick={() => setBaselineId(run.id)}
                            >
                              Baseline
                            </button>
                          )}
                          <button
                            type="button"
                            className="hud-small-btn accent-btn"
                            style={{ padding: '2px 6px', fontSize: '11px' }}
                            onClick={() => applySettingsPatch(run.settings)}
                          >
                            Apply
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
