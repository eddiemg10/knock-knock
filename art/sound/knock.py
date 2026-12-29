"""Builds the two knock sounds from scratch (no samples): knuckles on an oak door, heard here and through it."""
import subprocess, sys, numpy as np
R = 44100; t = np.arange(int(R*.42))/R; rnd = np.random.default_rng(4)
def knock(far):
    s = np.zeros_like(t)
    # A panel door's lowest bending modes, each dying faster the higher it is
    for f, a, d in ((112, 1, 26), (187, .8, 34), (268, .5, 46), (410, .32, 70), (655, .2, 110), (990, .1, 160)):
        s += (a/(1+(f/230)**2) if far else a)*np.sin(2*np.pi*f*t*(1+.04*np.exp(-t*90)))*np.exp(-d*t*(.7 if far else 1))
    click = rnd.standard_normal(len(t))*np.exp(-t*900); click = np.convolve(click, np.ones(9)/9, 'same')
    s += click*(.05 if far else .9); s *= np.minimum(1, t/.0008); s *= np.minimum(1, (t[-1]-t)/.05)
    return s/np.abs(s).max()*.8
for name, far in (('knock', False), ('knock_far', True)):
    pcm = (knock(far)*32767).astype('<i2').tobytes()
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(R), '-ac', '1', '-i', '-', '-b:a', '96k', f'{sys.argv[1]}/{name}.mp3'], input=pcm, check=True)
