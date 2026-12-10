"""Fixed hydrology ML worker. No uploaded scripts or external model files are executed."""
import sys,os,json,math,time,zipfile
sys.stdout.reconfigure(encoding='utf-8')
sys.stderr.reconfigure(encoding='utf-8')
from pathlib import Path
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'.local/ml/pythonlibs'))
import numpy as np
from ml_core import training_samples,estimate_response,fit_scalers,normalize,window_at,validate_events

def emit(**value):print(json.dumps(value,ensure_ascii=False,allow_nan=False),flush=True)
def network(kind,features,settings):
    import torch.nn as nn
    if kind=='lstm':
        class LSTM(nn.Module):
            def __init__(self):super().__init__();self.rnn=nn.LSTM(features,int(settings['hidden_size']),batch_first=True);self.fc=nn.Linear(int(settings['hidden_size']),1)
            def forward(self,x):h,_=self.rnn(x);return self.fc(h[:,-1,:]).squeeze(-1)
        return LSTM()
    k=min(int(settings['kernel_size']),int(settings['lookback']));c=int(settings['channels'])
    class CNN(nn.Module):
        def __init__(self):super().__init__();self.net=nn.Sequential(nn.Conv1d(features,c,k),nn.ReLU(),nn.Flatten(),nn.Linear(c*(int(settings['lookback'])-k+1),1))
        def forward(self,x):return self.net(x.transpose(1,2)).squeeze(-1)
    return CNN()

def options(body):
    from math import isfinite
    kind=body.get('model');s=body.get('settings',{})
    limits={'lookback':(1,336,True),'epochs':(1,200,True),'hidden_size':(4,128,True),'channels':(4,128,True),'kernel_size':(1,12,True),'learning_rate':(.00001,.5,False),'n_estimators':(1,1000,True),'max_depth':(1,12,True),'C':(.01,1000,False),'epsilon':(.001,1,False),'gamma':(.00001,1,False)}
    required={'lstm':['lookback','epochs','hidden_size','learning_rate'],'cnn':['lookback','epochs','channels','kernel_size','learning_rate'],'xgboost':['lookback','n_estimators','max_depth','learning_rate'],'svr':['lookback','C','epsilon','gamma']}
    if kind not in required:raise ValueError('未知机器学习模型')
    for key in required[kind]:
        v=s.get(key);a,b,integer=limits[key]
        if not isinstance(v,(int,float)) or not isfinite(v) or not a<=v<=b or integer and int(v)!=v:raise ValueError('超参数无效：'+key)
    if not isinstance(body.get('includeQ',False),bool):raise ValueError('历史流量开关必须为布尔值')
    return kind,dict(s)

def predict_rows(model,kind,events,settings,scale,use_q,all_rows=False):
    output=[];total=len(events)
    for num,e in enumerate(events):
        rows=e['rows'];pred=[None]*len(rows);indices=[];windows=[]
        lo=0 if all_rows else e.get('evalStart',0);hi=len(rows) if all_rows else e.get('evalEnd',len(rows))
        def flush():
            if not windows:return
            a=normalize(np.asarray(windows,dtype=np.float32),scale)
            if kind in ('lstm','cnn'):
                import torch
                with torch.no_grad():v=model(torch.from_numpy(a)).cpu().numpy()
            else:v=model.predict(a.reshape(len(a),-1))
            for i,z in zip(indices,v):
                value=max(0.,float(z)*scale['yStd']+scale['yMean'])
                if not math.isfinite(value):raise ValueError('模型产生非有限预测值')
                pred[i]=value
            indices.clear();windows.clear()
        for i in range(lo,hi):
            w=window_at(rows,i,int(settings['lookback']),use_q)
            if w is None:continue
            windows.append(w);indices.append(i)
            if len(windows)>=512:flush()
        flush();output.append({'id':e['id'],'q':pred,'missingPredictions':sum(v is None for v in pred[lo:hi])})
        emit(type='progress',stage='predict',generation=num+1,generations=total,trainLoss=None)
    return output

