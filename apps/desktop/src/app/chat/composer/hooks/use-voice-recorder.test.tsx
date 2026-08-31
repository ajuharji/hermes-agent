import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { MicRecorderOptions, MicRecording } from './use-mic-recorder'

const { recorderStart, recorderStop } = vi.hoisted(() => ({
  recorderStart: vi.fn(),
  recorderStop: vi.fn()
}))

let startOptions: MicRecorderOptions | undefined

vi.mock('./use-mic-recorder', () => ({
  useMicRecorder: () => ({
    handle: {
      cancel: vi.fn(),
      start: vi.fn(async (options: MicRecorderOptions) => {
        startOptions = options
        recorderStart()
      }),
      stop: recorderStop
    },
    level: 0,
    recording: false
  })
}))

vi.mock('@/store/notifications', () => ({
  notify: vi.fn(),
  notifyError: vi.fn()
}))

vi.mock('@/i18n', () => ({
  useI18n: () => ({
    t: {
      notifications: {
        voice: {
          noSpeechDetected: 'no speech',
          recordingFailed: 'recording failed',
          transcriptionFailed: 'transcription failed',
          transcriptionUnavailable: 'transcription unavailable',
          tryRecordingAgain: 'try again',
          unavailable: 'unavailable'
        }
      }
    }
  })
}))

const { useVoiceRecorder } = await import('./use-voice-recorder')

describe('useVoiceRecorder', () => {
  beforeEach(() => {
    startOptions = undefined
    recorderStart.mockClear()
    recorderStop.mockReset()
  })

  it('transcribes buffered audio when the browser ends recording unexpectedly', async () => {
    const onTranscript = vi.fn()
    const onTranscribeAudio = vi.fn(async () => 'recovered long dictation')
    const focusInput = vi.fn()

    const recording: MicRecording = {
      audio: new Blob(['buffered voice'], { type: 'audio/webm' }),
      durationMs: 121_000,
      heardSpeech: true
    }

    const { result } = renderHook(() =>
      useVoiceRecorder({
        focusInput,
        maxRecordingSeconds: 600,
        onTranscript,
        onTranscribeAudio
      })
    )

    await act(async () => {
      result.current.dictate()
    })
    await waitFor(() => expect(recorderStart).toHaveBeenCalledTimes(1))

    await act(async () => {
      startOptions?.onUnexpectedStop?.(recording)
    })

    await waitFor(() => expect(onTranscript).toHaveBeenCalledWith('recovered long dictation'))
    expect(onTranscribeAudio).toHaveBeenCalledWith(recording.audio)
    expect(focusInput).toHaveBeenCalledTimes(1)
    expect(result.current.voiceStatus).toBe('idle')
  })
})
