"""Independent batch/convolution calculation of the airGR equations.

The browser engine routes queues step-by-step; this reference first computes
production then uses NumPy convolution, detecting UH indexing/split errors.
This is an equation cross-check, not a claim of native R/airGR equivalence.
"""
import json, math
from pathlib import Path
import numpy as np

root=Path(__file__).resolve().parent.parent
rows=[dict(p=([0,0,12,35,6,0,0,70,5,0,0,0,3,0,8][i%15]),e=1.5+(i%7)*.1) for i in range(180)]
fixtures=[]
for model,pars in [('gr4j',[350,.5,90,2.5]),('gr5j',[350,.5,90,2.5,.2]),('gr4h',[350,.05,90,8])]:
    x1,x2,x3,x4=pars[:4];s=.6*x1;r=.3*x3;production=[]
    for row in rows:
        pn=max(row['p']-row['e'],0);en=max(row['e']-row['p'],0)
        sr=s/x1
        ps=x1*(1-sr**2)*math.tanh(min(pn/x1,13))/(1+sr*math.tanh(min(pn/x1,13)))
        es=s*(2-sr)*math.tanh(min(en/x1,13))/(1+(1-sr)*math.tanh(min(en/x1,13)))
        s=max(0,s+ps-es)
        per=s*(1-(1+(s/(x1*(5.25 if model=='gr4h' else 2.25)))**4)**(-.25))
        s-=per;production.append(pn-ps+per)
    exponent=1.25 if model=='gr4h' else 2.5
    def ss(t,two):
        if t<=0:return 0
        if not two:return min(1,(t/x4)**exponent)
        if t<=x4:return .5*(t/x4)**exponent
        return 1-.5*(2-t/x4)**exponent if t<2*x4 else 1
    uh1=np.diff([ss(i,False) for i in range(math.ceil(x4)+1)])
    uh2=np.diff([ss(i,True) for i in range(math.ceil(2*x4)+1)])
    q1=np.convolve(production,uh2)[:len(rows)]*.1
    q9=(np.convolve(production,uh2 if model=='gr5j' else uh1)[:len(rows)])*.9
    q=[]
    for a,b in zip(q9,q1):
        exchange=x2*(r/x3-pars[4]) if model=='gr5j' else x2*(r/x3)**3.5
        r=max(0,r+a+exchange);qr=r*(1-(1+(r/x3)**4)**(-.25));r-=qr
        q.append(qr+max(0,b+exchange))
    fixtures.append(dict(model=model,parameters=pars,depth=q))
out=root/'tests'/'reference-fixtures.json';out.parent.mkdir(exist_ok=True)
out.write_text(json.dumps(dict(source='airGR equations; independent NumPy batch/convolution reference',rows=rows,fixtures=fixtures)),encoding='utf-8')
print('Wrote independent reference for 3 models × 180 intervals')
