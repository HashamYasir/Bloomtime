import {
  AUDIO_MANIFEST,
  ALL_BED_IDS,
  AudioAccentId,
  AudioAssetId,
  AudioBedId,
  BIRD_ACCENT_IDS,
  WATER_DROP_IDS,
  resolveAudioAssetUrls,
} from './audioManifest';
import {
  AudioLayerVolumes,
  COMPLETED_DUCK_MULTIPLIER,
  DEFAULT_LAYER_VOLUMES,
  SoundMixInput,
  computeSoundMix,
  sanitizeLayerVolumes,
} from './soundMix';

export interface HowlLike {
  play: (id?: number) => number;
  stop: (id?: number) => void;
  pause: (id?: number) => void;
  volume: ((id?: number) => number) & ((vol: number, id?: number) => void);
  fade: (from: number, to: number, durationMs: number, id?: number) => void;
  stereo: (pan: number, id?: number) => void;
  playing: (id?: number) => boolean;
  state: () => 'unloaded' | 'loading' | 'loaded';
  load: () => void;
  unload: () => void;
}

export interface CreateHowlHandlers {
  onload: () => void;
  onloaderror: (err: unknown) => void;
  onplayerror: (err: unknown) => void;
  onend: () => void;
}

export interface AudioAdapter {
  createHowl: (
    opts: {
      src: [string, string];
      loop: boolean;
      volume: number;
      preload: boolean;
      html5: boolean;
      pan: number;
    },
    handlers: CreateHowlHandlers,
  ) => HowlLike;
  unlock?: () => void;
  suspendContext?: () => void;
  resumeContext?: () => void;
  onContextInterrupted?: (cb: () => void) => () => void;
}

export interface AudioClock {
  now: () => number;
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
}

export interface AudioControllerOptions {
  adapter: AudioAdapter;
  clock?: AudioClock;
  rng?: () => number;
  /** Keep at most this many unloaded-if-idle bed buffers cached */
  idleUnloadMs?: number;
  /** When true (e.g. dev preview harness), audio stays strictly silent */
  isPreviewMode?: () => boolean;
}

export interface AudioSnapshot extends SoundMixInput {
  /** Monotonic per-focus-session key so completion bell fires at most once per live run */
  sessionKey?: string;
}

interface AssetSlot {
  id: AudioAssetId;
  howl: HowlLike | null;
  soundId: number | null;
  loadEpoch: number;
  loaded: boolean;
  failed: boolean;
  retries: number;
  targetVol: number;
  /** Estimated current gain used to smoothly retarget without restarting or popping */
  currentVol: number;
  fadeStartVol: number;
  fadeTargetVol: number;
  fadeStartedAt: number;
  fadeDurationMs: number;
  retireTimer: unknown | null;
  unloadTimer: unknown | null;
  pendingPlay: { volume: number; epoch: number; pan?: number } | null;
}

const DEFAULT_CLOCK: AudioClock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
};

const BIRD_MIN_MS = 35_000;
const BIRD_MAX_MS = 90_000;
const BAMBOO_MIN_MS = 120_000;
const BAMBOO_MAX_MS = 300_000;
const MAX_LOAD_RETRIES = 1;
const DEFAULT_IDLE_UNLOAD_MS = 45_000;
const MIN_ACCENT_GAP_MS = 18_000;
const BELL_DUCK_MS = 9_600;
const WATER_DROP_COOLDOWN_MS = 1_650;
const MUTE_FADE_MS = 140;
const CONTROL_FADE_MS = 550;

function randRange(rng: () => number, min: number, max: number): number {
  const r = Math.max(0, Math.min(1, rng()));
  return Math.round(min + r * (max - min));
}

function makeEmptySlot(id: AudioAssetId): AssetSlot {
  return {
    id,
    howl: null,
    soundId: null,
    loadEpoch: -1,
    loaded: false,
    failed: false,
    retries: 0,
    targetVol: 0,
    currentVol: 0,
    fadeStartVol: 0,
    fadeTargetVol: 0,
    fadeStartedAt: 0,
    fadeDurationMs: 0,
    retireTimer: null,
    unloadTimer: null,
    pendingPlay: null,
  };
}

/**
 * Computes current interpolated gain from tracked ramp state so rapid retargets
 * always glide cleanly from the audible volume without snapping or stacking fades.
 */
function sampleCurrentVol(slot: AssetSlot, nowMs: number): number {
  if (slot.fadeDurationMs <= 0) return slot.currentVol;
  const elapsed = nowMs - slot.fadeStartedAt;
  if (elapsed >= slot.fadeDurationMs) {
    slot.currentVol = slot.fadeTargetVol;
    slot.fadeDurationMs = 0;
    return slot.currentVol;
  }
  if (elapsed <= 0) return slot.fadeStartVol;
  const t = elapsed / slot.fadeDurationMs;
  slot.currentVol = slot.fadeStartVol + (slot.fadeTargetVol - slot.fadeStartVol) * t;
  return slot.currentVol;
}

