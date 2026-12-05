export type MechaTier = 1 | 2 | 3;

export interface BannerState {
  title: string;
  subtitle: string;
  tone: 'cyan' | 'gold' | 'danger';
  visible: boolean;
}

export type ComboMultiplier = 1 | 2 | 4 | 8;

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  score: number;
  wave: number;
  tier: MechaTier;
  maxTierReached: MechaTier;
  overclockEnergy: number;
  overclockThreshold: number;
  autoAim: boolean;
  orbitalCooldown: number;
  orbitalMaxCooldown: number;
  audioEnabled: boolean;
  gameOver: boolean;
  bossActive: boolean;
  bossHpPct: number;
  comboCount: number;
  comboMultiplier: ComboMultiplier;
  comboTimer: number;
  comboMaxTimer: number;
}

export const TIER_LABELS: Record<MechaTier, string> = {
  1: 'Mk.I 制式型',
  2: 'Mk.II 超頻重裝',
  3: 'Mk.III 終極泰坦',
};
