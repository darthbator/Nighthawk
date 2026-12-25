"""Mixes the street heard on the way in. usage: python tools/build_sound.py   (pip install imageio-ffmpeg)

All sources are CC0 from freesound.org; most are vintage Hollywood effects uploaded by craigsmith.
Times: (file, start in source, length, start in mix, gain dB, pan from, pan to, filters)
"""
import os, subprocess, imageio_ffmpeg
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); LEN = 17
far = 'highpass=f=260,lowpass=f=2100,aecho=0.8:0.55:70|140|230:0.4|0.3|0.2'
T = [
    ('438140', 20.0, 17.0, 0.0, -12, 0, 0, 'highpass=f=90,lowpass=f=3200,afftdn=nr=14'),    # 1930s city traffic: the bed, kept low
    ('480669', 1.0, 17.0, 0.0, 3, -.25, .25, 'highpass=f=140,lowpass=f=7000,afftdn=nr=10'),   # people walking on the pavement
    ('867051', 3.2, 15.8, 0.0, 8, .3, .1, 'highpass=f=200,lowpass=f=5000'),                   # the din of talk
    ('128124', 3.4, 6.5, 0.0, -11, -.8, .8, 'highpass=f=90,lowpass=f=3500'),                                 # a car goes by at once
    ('675240', 12.55, 11.0, 1.7, -4, .55, -.8, 'highpass=f=50'),                              # another starts up and pulls away
    ('675263', 4.4, 9.0, 4.6, 1, -.9, .9, 'highpass=f=80,lowpass=f=5200'),                   # one passes leaning on its horn
    ('438617', 5.35, .75, 1.5, 17, -.6, -.6, far), ('438617', 6.98, 1.2, 4.0, 15, .7, .7, far), ('438617', 5.35, .75, 11.2, 14, -.3, -.3, far), # horns, a block or two over
    ('438253', 3.0, 11.8, 2.4, 13, .75, .35, 'highpass=f=350,lowpass=f=1700,aecho=0.8:0.6:110|210|340:0.5|0.4|0.3'),  # a hand-cranked siren, far off
]
ins, fc = [], []
for i, (f, a, d, at, g, p0, p1, fl) in enumerate(T):
    ins += ['-ss', str(a), '-t', str(d), '-i', f'{R}/assets-src/sound/{f}.mp3']; fi = min(1.2, d * .12); fo = min(2.2, d * .3)
    pan = f'({p0}+({p1 - p0})*t/{d})'
    fc.append(f"[{i}]aresample=44100,aformat=channel_layouts=mono,{fl},volume={g}dB,afade=t=in:d={fi},afade=t=out:st={d - fo}:d={fo},asplit[a{i}][b{i}];"
              f"[a{i}]volume='cos((1+{pan})*PI/4)':eval=frame[l{i}];[b{i}]volume='sin((1+{pan})*PI/4)':eval=frame[r{i}];[l{i}][r{i}]join=inputs=2:channel_layout=stereo,adelay={int(at * 1000)}:all=1[t{i}]")
g = ';'.join(fc) + ';' + ''.join(f'[t{i}]' for i in range(len(T))) + f'amix=inputs={len(T)}:normalize=0:duration=longest,atrim=0:{LEN},acompressor=threshold=-20dB:ratio=2.2:attack=15:release=220,loudnorm=I=-18:TP=-2:LRA=9,aresample=44100[o]'
subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), '-v', 'error', '-y', *ins, '-filter_complex', g, '-map', '[o]', '-c:a', 'libmp3lame', '-b:a', '128k', f'{R}/public/sound/street.mp3'], check=True)
print(os.path.getsize(f'{R}/public/sound/street.mp3'))
