import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioAdapter, AudioClock, BloomAudioController, CreateHowlHandlers, HowlLike } from './audioController';

interface FakeTimer {
  id: number;
  at: number;
  fn: () => void;
  canceled: boolean;
}

class FakeClock implements AudioClock {
  public time = 0;
  private nextId = 1;
  private timers: FakeTimer[] = [];

  now(): number {
    return this.time;
  }

  setTimeout(fn: () => void, ms: number): unknown {
    const id = this.nextId++;
    this.timers.push({ id, at: this.time + Math.max(0, ms), fn, canceled: false });
    return id;
  }

  clearTimeout(handle: unknown): void {
    const t = this.timers.find((x) => x.id === handle);
    if (t) t.canceled = true;
  }

  advance(ms: number): void {
    const target = this.time + ms;
    while (true) {
      const pending = this.timers
        .filter((t) => !t.canceled && t.at <= target)
        .sort((a, b) => a.at - b.at);
      if (pending.length === 0) break;
      const next = pending[0];
      next.canceled = true;
      this.time = next.at;
      next.fn();
    }
    this.time = target;
  }

  pendingCount(): number {
    return this.timers.filter((t) => !t.canceled).length;
  }
}

interface FakeHowlRecord {
  src: string[];
  loop: boolean;
  pan: number;
  handlers: CreateHowlHandlers;
  stateVal: 'unloaded' | 'loading' | 'loaded';
  plays: number;
  stops: number;
  unloads: number;
  fades: Array<{ from: number; to: number; ms: number }>;
  nextSoundId: number;
  activeIds: Set<number>;
  howl: HowlLike;
  triggerLoad: () => void;
  triggerLoadError: () => void;
}

function makeFakeAdapter(autoLoad = true): {
  adapter: AudioAdapter;
  records: FakeHowlRecord[];
  unlockCalls: () => number;
} {
  const records: FakeHowlRecord[] = [];
  let unlocks = 0;

  const adapter: AudioAdapter = {
    unlock: () => { unlocks++; },
    suspendContext: () => {},
    resumeContext: () => {},
    createHowl(opts, handlers) {
      const rec: FakeHowlRecord = {
        src: [...opts.src],
        loop: opts.loop,
        pan: opts.pan,
        handlers,
        stateVal: 'loading',
        plays: 0,
        stops: 0,
        unloads: 0,
        fades: [],
        nextSoundId: 1,
        activeIds: new Set<number>(),
        howl: null as unknown as HowlLike,
        triggerLoad: () => {
          rec.stateVal = 'loaded';
          handlers.onload();
        },
        triggerLoadError: () => {
          rec.stateVal = 'unloaded';
          handlers.onloaderror(new Error('network error'));
        },
      };

      rec.howl = {
        play: () => {
          const id = rec.nextSoundId++;
          rec.plays++;
          rec.activeIds.add(id);
          return id;
        },
        stop: (id?: number) => {
          rec.stops++;
          if (id !== undefined) rec.activeIds.delete(id);
          else rec.activeIds.clear();
        },
        pause: (id?: number) => {
          if (id !== undefined) rec.activeIds.delete(id);
        },
        volume: ((_v?: number) => 0) as HowlLike['volume'],
        fade: (from, to, ms) => {
          rec.fades.push({ from, to, ms });
        },
        stereo: (pan) => {
          rec.pan = pan;
        },
        playing: (id?: number) => (id !== undefined ? rec.activeIds.has(id) : rec.activeIds.size > 0),
        state: () => rec.stateVal,
        load: () => {},
        unload: () => {
          rec.unloads++;
          rec.stateVal = 'unloaded';
          rec.activeIds.clear();
        },
      };

      records.push(rec);
      if (autoLoad) {
        rec.stateVal = 'loaded';
        handlers.onload();
      }
      return rec.howl;
    },
  };

  return { adapter, records, unlockCalls: () => unlocks };
}

test('muted startup makes zero asset requests and never plays audio', () => {
  const clock = new FakeClock();
  const { adapter, records } = makeFakeAdapter(true);
  const ctrl = new BloomAudioController({ adapter, clock });

  ctrl.syncState({ progress: 0, mode: 'focus', status: 'idle', weather: 'clear' });
  ctrl.syncState({ progress: 0.3, mode: 'focus', status: 'running', weather: 'rain' });
  clock.advance(120_000);

  assert.equal(records.length, 0);
  assert.equal(ctrl.stats.assetLoads, 0);
  assert.equal(ctrl.stats.bellPlays, 0);
  ctrl.dispose();
});