export class BloomAudioController {
  private readonly adapter: AudioAdapter;
  private readonly clock: AudioClock;
  private readonly rng: () => number;
  private readonly idleUnloadMs: number;
  private readonly isPreviewMode: () => boolean;

  private readonly slots = new Map<AudioAssetId, AssetSlot>();
  private enabled = false;
  private disposed = false;
  private epoch = 0;
  private layerVolumes: AudioLayerVolumes = { ...DEFAULT_LAYER_VOLUMES };

  private lastSnapshot: AudioSnapshot = {
    progress: 0,
    mode: 'focus',
    status: 'idle',
    weather: 'clear',
    durationMinutes: 25,
    sessionKey: 'boot',
  };
  private lastMixKey = '';

  private birdTimer: unknown | null = null;
  private bambooTimer: unknown | null = null;
  private preloadTimer: unknown | null = null;
  private bellDuckTimer: unknown | null = null;
  private suspendTimer: unknown | null = null;
  private lastAccentAtMs = -Infinity;
  private lastBirdId: AudioAccentId | null = null;
  private lastWaterDropId: AudioAccentId | null = null;
  private lastWaterDropAtMs = -Infinity;
  private bellActive = false;
  private lastBellSessionKey: string | null = null;
  private unsubInterrupt: (() => void) | null = null;

  /** Diagnostic counters exposed read-only for tests and runtime inspection */
  public stats = {
    bellPlays: 0,
    milestonePlays: 0,
    birdPlays: 0,
    bambooPlays: 0,
    waterDropPlays: 0,
    assetLoads: 0,
    loadErrors: 0,
    playErrors: 0,
    unloads: 0,
  };

