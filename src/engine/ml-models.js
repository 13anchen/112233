const p=(key,name,unit,min,max,value,integer=false)=>({key,name,unit,min,max,value,integer});
const window=p('lookback','历史输入窗口','小时',1,336,24,true);
const lstmWindow=p('lookback','历史输入窗口','小时',1,336,1,true);
const epochs=p('epochs','训练轮数','轮',1,200,30,true);
const rate=p('learning_rate','学习率','',.00001,.2,.001);
const common={family:'ml',stepHours:1,initialNote:'仅使用此前实测流量Q作为滞后输入；按逐小时滚动一步预测。'};
export const ML_MODELS={
 lstm:{...common,id:'lstm',name:'LSTM',description:'长短期记忆网络，历史窗口到小时流量的序列回归',source:'PyTorch nn.LSTM + Adam',parameters:[lstmWindow,epochs,p('hidden_size','隐藏单元数','个',4,128,32,true),rate]},
 cnn:{...common,id:'cnn',name:'CNN',description:'一维卷积网络，因果历史窗口到小时流量回归',source:'PyTorch nn.Conv1d + Adam',parameters:[window,epochs,p('channels','卷积通道数','个',4,128,32,true),p('kernel_size','卷积核长度','小时',1,12,3,true),rate]},
 xgboost:{...common,id:'xgboost',name:'XGBoost',description:'极端梯度提升树，展开历史窗口特征进行流量回归',source:'XGBoost XGBRegressor',parameters:[window,p('n_estimators','提升树数量','棵',1,1000,200,true),p('max_depth','树深度','层',1,12,4,true),p('learning_rate','学习率','',.001,.5,.05)]},
 svr:{...common,id:'svr',name:'SVR',description:'径向基核支持向量回归，使用标准化历史窗口',source:'scikit-learn SVR (RBF)',parameters:[window,p('C','误差惩罚系数','',.01,1000,10),p('epsilon','不敏感误差带','标准化Q',.001,1,.1),p('gamma','RBF核系数','',.00001,1,.02)]},
};
export const isML=id=>!!ML_MODELS[id];
export function mlSettings(id,values){const m=ML_MODELS[id];if(!m||!Array.isArray(values)||values.length!==m.parameters.length)throw new Error('机器学习超参数数量无效');const settings={};m.parameters.forEach((p,i)=>{const v=values[i];if(!Number.isFinite(v)||v<p.min||v>p.max||(p.integer&&!Number.isInteger(v)))throw new Error(`${p.name}须在${p.min}–${p.max}${p.unit}范围${p.integer?'，且为整数':''}`);settings[p.key]=v;});return settings;}
