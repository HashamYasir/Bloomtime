import { Howl, Howler } from 'howler';
import { AudioAdapter, BloomAudioController, CreateHowlHandlers, HowlLike } from './audioController';
import { DEV_PREVIEW_CONFIG } from './previewConfig';

/**
 * Real Howler.js playback adapter wired strictly for Bloomtime's own audio slots.
 * Never calls Howler.unload() globally so unrelated audio is never disrupted.
 */
function createHowlerAdapter(): AudioAdapter {
  return {
    createHowl(opts, handlers: CreateHowlHandlers): HowlLike {
      const howl = new Howl({
        src: [...opts.src],
        loop: opts.loop,
        volume: opts.volume,
        preload: opts.preload,
        html5: opts.html5,
        onload: () => handlers.onload(),
        onloaderror: (_id, err) => handlers.onloaderror(err),
        onplayerror: (_id, err) => handlers.onplayerror(err),
        onend: () => handlers.onend(),
      });
      if (opts.pan !== 0) {
        howl.stereo(opts.pan);
      }
      return {
        play: (id?: number) => howl.play(id),
        stop: (id?: number) => { howl.stop(id); },
        pause: (id?: number) => { howl.pause(id); },
        volume: ((volOrId?: number, maybeId?: number) => {
          if (typeof volOrId === 'number' && maybeId !== undefined) {
            howl.volume(volOrId, maybeId);
            return volOrId;
          }
          if (typeof volOrId === 'number') {
            howl.volume(volOrId);
            return volOrId;
          }
          return howl.volume();
        }) as HowlLike['volume'],
        fade: (from: number, to: number, durationMs: number, id?: number) => {
          howl.fade(from, to, durationMs, id);
        },
        stereo: (pan: number, id?: number) => {
          howl.stereo(pan, id);
        },
        playing: (id?: number) => howl.playing(id),
        state: () => howl.state(),
        load: () => { howl.load(); },
        unload: () => { howl.unload(); },
      };
    },
    unlock: () => {
      if (typeof window === 'undefined') return;
      try {
        // Ensure Web Audio context resumes cleanly on user gesture / mobile Safari
        const ctx = Howler.ctx;
        if (ctx && ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
      } catch {
        // ignore environments without Web Audio context
      }
    },
    suspendContext: () => {
      try {
        const ctx = Howler.ctx;
        if (ctx && ctx.state === 'running') {
          ctx.suspend().catch(() => {});
        }
      } catch {
        // ignore
      }
    },
    resumeContext: () => {
      try {
        const ctx = Howler.ctx;
        if (ctx && ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
      } catch {
        // ignore
      }
    },
    onContextInterrupted: (cb) => {
      if (typeof window === 'undefined') return () => {};
      let attachedCtx: AudioContext | null = null;
      const onStateChange = () => {
        if (attachedCtx && attachedCtx.state === 'running') {
          cb();
        }
      };
      const tryAttach = () => {
        try {
          const ctx = Howler.ctx;
          if (ctx && ctx !== attachedCtx) {
            attachedCtx?.removeEventListener?.('statechange', onStateChange);
            attachedCtx = ctx;
            attachedCtx.addEventListener?.('statechange', onStateChange);
          }
        } catch {
          // ignore
        }
      };
      window.addEventListener('pointerdown', tryAttach, { passive: true, once: false });
      window.addEventListener('keydown', tryAttach, { passive: true, once: false });
      return () => {
        window.removeEventListener('pointerdown', tryAttach);
        window.removeEventListener('keydown', tryAttach);
        attachedCtx?.removeEventListener?.('statechange', onStateChange);
        attachedCtx = null;
      };
    },
  };
}

/**
 * Shared singleton audio engine for Bloomtime backed by Howler.js.
 * Starts silent, loads nothing until user gesture opt-in, and strictly
 * mirrors the live garden's normalized progress, mode, status and weather.
 */
export const bloomAudio = new BloomAudioController({
  adapter: createHowlerAdapter(),
  isPreviewMode: () => Boolean(DEV_PREVIEW_CONFIG),
});
