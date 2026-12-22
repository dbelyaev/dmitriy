"""Optional asset rebuild: python3 tools/extract-audio.py avtoslalom-gameplay.mp4
Requires PyAV and NumPy. The browser build only uses the resulting mono WAV.
"""
import sys
import wave
from pathlib import Path

import av
import numpy as np

RATE = 24000
output = Path(__file__).resolve().parents[1] / "assets" / "piezo.wav"
resampler = av.AudioResampler(format="fltp", layout="mono", rate=RATE)
with av.open(sys.argv[1]) as source:
    frames = [part.to_ndarray()[0] for frame in source.decode(audio=0)
              for part in resampler.resample(frame)]
    frames.extend(part.to_ndarray()[0] for part in resampler.resample(None))
pcm = np.concatenate(frames)
bank = np.zeros(round(1.5 * RATE))


def extract(offset, start, duration, remove_keys=False):
    """Seconds on the recording, with 1 ms fades at both cut points."""
    n = round(duration * RATE)
    first = round(start * RATE)
    signal = pcm[first:first+n].copy()
    if remove_keys:
        # The accident overlaps steering clicks. The repeated piezo
        # components are above 2.4 kHz, the key transients mostly below 2 kHz.
        hz = np.fft.rfftfreq(n, 1/RATE)
        gain = np.clip((hz-2000)/350, 0, 1)
        signal = np.fft.irfft(np.fft.rfft(signal)*gain, n)
    fade = np.linspace(0, 1, RATE//1000)
    signal[:len(fade)] *= fade
    signal[-len(fade):] *= fade[::-1]
    i = round(offset * RATE)
    bank[i:i+n] = signal


# Select a clean instance of each repeated tone. The press at 9.89 s
# and the steering clicks at 14.76 s and 16.94 s are deliberately excluded.
extract(0,    10.166, .170)
extract(.200, 13.200, .264)
extract(.500, 16.518, .036)
extract(.550, 16.196, .084)
extract(.650, 91.030, .804, remove_keys=True)

with wave.open(str(output), "wb") as wav:
    wav.setparams((1, 2, RATE, 0, "NONE", ""))
    wav.writeframes(np.rint(np.clip(bank, -1, 1)*32767).astype("<i2").tobytes())
