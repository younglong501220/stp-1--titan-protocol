import { gamePause } from './pauseControl';
import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Crosshair,
  Orbit,
  RotateCcw,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { createSpt1GameEngine, Spt1GameController } from './game/engine';
import { BannerState, HudSnapshot, TIER_LABELS } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  hp: 100,
  maxHp: 100,
  score: 0,
  wave: 1,
  tier: 1,
  maxTierReached: 1,
  overclockEnergy: 0,
  overclockThreshold: 100,
  autoAim: true,
  orbitalCooldown: 0,
  orbitalMaxCooldown: 16,
  audioEnabled: true,
  gameOver: false,
  bossActive: false,
  bossHpPct: 100,
  comboCount: 0,
  comboMultiplier: 1,
  comboTimer: 0,
  comboMaxTimer: 3.0,
};

const INITIAL_BANNER: BannerState = {
  title: '',
  subtitle: '',
  tone: 'cyan',
  visible: false,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<Spt1GameController | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [banner, setBanner] = useState<BannerState>(INITIAL_BANNER);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const controller = createSpt1GameEngine(mount, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onBanner: (nextBanner) => setBanner(nextBanner),
      onWebglError: (msg) => setWebglError(msg),
    });

    controllerRef.current = controller;

    // 暫停鈕、P／Esc、切換分頁自動暫停（遊戲結束時不顯示）
    const unmountPause = gamePause.mount({
      canPause: () => !controller.isGameOver(),
    });

    return () => {
      unmountPause();
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onKeyToggleDock = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'h') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyToggleDock);
    return () => window.removeEventListener('keydown', onKeyToggleDock);
  }, []);

  const hpPct = Math.max(0, Math.round((hud.hp / hud.maxHp) * 100));
  const ocPct =
    hud.tier >= 3 ? 100 : Math.min(100, (hud.overclockEnergy / hud.overclockThreshold) * 100);
  const comboPct =
    hud.comboMaxTimer > 0
      ? Math.max(0, Math.min(100, (hud.comboTimer / hud.comboMaxTimer) * 100))
      : 0;
  const comboToneClass =
    hud.comboMultiplier === 8
      ? 'text-[#ff6a00]'
      : hud.comboMultiplier === 4
        ? 'text-[#ffbe2e]'
        : hud.comboMultiplier === 2
          ? 'text-[#00f0ff]'
          : 'text-[#e6fbff]';

  let upgradeLabel = '緊急換裝 Mk.II (500分)';
  let upgradeDisabled = hud.score < 500 || hud.gameOver;
  if (hud.tier === 2) {
    upgradeLabel = '終極進化 Mk.III (1200分)';
    upgradeDisabled = hud.score < 1200 || hud.gameOver;
  } else if (hud.tier === 3) {
    upgradeLabel = '泰坦修復+超載 (600分)';
    upgradeDisabled = hud.score < 600 || hud.gameOver;
  }

  const orbitalDisabled = hud.orbitalCooldown > 0 || hud.gameOver;
  const orbitalLabel =
    hud.orbitalCooldown > 0
      ? `衛星充能 (${hud.orbitalCooldown.toFixed(1)}s)`
      : '軌道衛星轟炸 [SPACE]';

  const bannerToneClasses =
    banner.tone === 'gold'
      ? 'text-[#ffbe2e] border-[#ffbe2e]/75'
      : banner.tone === 'danger'
        ? 'text-[#ff456a] border-[#ff2a55]/75'
        : 'text-[#00f0ff] border-[#00f0ff]/75';

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#090e14] text-[#e6fbff]">
      {/* Dedicated Isolated WebGL Container */}
      <div ref={mountRef} className="fixed inset-0 z-0 w-full h-full" />

      {/* Subtle Scanlines */}
      <div className="scanlines-overlay fixed inset-0 z-[2] pointer-events-none" />

      {/* WebGL Error Fallback */}
      {webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060d14]/95 p-6">
          <div className="hud-clip max-w-md border border-[#ff2a55] bg-[#0b141e] p-6 text-center">
            <h2 className="font-display text-xl font-bold text-[#ff4a6e]">
              3D 渲染初始化失敗
            </h2>
            <p className="mt-2 text-sm text-[#cbeaf2]">{webglError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="hud-clip mt-4 min-h-[40px] border border-[#00f0ff] bg-[#002030] px-5 py-2 text-sm font-semibold text-[#00f0ff] hover:bg-[#00f0ff]/20"
            >
              重新載入戰線
            </button>
          </div>
        </div>
      )}

      {/* Minimal Top HUD Strip (Unobstructed Center Viewport) */}
      <header className="fixed top-0 left-0 right-0 z-10 pointer-events-none px-4 pt-3">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-stretch justify-between gap-2.5">
          {/* Brand Title */}
          <div className="hud-clip pointer-events-auto flex flex-col justify-center border border-[#00f0ff]/55 bg-[#060d14]/90 px-4 py-2">
            <h1 className="font-display text-base font-bold tracking-wider text-[#00f0ff] whitespace-nowrap">
              未來啟示錄 SPT-1 Online
            </h1>
            <div className="mt-0.5 flex items-center gap-2 text-xs text-[#8adbe8] whitespace-nowrap">
              <span>第九防衛區</span>
              <span aria-hidden="true">·</span>
              <span>雙機甲協同戰線</span>
            </div>
          </div>

          {/* Core Telemetry Blocks */}
          <div className="flex flex-1 flex-wrap items-stretch justify-center gap-2.5">
            <div className="hud-clip pointer-events-auto min-w-[148px] border border-[#00f0ff]/45 bg-[#060d14]/90 px-3.5 py-2">
              <div className="text-[11px] tracking-wider text-[#79b8c7]">防線完整度</div>
              <div className="font-mono-num text-base font-bold text-white">{hpPct}%</div>
              <div className="mt-1 h-1.5 w-full overflow-hidden border border-[#00f0ff]/35 bg-white/10">
                <div
                  className={`h-full transition-[width] duration-150 ${
                    hpPct <= 35
                      ? 'bg-gradient-to-r from-[#ff1e42] to-[#ff6a00]'
                      : 'bg-gradient-to-r from-[#0099ff] to-[#00f0ff]'
                  }`}
                  style={{ width: `${hpPct}%` }}
                />
              </div>
            </div>

            <div className="hud-clip pointer-events-auto min-w-[162px] border border-[#00f0ff]/45 bg-[#060d14]/90 px-3.5 py-2">
              <div className="text-[11px] tracking-wider text-[#79b8c7]">機甲進化代數</div>
              <div className="font-display text-base font-bold text-[#ffbe2e] whitespace-nowrap">
                {TIER_LABELS[hud.tier]}
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden border border-[#ffbe2e]/40 bg-white/10">
                <div
                  className="h-full bg-gradient-to-r from-[#ff9900] to-[#ffe666] transition-[width] duration-150"
                  style={{ width: `${ocPct}%` }}
                />
              </div>
            </div>

            <div className="hud-clip pointer-events-auto min-w-[116px] border border-[#00f0ff]/45 bg-[#060d14]/90 px-3.5 py-2 flex flex-col justify-center">
              <div className="text-[11px] tracking-wider text-[#79b8c7]">擊殺積分</div>
              <div className="font-mono-num text-base font-bold text-[#00f0ff]">
                {hud.score.toLocaleString()}
              </div>
            </div>

            <div className="hud-clip pointer-events-auto min-w-[136px] border border-[#00f0ff]/45 bg-[#060d14]/90 px-3.5 py-2 flex flex-col justify-center">
              <div className="flex items-center justify-between gap-2 text-[11px] tracking-wider text-[#79b8c7]">
                <span>連擊倍率</span>
                <span className="font-mono-num text-[#cbeaf2]">
                  {hud.comboCount > 0 ? `${hud.comboCount} HIT` : '待機'}
                </span>
              </div>
              <div className={`font-display font-mono-num text-base font-bold leading-tight ${comboToneClass}`}>
                x{hud.comboMultiplier}
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden border border-[#00f0ff]/35 bg-white/10">
                <div
                  className={`h-full transition-[width] duration-100 ${
                    hud.comboMultiplier >= 4
                      ? 'bg-gradient-to-r from-[#ff9900] to-[#ff4d00]'
                      : 'bg-gradient-to-r from-[#0099ff] to-[#00f0ff]'
                  }`}
                  style={{ width: `${comboPct}%` }}
                />
              </div>
            </div>

            <div className="hud-clip pointer-events-auto min-w-[138px] border border-[#00f0ff]/45 bg-[#060d14]/90 px-3.5 py-2 flex flex-col justify-center">
              <div className="text-[11px] tracking-wider text-[#79b8c7]">瞄準模式 [Q]</div>
              <div className="text-sm font-semibold text-[#e6fbff] whitespace-nowrap">
                {hud.autoAim ? '自動智慧鎖敵' : '滑鼠手動瞄準'}
              </div>
            </div>

            <div className="hud-clip pointer-events-auto min-w-[104px] border border-[#00f0ff]/45 bg-[#060d14]/90 px-3.5 py-2 flex flex-col justify-center">
              <div className="text-[11px] tracking-wider text-[#79b8c7]">敵軍波次</div>
              <div className="font-mono-num text-base font-bold text-white whitespace-nowrap">
                WAVE {hud.wave}
              </div>
            </div>
          </div>
        </div>

        {/* Boss Health Bar (Conditional) */}
        {hud.bossActive && (
          <div className="hud-clip mx-auto mt-2.5 w-[min(540px,92vw)] border border-[#ff2a55] bg-[#16060b]/92 px-4 py-2">
            <div className="flex items-center justify-between text-xs font-bold tracking-widest text-[#ff6685]">
              <span>SPT-1 失控巨型機甲首領</span>
              <span className="font-mono-num">{Math.round(hud.bossHpPct)}%</span>
            </div>
            <div className="mt-1.5 h-2.5 w-full overflow-hidden border border-[#ff2a55]/75 bg-black/50">
              <div
                className="h-full bg-gradient-to-r from-[#990022] via-[#ff2a55] to-[#ff7700] transition-[width] duration-150"
                style={{ width: `${hud.bossHpPct}%` }}
              />
            </div>
          </div>
        )}
      </header>

      {/* Center Tactical Announcement Banner */}
      <div
        aria-live="polite"
        className={`fixed top-[22%] left-1/2 z-15 -translate-x-1/2 -translate-y-1/2 pointer-events-none text-center transition-[opacity,transform] duration-300 ${
          banner.visible ? 'opacity-100 scale-100' : 'opacity-0 scale-95'
        }`}
      >
        <div
          className={`font-display border-y bg-[#001624]/88 px-10 py-2.5 text-2xl sm:text-3xl font-bold tracking-widest whitespace-nowrap ${bannerToneClasses}`}
        >
          {banner.title}
        </div>
        {banner.subtitle && (
          <div className="mt-1.5 text-sm font-medium tracking-wider text-[#d6f8ff]">
            {banner.subtitle}
          </div>
        )}
      </div>

      {/* Collapsible Unified Bottom Tactical Dock */}
      <div
        className={`fixed bottom-4 left-1/2 z-20 -translate-x-1/2 w-[min(980px,95vw)] transition-transform duration-200 ease-out ${
          dockCollapsed ? 'translate-y-[calc(100%-24px)]' : 'translate-y-0'
        }`}
      >
        {/* Collapse Toggle Tab */}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setDockCollapsed((v) => !v)}
            className="hud-clip inline-flex items-center gap-1.5 border border-b-0 border-[#00f0ff]/45 bg-[#060d14]/92 px-3.5 py-1 text-xs font-medium text-[#9ed7e3] hover:text-[#00f0ff] whitespace-nowrap cursor-pointer"
          >
            {dockCollapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            <span>{dockCollapsed ? '展開控制列 [H]' : '隱藏控制列 [H]'}</span>
          </button>
        </div>

        {/* Dock Body */}
        <div className="hud-clip border border-[#00f0ff]/55 bg-[#060d14]/92 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={upgradeDisabled}
                onClick={() => controllerRef.current?.triggerEmergencyUpgrade()}
                className="hud-clip inline-flex min-h-[40px] items-center gap-2 border border-[#ffbe2e] bg-[#2d1e05]/90 px-4 py-2 text-xs font-bold tracking-wide text-[#ffbe2e] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#ffbe2e]/20 disabled:cursor-not-allowed disabled:border-[#466570] disabled:text-[#6f94a1] disabled:opacity-50"
              >
                <Zap className="h-4 w-4 shrink-0" />
                <span>{upgradeLabel} [E]</span>
              </button>

              <button
                type="button"
                disabled={orbitalDisabled}
                onClick={() => controllerRef.current?.triggerOrbitalStrike()}
                className="hud-clip inline-flex min-h-[40px] items-center gap-2 border border-[#00f0ff] bg-[#002030]/90 px-4 py-2 text-xs font-bold tracking-wide text-[#00f0ff] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#00f0ff]/20 disabled:cursor-not-allowed disabled:border-[#466570] disabled:text-[#6f94a1] disabled:opacity-50"
              >
                <Orbit className="h-4 w-4 shrink-0" />
                <span>{orbitalLabel}</span>
              </button>

              <button
                type="button"
                onClick={() => controllerRef.current?.toggleAimMode()}
                className="hud-clip inline-flex min-h-[40px] items-center gap-2 border border-[#00f0ff]/80 bg-[#002030]/90 px-4 py-2 text-xs font-bold tracking-wide text-[#e6fbff] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#00f0ff]/20"
              >
                <Crosshair className="h-4 w-4 shrink-0 text-[#00f0ff]" />
                <span>切換瞄準 [Q]</span>
              </button>

              <button
                type="button"
                onClick={() => controllerRef.current?.toggleAudio()}
                className="hud-clip inline-flex min-h-[40px] items-center gap-2 border border-[#00f0ff]/60 bg-[#002030]/90 px-3.5 py-2 text-xs font-bold tracking-wide text-[#9ed7e3] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#00f0ff]/20 hover:text-white"
              >
                {hud.audioEnabled ? (
                  <Volume2 className="h-4 w-4 shrink-0 text-[#00f0ff]" />
                ) : (
                  <VolumeX className="h-4 w-4 shrink-0 text-[#ff6685]" />
                )}
                <span>{hud.audioEnabled ? '音效開啟 [M]' : '音效靜音 [M]'}</span>
              </button>

              <button
                type="button"
                onClick={() => controllerRef.current?.restartGame()}
                className="hud-clip inline-flex min-h-[40px] items-center gap-2 border border-[#ff2a55] bg-[#2d0812]/90 px-4 py-2 text-xs font-bold tracking-wide text-[#ff7a95] whitespace-nowrap shrink-0 cursor-pointer hover:bg-[#ff2a55]/25"
              >
                <RotateCcw className="h-4 w-4 shrink-0" />
                <span>重啟戰線</span>
              </button>
            </div>

            {/* Concise Key Hints */}
            <div className="hidden lg:flex items-center gap-2 text-xs text-[#8adbe8] whitespace-nowrap">
              <span>WASD 移動</span>
              <span aria-hidden="true">·</span>
              <span>拖曳/滾輪 360°視角</span>
              <span aria-hidden="true">·</span>
              <span>拾取金色核心進化 Mk.III</span>
            </div>
          </div>
        </div>
      </div>

      {/* Game Over Modal */}
      {hud.gameOver && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#04090e]/90 p-4">
          <div className="hud-clip w-[min(460px,92vw)] border-2 border-[#ff2a55] bg-[#0a121a] p-7 text-center">
            <h2 className="font-display text-2xl font-bold tracking-widest text-[#ff4a6e]">
              SPT-1 防線失守
            </h2>
            <div className="mt-5 space-y-2.5 text-base text-[#cbeaf2]">
              <p>
                最終守衛波次：
                <strong className="font-mono-num ml-1 text-[#00f0ff]">{hud.wave}</strong>
              </p>
              <p>
                總擊殺積分：
                <strong className="font-mono-num ml-1 text-[#ffbe2e]">
                  {hud.score.toLocaleString()}
                </strong>
              </p>
              <p>
                最高機甲代數：
                <strong className="font-display ml-1 text-[#ffbe2e]">
                  {TIER_LABELS[hud.maxTierReached]}
                </strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => controllerRef.current?.restartGame()}
              className="hud-clip mt-6 inline-flex min-h-[44px] items-center gap-2 border border-[#00f0ff] bg-[#002030] px-7 py-2.5 text-sm font-bold tracking-wider text-[#00f0ff] cursor-pointer hover:bg-[#00f0ff]/20"
            >
              <RotateCcw className="h-4 w-4" />
              <span>重新部署機甲小隊</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