test('preview mode blocks opt-in, loads, and completion bell', () => {
  const clock = new FakeClock();
  const { adapter, records } = makeFakeAdapter(true);
  const ctrl = new BloomAudioController({ adapter, clock, isPreviewMode: () => true });

  ctrl.setEnabled(true, { progress: 1, mode: 'focus', status: 'completed', weather: 'clear', sessionKey: 'prev-1' });
  ctrl.notifyFocusCompleted('prev-1', { progress: 1, mode: 'focus', status: 'completed', weather: 'clear' });
  ctrl.playMilestoneAccent();

  assert.equal(ctrl.isEnabled(), false);
  assert.equal(records.length, 0);
  assert.equal(ctrl.stats.bellPlays, 0);
  ctrl.dispose();
});

test('late onload after mute or reset never starts playback', () => {
  const clock = new FakeClock();
  const { adapter, records } = makeFakeAdapter(false);
  const ctrl = new BloomAudioController({ adapter, clock });

  ctrl.setEnabled(true, { progress: 0.5, mode: 'focus', status: 'running', weather: 'clear', sessionKey: 's1' });
  assert.ok(records.length > 0);
  const waterRec = records.find((r) => r.src[0].includes('water-flow'));
  assert.ok(waterRec);

  // User mutes before water finishes downloading
  ctrl.setEnabled(false);
  waterRec.triggerLoad();

  assert.equal(waterRec.plays, 0);
  ctrl.dispose();
});

test('bell fires strictly once per live focus completion, never on duplicate, break, or unmute after complete', () => {
  const clock = new FakeClock();
  const { adapter } = makeFakeAdapter(true);
  const ctrl = new BloomAudioController({ adapter, clock });

  ctrl.setEnabled(true, { progress: 0.99, mode: 'focus', status: 'running', weather: 'clear', sessionKey: 'run-42' });
  assert.equal(ctrl.notifyFocusCompleted('run-42', { progress: 1, mode: 'focus', status: 'completed', weather: 'clear' }), true);
  // Duplicate call with same sessionKey
  assert.equal(ctrl.notifyFocusCompleted('run-42', { progress: 1, mode: 'focus', status: 'completed', weather: 'clear' }), false);
  // Break completion must never ring focus bell
  assert.equal(ctrl.notifyFocusCompleted('break-42', { progress: 1, mode: 'break', status: 'completed', weather: 'clear' }), false);
  assert.equal(ctrl.stats.bellPlays, 1);

  // Mute while ringing stops bell cleanly, unmute does NOT replay it
  ctrl.setEnabled(false);
  clock.advance(400);
  ctrl.setEnabled(true, { progress: 1, mode: 'focus', status: 'completed', weather: 'clear', sessionKey: 'run-42' });
  assert.equal(ctrl.notifyFocusCompleted('run-42'), false);
  assert.equal(ctrl.stats.bellPlays, 1);

  // Fresh next focus session gets its own bell
  ctrl.onSessionStart({ progress: 0, mode: 'focus', status: 'running', weather: 'clear', sessionKey: 'run-43' });
  assert.equal(ctrl.notifyFocusCompleted('run-43', { progress: 1, mode: 'focus', status: 'completed', weather: 'clear' }), true);
  assert.equal(ctrl.stats.bellPlays, 2);
  ctrl.dispose();
});

test('muted focus completion consumes sessionKey so unmuting later never replays bell', () => {
  const clock = new FakeClock();
  const { adapter } = makeFakeAdapter(true);
  const ctrl = new BloomAudioController({ adapter, clock });

  // Complete while muted
  assert.equal(ctrl.notifyFocusCompleted('muted-1', { progress: 1, mode: 'focus', status: 'completed', weather: 'clear' }), false);
  // Later user enables sound on completed screen
  ctrl.setEnabled(true, { progress: 1, mode: 'focus', status: 'completed', weather: 'clear', sessionKey: 'muted-1' });
  assert.equal(ctrl.notifyFocusCompleted('muted-1'), false);
  assert.equal(ctrl.stats.bellPlays, 0);
  ctrl.dispose();
});