  constructor(opts: AudioControllerOptions) {
    this.adapter = opts.adapter;
    this.clock = opts.clock ?? DEFAULT_CLOCK;
    this.rng = opts.rng ?? Math.random;
    this.idleUnloadMs = opts.idleUnloadMs ?? DEFAULT_IDLE_UNLOAD_MS;
    this.isPreviewMode = opts.isPreviewMode ?? (() => false);

    (Object.keys(AUDIO_MANIFEST) as AudioAssetId[]).forEach((id) => {
      this.slots.set(id, makeEmptySlot(id));
    });

    if (this.adapter.onContextInterrupted) {
      this.unsubInterrupt = this.adapter.onContextInterrupted(() => {
        if (this.enabled && !this.disposed) {
          this.reconcile(this.lastSnapshot);
        }
      });
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public isBellActive(): boolean {
    return this.bellActive;
  }

  public getActiveBedIds(): AudioBedId[] {
    const out: AudioBedId[] = [];
    for (const id of ALL_BED_IDS) {
      const s = this.slots.get(id);
      if (s && s.soundId !== null && s.targetVol > 0) out.push(id);
    }
    return out;
  }

  public getSlotTarget(id: AudioAssetId): number {
    return this.slots.get(id)?.targetVol ?? 0;
  }

  public hasLoadedOrLoading(id: AudioAssetId): boolean {
    return this.slots.get(id)?.howl !== null;
  }

  public getLayerVolumes(): AudioLayerVolumes {
    return { ...this.layerVolumes };
  }

  /**
   * Adjusts relative layer gains smoothly without restarting active tracks or
   * resetting wildlife schedules. Safe to call while muted (does not load assets).
   */
  public setLayerVolumes(next: Partial<AudioLayerVolumes>): void {
    if (this.disposed) return;
    this.layerVolumes = sanitizeLayerVolumes({ ...this.layerVolumes, ...next });
    this.lastMixKey = '';
    if (!this.enabled || this.isPreviewMode()) return;
    this.applyMix(this.lastSnapshot, 180);
    this.ensureWildlifeTimers(this.lastSnapshot);
  }

  /**
   * Enables or disables audio strictly from a user gesture (or explicit silence).
   * Restored preferences must NEVER call setEnabled(true) automatically on boot.
   */
  public setEnabled(next: boolean, snapshot?: AudioSnapshot): void {
    if (this.disposed) return;
    if (snapshot) this.lastSnapshot = { ...snapshot };
    if (this.isPreviewMode()) {
      this.enabled = false;
      return;
    }

    if (next) {
      if (this.enabled) {
        this.applyMix(this.lastSnapshot, CONTROL_FADE_MS);
        return;
      }
      this.enabled = true;
      this.epoch++;
      this.lastMixKey = '';
      if (this.suspendTimer !== null) {
        this.clock.clearTimeout(this.suspendTimer);
        this.suspendTimer = null;
      }
      this.safeAdapterCall(() => this.adapter.unlock?.());
      this.safeAdapterCall(() => this.adapter.resumeContext?.());

      // Prioritize current state beds + completion bell immediately after opt-in
      this.ensureLoaded('temple-bell', this.epoch);
      this.applyMix(this.lastSnapshot, CONTROL_FADE_MS);
      this.schedulePreloadQueue(this.epoch);
      this.scheduleWildlife(this.lastSnapshot);
    } else {
      const wasEnabled = this.enabled;
      this.enabled = false;
      const muteEpoch = ++this.epoch; // invalidates all late callbacks & queued timers
      this.lastMixKey = '';
      this.clearAllTimers();
      this.bellActive = false;

      if (wasEnabled) {
        this.silenceAllVoices(MUTE_FADE_MS);
        this.suspendTimer = this.clock.setTimeout(() => {
          this.suspendTimer = null;
          if (!this.disposed && !this.enabled && this.epoch === muteEpoch) {
            this.safeAdapterCall(() => this.adapter.suspendContext?.());
          }
        }, MUTE_FADE_MS + 40);
      } else {
        this.silenceAllVoices(0);
      }
    }
  }

  /**
   * Syncs the soundscape to the live garden's normalized state.
   * Updates only when relevant mix inputs meaningfully change.
   */
  public syncState(snapshot: AudioSnapshot): void {
    if (this.disposed) return;
    const prev = this.lastSnapshot;
    this.lastSnapshot = { ...snapshot };
    if (!this.enabled || this.isPreviewMode()) return;

    const mixKey = [
      snapshot.mode,
      snapshot.status,
      snapshot.weather ?? 'clear',
      Math.round(snapshot.progress * 200), // 0.5% granularity avoids redundant fade churn
      snapshot.durationMinutes ?? 25,
    ].join('|');

    if (mixKey === this.lastMixKey) return;
    this.lastMixKey = mixKey;

    const statusChanged = prev.status !== snapshot.status || prev.mode !== snapshot.mode;
    const mix = this.computeCurrentMix(snapshot);
    const rampMs = statusChanged ? CONTROL_FADE_MS : mix.fadeMs;

    this.applyMix(snapshot, rampMs);

    if (snapshot.status === 'running') {
      if (statusChanged) {
        this.scheduleWildlife(snapshot);
      } else {
        this.ensureWildlifeTimers(snapshot);
      }
    } else if (statusChanged || this.birdTimer !== null || this.bambooTimer !== null) {
      this.clearWildlifeTimers();
    }
  }

  /**
   * Called on tab visibility resume or audio-context interruption recovery.
   * Discards stale wildlife accents without bursting missed events.
   */
  public reconcile(snapshot: AudioSnapshot): void {
    if (this.disposed) return;
    this.lastSnapshot = { ...snapshot };
    if (!this.enabled || this.isPreviewMode()) return;
    this.safeAdapterCall(() => this.adapter.resumeContext?.());
    this.clearWildlifeTimers();
    this.lastMixKey = '';
    this.applyMix(snapshot, CONTROL_FADE_MS);
    if (snapshot.status === 'running') {
      this.scheduleWildlife(snapshot);
    }
  }

  /**
   * Single decision gate for focus completion.
   * Fires the temple bell at most once per live focus completion sessionKey.
   */
  public notifyFocusCompleted(sessionKey: string, snapshot?: AudioSnapshot): boolean {
    if (this.disposed || this.isPreviewMode()) return false;
    if (snapshot) this.lastSnapshot = { ...snapshot };
    if (!sessionKey || this.lastBellSessionKey === sessionKey) return false;
    if (this.lastSnapshot.mode !== 'focus' || this.lastSnapshot.status !== 'completed') return false;

    this.lastBellSessionKey = sessionKey;
    if (!this.enabled) {
      // Mark this sessionKey consumed so enabling sound later never replays the bell
      return false;
    }

    this.clearWildlifeTimers();
    this.bellActive = true;
    const currentEpoch = this.epoch;

    // Gently lower beds beneath the temple bell before settling into dusk summary bed
    this.applyMix(this.lastSnapshot, 900, 0.45);
    this.playOneShot('temple-bell', 0.56, currentEpoch);
    this.stats.bellPlays++;

    if (this.bellDuckTimer !== null) this.clock.clearTimeout(this.bellDuckTimer);
    this.bellDuckTimer = this.clock.setTimeout(() => {
      this.bellDuckTimer = null;
      if (this.disposed || !this.enabled || this.epoch !== currentEpoch) return;
      this.bellActive = false;
      this.applyMix(this.lastSnapshot, 2600, 1.0);
    }, BELL_DUCK_MS);

    return true;
  }

  /**
   * Plays the understated smooth stone accent on deliberate Focus Path step completion.
   */
  public playMilestoneAccent(): boolean {
    if (this.disposed || !this.enabled || this.isPreviewMode()) return false;
    if (this.bellActive) return false;
    this.playOneShot('stone-milestone', 0.28, this.epoch);
    this.stats.milestonePlays++;
    return true;
  }

  /**
   * Plays a delicate, low-volume water drop when the user taps visible pond water.
   * Respects mute, preview mode, bell ducking, 1.65s cooldown, single active voice,
   * and avoids immediate repeats across the three original pond-drop variations.
   */
  public playWaterDrop(pan = 0, intensity = 1.0): boolean {
    if (this.disposed || !this.enabled || this.isPreviewMode()) return false;
    if (this.bellActive) return false;

    const now = this.clock.now();
    if (now - this.lastWaterDropAtMs < WATER_DROP_COOLDOWN_MS) return false;

    // Prevent stacking if any water drop is currently ringing
    for (const id of WATER_DROP_IDS) {
      const s = this.slots.get(id);
      if (s && s.soundId !== null) return false;
    }

    const waterMult = this.layerVolumes.water;
    if (waterMult <= 0) return false;

    const candidates = WATER_DROP_IDS.filter((id) => id !== this.lastWaterDropId);
    const pick = candidates[Math.floor(this.rng() * candidates.length)] ?? WATER_DROP_IDS[0];
    const safePan = Math.max(-0.38, Math.min(0.38, pan));
    const clampedIntensity = Math.max(0.2, Math.min(1.15, intensity));
    const vol = (0.095 + this.rng() * 0.035) * clampedIntensity * waterMult;

    this.lastWaterDropId = pick;
    this.lastWaterDropAtMs = now;
    this.playOneShot(pick, vol, this.epoch, safePan);
    this.stats.waterDropPlays++;
    return true;
  }

  /**
   * Plays the existing bamboo-knock sound synced precisely with the shishi-odoshi
   * bamboo fountain striking stone. Respects mute, preview mode, bell ducking,
   * minimum accent gap, and resets the autonomous bamboo timer so it never double-knocks.
   */
  public playBambooKnockSynced(): boolean {
    if (this.disposed || !this.enabled || this.isPreviewMode()) return false;
    if (this.bellActive) return false;
    const cur = this.computeCurrentMix(this.lastSnapshot);
    if (!cur.allowWildlife || cur.bambooWeight <= 0.04 || cur.bambooGain <= 0) return false;

    const now = this.clock.now();
    if (now - this.lastAccentAtMs < 8000) return false;

    this.lastAccentAtMs = now;
    this.playOneShot('bamboo-knock', cur.bambooGain, this.epoch);
    this.stats.bambooPlays++;
    if (this.bambooTimer !== null) {
      this.clock.clearTimeout(this.bambooTimer);
      this.bambooTimer = null;
    }
    this.startBambooTimer(this.epoch);
    return true;
  }

  /**
   * Explicit transition helpers distinguishing start vs resume vs break vs reset.
   */
  public onSessionStart(snapshot: AudioSnapshot): void {
    this.lastBellSessionKey = null;
    this.bellActive = false;
    if (this.bellDuckTimer !== null) {
      this.clock.clearTimeout(this.bellDuckTimer);
      this.bellDuckTimer = null;
    }
    this.syncState(snapshot);
    if (this.enabled && !this.isPreviewMode()) {
      this.scheduleWildlife(snapshot);
    }
  }

  public onSessionResume(snapshot: AudioSnapshot): void {
    this.syncState(snapshot);
    if (this.enabled && !this.isPreviewMode()) {
      this.scheduleWildlife(snapshot);
    }
  }

  public onSessionPause(snapshot: AudioSnapshot): void {
    this.clearWildlifeTimers();
    this.syncState(snapshot);
  }

  public onSessionReset(snapshot: AudioSnapshot): void {
    this.epoch++;
    this.bellActive = false;
    this.lastBellSessionKey = null;
    this.clearAllTimers();
    this.lastMixKey = '';
    this.lastSnapshot = { ...snapshot };
    if (!this.enabled || this.isPreviewMode()) return;
    // Stop ringing bell/accents promptly and glide back to calm idle dawn air
    const bellSlot = this.slots.get('temple-bell');
    if (bellSlot) this.fadeAndStopSlot(bellSlot, MUTE_FADE_MS);
    this.applyMix(snapshot, 700);
  }

  public onBreakStart(snapshot: AudioSnapshot): void {
    // Keep lake continuous across the break transition; never replay focus bell
    this.bellActive = false;
    if (this.bellDuckTimer !== null) {
      this.clock.clearTimeout(this.bellDuckTimer);
      this.bellDuckTimer = null;
    }
    this.lastMixKey = '';
    this.syncState(snapshot);
    if (this.enabled && !this.isPreviewMode()) {
      this.scheduleWildlife(snapshot);
    }
  }

  /**
   * Compatibility facade for legacy callers (prefer explicit methods above).
   */
  public playInteractionChime(
    kind: 'start' | 'pause' | 'reset' | 'milestone' | 'complete',
  ): void {
    if (kind === 'milestone') {
      this.playMilestoneAccent();
    } else if (kind === 'complete') {
      this.notifyFocusCompleted(this.lastSnapshot.sessionKey ?? 'legacy-complete', this.lastSnapshot);
    }
    // start/pause/reset are now calm bed transitions handled by syncState/onSession*
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.enabled = false;
    this.epoch++;
    this.bellActive = false;
    this.clearAllTimers();
    if (this.unsubInterrupt) {
      try { this.unsubInterrupt(); } catch { /* noop */ }
      this.unsubInterrupt = null;
    }
    for (const slot of this.slots.values()) {
      this.destroySlot(slot);
    }
  }

  /**
   * Resets internal disposal flag for tests/React Strict Mode re-mount safety.
   * Production code uses the singleton; this ensures cleanly unloaded state stays usable.
   */
  public reactivateAfterDispose(): void {
    if (!this.disposed) return;
    this.disposed = false;
    this.enabled = false;
    this.epoch++;
    this.lastMixKey = '';
    this.bellActive = false;
    if (!this.unsubInterrupt && this.adapter.onContextInterrupted) {
      this.unsubInterrupt = this.adapter.onContextInterrupted(() => {
        if (this.enabled && !this.disposed) {
          this.reconcile(this.lastSnapshot);
        }
      });
    }
  }

  // -------------------------------------------------------------------------
  // Internals
  // -------------------------------------------------------------------------

  private safeAdapterCall(fn: () => void): void {
    try {
      fn();
    } catch {
      // Never allow audio-context quirks to interrupt timer or session logic
    }
  }

  private computeCurrentMix(snapshot: AudioSnapshot) {
    return computeSoundMix({ ...snapshot, layerVolumes: this.layerVolumes });
  }

  private applyMix(snapshot: AudioSnapshot, rampMs: number, extraMult = 1.0): void {
    const mix = this.computeCurrentMix(snapshot);
    const duckMult = this.bellActive ? Math.min(extraMult, 0.45 / COMPLETED_DUCK_MULTIPLIER) : extraMult;
    const now = this.clock.now();

    for (const id of ALL_BED_IDS) {
      const slot = this.slots.get(id)!;
      const target = Math.max(0, Math.min(1, mix.beds[id] * duckMult));
      slot.targetVol = target;

      if (target > 0) {
        if (slot.retireTimer !== null) {
          this.clock.clearTimeout(slot.retireTimer);
          slot.retireTimer = null;
        }
        if (slot.unloadTimer !== null) {
          this.clock.clearTimeout(slot.unloadTimer);
          slot.unloadTimer = null;
        }
        this.ensureLoaded(id, this.epoch);
        if (slot.loaded && slot.howl) {
          this.startOrFadeBed(slot, target, rampMs, mix.bedPans[id], now);
        }
      } else if (slot.howl && slot.soundId !== null) {
        this.fadeAndRetireBed(slot, rampMs, now);
      } else if (slot.howl && slot.unloadTimer === null) {
        this.scheduleIdleUnload(slot);
      }
    }
  }

  private ensureLoaded(id: AudioAssetId, epochAtRequest: number): void {
    const slot = this.slots.get(id)!;
    if (slot.howl || this.disposed || !this.enabled) return;
    if (slot.failed && slot.retries > MAX_LOAD_RETRIES) return;

    const meta = AUDIO_MANIFEST[id];
    const src = resolveAudioAssetUrls(id);
    slot.loadEpoch = epochAtRequest;
    slot.loaded = false;
    slot.failed = false;
    this.stats.assetLoads++;

    try {
      slot.howl = this.adapter.createHowl(
        {
          src,
          loop: meta.loop,
          volume: 0,
          preload: true,
          html5: false,
          pan: meta.pan,
        },
        {
          onload: () => this.handleAssetLoad(id, epochAtRequest),
          onloaderror: () => this.handleAssetLoadError(id, epochAtRequest),
          onplayerror: () => this.handleAssetPlayError(id, epochAtRequest),
          onend: () => this.handleAssetEnd(id, epochAtRequest),
        },
      );
    } catch {
      this.handleAssetLoadError(id, epochAtRequest);
    }
  }

  private handleAssetLoad(id: AudioAssetId, epochAtRequest: number): void {
    const slot = this.slots.get(id);
    if (!slot) return;
    if (this.disposed || !this.enabled || epochAtRequest !== this.epoch || slot.loadEpoch !== epochAtRequest) {
      // Late load after mute, reset, or teardown — never start playback
      return;
    }
    slot.loaded = true;
    slot.failed = false;

    const meta = AUDIO_MANIFEST[id];
    if (meta.loop && slot.targetVol > 0) {
      const mix = this.computeCurrentMix(this.lastSnapshot);
      const pan = mix.bedPans[id as AudioBedId] ?? meta.pan;
      this.startOrFadeBed(slot, slot.targetVol, mix.fadeMs, pan, this.clock.now());
    } else if (!meta.loop && slot.pendingPlay) {
      const pending = slot.pendingPlay;
      slot.pendingPlay = null;
      if (pending.epoch === this.epoch && this.enabled && !this.disposed && slot.howl) {
        this.triggerOneShotNow(slot, pending.volume, pending.pan);
      }
    }
  }

  private handleAssetLoadError(id: AudioAssetId, epochAtRequest: number): void {
    const slot = this.slots.get(id);
    if (!slot) return;
    this.stats.loadErrors++;
    slot.loaded = false;
    slot.failed = true;
    const prevHowl = slot.howl;
    slot.howl = null;
    slot.soundId = null;
    try { prevHowl?.unload(); } catch { /* noop */ }

    if (
      this.disposed ||
      !this.enabled ||
      epochAtRequest !== this.epoch ||
      slot.retries >= MAX_LOAD_RETRIES
    ) {
      return;
    }
    slot.retries++;
    // Only retry if still actively wanted in the current mix
    if (slot.targetVol > 0) {
      const retryTimer = this.clock.setTimeout(() => {
        if (!this.disposed && this.enabled && this.epoch === epochAtRequest && slot.targetVol > 0) {
          this.ensureLoaded(id, epochAtRequest);
        }
      }, 2200);
      slot.unloadTimer = retryTimer;
    }
  }

  private handleAssetPlayError(id: AudioAssetId, epochAtRequest: number): void {
    const slot = this.slots.get(id);
    if (!slot || this.disposed || !this.enabled || epochAtRequest !== this.epoch) return;
    this.stats.playErrors++;
    this.safeAdapterCall(() => this.adapter.unlock?.());
  }

  private handleAssetEnd(id: AudioAssetId, epochAtRequest: number): void {
    const slot = this.slots.get(id);
    if (!slot) return;
    if (AUDIO_MANIFEST[id].loop) return;
    if (slot.loadEpoch === epochAtRequest || epochAtRequest === this.epoch) {
      slot.soundId = null;
      slot.currentVol = 0;
    }
  }

  private startOrFadeBed(
    slot: AssetSlot,
    targetVol: number,
    rampMs: number,
    pan: number,
    nowMs: number,
  ): void {
    if (!slot.howl || this.disposed || !this.enabled) return;

    if (slot.soundId === null) {
      // Single active voice per loop
      slot.howl.volume(0);
      const id = slot.howl.play();
      slot.soundId = id;
      slot.howl.stereo(pan, id);
      slot.currentVol = 0;
      slot.fadeStartVol = 0;
      slot.fadeTargetVol = targetVol;
      slot.fadeStartedAt = nowMs;
      slot.fadeDurationMs = rampMs;
      slot.howl.fade(0, targetVol, rampMs, id);
      return;
    }

    const from = sampleCurrentVol(slot, nowMs);
    if (Math.abs(from - targetVol) < 0.002 && Math.abs(slot.fadeTargetVol - targetVol) < 0.002) {
      return;
    }
    slot.fadeStartVol = from;
    slot.fadeTargetVol = targetVol;
    slot.fadeStartedAt = nowMs;
    slot.fadeDurationMs = rampMs;
    slot.howl.fade(from, targetVol, rampMs, slot.soundId);
  }

  private fadeAndRetireBed(slot: AssetSlot, rampMs: number, nowMs: number): void {
    if (!slot.howl || slot.soundId === null) return;
    const from = sampleCurrentVol(slot, nowMs);
    const sid = slot.soundId;
    slot.fadeStartVol = from;
    slot.fadeTargetVol = 0;
    slot.fadeStartedAt = nowMs;
    slot.fadeDurationMs = rampMs;
    slot.howl.fade(from, 0, rampMs, sid);

    if (slot.retireTimer !== null) this.clock.clearTimeout(slot.retireTimer);
    const retireEpoch = this.epoch;
    slot.retireTimer = this.clock.setTimeout(() => {
      slot.retireTimer = null;
      if (this.disposed || retireEpoch !== this.epoch || slot.targetVol > 0) return;
      if (slot.howl && slot.soundId === sid) {
        try { slot.howl.stop(sid); } catch { /* noop */ }
        slot.soundId = null;
        slot.currentVol = 0;
        slot.fadeDurationMs = 0;
        this.scheduleIdleUnload(slot);
      }
    }, Math.max(40, rampMs + 40));
  }

  private fadeAndStopSlot(slot: AssetSlot, rampMs: number): void {
    if (!slot.howl || slot.soundId === null) return;
    const sid = slot.soundId;
    const from = sampleCurrentVol(slot, this.clock.now());
    if (rampMs > 0) {
      slot.howl.fade(from, 0, rampMs, sid);
      const stopEpoch = this.epoch;
      if (slot.retireTimer !== null) this.clock.clearTimeout(slot.retireTimer);
      slot.retireTimer = this.clock.setTimeout(() => {
        slot.retireTimer = null;
        if (stopEpoch !== this.epoch && this.enabled) return;
        if (slot.howl && slot.soundId === sid) {
          try { slot.howl.stop(sid); } catch { /* noop */ }
          slot.soundId = null;
          slot.currentVol = 0;
          slot.fadeDurationMs = 0;
        }
      }, rampMs + 25);
    } else {
      try { slot.howl.stop(sid); } catch { /* noop */ }
      slot.soundId = null;
      slot.currentVol = 0;
      slot.fadeDurationMs = 0;
    }
  }

  private silenceAllVoices(rampMs: number): void {
    for (const slot of this.slots.values()) {
      slot.targetVol = 0;
      slot.pendingPlay = null;
      if (slot.retireTimer !== null) {
        this.clock.clearTimeout(slot.retireTimer);
        slot.retireTimer = null;
      }
      if (slot.howl && slot.soundId !== null) {
        this.fadeAndStopSlot(slot, rampMs);
      }
    }
  }

  private scheduleIdleUnload(slot: AssetSlot): void {
    if (slot.unloadTimer !== null) this.clock.clearTimeout(slot.unloadTimer);
    if (AUDIO_MANIFEST[slot.id].preloadTier === 1) return; // keep dawn air & bell ready
    const unloadEpoch = this.epoch;
    slot.unloadTimer = this.clock.setTimeout(() => {
      slot.unloadTimer = null;
      if (this.disposed || unloadEpoch !== this.epoch || slot.targetVol > 0 || slot.soundId !== null) return;
      if (slot.howl) {
        try { slot.howl.unload(); } catch { /* noop */ }
        slot.howl = null;
        slot.loaded = false;
        this.stats.unloads++;
      }
    }, this.idleUnloadMs);
  }

  private triggerOneShotNow(slot: AssetSlot, volume: number, panOverride?: number): void {
    if (!slot.howl || this.disposed || !this.enabled) return;
    const meta = AUDIO_MANIFEST[slot.id];
    if (slot.soundId !== null) {
      try { slot.howl.stop(slot.soundId); } catch { /* noop */ }
    }
    const sid = slot.howl.play();
    slot.soundId = sid;
    slot.howl.stereo(panOverride !== undefined ? panOverride : meta.pan, sid);
    slot.howl.volume(volume, sid);
    slot.currentVol = volume;
    slot.fadeTargetVol = volume;
    slot.fadeDurationMs = 0;
  }

  private playOneShot(id: AudioAccentId, volume: number, epochAtCall: number, panOverride?: number): void {
    if (this.disposed || !this.enabled || epochAtCall !== this.epoch) return;
    const slot = this.slots.get(id)!;

    if (slot.loaded && slot.howl) {
      slot.pendingPlay = null;
      this.triggerOneShotNow(slot, volume, panOverride);
      return;
    }

    // Queue pending play strictly tied to current epoch until onload finishes
    slot.pendingPlay = { volume, epoch: epochAtCall, pan: panOverride };
    this.ensureLoaded(id, epochAtCall);
    if (slot.loaded && slot.howl && slot.pendingPlay) {
      slot.pendingPlay = null;
      this.triggerOneShotNow(slot, volume, panOverride);
    }
  }

  private schedulePreloadQueue(epochAtOptIn: number): void {
    if (this.preloadTimer !== null) this.clock.clearTimeout(this.preloadTimer);
    // Gentle lazy preload of early-session water, birds + stone milestone + gentle water drops after opt-in
    this.preloadTimer = this.clock.setTimeout(() => {
      this.preloadTimer = null;
      if (this.disposed || !this.enabled || this.epoch !== epochAtOptIn) return;
      this.ensureLoaded('water-trickle', epochAtOptIn);
      this.ensureLoaded('water-flow', epochAtOptIn);
      this.ensureLoaded('bird-distant-1', epochAtOptIn);
      this.ensureLoaded('bird-distant-2', epochAtOptIn);
      this.ensureLoaded('stone-milestone', epochAtOptIn);
      this.ensureLoaded('water-drop-1', epochAtOptIn);
      this.ensureLoaded('water-drop-2', epochAtOptIn);
      this.ensureLoaded('water-drop-3', epochAtOptIn);
      if (this.lastSnapshot.weather === 'rain') {
        this.ensureLoaded('rain-soft', epochAtOptIn);
        this.ensureLoaded('rain-water', epochAtOptIn);
      }
    }, 1800);
  }

  private getShortSessionWildlifeScale(): number {
    const durMin = this.lastSnapshot.durationMinutes;
    if (typeof durMin === 'number' && Number.isFinite(durMin) && durMin > 0 && durMin <= 5) {
      return Math.max(0.22, durMin / 5);
    }
    return 1;
  }

  private ensureWildlifeTimers(snapshot: AudioSnapshot): void {
    if (!this.enabled || this.disposed || this.isPreviewMode()) return;
    const mix = this.computeCurrentMix(snapshot);
    if (!mix.allowWildlife) {
      this.clearWildlifeTimers();
      return;
    }
    if (mix.birdWeight > 0.05 && this.birdTimer === null) {
      this.startBirdTimer(this.epoch);
    } else if (mix.birdWeight <= 0.05 && this.birdTimer !== null) {
      this.clock.clearTimeout(this.birdTimer);
      this.birdTimer = null;
    }
    if (mix.bambooWeight > 0.05 && this.bambooTimer === null) {
      this.startBambooTimer(this.epoch);
    } else if (mix.bambooWeight <= 0.05 && this.bambooTimer !== null) {
      this.clock.clearTimeout(this.bambooTimer);
      this.bambooTimer = null;
    }
  }

  private scheduleWildlife(snapshot: AudioSnapshot): void {
    this.clearWildlifeTimers();
    this.ensureWildlifeTimers(snapshot);
  }

  private startBirdTimer(schedEpoch: number): void {
    const scale = this.getShortSessionWildlifeScale();
    const wait = randRange(this.rng, Math.round(BIRD_MIN_MS * scale), Math.round(BIRD_MAX_MS * scale));
    const minGapMs = Math.round(MIN_ACCENT_GAP_MS * scale);
    this.birdTimer = this.clock.setTimeout(() => {
      this.birdTimer = null;
      if (this.disposed || !this.enabled || this.epoch !== schedEpoch) return;
      const cur = this.computeCurrentMix(this.lastSnapshot);
      if (!cur.allowWildlife || cur.birdWeight <= 0.05 || cur.birdGain <= 0 || this.bellActive) return;

      const now = this.clock.now();
      if (now - this.lastAccentAtMs >= minGapMs && this.rng() <= cur.birdWeight) {
        const candidates = BIRD_ACCENT_IDS.filter((id) => id !== this.lastBirdId);
        const pick = candidates[Math.floor(this.rng() * candidates.length)] ?? BIRD_ACCENT_IDS[0];
        this.lastBirdId = pick;
        this.lastAccentAtMs = now;
        this.playOneShot(pick, cur.birdGain, schedEpoch);
        this.stats.birdPlays++;
      }
      this.startBirdTimer(schedEpoch);
    }, wait);
  }

  private startBambooTimer(schedEpoch: number): void {
    const scale = this.getShortSessionWildlifeScale();
    const wait = randRange(
      this.rng,
      Math.round(BAMBOO_MIN_MS * scale),
      Math.round(BAMBOO_MAX_MS * scale),
    );
    const minGapMs = Math.round(MIN_ACCENT_GAP_MS * scale);
    this.bambooTimer = this.clock.setTimeout(() => {
      this.bambooTimer = null;
      if (this.disposed || !this.enabled || this.epoch !== schedEpoch) return;
      const cur = this.computeCurrentMix(this.lastSnapshot);
      if (!cur.allowWildlife || cur.bambooWeight <= 0.05 || cur.bambooGain <= 0 || this.bellActive) return;

      const now = this.clock.now();
      if (now - this.lastAccentAtMs >= minGapMs && this.rng() <= cur.bambooWeight) {
        this.lastAccentAtMs = now;
        this.playOneShot('bamboo-knock', cur.bambooGain, schedEpoch);
        this.stats.bambooPlays++;
      }
      this.startBambooTimer(schedEpoch);
    }, wait);
  }

  private clearWildlifeTimers(): void {
    if (this.birdTimer !== null) {
      this.clock.clearTimeout(this.birdTimer);
      this.birdTimer = null;
    }
    if (this.bambooTimer !== null) {
      this.clock.clearTimeout(this.bambooTimer);
      this.bambooTimer = null;
    }
  }

  private clearAllTimers(): void {
    this.clearWildlifeTimers();
    if (this.preloadTimer !== null) {
      this.clock.clearTimeout(this.preloadTimer);
      this.preloadTimer = null;
    }
    if (this.bellDuckTimer !== null) {
      this.clock.clearTimeout(this.bellDuckTimer);
      this.bellDuckTimer = null;
    }
    if (this.suspendTimer !== null) {
      this.clock.clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }
    for (const slot of this.slots.values()) {
      if (slot.retireTimer !== null) {
        this.clock.clearTimeout(slot.retireTimer);
        slot.retireTimer = null;
      }
      if (slot.unloadTimer !== null) {
        this.clock.clearTimeout(slot.unloadTimer);
        slot.unloadTimer = null;
      }
    }
  }

  private destroySlot(slot: AssetSlot): void {
    if (slot.retireTimer !== null) {
      this.clock.clearTimeout(slot.retireTimer);
      slot.retireTimer = null;
    }
    if (slot.unloadTimer !== null) {
      this.clock.clearTimeout(slot.unloadTimer);
      slot.unloadTimer = null;
    }
    if (slot.howl) {
      try {
        if (slot.soundId !== null) slot.howl.stop(slot.soundId);
        slot.howl.unload();
      } catch {
        // ignore teardown errors
      }
      slot.howl = null;
      this.stats.unloads++;
    }
    slot.soundId = null;
    slot.loaded = false;
    slot.failed = false;
    slot.targetVol = 0;
    slot.currentVol = 0;
    slot.fadeDurationMs = 0;
  }
}