def train(body):
    kind,settings=options(body);events=body['events'];validate_events(events,require_meteo=not body.get('includeQ',False))
    response=None
    if body.get('windowMode','auto')=='auto' and not body.get('includeQ',False):
        emit(type='progress',stage='response',generation=0,generations=1,trainLoss=None)
        response=estimate_response(events,int(body.get('maxLag',168)))
        if response['needsReview']:raise ValueError('响应估计触及搜索上限或拟合信号不足，请在面板核对估计并手动指定窗口后训练')
        settings['lookback']=response['lookback']
    x,y,skipped=training_samples(events,int(settings['lookback']),body.get('includeQ',False));scale=fit_scalers(x,y)
    x=normalize(x,scale);y=((y-scale['yMean'])/scale['yStd']).astype(np.float32)
    seed=int(body.get('seed',42));np.random.seed(seed);history=[]
    def progress(step,total,loss):
        history.append({'generation':step,'score':float(loss)});emit(type='progress',stage='train',generation=step,generations=total,trainLoss=float(loss))
    if kind in ('lstm','cnn'):
        import torch
        torch.set_num_threads(2);torch.manual_seed(seed);torch.use_deterministic_algorithms(True)
        model=network(kind,x.shape[-1],settings);optimizer=torch.optim.Adam(model.parameters(),lr=settings['learning_rate']);loss_fn=torch.nn.MSELoss()
        from torch.utils.data import TensorDataset,DataLoader
        loader=DataLoader(TensorDataset(torch.from_numpy(x),torch.from_numpy(y)),batch_size=128,shuffle=True,generator=torch.Generator().manual_seed(seed))
        for epoch in range(int(settings['epochs'])):
            model.train();loss_sum=0
            for a,b in loader:optimizer.zero_grad();loss=loss_fn(model(a),b);loss.backward();torch.nn.utils.clip_grad_norm_(model.parameters(),5.);optimizer.step();loss_sum+=float(loss.detach())*len(a)
            progress(epoch+1,int(settings['epochs']),loss_sum/len(x))
        model.eval();engine='PyTorch '+torch.__version__;parameter_count=sum(p.numel() for p in model.parameters())
    elif kind=='xgboost':
        import xgboost as xgb
        class TrainingOnly(xgb.callback.TrainingCallback):
            def after_iteration(self,model,epoch,evals_log):
                progress(epoch+1,int(settings['n_estimators']),float(evals_log['validation_0']['rmse'][-1]));return False
        model=xgb.XGBRegressor(n_estimators=int(settings['n_estimators']),max_depth=int(settings['max_depth']),learning_rate=settings['learning_rate'],objective='reg:squarederror',tree_method='hist',random_state=seed,n_jobs=2,callbacks=[TrainingOnly()])
        flat=x.reshape(len(x),-1);model.fit(flat,y,eval_set=[(flat,y)],verbose=False);engine='XGBoost '+xgb.__version__;parameter_count=None
    else:
        if len(x)>20000:raise ValueError('SVR当前计算预算为20000个训练样本，请缩小训练场次或评价窗口；没有自动抽样')
        from sklearn.svm import SVR
        import sklearn
        model=SVR(C=settings['C'],epsilon=settings['epsilon'],gamma=settings['gamma'],kernel='rbf',cache_size=256)
        emit(type='progress',stage='train',generation=0,generations=1,trainLoss=None);flat=x.reshape(len(x),-1);model.fit(flat,y);progress(1,1,float(np.mean((model.predict(flat)-y)**2)));engine='scikit-learn '+sklearn.__version__;parameter_count=len(model.support_)
    directory=Path(body['artifactDir']);directory.mkdir(parents=True,exist_ok=True)
    info={'schema':'hydrolab-ml-v1','model':kind,'settings':settings,'includeQ':body.get('includeQ',False),'features':[f'Q(t-{lag})' for lag in range(int(settings['lookback']),0,-1)] if body.get('includeQ',False) else ['P(t-k)','PET(t-k)'],'scale':scale,'trainingSamples':len(x),'skippedTrainingSamples':skipped,'trainingFingerprint':body.get('fingerprint'),'area':body.get('area'),'seed':seed,'windowMode':'manual' if body.get('includeQ',False) else body.get('windowMode','auto'),'windowEstimate':response,'history':history,'engine':engine,'parameterCount':parameter_count,'validationUsedForFit':False,'scope':'仅使用此前实测流量Q作为滞后输入；验证为滚动一步预测，不代表无实测Q条件下的降雨驱动整场模拟' if body.get('includeQ',False) else '已知当前小时P/PET条件下流量模拟'}
    if kind in ('lstm','cnn'):torch.save(model.state_dict(),directory/'weights.pt')
    elif kind=='xgboost':model.get_booster().save_model(directory/'trees.json')
    else:
        import joblib
        joblib.dump(model,directory/'svr.joblib')
    (directory/'model.json').write_text(json.dumps(info,ensure_ascii=False,allow_nan=False),encoding='utf-8')
    with zipfile.ZipFile(directory/'model.zip','w',compression=zipfile.ZIP_DEFLATED) as z:
        for f in directory.iterdir():
            if f.name!='model.zip':z.write(f,f.name)
    predictions=predict_rows(model,kind,events,settings,scale,body.get('includeQ',False))
    return {'metadata':info,'predictions':predictions}

