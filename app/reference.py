"""Optional offline fixture refresh, with R3's existing Python environment.
Run with -B. Reads only frozen model parameters and synthetic JS preprocessing.
"""
import json
import pickle
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.sparse import csr_matrix
from scipy.special import expit
from sklearn.preprocessing import normalize

app = Path(__file__).resolve().parent
r3 = app.parent / 'm3_high_leverage/r3'
sys.path.insert(0, str(r3))
import reference as ref

ref.P = r3 / '.private'
# Exactly as in R3, share JS tokenization and pixel descriptors, not model arithmetic.
source = """
import {fields,termFrequency} from '../m3_high_leverage/r3/dual_pix.mjs';
import {features} from '../m3_high_leverage/r3/high_pix.mjs';
import {sampleCSV,parseCSV} from './public/intake.mjs';
const rows=parseCSV(sampleCSV).pets;
console.log(JSON.stringify(rows.map((r,i)=>({
  x:fields.map(k=>r[k]),terms:termFrequency(r),
  pixels:i%3?[...features(Uint8Array.from({length:96*64*3},(_,k)=>(k*13+i*41)%256),96,64,384,256)]:null
}))));
"""
samples = json.loads(subprocess.check_output(
    ['node', '--input-type=module', '-e', source], cwd=app))
x = np.array([r['x'] for r in samples], dtype=float)
f = np.array([r['pixels'] or [0]*1372 for r in samples])
m = np.load(ref.P / 'kd.npy')
diag = f @ m[1:] + m[0]
diag[~f.any(1)] = 0
tf = np.zeros((len(samples), 49152), dtype='f4')
for i, r in enumerate(samples):
    for k, v in r['terms']:
        tf[i, k] = v
out = dict(M2=ref.base(x, 2), base100=ref.base(x, 3), core=ref.core(x), KD_pix=diag)
for e in (2, 3):
    def model(key):
        with (ref.P / f'{key}_solo_{e}.pkl').open('rb') as file:
            return pickle.load(file)
    z = model('regular').decision_function(x)
    b, idf, w, scale = model('text')
    t = normalize(csr_matrix(tf).multiply(idf).tocsr()) @ (w * scale) + b
    mu, sd, head = model('vispix')
    q = head.decision_function((diag - mu) / sd)
    a = ref.read(ref.P / f'TV{e}_pix.spec')['weights'][-1]
    out[f'TV{e}_pix'] = expit(a[0] + z*a[1] + t*a[2] + q*a[3])
(app / 'parity.json').write_text(json.dumps({k: v.tolist() for k, v in out.items()}, indent=2) + '\n')
