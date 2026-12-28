"""Cuts the sounds of the diner and of the night around it. usage: python tools/build_room.py   (pip install imageio-ffmpeg numpy)

Everything is CC0 from freesound.org except the radio, which plays Isham Jones with Ray Miller's Orchestra,
"I'll See You in My Dreams" (Brunswick 2788, recorded 4 December 1924): public domain in the United States.
One file holds all the short sounds end to end (sound.js reads where each begins from foley.json); four more go round and round.
"""
import os, json, subprocess, numpy as np, imageio_ffmpeg
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); S = R + '/assets-src/sound/'; O = R + '/public/sound/'; FF = imageio_ffmpeg.get_ffmpeg_exe(); SR = 44100
def cut(f, a, d, fl='anull'): return np.frombuffer(subprocess.run([FF, '-v', 'error', '-ss', str(a), '-t', str(d), '-i', f'{S}{f}.mp3', '-af', fl, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).copy()
def fade(x, i, o): n, m = max(1, int(i * SR)), max(1, int(o * SR)); x[:n] *= np.linspace(0, 1, n) ** 2 if n > 1 else 1; x[-m:] *= np.linspace(1, 0, m) ** 1.5; return x
def level(x, db, peak=False): r = np.abs(x).max() if peak else np.sqrt(np.mean(np.sort(x ** 2)[-len(x) // 3:])); return np.clip(x * 10 ** (db / 20) / max(r, 1e-6), -.97, .97)
def write(x, name, br):
    x = np.asarray(x, np.float32); subprocess.run([FF, '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', br, O + name + '.mp3'], input=x.tobytes(), check=True); print(name, os.path.getsize(O + name + '.mp3') // 1024, 'KB', round(len(x) / SR, 1), 's')
quiet = 'afftdn=nr=16:nf=-42'
# name: file, start, length, fade in, fade out, level, by peak?, filters
CUTS = {
    'cup1': ('874903', 13.22, .55, .004, .25, -8, 1, 'highpass=f=90'), 'cup2': ('874903', 19.94, .55, .004, .25, -8, 1, 'highpass=f=90'), 'cup3': ('874903', 30.9, .5, .004, .25, -8, 1, 'highpass=f=90'), 'lift': ('874903', 4.15, .55, .03, .25, -16, 1, 'highpass=f=200,lowpass=f=6000'),
    'glass': ('543575', .69, .75, .004, .35, -10, 1, quiet), 'spark': ('742836', .40, .5, .01, .2, -10, 1, 'highpass=f=200'), 'strike': ('342367', 0, .7, .002, .35, -7, 1, 'highpass=f=120'), 'snap': ('214314', 19.16, .4, .004, .2, -9, 1, 'highpass=f=150'),
    'inhale': ('847471', 1.75, 1.35, .12, .3, -20, 0, 'highpass=f=250'), 'exhale': ('847471', 4.02, 2.7, .10, 1.2, -20, 0, 'highpass=f=250,lowpass=f=6500'), 'pour': ('489741', 4.42, 3.3, .05, .4, -19, 0, 'highpass=f=160'),
    'step1': ('764530', .69, .42, .005, .2, -12, 1, quiet), 'step2': ('764530', 1.22, .42, .005, .2, -12, 1, quiet), 'step3': ('764530', 1.80, .42, .005, .2, -12, 1, quiet), 'step4': ('764530', 2.33, .42, .005, .2, -12, 1, quiet),
    'thunder': ('712914', .3, 5.9, .25, 2.6, -13, 0, 'aecho=0.8:0.6:180|410:0.35|0.25'), 'wetcar': ('138251', 1.0, 9.6, 1.2, 3, -17, 0, 'highpass=f=70'), 'car': ('128124', 3.2, 7, 1.0, 2.4, -17, 0, 'highpass=f=70'), 'car2': ('675240', 13.4, 9.2, 1.2, 3, -17, 0, 'highpass=f=60'),
    'milk': ('568784', 2.9, 3.3, .01, 1.0, -14, 1, 'highpass=f=300,aecho=0.8:0.5:90|170:0.3|0.2'), 'train': ('870877', 1.5, 11.6, 1.2, 2.5, -18, 0, 'highpass=f=150,lowpass=f=2600,aecho=0.8:0.6:260|520:0.4|0.3'), 'toll': ('479985', .74, 8.6, .01, 1.6, -18, 0, 'highpass=f=100,lowpass=f=3200,aecho=0.8:0.6:210|430:0.35|0.25'),
    'streetcar': ('675315', 12.6, 13, 1.5, 4, -18, 0, 'highpass=f=90,lowpass=f=6000'), 'meow': ('756236', .08, 1.35, .02, .3, -15, 1, 'highpass=f=250,lowpass=f=7000'), 'tune': ('724709', 1.0, 2.3, .15, .6, -22, 0, 'highpass=f=300,lowpass=f=3400'),
}
out, at, t = [np.zeros(int(.15 * SR), np.float32)], {}, .15
for k, (f, a, d, i, o, db, pk, fl) in CUTS.items():
    x = level(fade(cut(f, a, d, fl), i, o), db, pk); at[k] = [round(t, 4), round(len(x) / SR, 4)]; out += [x, np.zeros(int(.2 * SR), np.float32)]; t += (len(x) + int(.2 * SR)) / SR
write(np.concatenate(out), 'foley', '96k'); json.dump(at, open(O + 'foley.json', 'w'))
def loop(x, over=2.5):
    """ends where it began"""
    n = int(over * SR); w = np.linspace(0, 1, n, dtype=np.float32); y = x[:-n].copy(); y[:n] = x[:n] * np.sqrt(w) + x[-n:] * np.sqrt(1 - w); return y
write(level(loop(cut('426885', 4, 14.5, 'highpass=f=50,lowpass=f=2400')), -26), 'hum', '64k')
rain = level(cut('532392', 12, 24, 'highpass=f=130'), -23); near = level(cut('760054', 1.5, 20, 'highpass=f=400'), -25); near = np.resize(loop(near, 2), len(rain)); write(level(loop(rain + near * .8), -22), 'rain', '80k')
write(level(loop(cut('681832', 8, 44, 'highpass=f=420,afftdn=nr=20:nf=-58')), -24), 'dawn', '80k')
x = cut('dreams', 0, 175, 'highpass=f=260,lowpass=f=3300,equalizer=f=900:t=q:w=.8:g=3,acompressor=threshold=-22dB:ratio=2.5:attack=20:release=300,aecho=0.85:0.55:38|83:0.22|0.14'); write(level(fade(x, .8, 3), -20), 'radio', '56k')
