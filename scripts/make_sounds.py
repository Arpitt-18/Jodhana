"""Generate the game's sound effects as 22 kHz mono WAV files.

Everything here is synthesised from scratch, so there is nothing to license.
Run: python3 tools/make_sounds.py
"""
import math
import os
import wave

import numpy as np

SR = 22050
OUT = os.path.join(os.path.dirname(__file__), "..", "static", "audio")


def write(name, samples):
    data = np.clip(samples, -1.0, 1.0)
    pcm = (data * 32767).astype("<i2")
    path = os.path.join(OUT, name)
    with wave.open(path, "wb") as fh:
        fh.setnchannels(1)
        fh.setsampwidth(2)
        fh.setframerate(SR)
        fh.writeframes(pcm.tobytes())
    print(f"{name:10} {len(data) / SR:.2f}s  {os.path.getsize(path) // 1024} KB")


def env(n, attack=0.005, decay=1.0, power=2.0):
    """Fast attack, exponential-ish decay."""
    t = np.linspace(0, 1, n, endpoint=False)
    a = np.clip(t / max(attack, 1e-6), 0, 1)
    d = np.exp(-power * t / max(decay, 1e-6))
    return a * d


def pluck(freq, seconds, damping=0.996, brightness=0.5):
    """Karplus-Strong: a plucked string, close to a sarod or a sarangi's string."""
    n = int(seconds * SR)
    period = max(2, int(SR / freq))
    buffer = np.random.uniform(-1, 1, period)
    # soften the initial noise so it reads as a string, not a click
    buffer = np.convolve(buffer, [brightness, 1 - brightness], mode="same")
    out = np.zeros(n)
    idx = 0
    for i in range(n):
        out[i] = buffer[idx]
        nxt = (idx + 1) % period
        buffer[idx] = damping * 0.5 * (buffer[idx] + buffer[nxt])
        idx = nxt
    return out * env(n, attack=0.002, decay=0.9, power=1.4)


def bell(freq, seconds, partials=((1.0, 1.0), (2.0, 0.5), (3.0, 0.25)), decay=1.0):
    n = int(seconds * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for ratio, gain in partials:
        out += gain * np.sin(2 * np.pi * freq * ratio * t) * np.exp(-t * (2.2 / decay) * ratio)
    return out * env(n, attack=0.001, decay=1.0, power=0.6)


def noise_burst(seconds, cutoff=0.25, tilt=-1.0):
    """A soft airy movement, like a card leaving a hand."""
    n = int(seconds * SR)
    raw = np.random.uniform(-1, 1, n)
    # crude low-pass by repeated averaging
    for _ in range(3):
        raw = np.convolve(raw, [cutoff, 1 - cutoff], mode="same")
    return raw * env(n, attack=0.02, decay=0.5, power=3.0)


def mix(*layers):
    n = max(len(layer) for layer in layers)
    out = np.zeros(n)
    for layer in layers:
        out[: len(layer)] += layer
    return out


os.makedirs(OUT, exist_ok=True)

# ---------------------------------------------------------------- home motif
# Four notes, rising then resting: A, C#, E, A — a bright folk phrase that sits
# close to the Rajasthani Maand scale without quoting any tune.
home = np.zeros(int(2.9 * SR))
for note, start, gain in ((220.00, 0.00, 1.0), (277.18, 0.42, 0.85),
                          (329.63, 0.84, 0.9), (440.00, 1.26, 1.0)):
    tone = pluck(note, 1.7, damping=0.995, brightness=0.35) * gain * 0.55
    at = int(start * SR)
    home[at:at + len(tone)] += tone[: len(home) - at]
# a soft drone under the phrase, like a tanpura string
drone = 0.10 * np.sin(2 * np.pi * 110 * np.arange(len(home)) / SR)
drone *= np.exp(-np.arange(len(home)) / SR * 0.8)
write("home.wav", mix(home, drone) * 0.7)

# ---------------------------------------------------------------- card move
card = mix(
    noise_burst(0.20, cutoff=0.35) * 0.6,
    bell(880, 0.12, partials=((1.0, 0.35),), decay=0.05) * 0.25,
)
write("card.wav", card * 0.55)

# ---------------------------------------------------------------- ghee pot
# A brass pot rings with inharmonic partials, nothing like a card.
ghee = mix(
    bell(392, 0.9, partials=((1.0, 0.7), (2.76, 0.45), (5.40, 0.25), (8.93, 0.12)), decay=0.5),
    bell(587, 0.7, partials=((1.0, 0.35), (3.10, 0.18)), decay=0.35),
    noise_burst(0.06, cutoff=0.5) * 0.18,
)
write("ghee.wav", ghee * 0.6)

# ---------------------------------------------------------------- coins
coin = np.zeros(int(0.65 * SR))
for start, freq, gain in ((0.00, 2350, 1.0), (0.05, 2760, 0.7), (0.09, 3130, 0.85),
                          (0.16, 2600, 0.6), (0.21, 2900, 0.5), (0.30, 3300, 0.35)):
    ping = bell(freq, 0.28, partials=((1.0, 0.5), (2.02, 0.25), (3.01, 0.12)), decay=0.12)
    at = int(start * SR)
    coin[at:at + len(ping)] += ping[: len(coin) - at] * gain
nb = noise_burst(0.30, cutoff=0.45) * 0.10
coin[: len(nb)] += nb
write("coin.wav", coin * 0.5)

# ---------------------------------------------------------------- win
# Rising figure over a warm bell, then a shimmer on top.
win = np.zeros(int(2.4 * SR))
for note, start, gain in ((293.66, 0.00, 0.9), (369.99, 0.13, 0.9), (440.00, 0.26, 0.95),
                          (587.33, 0.39, 1.0), (739.99, 0.55, 0.8)):
    tone = pluck(note, 1.6, damping=0.996, brightness=0.4) * gain * 0.5
    at = int(start * SR)
    win[at:at + len(tone)] += tone[: len(win) - at]
shimmer = bell(1174.66, 2.2, partials=((1.0, 0.3), (2.0, 0.18), (3.0, 0.1)), decay=0.9)
win[: len(shimmer)] += shimmer * 0.35
write("win.wav", win * 0.75)

# ---------------------------------------------------------------- buzzer
# A wrong move: a short flat buzz, low and dull.
n = int(0.30 * SR)
t = np.arange(n) / SR
buzz_wave = np.sign(np.sin(2 * np.pi * 148 * t)) * 0.6 + np.sign(np.sin(2 * np.pi * 151 * t)) * 0.4
buzz = buzz_wave * np.clip(np.minimum(t / 0.01, (0.30 - t) / 0.06), 0, 1)
write("buzzer.wav", buzz * 0.32)
