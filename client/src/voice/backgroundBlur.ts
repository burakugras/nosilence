// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A blurred background for the camera (ADR 0171): a small model on this
 * device finds the person in each picture, and the rest is blurred before
 * the video is encrypted and sent. The model and its code come from the app;
 * nothing leaves the device for it.
 */
import modelUrl from './selfie_segmenter.tflite?url'

/** Kept the same as in vision.ts, which serves the files. */
export const VISION_PATH = 'vision-0.10.14'
/** The blur, as a share of the picture's height: things in the room are not made out. */
const STRENGTH = 20 / 720
/** A picture that takes longer than this, on average, is hard work for the device. */
const SLOW_MS = 40
const SLOW_AFTER = 90

/** Browsers' names for drawing without a graphics card. */
const SOFTWARE = /swiftshader|llvmpipe|software|basic render/i

let able: boolean | undefined

/**
 * Whether this device can blur in time. Without a graphics card it takes
 * seven processor cores and still gives eight pictures a second.
 */
export function canBlur(): boolean {
  able ??= check()
  return able
}

function check() {
  if (typeof VideoFrame === 'undefined' || typeof OffscreenCanvas === 'undefined') return false
  // Tests have no graphics card, and time.
  if (import.meta.env.DEV && localStorage.getItem('nosilence.slowBlur')) return true
  const gl = document
    .createElement('canvas')
    .getContext('webgl2', { failIfMajorPerformanceCaveat: true })
  if (!gl) return false
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  return !SOFTWARE.test(name)
}

/** The background could not be blurred: the camera's own picture is not used instead. */
export class BlurError extends Error {
  name = 'BlurError'
}

export type Blurred = { track: MediaStreamTrack; stop: () => Promise<void> }

// Each has its own name: where the browser needs a canvas in the page, two
// at once (a preview and the call) would otherwise share it.
let made = 0

async function build(height: number, onSlow?: () => void) {
  const { BackgroundTransformer, ProcessorWrapper } = await import('@livekit/track-processors')

  /** The library's own, without the two ways it lets a picture through as it came. */
  class Closed extends BackgroundTransformer {
    async transform(frame: VideoFrame, out: TransformStreamDefaultController<VideoFrame>) {
      // It shows the first picture unblurred, to have something at once.
      this.isFirstFrame = false
      const guarded = {
        enqueue: (next: VideoFrame) => {
          if (next === frame) frame.close()
          else out.enqueue(next)
        },
      } as TransformStreamDefaultController<VideoFrame>
      await super.transform(frame, guarded)
    }
  }

  let frames = 0
  let spent = 0
  const transformer = new Closed({
    blurRadius: Math.max(4, Math.round(height * STRENGTH)),
    assetPaths: {
      tasksVisionFileSet: new URL(`/${VISION_PATH}`, location.href).href,
      modelAssetPath: modelUrl,
    },
    onFrameProcessed: ({ filterTimeMs }) => {
      if (frames >= SLOW_AFTER) return
      spent += filterTimeMs
      if (++frames === SLOW_AFTER && spent / frames > SLOW_MS) onSlow?.()
    },
  })
  return new ProcessorWrapper(transformer, `nosilence-blur-${++made}`)
}

/**
 * `input` with its background blurred. Fails with a `BlurError`, never by
 * giving the picture as it is. `onSlow` is called once if the device has a
 * hard time with it.
 */
export async function blurBackground(
  input: MediaStreamTrack,
  onSlow?: () => void,
): Promise<Blurred> {
  const element = document.createElement('video')
  element.muted = true
  element.playsInline = true
  try {
    const processor = await build(input.getSettings().height ?? 720, onSlow)
    element.srcObject = new MediaStream([input])
    void element.play().catch(() => undefined)
    const { Track } = await import('livekit-client')
    await processor.init({
      kind: Track.Kind.Video,
      track: input,
      element,
    } as unknown as Parameters<typeof processor.init>[0])
    const track = processor.processedTrack
    if (!track) throw new Error('no picture')
    // A made track does not know its size: LiveKit would wait a second for it,
    // then guess. It is the camera's.
    const { width, height } = input.getSettings()
    const own = track.getSettings.bind(track)
    track.getSettings = () => ({ ...own(), width, height })
    return {
      track,
      stop: async () => {
        track.stop()
        element.srcObject = null
        await processor.destroy().catch(() => undefined)
      },
    }
  } catch (cause) {
    element.srcObject = null
    throw new BlurError('the background could not be blurred', { cause })
  }
}
