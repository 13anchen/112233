"""Causal hourly features and training-only statistical response estimation."""
import numpy as np
from scipy.optimize import nnls
from datetime import datetime,timezone
from functools import lru_cache

@lru_cache(maxsize=100000)
def timestamp(value):
    t=datetime.fromisoformat(value.replace('Z','+00:00'))
    return t.replace(tzinfo=t.tzinfo or timezone.utc).timestamp()

def validate_events(events,require_meteo=True):
    from datetime import datetime
    seen_train=set();seen_validation=set();ids=set()
    for e in events:
        if not e.get('id') or e['id'] in ids:raise ValueError('场次编号缺失或重复')
        ids.add(e['id'])
        rows=e.get('rows',[]);lo=e.get('evalStart',0);hi=e.get('evalEnd',len(rows))
        if e.get('group') not in ('calibration','validation') or not (0<=lo<hi<=len(rows)):raise ValueError('场次分组或评价窗口无效')
        previous=None
        for r in rows:
            stamp=datetime.fromisoformat(r['date'].replace('Z','+00:00'))
            if previous is not None and (stamp-previous).total_seconds()!=3600:raise ValueError('机器学习窗口不能跨缺时段或非小时数据')
            previous=stamp
            if require_meteo and any(not isinstance(r.get(k),(int,float)) or not np.isfinite(r[k]) or r[k]<0 for k in ('p','e')):raise ValueError('降雨/PET缺失或无效，不能自动填补')
            if r.get('q') is not None and (not isinstance(r['q'],(int,float)) or not np.isfinite(r['q']) or r['q']<0):raise ValueError('观测流量无效')
        target=seen_train if e['group']=='calibration' else seen_validation
        dates={timestamp(r['date']) for r in rows[lo:hi]}
        if target.intersection(dates):raise ValueError('同组场次评价窗口存在重复时刻')
        target.update(dates)
    if seen_train.intersection(seen_validation):raise ValueError('训练与验证评价窗口重叠，会造成信息泄漏')
    if not seen_train or not seen_validation:raise ValueError('需要明确的训练和独立验证场次')
    return seen_validation

def window_at(rows,i,lookback,use_q):
    first=i-lookback+1
    if first<0 or (use_q and first<1):return None
    out=[]
    for j in range(first,i+1):
        if use_q:
            q=rows[j-1].get('q')
            if q is None or not np.isfinite(q):return None
            values=[q]
        else:
            r=rows[j];values=[r['p'],r['e']]
        out.append(values)
    return out

def training_samples(events,lookback,use_q):
    reserved=validate_events(events,require_meteo=not use_q);x=[];y=[];skipped=0
    for e in events:
        if e['group']!='calibration':continue
        rows=e['rows']
        for i in range(e['evalStart'],e['evalEnd']):
            q=rows[i].get('q');a=max(0,i-lookback+(0 if use_q else 1))
            if q is None or any(timestamp(r['date']) in reserved for r in rows[a:i+1]):skipped+=1;continue
            w=window_at(rows,i,lookback,use_q)
            if w is None:skipped+=1;continue
            x.append(w);y.append(q)
    if len(x)<30:raise ValueError('完整历史窗口与有效训练流量配对少于30条，请补充资料或调整窗口')
    return np.asarray(x,dtype=np.float32),np.asarray(y,dtype=np.float32),skipped

def estimate_response(events,max_lag=168):
    reserved=validate_events(events)
    max_lag=int(max_lag)
    if not 3<=max_lag<=336:raise ValueError('响应估计搜索上限须为3至336小时')
    train=[e for e in events if e['group']=='calibration'];n=sum(e['evalEnd']-e['evalStart'] for e in train)
    effective=min(max_lag,max(3,n//3-1));x=[];y=[]
    for e in train:
        rows=e['rows'];observed=[r['q'] for r in rows[e['evalStart']:e['evalEnd']] if r.get('q') is not None]
        if len(observed)<10:continue
        baseline=float(np.quantile(observed,.1))
        for i in range(max(e['evalStart'],effective),e['evalEnd']):
            if rows[i].get('q') is None or any(timestamp(r['date']) in reserved for r in rows[i-effective:i+1]):continue
            x.append([rows[i-k]['p'] for k in range(effective+1)]);y.append(max(0.,rows[i]['q']-baseline))
    if len(x)<max(40,2*(effective+1)):raise ValueError('训练资料不足以自动估计响应时间，请手动填写历史窗口')
    a=np.asarray(x,dtype=float);b=np.asarray(y,dtype=float)
    if np.std(a[:,0])<1e-6 or np.var(b)<1e-8:raise ValueError('训练组降雨或流量变化不足，无法估计响应时间；请手动指定窗口')
    ridge=max(float(np.mean(np.sum(a*a,axis=0)))*1e-5,1e-8)
    kernel,_=nnls(np.vstack([a,np.eye(effective+1)*np.sqrt(ridge)]),np.concatenate([b,np.zeros(effective+1)]),maxiter=20*(effective+1))
    mass=float(kernel.sum())
    if mass<1e-10:raise ValueError('没有识别到可信的正雨流响应，请手动指定窗口')
    fit=a@kernel;r2=1-float(np.sum((b-fit)**2))/float(np.sum((b-b.mean())**2))
    cumulative=np.cumsum(kernel)/mass;tail=int(np.searchsorted(cumulative,.95));peak=int(np.argmax(kernel));lookback=max(1,tail+1)
    boundary=tail>=effective-1
    return {'method':'仅训练组，逐场10%分位去基流近似，非负因果雨流响应核，95%权重持续时间','lookback':lookback,'peakLagHours':peak,'responseHours':tail,'searchMaxLag':effective,'requestedMaxLag':max_lag,'fitR2':r2,'samples':len(b),'needsReview':boundary or r2<.05,'boundary':boundary,'kernel':[float(v/mass) for v in kernel],'scope':'统计雨洪响应近似，不等同严格物理汇流时间；验证组不参与估计'}

def fit_scalers(x,y):
    xm=x.mean(axis=(0,1),dtype=np.float64);xs=x.std(axis=(0,1),dtype=np.float64);xs[xs<1e-8]=1
    ym=float(y.mean(dtype=np.float64));ys=float(y.std(dtype=np.float64))
    if ys<1e-8:raise ValueError('训练流量没有足够变化，不能训练回归模型')
    return {'xMean':xm.tolist(),'xStd':xs.tolist(),'yMean':ym,'yStd':ys}

def normalize(x,s):return ((x-np.asarray(s['xMean']))/np.asarray(s['xStd'])).astype(np.float32)
