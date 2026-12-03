#!/usr/bin/env python3
"""Vakit tınısını üretir: assets/sounds/vakit_tinisi.wav (namaz vakti bildirim sesi).

Uygulamanın kendi sesidir; kayıt ya da örnek kullanılmaz, çan benzeri tonlar toplamsal sentezle
üretilir (telif içermez). Üç yumuşak vuruş: Re5 → La4 → Mi5, son vuruş uzun söner.
Çalıştırma: python3 scripts/vakit-tinisi.py
"""
import wave
from pathlib import Path

import numpy as np

RATE = 22050
LENGTH = 3.6
# Çanın kısmi tonları (oran, genlik, sönme süresi çarpanı): hafif uyumsuz üst tonlar çan rengini verir.
PARTIALS = [(1.0, 1.0, 1.0), (2.0, 0.32, 0.55), (2.76, 0.16, 0.38), (4.07, 0.07, 0.25), (0.5, 0.12, 1.3)]
# (başlangıç sn, frekans Hz, genlik, sönme sn)
NOTES = [(0.00, 587.33, 0.85, 0.9), (0.42, 440.00, 0.80, 0.9), (0.84, 659.25, 1.00, 1.9)]

t = np.arange(int(RATE * LENGTH)) / RATE
out = np.zeros_like(t)
for start, freq, amp, decay in NOTES:
    local = t - start
    on = local >= 0
    lt = local[on]
    attack = np.minimum(lt / 0.006, 1.0)
    tone = np.zeros_like(lt)
    for ratio, a, d in PARTIALS:
        tone += a * np.sin(2 * np.pi * freq * ratio * lt) * np.exp(-lt / (decay * d))
    out[on] += amp * attack * tone

# Hafif oda yankısı (iki geri beslemeli gecikme), sesi yumuşatır.
for delay, gain in ((0.031, 0.22), (0.047, 0.16)):
    n = int(delay * RATE)
    for i in range(n, len(out)):
        out[i] += gain * out[i - n]

fade = int(0.35 * RATE)
out[-fade:] *= np.linspace(1, 0, fade) ** 2
out *= 10 ** (-3 / 20) / np.max(np.abs(out))  # tepe −3 dBFS

dest = Path(__file__).resolve().parent.parent / 'assets' / 'sounds' / 'vakit_tinisi.wav'
with wave.open(str(dest), 'wb') as w:
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(RATE)
    w.writeframes((out * 32767).astype('<i2').tobytes())
print(dest, dest.stat().st_size, 'bayt')