test('slow-loading temple bell plays cleanly once onload finishes if still enabled, else cancels', () => {
  const clock = new FakeClock();
  const { adapter, records } = makeFakeAdapter(false);
  const ctrl = new BloomAudioController({ adapter, clock });

  ctrl.setEnabled(true, { progress: 0.99, mode: 'focus', status: 'running', weather: 'clear', sessionKey: 'slow-1' });
  const bellRec = records.find((r) => r.src[0].includes('temple-bell'));
  assert.ok(bellRec);
  ctrl.notifyFocusCompleted('slow-1', { progress: 1, mode: 'focus', status: 'completed', weather: 'clear' });
  assert.equal(bellRec.plays, 0);

  // Finishes loading 1200ms later while still enabled -> plays once!
  clock.advance(1200);
  bellRec.triggerLoad();
  assert.equal(bellRec.plays, 1);

  // Now reset + test cancellation if muted before load finishes
  ctrl.dispose();
  ctrl.reactivateAfterDispose();
  const { adapter: a2, records: r2 } = makeFakeAdapter(false);
  const ctrl2 = new BloomAudioController({ adapter: a2, clock });
  ctrl2.setEnabled(true, { progress: 0.99, mode: 'focus', status: 'running', weather: 'clear', sessionKey: 'slow-2' });
  const bell2 = r2.find((r) => r.src[0].includes('temple-bell'))!;
  ctrl2.notifyFocusCompleted('slow-2', { progress: 1, mode: 'focus', status: 'completed', weather: 'clear' });
  ctrl2.setEnabled(false);
  bell2.triggerLoad();
  assert.equal(bell2.plays, 0);
  ctrl2.dispose();
});

test('pause cancels wildlife timers and hushes beds; resume keeps single voice per loop', () => {
  const clock = new FakeClock();
  const { adapter, records } = makeFakeAdapter(true);
  const ctrl = new BloomAudioController({ adapter, clock, rng: () => 0.1 });

  ctrl.setEnabled(true, { progress: 0.6, mode: 'focus', status: 'running', weather: 'clear', sessionKey: 'p1' });
  const waterRec = records.find((r) => r.src[0].includes('water-flow'))!;
  assert.equal(waterRec.plays, 1);

  ctrl.onSessionPause({ progress: 0.6, mode: 'focus', status: 'paused', weather: 'clear' });
  clock.advance(180_000);
  assert.equal(ctrl.stats.birdPlays, 0);

  ctrl.onSessionResume({ progress: 0.6, mode: 'focus', status: 'running', weather: 'clear' });
  // Still only one active voice (no doubled loop playback)
  assert.equal(waterRec.plays, 1);
  ctrl.dispose();
});

test('loaderror retries at most once and never throws', () => {
  const clock = new FakeClock();
  const { adapter, records } = makeFakeAdapter(false);
  const ctrl = new BloomAudioController({ adapter, clock });

  ctrl.setEnabled(true, { progress: 0, mode: 'focus', status: 'idle', weather: 'clear' });
  const airRec = records.find((r) => r.src[0].includes('air-dawn'))!;
  airRec.triggerLoadError();
  assert.equal(ctrl.stats.loadErrors, 1);

  // Advance past retry delay -> retries once
  clock.advance(2500);
  const airRecords = records.filter((r) => r.src[0].includes('air-dawn'));
  assert.equal(airRecords.length, 2);

  // Fails again -> gives up cleanly, no infinite retry loop
  airRecords[1].triggerLoadError();
  clock.advance(60_000);
  assert.equal(records.filter((r) => r.src[0].includes('air-dawn')).length, 2);
  ctrl.dispose();
});

test('dispose clears all timers and unloads only owned howls; Strict Mode reactivation works', () => {
  const clock = new FakeClock();
  const { adapter, records } = makeFakeAdapter(true);
  const ctrl = new BloomAudioController({ adapter, clock, rng: () => 0.2 });

  ctrl.setEnabled(true, { progress: 0.5, mode: 'focus', status: 'running', weather: 'clear' });
  assert.ok(records.length > 0);
  ctrl.dispose();
  assert.equal(clock.pendingCount(), 0);
  assert.ok(records.every((r) => r.unloads >= 1));

  // Reactivate after Strict Mode unmount -> remount
  ctrl.reactivateAfterDispose();
  ctrl.setEnabled(true, { progress: 0.5, mode: 'focus', status: 'running', weather: 'clear' });
  assert.equal(ctrl.isEnabled(), true);
  ctrl.dispose();
});

