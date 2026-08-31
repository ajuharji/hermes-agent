import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { MicRecording } from './use-mic-recorder'
import { useMicRecorder } from './use-mic-recorder'

class FakeMediaRecorder {
  static instance: FakeMediaRecorder | null = null

  static isTypeSupported(type: string) {
    return type === 'audio/webm;codecs=opus'
  }

  mimeType = 'audio/webm;codecs=opus'
  ondataavailable: ((event: { data: Blob }) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  onstop: (() => void) | null = null
  state: RecordingState = 'inactive'
  timeslice: number | undefined

  constructor() {
    FakeMediaRecorder.instance = this
  }

  start(timeslice?: number) {
    this.state = 'recording'
    this.timeslice = timeslice
  }

  stop() {
    this.state = 'inactive'
    this.onstop?.()
  }

  emitData(text: string) {
    this.ondataavailable?.({ data: new Blob([text], { type: this.mimeType }) })
  }

  endUnexpectedly() {
    this.state = 'inactive'
    this.onstop?.()
  }
}

const copy = {
  microphoneAccessDenied: 'access denied',
  microphoneConstraintsUnsupported: 'constraints unsupported',
  microphoneInUse: 'in use',
  microphonePermissionDenied: 'permission denied',
  microphoneStartFailed: 'start failed',
  microphoneUnsupported: 'unsupported',
  noMicrophone: 'no microphone'
}

describe('useMicRecorder', () => {
  const trackStop = vi.fn()

  beforeEach(() => {
    FakeMediaRecorder.instance = null
    trackStop.mockClear()
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: trackStop }] }))
      }
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('flushes long recordings incrementally and returns buffered audio after an unexpected stop', async () => {
    const onUnexpectedStop = vi.fn<(recording: MicRecording | null) => void>()
    const { result } = renderHook(() => useMicRecorder(copy))

    await act(async () => {
      await result.current.handle.start({ onUnexpectedStop })
    })

    const recorder = FakeMediaRecorder.instance
    expect(recorder).not.toBeNull()
    expect(recorder?.timeslice).toBe(1_000)

    act(() => {
      recorder?.emitData('first chunk')
      recorder?.emitData('second chunk')
      recorder?.endUnexpectedly()
    })

    await waitFor(() => expect(onUnexpectedStop).toHaveBeenCalledTimes(1))
    const recording = onUnexpectedStop.mock.calls[0]?.[0]

    expect(recording?.audio.size).toBeGreaterThan(0)
    expect(trackStop).toHaveBeenCalledTimes(1)
    expect(result.current.recording).toBe(false)
  })
})
