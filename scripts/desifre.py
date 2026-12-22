"""Yerel deşifre: faster-whisper ile ses dosyasını zaman kodlu JSON'a çevirir.

Kullanım: python3 desifre.py <ses.wav> <model> <model klasörü> [dil]
Kurulum:  python3 -m pip install faster-whisper
"""
import json
import sys
import wave

audio, model_name, cache = sys.argv[1:4]
language = sys.argv[4] if len(sys.argv) > 4 and sys.argv[4] else None

try:
    import numpy as np
    from faster_whisper import WhisperModel
except ImportError:
    sys.exit("faster-whisper-yok")

model = WhisperModel(model_name, device="cpu", compute_type="int8", download_root=cache)
# Ses zaten 16 kHz tek kanal PCM; doğrudan okununca PyAV sürüm uyuşmazlıkları deşifreyi bozmaz
with wave.open(audio, "rb") as w:
    samples = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
segments, _ = model.transcribe(samples, language=language, vad_filter=True)
sys.stdout.reconfigure(encoding="utf-8")
json.dump(
    [{"start": round(s.start, 2), "end": round(s.end, 2), "text": s.text.strip()} for s in segments],
    sys.stdout,
    ensure_ascii=False,
)