def predict(body):
    directory=Path(body['artifactDir']);info=json.loads((directory/'model.json').read_text(encoding='utf-8'));kind=info['model'];s=info['settings']
    if body.get('model')!=kind:raise ValueError('已训练模型与所选模型不一致，请重新选择正确模型')
    if kind in ('lstm','cnn'):
        import torch
        torch.set_num_threads(2);model=network(kind,len(info['scale']['xMean']),s);model.load_state_dict(torch.load(directory/'weights.pt',map_location='cpu',weights_only=True));model.eval()
    elif kind=='xgboost':
        import xgboost as xgb
        model=xgb.XGBRegressor();model.load_model(directory/'trees.json')
    else:
        import joblib
        model=joblib.load(directory/'svr.joblib')
    # Q-only models use previous observed Q at each step; other models use current P/PET.
    from datetime import datetime
    for e in body['events']:
        prior=None
        for r in e['rows']:
            t=datetime.fromisoformat(r['date'].replace('Z','+00:00'))
            if prior is not None and (t-prior).total_seconds()!=3600:raise ValueError('预测输入有缺时段，不能跨缺口构造窗口')
            prior=t
            required=('p','e') if not info.get('includeQ') else ()
            if any(not isinstance(r.get(k),(int,float)) or not np.isfinite(r[k]) or r[k]<0 for k in required):raise ValueError('预测输入缺失或无效')
            q=r.get('q')
            if q is not None and (not isinstance(q,(int,float)) or not np.isfinite(q) or q<0):raise ValueError('预测流量输入无效')
    return {'metadata':info,'predictions':predict_rows(model,kind,body['events'],s,info['scale'],info['includeQ'],body.get('allRows',False))}

def main():
    if sys.argv[1]=='--status':
        import importlib.util
        available={k:importlib.util.find_spec(m) is not None for k,m in [('lstm','torch'),('cnn','torch'),('xgboost','xgboost'),('svr','sklearn')]};emit(type='result',result={'availableModels':available,'python':sys.version.split()[0]});return
    input_path=Path(sys.argv[1]);body=json.loads(input_path.read_text(encoding='utf-8'));action=body.get('action','train')
    if action=='estimate':result=estimate_response(body['events'],int(body.get('maxLag',168)))
    elif action=='train':result=train(body)
    elif action=='predict':result=predict(body)
    else:raise ValueError('不支持的机器学习操作')
    emit(type='result',result=result)
if __name__=='__main__':
    try:main()
    except Exception as exc:emit(type='error',error=str(exc));sys.exit(1)