test('wildlife birds space naturally without immediate repeats and reconcile drops stale events', () => {
  const clock = new FakeClock();
  const { adapter } = makeFakeAdapter(true);
  let seq = 0;
  const values = [0.05, 0.1, 0.1, 0.05, 0.1, 0.6, 0.05, 0.1, 0.9];
  const ctrl = new BloomAudioController({
    adapter,
    clock,
    rng: () => values[seq++ % values.length],
  });

  ctrl.setEnabled(true, { progress: 0.6, mode: 'focus', status: 'running', weather: 'clear' });
  clock.advance(10_000);
  assert.equal(ctrl.stats.birdPlays, 0, 'no bird before 35s minimum interval');

  clock.advance(100_000);
  assert.ok(ctrl.stats.birdPlays >= 1, 'bird plays after natural interval');

  // Reconcile after returning from tab background does not burst missed events
  const before = ctrl.stats.birdPlays;
  ctrl.reconcile({ progress: 0.65, mode: 'focus', status: 'running', weather: 'clear' });
  assert.equal(ctrl.stats.birdPlays, before);
  ctrl.dispose();
});

test('playWaterDrop respects mute, preview, cooldown, no stacking, no repeat, and clamps pan', () => {
  const clock = new FakeClock();
  const { adapter, records } = makeFakeAdapter(true);
  let seq = 0;
  const rng = () => [0.1, 0.4, 0.9, 0.2, 0.7][seq++ % 5];
  const ctrl = new BloomAudioController({ adapter, clock, rng });

  // Muted -> blocked
  assert.equal(ctrl.playWaterDrop(0.2, 1.0), false);
  assert.equal(records.length, 0);

  // Enable and play first drop with extreme pan -> clamped to [-0.38, 0.38]
  ctrl.setEnabled(true, { progress: 0.6, mode: 'focus', status: 'running', weather: 'clear' });
  clock.advance(2000);
  assert.equal(ctrl.playWaterDrop(2.0, 1.0), true);
  const played1 = records.find((r) => r.src[0].includes('water-drop-') && r.plays > 0)!;
  assert.ok(played1);
  assert.equal(played1.pan, 0.38);

  // Immediate spam inside cooldown -> blocked
  clock.advance(500);
  assert.equal(ctrl.playWaterDrop(-0.2, 1.0), false);

  // Past cooldown while first voice is still ringing -> no stacking
  clock.advance(1500);
  assert.equal(ctrl.playWaterDrop(-0.2, 1.0), false);

  // End first voice -> plays next, must differ from first variation
  played1.handlers.onend();
  assert.equal(ctrl.playWaterDrop(-3.0, 0.8), true);
  const played2 = records.find((r) => r.src[0].includes('water-drop-') && r !== played1 && r.plays > 0)!;
  assert.ok(played2);
  assert.equal(played2.pan, -0.38);
  assert.equal(ctrl.stats.waterDropPlays, 2);

  // Preview mode always blocked
  const prevCtrl = new BloomAudioController({ adapter, clock, isPreviewMode: () => true });
  assert.equal(prevCtrl.playWaterDrop(0, 1), false);

  ctrl.dispose();
  prevCtrl.dispose();
});

test('1-minute rainy focus sessions preload rain + birds early and schedule birdsong inside 60s', () => {
  const clock = new FakeClock();
  const { adapter, records } = makeFakeAdapter(true);
  const ctrl = new BloomAudioController({ adapter, clock, rng: () => 0.1 });

  ctrl.setEnabled(true, {
    progress: 0.45,
    mode: 'focus',
    status: 'running',
    weather: 'rain',
    durationMinutes: 1,
    sessionKey: 'short-1m',
  });

  // Advance 25s across a 1-minute session (after preload + short-scaled bird timer ~8-19s)
  clock.advance(25_000);
  assert.ok(records.some((r) => r.src[0].includes('rain-soft')), 'rain-soft must load immediately');
  assert.ok(records.some((r) => r.src[0].includes('bird-distant-')), 'bird calls preloaded');
  assert.ok(ctrl.stats.birdPlays >= 1, `expected birdsong inside 25s of 1m session, got ${ctrl.stats.birdPlays}`);

  ctrl.dispose();
});

test('setLayerVolumes smoothly retargets live beds without restarting voices and respects water drop scaling', () => {
  const clock = new FakeClock();
  const { adapter, records } = makeFakeAdapter(true);
  const ctrl = new BloomAudioController({ adapter, clock, rng: () => 0.25 });

  // Setting volumes while muted makes zero asset requests
  ctrl.setLayerVolumes({ water: 0.5, wind: 0.4 });
  assert.equal(records.length, 0);
  assert.deepEqual(ctrl.getLayerVolumes(), { rain: 1, water: 0.5, wind: 0.4, birds: 1, ambience: 1 });

  ctrl.setEnabled(true, { progress: 0.5, mode: 'focus', status: 'running', weather: 'clear', sessionKey: 'mix-1' });
  const waterRec = records.find((r) => r.src[0].includes('water-flow'))!;
  assert.ok(waterRec);
  const initialPlays = waterRec.plays;
  const initialFades = waterRec.fades.length;

  // Live adjustment fades smoothly without stopping/restarting the loop
  ctrl.setLayerVolumes({ water: 0.25 });
  assert.equal(waterRec.plays, initialPlays);
  assert.ok(waterRec.fades.length > initialFades);
  assert.ok(ctrl.getSlotTarget('water-flow') < 0.15);

  // Zero water disables interactive pond drops cleanly
  ctrl.setLayerVolumes({ water: 0 });
  clock.advance(3000);
  assert.equal(ctrl.playWaterDrop(0, 1), false);
  assert.equal(ctrl.stats.waterDropPlays, 0);

  // Restore water volume -> drops play again
  ctrl.setLayerVolumes({ water: 0.8 });
  assert.equal(ctrl.playWaterDrop(0, 1), true);
  assert.equal(ctrl.stats.waterDropPlays, 1);

  ctrl.dispose();
});

test('throwing createHowl and audio context suspend/resume never break the controller', () => {
  const clock = new FakeClock();
  let suspendCalls = 0;
  const adapter: AudioAdapter = {
    unlock: () => { throw new Error('blocked'); },
    resumeContext: () => { throw new Error('blocked'); },
    suspendContext: () => { suspendCalls++; },
    createHowl: () => {
      throw new Error('decode init failed');
    },
  };
  const ctrl = new BloomAudioController({ adapter, clock });

  assert.doesNotThrow(() => {
    ctrl.setEnabled(true, { progress: 0, mode: 'focus', status: 'running', weather: 'clear', sessionKey: 'err-1' });
  });
  assert.ok(ctrl.stats.loadErrors >= 1);

  // Muting suspends context cleanly after the mute fade finishes
  ctrl.setEnabled(false);
  clock.advance(300);
  assert.equal(suspendCalls, 1);

  ctrl.dispose();
});

test('repeated session restarts keep a single voice per looping bed', () => {
  const clock = new FakeClock();
  const { adapter, records } = makeFakeAdapter(true);
  const ctrl = new BloomAudioController({ adapter, clock });

  ctrl.setEnabled(true, { progress: 0.5, mode: 'focus', status: 'running', weather: 'clear', sessionKey: 'r1' });
  const waterRec = records.find((r) => r.src[0].includes('water-flow'))!;
  assert.equal(waterRec.plays, 1);

  ctrl.onSessionStart({ progress: 0.5, mode: 'focus', status: 'running', weather: 'clear', sessionKey: 'r2' });
  ctrl.onSessionStart({ progress: 0.5, mode: 'focus', status: 'running', weather: 'clear', sessionKey: 'r3' });
  ctrl.onSessionResume({ progress: 0.5, mode: 'focus', status: 'running', weather: 'clear', sessionKey: 'r3' });
  assert.equal(waterRec.plays, 1);

  // Mute -> unmute restores active mix cleanly
  ctrl.setEnabled(false);
  clock.advance(250);
  ctrl.setEnabled(true, { progress: 0.5, mode: 'focus', status: 'running', weather: 'clear', sessionKey: 'r3' });
  assert.ok(ctrl.getSlotTarget('water-flow') > 0);
  assert.equal(waterRec.activeIds.size, 1);

  ctrl.dispose();
});

