import React,{useState,useMemo,useRef,useEffect,useCallback} from 'react';
import {Upload,Play,Square,Download,CheckCircle2,AlertCircle,FileText,Activity,Layers,Trash2} from 'lucide-react';
import {MODELS,defaults,defaultBounds,validateParameters} from '../engine/models';
import {readEventFiles,assertSpatialAreaMatches} from '../engine/event-import';
import {GROUP_NAMES,checkEvents,eventFingerprint,evaluateEvents,batchEvidence} from '../engine/events';
import {number,download,api} from '../lib/api';
import {useAgent} from '../hooks/useAgent';
import Charts from './Charts';
import Parameters from './Parameters';
import DataEditor from './DataEditor';
import AgentPanel from './AgentPanel';
import DataPreparation from './DataPreparation';
import TrialRecords from './TrialRecords';
import PeriodResult from './PeriodResult';
import PeriodReport from './PeriodReport';
import {simulatePeriod,periodSources,periodEvidence} from '../engine/period-simulation';
import {compatibleTrials,reportComparison,multiReportMarkdown} from '../engine/multi-report';
import {reportHtml} from '../engine/report';
import {useLocalSources} from '../hooks/useLocalSources';
import {scanSummary} from '../engine/local-sources';
import {selectImport,userArea,analysisOnly} from '../engine/agent-import';
import {resultDetails} from '../engine/agent-evidence';
import {inspectData} from '../engine/data';
import {isML,mlSettings} from '../engine/ml-models';
import {predictionResult,trainingKey} from '../engine/ml-results';
import {metrics} from '../engine/metrics';
import {mlJob} from '../lib/ml-api';
import {detectFloods,resolveDetectionSource,assertHumanSelection} from '../engine/flood-detection';
import FloodDetection from './FloodDetection';
import FloodCandidatePreview from './FloodCandidatePreview';

const fmtTime=s=>s?.slice(0,16).replace('T',' ')||'—';
const metricColumns=[['NSE','NSE'],['KGE','KGE'],['RMSE','RMSE (m³/s)'],['PBIAS','PBIAS (%)'],['peakError','洪峰偏差 (%)'],['peakLag','峰时差 (h)']];
const csv=rows=>'\ufeff'+rows.map(r=>r.map(v=>{const s=v==null?'':String(v);return /[",\n\r]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;}).join(',')).join('\r\n');
function loadMemory(){try{return JSON.parse(localStorage.getItem('hydrolab.eventTrials.v1')||'[]');}catch{return[];}}

export default function FloodWorkbench({basin,status,onSettings,onBasin,onBusy,onNavigate,activeView='data',analysisRequest=0,dataRequest,singleDataset,singleConfig,onSingleData,onEditSingleData,singleTrials=[],singleFingerprint,onRestoreSingle,externalBusy=false}){
 const[events,setEvents]=useState([]),[selectedId,setSelectedId]=useState(''),[config,setConfig]=useState({model:'gr4h',area:basin.values.area??null,objective:'NSE',generations:20,seed:42,mlWindowMode:'manual',mlIncludeQ:true,mlMaxLag:168}),[params,setParams]=useState(()=>defaults('gr4h')),[bounds,setBounds]=useState(()=>defaultBounds('gr4h'));
 const[result,setResult]=useState(null),[progress,setProgress]=useState(null),[running,setRunning]=useState(false),[reading,setReading]=useState(false),[confirmed,setConfirmed]=useState(false),[importNotes,setImportNotes]=useState([]),[error,setError]=useState(''),[view,setView]=useState('results'),[tab,setTab]=useState('flow'),[period,setPeriod]=useState('all'),[showHistory,setShowHistory]=useState(false),[filter,setFilter]=useState('all'),[report,setReport]=useState(null),[reportBusy,setReportBusy]=useState(false),[trials,setTrials]=useState(loadMemory);
 const[focus,setFocus]=useState('解释各场拟合表现、率定与验证差异、洪峰时序和水量偏差，并说明参数率定前后的变化及需要进一步核查的原因。'),[comparisonChoice,setComparisonChoice]=useState('none');
 const[periodResult,setPeriodResult]=useState(null),[periodReportBusy,setPeriodReportBusy]=useState(false),[periodTrials,setPeriodTrials]=useState(()=>{try{return JSON.parse(localStorage.getItem('hydrolab.periodTrials.v1')||'[]');}catch{return[];}});
 const fileRef=useRef(),outputRef=useRef(),groupRef=useRef(null),workerRef=useRef(null),rejectRef=useRef(null),snapshot=useRef(),operation=useRef(false);
 const showError=useCallback(message=>setError(message),[]);
 const[scope,setScope]=useState('batch');
 const[trained,setTrained]=useState(null),[responseEstimate,setResponseEstimate]=useState(null),[mlStatus,setMLStatus]=useState(null);
 const mlAbort=useRef(null);const machineLearning=isML(config.model);
 useEffect(()=>{fetch('/api/ml/status').then(r=>r.json()).then(setMLStatus).catch(()=>setMLStatus({availableModels:{},error:'无法探测机器学习运行环境'}));},[]);
 const[modelChosen,setModelChosen]=useState(false);
 const[detectionReport,setDetectionReport]=useState(null);
 const[importSession,setImportSession]=useState(null),importRef=useRef(null),autoConfirmedArea=useRef(null);
 const scanned=useCallback(r=>{importRef.current=r;setImportSession(r);},[]);
 const local=useLocalSources({status,onScan:scanned,getScan:()=>importRef.current});
 const quality=useMemo(()=>checkEvents(events,config),[events,config.objective]);
 const fingerprint=useMemo(()=>eventFingerprint(events),[events]);
 const selected=events.find(e=>e.id===selectedId)||events[0];
 const selectedResult=result?.events.find(e=>e.id===selected?.id);
 const comparison=useMemo(()=>reportComparison({choice:comparisonChoice,result,trials,fingerprint,config}),[comparisonChoice,result,trials,fingerprint,config]);
 const evidence=useMemo(()=>({...batchEvidence({events,config,params,bounds,result,basin}),inputProvenance:importNotes,analysisRequest:{focus,comparison}}),[events,config,params,bounds,result,basin,importNotes,focus,comparison]);
 const signature=JSON.stringify({fingerprint,config,params,bounds,basin:basin.values,focus,comparison});
 snapshot.current={modelChosen,events,config,params,bounds,confirmed,quality,fingerprint,result,evidence,signature,trained};
 useEffect(()=>{if(activeView==='report')setView('analysis');else if(activeView==='results')setView('results');window.scrollTo({top:0});},[activeView,analysisRequest]);
 const previousArea=useRef(basin.values.area);
 useEffect(()=>{if(previousArea.current!==basin.values.area){previousArea.current=basin.values.area;if(Number.isFinite(basin.values.area)&&basin.values.area>0)setConfig(c=>({...c,area:basin.values.area}));setResult(null);setConfirmed(autoConfirmedArea.current===basin.values.area&&snapshot.current.quality.ok);autoConfirmedArea.current=null;}},[basin.values.area]);
 useEffect(()=>()=>{workerRef.current?.terminate();rejectRef.current?.(new Error('场次工作台已关闭'));},[]);
 function invalidate(dataChanged=false){setPeriodResult(null);setResult(null);setProgress(null);if(dataChanged)setConfirmed(false);}
 function modifyConfig(patch){setResponseEstimate(null);setConfig(c=>({...c,...patch}));invalidate('objective'in patch);}
 function modifyEvent(id,patch){setEvents(list=>list.map(e=>e.id===id?{...e,...patch,...(e.detection?{selectionConfirmed:false}:{})}:e));invalidate(true);}
 function checkReady(){const s=snapshot.current;assertHumanSelection(s.events);if(!s.confirmed||!s.quality.ok)throw new Error('请先在数据管理确认全部场次');if(!isML(s.config.model)&&(!Number.isFinite(s.config.area)||s.config.area<=0))throw new Error('请在数据管理确认真实流域面积，单位km²');return s;}
 function saveTrial(value,s){const record={created:value.completedAt||new Date().toISOString(),dataFingerprint:s.fingerprint,config:s.config,params:value.params,bounds:s.bounds,summary:value.summary,artifactId:value.artifactId,metadata:value.metadata,trainingKey:trainingKey(s.events,s.config,value.params),eventMetrics:value.events.map(e=>({name:e.name,group:e.group,metrics:e.metrics})),evaluations:value.evaluations||0};setTrials(old=>{const next=[record,...old].slice(0,20);try{localStorage.setItem('hydrolab.eventTrials.v1',JSON.stringify(next));}catch{setError('试验记忆存储空间不足，请导出当前结果');}return next;});}
 async function mlTask(body){
  if(operation.current)throw new Error('已有计算任务运行中');
  operation.current=true;setRunning(true);setError('');setProgress({stage:'prepare',generation:0,generations:1});
  const controller=new AbortController();mlAbort.current=controller;
  try{return await mlJob(body,{signal:controller.signal,onProgress:setProgress});}
  finally{mlAbort.current=null;operation.current=false;setRunning(false);setProgress(null);}
 }
 async function estimateWindow(){
  const s=checkReady();const r=await mlTask({action:'estimate',events:s.events,maxLag:s.config.mlMaxLag||168});setResponseEstimate(r);
  return {summary:r.needsReview?'估计需要核查，请手动设置历史窗口':'已用训练组估计统计响应窗口',...r};
 }
 async function trainML(overrides={}){
  const s=checkReady(),settings={...s.config,...overrides,mlIncludeQ:true,mlWindowMode:'manual'};
  const response=await mlTask({action:'train',model:settings.model,settings:mlSettings(settings.model,s.params),events:s.events,includeQ:true,windowMode:'manual',seed:settings.seed,area:settings.area,fingerprint:s.fingerprint});
  const actual=MODELS[settings.model].parameters.map(p=>response.metadata.settings[p.key]);
  const value={...predictionResult(s.events,response),params:actual,config:settings,fingerprint:s.fingerprint,completedAt:new Date().toISOString()};setShowHistory(true);
  setParams(actual);setConfig(settings);setTrained({artifactId:response.artifactId,metadata:response.metadata,key:trainingKey(s.events,settings,actual)});setResponseEstimate(response.metadata.windowEstimate);setResult(value);setScope('batch');setPeriodResult(null);setComparisonChoice('none');saveTrial(value,{...s,config:settings});onNavigate('analysis');
  return {summary:'模型训练及保留验证组评价已完成',training:response.metadata,metrics:value.summary};
 }
 function requireTrained(s,values=s.params){if(!s.trained||s.trained.key!==trainingKey(s.events,s.config,values))throw new Error('没有与当前数据及设置匹配的训练模型，请先训练；更改输入、历史流量开关或超参数后需重新训练');return s.trained;}
 async function predictML(s,values=s.params){
  const model=requireTrained(s,values),response=await mlTask({action:'predict',model:s.config.model,artifactId:model.artifactId,events:s.events});
  const value={...predictionResult(s.events,response),params:[...values],config:{...s.config},fingerprint:s.fingerprint,completedAt:new Date().toISOString()};setResult(value);setShowHistory(true);setScope('batch');setPeriodResult(null);onNavigate('analysis');return {summary:'已复用已训练模型，未重新训练',training:response.metadata,metrics:value.summary};
 }
 async function predictPeriodML(s,args){
  const model=requireTrained(s),input=simulatePeriod({events:s.events,dataset:singleDataset,model:s.config.model,params:s.params,area:s.config.area,...args,prepareOnly:true});
  const prediction=await mlTask({action:'predict',model:s.config.model,artifactId:model.artifactId,events:[{id:input.input.id,rows:input.history,evalStart:input.first,evalEnd:input.history.length}]});
  const rows=input.history.slice(input.first),q=prediction.predictions[0].q.slice(input.first);if(!q.some(Number.isFinite))throw new Error('指定时段缺少足够的历史输入；启用历史Q时需提供此前实测流量。请补充数据或选择可覆盖时段');
  return {source:input.input.name,sourceId:input.input.id,start:rows[0].date,end:rows.at(-1).date,model:s.config.model,params:[...s.params],area:s.config.area,rows,q,metrics:metrics(rows.map(r=>r.q),q),availableHistoryHours:input.first,preheatHours:Math.min(input.first,model.metadata.settings.lookback-1+(model.metadata.includeQ?1:0)),preheatStart:input.history[Math.max(0,input.first-model.metadata.settings.lookback+1-(model.metadata.includeQ?1:0))].date,completedAt:new Date().toISOString(),metadata:prediction.metadata,warnings:[prediction.metadata.scope,'使用已训练模型，不重新训练；缺历史或缺滞后Q的小时不预测，不插值。本次为探索性时段结果，不新增独立验证。']};
 }
 async function calibrate(overrides={}){
  if(isML(snapshot.current.config.model))return trainML(overrides);
  if(operation.current)throw new Error('已有场次任务运行中');
  setScope('batch');setPeriodResult(null);const s=checkReady(),settings={...s.config,...overrides};
  if(!Number.isInteger(settings.generations)||settings.generations<1||settings.generations>300)throw new Error('率定代数须为1至300的整数');
  operation.current=true;setRunning(true);setError('');setProgress({generation:0,generations:settings.generations,evaluations:0,history:[]});
  return new Promise((resolve,reject)=>{
   const worker=new Worker(new URL('../engine/compute.worker.js',import.meta.url),{type:'module'});workerRef.current=worker;rejectRef.current=reject;
   const finish=()=>{worker.terminate();workerRef.current=null;rejectRef.current=null;operation.current=false;setRunning(false);};
   worker.onmessage=({data})=>{
    if(data.type==='progress')setProgress(data);
    else if(data.type==='result'){finish();let baseline=null;try{const initial=evaluateEvents(s.events,settings.model,s.params,settings.area);baseline={params:[...s.params],summary:initial.summary};}catch{/* A valid optimized result can exist even when the starting vector is invalid. */}const value={...data.result,config:settings,fingerprint:s.fingerprint,completedAt:new Date().toISOString(),baseline};setConfig(settings);setParams([...value.params]);setResult(value);setProgress(null);setComparisonChoice(baseline?'initial':'none');saveTrial(value,{...s,config:settings});onNavigate('analysis');resolve({summary:`联合率定完成；${value.events.length}场共用一套参数`,parameters:value.params,metrics:value.summary});}
    else if(data.type==='error'){finish();setProgress(null);reject(new Error(data.error));}
   };
   worker.onerror=e=>{finish();setProgress(null);reject(new Error(e.message||'计算线程异常'));};
   worker.postMessage({...settings,events:s.events,params:s.params,bounds:s.bounds});
  });
 }
 function cancel(){if(mlAbort.current){mlAbort.current.abort();return;}workerRef.current?.terminate();workerRef.current=null;operation.current=false;setRunning(false);setProgress(null);rejectRef.current?.(new Error('已停止率定，未把未完成的搜索作为结果'));rejectRef.current=null;}
 async function runAll(values){if(isML(snapshot.current.config.model))return predictML(checkReady(),values);setScope('batch');setPeriodResult(null);const s=checkReady(),p=values||s.params;const value={...evaluateEvents(s.events,s.config.model,p,s.config.area),params:[...p],config:{...s.config},fingerprint:s.fingerprint,completedAt:new Date().toISOString()};setParams([...p]);setResult(value);setComparisonChoice('none');onNavigate('analysis');return {summary:'已用同一套当前参数逐场模拟；尚未执行自动寻优',parameters:p,metrics:value.summary};}
 useEffect(()=>{setPeriodResult(null);},[singleDataset,basin]);
 const detectionSources=[...(importSession?.loaded.events||[]),...(singleDataset?.rows.length&&!(importSession?.loaded.events||[]).some(e=>e.rows===singleDataset.rows)?[{id:'continuous',name:singleDataset.name,rows:singleDataset.rows}]:[])];
 function identifyFloods(source,settings={}){
  const input=resolveDetectionSource(detectionSources,source),r=detectFloods(input,settings);setDetectionReport(r);
  if(!r.events.length)return {summary:'未找到满足当前阈值的候选洪水；不代表不存在洪水，请核查观测和规则',...r};
  setEvents(r.events);setSelectedId(r.events[0].id);setImportNotes(r.warnings);invalidate(true);onNavigate('data','events');
  return {summary:`已列出${r.events.length}场候选洪水，等待用户在数据管理选择分组并确认；尚未训练`,status:'awaiting_user_selection',settings:r.settings,warnings:r.warnings,events:r.events.map(e=>({id:e.id,name:e.name,start:e.rows[e.evalStart].date,end:e.rows[e.evalEnd-1].date,group:null,peakFlow:e.detection.peakFlow,peakTime:e.detection.peakTime,warnings:e.detection.warnings}))};
 }
 const executeTool=async(name,args)=>{
  const s=snapshot.current;
  if(analysisOnly(local.userText.current)&&['configure_model','apply_imported_data','set_basin_area','simulate_period','calibrate_model','run_simulation','train_ml_model','detect_flood_events'].includes(name))throw new Error('用户本轮仅询问已有结果，不能重新模拟、率定或改变配置；请读取inspect_result。');
  if(['simulate_period','calibrate_model','run_simulation','train_ml_model'].includes(name)&&!s.modelChosen)throw new Error('请先询问用户要使用哪个模型，并调用configure_model明确选择；不能擅自使用默认模型。');
  if(name==='inspect_local_path')return local.inspect(args);
  if(name==='import_local_data')return local.importData(args);
  if(name==='detect_flood_events')return identifyFloods(args.source,args.settings||{});
  if(name==='inspect_import'){if(!importRef.current)throw new Error('尚未识别数据，请提供本机位置或在数据面板选择文件夹');return scanSummary(importRef.current);}
  if(name==='configure_model'){
   if(!MODELS[args.model]||MODELS[args.model].stepHours!==1)throw new Error('请选择小时模型：xaj、hbv、hymod、gr4h、lstm、cnn、xgboost、svr');
   const p=args.parameters||(args.model===s.config.model?s.params:defaults(args.model));validateParameters(args.model,p);
   setModelChosen(true);
   const next={...s.config,model:args.model,...(isML(args.model)?{mlIncludeQ:true,mlWindowMode:'manual'}:{})},b=args.model===s.config.model?s.bounds:defaultBounds(args.model);setConfig(next);setParams([...p]);setBounds(b);invalidate();snapshot.current={...s,config:next,params:[...p],bounds:b,result:null};
   return {summary:`已选择${MODELS[args.model].name}，设置已同步参数面板；未进行率定`,model:args.model,parameters:p};
  }
  if(name==='set_basin_area'){
   if(!userArea(local.userText.current,args.area))throw new Error('请用户明确回复“流域面积 xxx km²”，不能使用模型推测值');
   if(basin.raster&&Math.abs(Number(basin.values.area)-args.area)/args.area>.01)throw new Error('与当前空间文件面积冲突，请先核查流域；不能覆盖空间事实');
   onBasin({...basin,values:{...basin.values,area:args.area},provenance:{...basin.provenance,area:'用户在本条对话明确提供'},confirmedAt:new Date().toISOString()});setConfig(c=>({...c,area:args.area}));invalidate(true);return {summary:'已应用用户提供的流域面积',area:args.area};
  }
  if(name==='apply_imported_data'){
   autoConfirmedArea.current=null;
   const value=selectImport(importRef.current,args,basin);onBasin(value.basin);setConfig(c=>({...c,area:value.basin.values.area}));invalidate(true);
   if(value.mode==='continuous'){onSingleData(value.dataset);if(!isML(s.config.model)){setEvents([]);setSelectedId('');setConfirmed(false);}else setConfirmed(s.confirmed&&Math.abs(s.config.area-value.basin.values.area)<1e-8);}
   else{setEvents(value.events);setSelectedId(value.events[0]?.id||'');setImportNotes(importRef.current.warnings);setConfirmed(value.quality.ok);autoConfirmedArea.current=value.quality.ok?value.basin.values.area:null;}
   return {summary:value.quality.ok?'数据已应用，面板可预览':'数据已应用预览，计算前需解决缺项',status:value.quality.ok?'ready':'needs_input',mode:value.mode,area:value.basin.values.area,issues:value.quality.errors||[],warnings:value.quality.warnings||[]};
  }
  if(name==='inspect_result')return resultDetails({result:s.result,periodResult,...args,scope:args.scope||(scope==='batch'?'events':scope)});
  if(name==='inspect_basin')return {summary:'已读取当前流域属性摘要',values:basin.values,provenance:basin.provenance,source:basin.source,confirmedAt:basin.confirmedAt,spatial:{raster:basin.raster?{width:basin.raster.width,height:basin.raster.height,crs:basin.raster.crs}:null,geometryType:basin.geometry?.type||null},appliedArea:s.config.area};
   if(name==='simulate_period'){if(Object.keys(args).some(k=>!['start','end','source'].includes(k)))throw new Error('时段工具参数无效');if(!spaceReady&&!isML(s.config.model))throw new Error('请先确认真实流域面积');setScope('period');const value=isML(s.config.model)?await predictPeriodML(s,args):simulatePeriod({events:s.events,dataset:singleDataset,model:s.config.model,params:s.params,area:s.config.area,...args});setPeriodResult(value);const evidence=periodEvidence(value,basin);setPeriodTrials(old=>{const next=[{created:value.completedAt,evidence},...old].slice(0,20);try{localStorage.setItem('hydrolab.periodTrials.v1',JSON.stringify(next));}catch{}return next;});onNavigate('analysis');return {summary:`已完成指定时段模拟：${value.source}，${value.rows.length}小时${isML(s.config.model)?'，使用此前实测Q作滞后输入':'，使用物理模型预热'}`,...evidence};}
  if(name==='inspect_data'){const continuous=singleDataset?.rows.length?inspectData(singleDataset):null;return {sources:periodSources(s.events,singleDataset).map(x=>({id:x.id,name:x.name,start:x.rows[0]?.date,end:x.rows.at(-1)?.date})),...s.quality,summary:s.events.length?(s.quality.ok?'所有场次数据检查通过':'场次数据需要修复'):(continuous?'已提供连续时序；模拟与联合率定条件分别检查':'尚未提供可用时序'),continuous,candidateSelectionRequired:s.events.some(e=>e.detection&&!e.selectionConfirmed),detectionSources:detectionSources.map(e=>({id:e.id,name:e.name||e.source,preSeparated:!!(e.group||e.eventDefinition||e.windowSource)})),events:s.events.map(e=>({name:e.name,group:e.group,start:e.rows[e.evalStart]?.date,end:e.rows[e.evalEnd-1]?.date,preheatHours:e.evalStart,windowSource:e.windowSource}))};}
  if(name==='list_models')return {summary:'小时模型列表',models:Object.values(MODELS).filter(m=>m.stepHours===1)};
  if(name==='run_simulation')return runAll(args.parameters);
  if(name==='estimate_response_time'){if(!isML(s.config.model))return {summary:'历史Q窗口仅适用于机器学习模型'};const i=MODELS[s.config.model].parameters.findIndex(p=>p.key==='lookback'),lookback=s.params[i]||24;setConfig(c=>({...c,mlIncludeQ:true,mlWindowMode:'manual'}));return {summary:`已采用参数面板中的历史Q窗口：${lookback}小时`,lookback,input:'仅此前实测Q'};}
  if(name==='train_ml_model'){if(!isML(s.config.model))throw new Error('请先选择机器学习模型');return trainML();}
  if(name==='calibrate_model'){if(isML(s.config.model))return trainML();if(Object.keys(args).some(k=>!['objective','generations'].includes(k))||!Number.isInteger(args.generations)||args.generations<5||args.generations>80)throw new Error('智能体率定仅允许目标函数与5至80代预算');return calibrate(args);}
  if(name==='evaluate_result'&&periodResult&&scope==='period')return {summary:'已读取指定时段的真实模拟结果',...periodEvidence(periodResult,basin)};
  if(name==='evaluate_result')return {summary:s.result?'逐场及分组评价已完成':'请先运行模拟',metrics:s.result?.summary,parameters:s.result?.params,training:s.result?.metadata,eventMetrics:s.result?.events.map(e=>({name:e.name,group:e.group,metrics:e.metrics}))};
  if(name==='recall_trials')return {summary:'已读取最近多场洪水试验记忆',trials:loadMemory().slice(0,5),periodTrials:periodTrials.slice(0,5)};
  throw new Error('未支持的工具');
 };
 const agent=useAgent({beforeSend:local.register,context:()=>{const s=snapshot.current;return {...s.evidence,activeResultScope:scope,modelChosen:s.modelChosen,localFiles:!!status?.localFiles,localSources:local.sources,sourceErrors:local.errors,imported:importRef.current?scanSummary(importRef.current):null,candidateSelectionRequired:s.events.some(e=>e.detection&&!e.selectionConfirmed),detectionSources:detectionSources.map(e=>({id:e.id,name:e.name||e.source,preSeparated:!!(e.group||e.eventDefinition||e.windowSource)})),sources:periodSources(s.events,singleDataset).map(x=>({id:x.id,name:x.name,start:x.rows[0]?.date,end:x.rows.at(-1)?.date})),requestedPeriod:periodResult?periodEvidence(periodResult,basin):null,metrics:s.result?.summary||'尚未模拟',budget:'单轮最多2次率定/训练；物理模型每次5–80代，机器学习按面板预算训练，不用验证组选参',mode:'连续工作区：用户可指定时段模拟；调用simulate_period，只用当前参数。验证组不得参与寻优。'};},executeTool,onError:()=>{},onStop:()=>{if(operation.current)cancel();}});
 const taskBusy=running||reading||reportBusy||periodReportBusy||agent.busy,locked=taskBusy||externalBusy;
 useEffect(()=>{onBusy(taskBusy);return()=>onBusy(false);},[taskBusy,onBusy]);
 function applyFolderEvents(loaded){
  assertSpatialAreaMatches(basin,loaded.area);
  setEvents(loaded.events);setSelectedId(loaded.events[0]?.id||'');setImportNotes(loaded.warnings);invalidate(true);
  if(Number.isFinite(loaded.area)&&loaded.area>0){setConfig(c=>({...c,area:loaded.area}));onBasin({...basin,values:{...basin.values,area:loaded.area,...(loaded.basinName?{name:loaded.basinName}:{})},provenance:{...basin.provenance,area:'场次导入包或原工作簿子流域面积表'},source:'文件夹识别的场次数据'});}
 }
 async function importFiles(files){
  if(!files.length)return;setReading(true);setError('');
  try{
   const loaded=await readEventFiles(files,groupRef.current);
   assertSpatialAreaMatches(basin,loaded.area);
   const replace=groupRef.current==null,next=replace?loaded.events:[...events.filter(e=>e.group!==groupRef.current),...loaded.events];
   setEvents(next);setSelectedId(next[0]?.id||'');setImportNotes(loaded.warnings);invalidate(true);
   if(Number.isFinite(loaded.area)&&loaded.area>0){setConfig(c=>({...c,area:loaded.area}));onBasin({...basin,values:{...basin.values,area:loaded.area,...(loaded.basinName?{name:loaded.basinName}:{})},provenance:{...basin.provenance,area:'场次导入包或原工作簿子流域面积表'},source:'场次导入数据'});}
  }catch(e){showError(e.message);}finally{setReading(false);if(fileRef.current)fileRef.current.value='';}
 }
 function selectFiles(group){groupRef.current=group;fileRef.current.click();}
 async function generate(){setReportBusy(true);setError('');try{const s=checkReady();if(!s.result)throw new Error('请先完成全部场次模拟或联合率定，再生成分析报告');const response=await api('/api/report',{evidence:s.evidence});setReport({...response,signature:s.signature,evidence:s.evidence});}catch(e){showError(e.message);}finally{setReportBusy(false);}}
 async function exportAll(){
  try{
   const s=checkReady();if(!s.result)throw new Error('请先模拟或率定');
   const {zipSync,strToU8}=await import('fflate');
   const files={};
   files['event-metrics.csv']=strToU8(csv([['event','group','start','end','valid_observations',...metricColumns.map(([k])=>k)],...s.result.events.map(e=>[e.name,e.group,e.rows[e.evalStart].date,e.rows[e.evalEnd-1].date,e.metrics.n,...metricColumns.map(([k])=>e.metrics[k])])]));
   files['parameters.csv']=strToU8(csv([['parameter','meaning','unit','value','lower','upper'],...MODELS[s.config.model].parameters.map((p,i)=>[p.key,p.name,p.unit,s.result.params[i],...s.bounds[i]])]));
   files['experiment.json']=strToU8(JSON.stringify({schema:'hydrolab-event-experiment-v1',evidence:s.evidence,events:s.events,result:{...s.result,events:s.result.events.map(e=>({...e,q:Array.from(e.q)}))},report},null,2));
   for(let i=0;i<s.result.events.length;i++){const e=s.result.events[i];files[`events/${i+1}-${e.group}.csv`]=strToU8(csv([['date','P','PET','Qobs','Qsim','included_in_evaluation'],...e.rows.map((r,j)=>[r.date,r.p,r.e,r.q,e.q[j],j>=e.evalStart&&j<e.evalEnd?1:0])]));}
   download('hydrolab-flood-results.zip',zipSync(files),'application/zip');
  }catch(e){showError(e.message);}
 }
 const chart=useMemo(()=>{
  if(!selectedResult)return null;
  const start=showHistory?0:selectedResult.evalStart,end=showHistory?selectedResult.rows.length:selectedResult.evalEnd;
  return {dataset:{name:selectedResult.name,rows:selectedResult.rows.slice(start,end),stepHours:1,synthetic:false},q:selectedResult.q.slice(start,end),window:{start:selectedResult.evalStart-start,end:selectedResult.evalEnd-start}};
 },[selectedResult,showHistory]);
 const visible=events.filter(e=>filter==='all'||e.group===filter);
 const finished=result?.metadata?(result.metadata.includeQ?'机器学习 · 滚动预测结果':'机器学习 · 流量模拟结果'):result?.algorithm?'联合率定结果':'当前参数模拟';
 const spaceReady=Number.isFinite(config.area)&&config.area>0&&!!(basin.confirmedAt||(basin.provenance?.area&&!basin.provenance.area.includes('示例')));
 const dataReady=confirmed&&quality.ok&&(spaceReady||machineLearning);
 const historyOptions=compatibleTrials(trials,result,fingerprint,config).slice(0,10);
 const reportText=(report||result)?multiReportMarkdown(report?.evidence||evidence,report):'';
 function confirmData(){setError('');if(!spaceReady&&!machineLearning){setConfirmed(false);showError('请先在空间数据中确认流域面积');return;}if(!quality.ok){setConfirmed(false);showError(quality.errors.slice(0,8).join('；'));return;}setEvents(list=>list.map(e=>e.detection?{...e,selectionConfirmed:true}:e));setConfirmed(true);}
 function restoreBatch(t){setModelChosen(true);setConfig({...t.config});setParams([...t.params]);setBounds(t.bounds.map(b=>[...b]));if(t.artifactId)setTrained({artifactId:t.artifactId,metadata:t.metadata,key:t.trainingKey});invalidate(t.config.objective!==config.objective);onNavigate('events');}
 return <div className="flood-layout workflow-layout"><div className="flood-main">{error?<div className="flood-error" role="alert"><AlertCircle size={18}/><span>{error}</span><button onClick={()=>setError('')}>关闭</button></div>:null}
  <div className="workflow-stage" id="section-data" data-workflow-section="data" style={['data','long'].includes(activeView)?undefined:{display:'none'}}><DataPreparation importSession={importSession} onScan={scanned} onFolderEvents={applyFolderEvents} basin={basin} onBasin={onBasin} onError={showError} disabled={locked} dataset={singleDataset} config={singleConfig} onData={onSingleData} onEditData={onEditSingleData} request={dataRequest}>
  <section className="panel flood-intro"><div className="section-title"><div className="heading-icon"><Layers size={22}/><h2>场次数据准备</h2></div><span className="secondary">1小时尺度</span></div><p className="help">准备全部率定与验证场次，核对时间、分组、评价窗口、流量缺测和输入单位。空间属性与场次数据共享同一流域面积。</p>
   <details className="manual-import"><summary>高级场次导入（手动指定分组）</summary><div className="button-row"><button disabled={locked} onClick={()=>selectFiles(null)}><Upload size={16}/>导入全部场次包 / Excel</button><button disabled={locked} onClick={()=>selectFiles('calibration')}>批量选择率定CSV</button><button disabled={locked} onClick={()=>selectFiles('validation')}>批量选择验证CSV</button></div><input ref={fileRef} data-testid="batch-file-input" type="file" multiple hidden accept=".zip,.xlsx,.xls,.csv" onChange={e=>importFiles([...e.target.files])}/></details>
   <p className="help">ZIP可含率定/验证子目录及评价窗口清单；Excel按工作表和event_id/洪水编号分场，所有工作表均参与识别。两组CSV按钮分别替换该组，不影响另一组。每场内部需等间隔，场次之间无需连续，更不要求30年资料。</p>
   <div className="flood-counters"><div><span>率定场次</span><strong>{events.filter(e=>e.group==='calibration').length}</strong></div><div><span>验证场次</span><strong>{events.filter(e=>e.group==='validation').length}</strong></div><div><span>小时记录</span><strong>{quality.totalRows.toLocaleString()}</strong></div><div><span>检查状态</span><strong className={confirmed&&quality.ok?'accent':''}>{reading?'读取中':confirmed&&quality.ok?'已通过':'待检查'}</strong></div></div>
   
   <details className="quality-details"><summary>输入检查与来源说明 · {quality.errors.length}项错误 / {quality.warnings.length+importNotes.length}项提示</summary>{[...importNotes,...quality.errors,...quality.warnings].map((s,i)=><p className="help" key={i}>{s}</p>)}</details>
   <div className="button-row"><button className="primary" disabled={locked||!events.length} onClick={confirmData}><CheckCircle2 size={16}/>检查并确认全部数据</button>{confirmed&&quality.ok?<span className="help accent">空间面积与场次检查已确认，可以进入模型率定和验证。</span>:null}</div><div className="button-row"><button disabled={locked||!confirmed||!quality.ok||!spaceReady} onClick={()=>onNavigate('events')}>进入模型率定和验证</button><button onClick={()=>onNavigate('data','spatial')}>核对空间数据</button></div>
  </section>
  <section className="panel flood-events"><FloodDetection sources={detectionSources} onDetect={identifyFloods} disabled={locked} report={detectionReport} onError={showError}/><div className="section-title"><h2>场次目录、评价窗口与输入预览</h2><button disabled={!events.length} onClick={()=>download('洪水候选与分组清单.csv',csv([['洪水编号','分组','评价起点','评价终点','峰值流量','峰值时间','用户已确认'],...events.map(e=>[e.name,GROUP_NAMES[e.group]||'待选择',e.rows[e.evalStart]?.date,e.rows[e.evalEnd-1]?.date,e.detection?.peakFlow,e.detection?.peakTime,e.selectionConfirmed?'是':'否'])]),'text/csv;charset=utf-8')}>导出场次清单</button><select aria-label="筛选场次分组" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">全部场次</option><option value="calibration">率定场次</option><option value="validation">验证场次</option></select></div><p className="help">点击洪水编号选择要预览和编辑的输入。评价起止均包含所选小时；评价前为预热，评价后不计指标。窗口修改后需重新检查、重新计算。</p>
   <div className="table-scroll flood-event-scroll"><table className="flood-event-table"><thead><tr><th>洪水编号</th><th>分组</th><th>记录数</th><th>评价起点（含）</th><th>评价终点（含）</th><th>前期历史小时</th><th>操作</th></tr></thead><tbody>{visible.map(e=><tr key={e.id} className={selected?.id===e.id?'selected-event':''}><td><button className="event-select" aria-pressed={selected?.id===e.id} onClick={()=>{setSelectedId(e.id);setView('results');setShowHistory(false);setTab('flow');if(activeView==='results')outputRef.current?.scrollIntoView({behavior:'smooth',block:'start'});}}>{e.name}</button></td><td><select aria-label={`${e.name}分组`} disabled={locked} value={e.group||''} onChange={v=>modifyEvent(e.id,{group:v.target.value})}><option value="">待你选择</option><option value="calibration">率定</option><option value="validation">验证</option></select></td><td>{e.rows.length}</td><td><input aria-label={`${e.name}评价起点`} type="datetime-local" disabled={locked} value={e.rows[e.evalStart]?.date.slice(0,16)||''} onChange={v=>{const i=e.rows.findIndex(r=>r.date.startsWith(v.target.value));if(i>=0)modifyEvent(e.id,{evalStart:i,windowSource:'用户在场次页调整'});}}/></td><td><input aria-label={`${e.name}评价终点`} type="datetime-local" disabled={locked} value={e.rows[e.evalEnd-1]?.date.slice(0,16)||''} onChange={v=>{const i=e.rows.findIndex(r=>r.date.startsWith(v.target.value));if(i>=0)modifyEvent(e.id,{evalEnd:i+1,windowSource:'用户在场次页调整'});}}/></td><td>{e.evalStart}</td><td><button aria-label={`移除${e.name}`} disabled={locked} onClick={()=>{setEvents(list=>list.filter(x=>x.id!==e.id));invalidate(true);}}><Trash2 size={14}/></button></td></tr>)}</tbody></table></div>{!events.length?<p className="flood-empty">尚未导入场次。请选择包含率定与验证数据的ZIP或Excel，或分别多选两组CSV。</p>:null}
   {selected?<details className="quality-details" open><summary>{selected.name} · 输入预览、检查与修改</summary><p className="help">来源：{selected.source}；窗口来源：{selected.windowSource||'未指定，请核对'}。P/PET为mm/小时段，Q为m³/s。</p><FloodCandidatePreview event={selected}/><DataEditor key={selected.id+':'+(selected.revision||0)} dataset={{...selected,stepHours:1,synthetic:false}} onApply={data=>modifyEvent(selected.id,{rows:data.rows,edits:data.edits,revision:data.revision})} onError={showError} disabled={locked}/></details>:null}
  </section>
  </DataPreparation></div>
  <div className="workflow-stage" id="section-events" data-workflow-section="events" style={['calibration','long'].includes(activeView)?undefined:{display:'none'}}>
  <section className="panel flood-settings"><div className="section-title"><h2>模型率定和验证</h2><span className="secondary">{machineLearning?'训练组拟合 · 验证组保留评价':'逐场独立初始化 · 率定场次等权'}</span></div><div className="form-grid">
   <label>水文模型<select value={config.model} disabled={locked} onChange={e=>{setModelChosen(true);const model=e.target.value;modifyConfig({model,...(isML(model)?{mlIncludeQ:true,mlWindowMode:'manual'}:{})});setParams(defaults(model));setBounds(defaultBounds(model));}}>{Object.values(MODELS).filter(m=>m.stepHours===1).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
   <div className="field-summary"><span>流域面积在数据管理中维护</span><button disabled={locked} onClick={()=>onNavigate('data','spatial')}>前往数据管理</button></div>
   {!machineLearning?<><label>等权目标函数<select value={config.objective} disabled={locked} onChange={e=>modifyConfig({objective:e.target.value})}><option value="NSE">逐场NSE平均值最大</option><option value="KGE">逐场KGE平均值最大</option><option value="RMSE">逐场RMSE平均值最小</option></select></label>
   <label>最大迭代代数<input aria-label="联合率定代数" type="number" min="1" max="300" disabled={locked} value={config.generations} onChange={e=>modifyConfig({generations:Number(e.target.value)})}/></label></>:null}
   <label>随机种子<input type="number" disabled={locked} value={config.seed} onChange={e=>modifyConfig({seed:Number(e.target.value)})}/></label>
  </div>{!machineLearning?<p className="help">{MODELS[config.model].initialNote} 每场按相同规则初始化；率定组寻优，验证组保留评价。</p>:null}
   {machineLearning?<div className="ml-settings"><p className="help">运行环境：{mlStatus?.availableModels?.[config.model]?'已就绪':mlStatus?.error||'检测中或缺少依赖，请运行安装机器学习环境脚本'}</p><p className="help">仅用历史实测Q作滞后输入；历史窗口在下方参数面板设置。</p></div>:null}
   <div className="button-row">{running?<button className="danger" onClick={cancel}><Square size={16}/>{machineLearning?'停止训练任务':'停止联合率定'}</button>:<button className="primary" disabled={locked||!confirmed||!quality.ok||(!machineLearning&&!spaceReady)} onClick={()=>calibrate().catch(e=>showError(e.message))}><Play size={16}/>{machineLearning?'训练模型并验证':'开始联合率定'}</button>}<button disabled={locked||!confirmed||!quality.ok||(!machineLearning&&!spaceReady)} onClick={()=>runAll().catch(e=>showError(e.message))}>{machineLearning?'复用已训练模型预测全部场次':'用当前参数模拟全部场次'}</button></div>
<details className="quality-details" data-testid="model-parameters"><summary>{machineLearning?'模型超参数与历史窗口':'统一模型参数与搜索范围'}</summary><Parameters model={config.model} params={params} bounds={bounds} onParameter={(i,value)=>{setParams(old=>old.map((n,j)=>i===j?value===''?'':Number(value):n));invalidate();}} onBound={(i,j,value)=>{setBounds(old=>old.map((b,k)=>k===i?b.map((n,l)=>l===j?value===''?'':Number(value):n):b));invalidate();}} optimized={result?.algorithm?result.params:null} disabled={locked}/></details>
   {progress&&machineLearning?<div className="progress-section" aria-live="polite">{progress.stage==='predict'?'正在生成场次预测':'正在训练'} · {progress.generation}/{progress.generations} · 训练损失 {number(progress.trainLoss,5)}</div>:null}
   {progress&&!machineLearning?<div className="progress-section" aria-live="polite"><div className="progress-track"><span style={{width:`${100*progress.generation/progress.generations}%`}}/></div><span className="help">第{progress.generation}/{progress.generations}代 · 参数试算{progress.evaluations}次 · 各次均运行全部率定场次 · 最优{config.objective} {number(progress.bestScore,5)}</span></div>:null}
  </section>
  </div>
  {(activeView==='long'?['results','report']:['results','report'].includes(activeView)?[activeView]:[]).map(stage=>{const displayView=stage==='report'?'analysis':view;return <div key={stage} className="workflow-stage" id={stage==='results'?'section-analysis':'section-batch-report'} data-workflow-section={stage==='results'?'analysis':'batch-report'}>{stage==='results'&&periodResult?<div className="result-scope"><button aria-pressed={scope==='period'} onClick={()=>setScope('period')}>指定时段结果</button><button aria-pressed={scope==='batch'} disabled={!result} onClick={()=>setScope('batch')}>全部场次结果</button></div>:null}{scope==='period'&&periodResult?(stage==='results'?<PeriodResult value={periodResult}/>:<PeriodReport value={periodResult} basin={basin} onError={showError} onBusy={setPeriodReportBusy} disabled={locked}/>):null}
  {(scope!=='period'||!periodResult)?<section ref={stage==='results'?outputRef:undefined} className="panel flood-output">{stage==='results'?<div className="flood-tabs" role="tablist" aria-label="多场结果视图">{[['results','场次结果'],['summary','指标汇总']].map(([key,label])=><button role="tab" aria-selected={displayView===key} className={displayView===key?'active':''} key={key} onClick={()=>setView(key)}>{label}</button>)}</div>:null}
   {stage==='results'?<div className="result-context"><div><h2>模型结果</h2><button disabled={locked||!result} onClick={exportAll}><Download size={16}/>导出全部结果与参数</button><p className="help">{result?`${finished} · ${result.events.length}场 · ${MODELS[config.model].name} · ${machineLearning?'同一已训练模型':'同一套参数'}`:'尚无计算结果，请先完成模型率定和验证。'}</p></div>{result?<label>选择结果场次<select aria-label="选择结果场次" value={selected?.id||''} onChange={e=>{setSelectedId(e.target.value);setView('results');setTab('flow');setShowHistory(false);}}>{result.events.map(e=><option key={e.id} value={e.id}>{GROUP_NAMES[e.group]} · {e.name}</option>)}</select></label>:<button onClick={()=>onNavigate('events')}>前往模型率定和验证</button>}</div>:null}
   {displayView==='results'&&result?.metadata&&selectedResult?<p className="help">输入为此前 {result.metadata.settings.lookback} 小时实测Q；起始历史不足时不预测。</p>:null}
   {displayView==='results'?selectedResult&&chart?<><div className="section-title"><h2>{selectedResult.name} · {GROUP_NAMES[selectedResult.group]}场次</h2><span className="accent">{finished}</span></div>{result?.metadata?<p className="help">历史Q窗口 {result.metadata.settings.lookback} 小时 · 有效训练样本 {result.metadata.trainingSamples} · 滚动一步预测 · {result.metadata.engine}。<a href={'/api/ml/artifacts/'+result.artifactId}>下载模型</a></p>:null}<p className="help">评价：{fmtTime(selectedResult.rows[selectedResult.evalStart].date)} 至 {fmtTime(selectedResult.rows[selectedResult.evalEnd-1].date)} · 有效观测{selectedResult.metrics.n}条</p><label className="checkbox-label"><input type="checkbox" checked={showHistory} onChange={e=>setShowHistory(e.target.checked)}/>{result?.metadata?'展示评价窗口外数据（指标不变）':'展示全部历史和尾部（指标仍只使用评价窗口）'}</label><Charts key={selectedResult.id+':'+showHistory} dataset={chart.dataset} q={chart.q} history={progress?.history||result.history||[]} tab={tab} setTab={setTab} period={period} setPeriod={setPeriod} config={{warmup:0,split:chart.dataset.rows.length}} objective={machineLearning?'训练损失':config.objective} eventWindow={chart.window}/><div className="metrics-strip">{metricColumns.slice(0,4).map(([key,label])=><div key={key}><span>{label}</span><strong>{number(selectedResult.metrics[key],3)}</strong></div>)}</div><p className="help">洪峰偏差{number(selectedResult.metrics.peakError,2)}% · 峰时差{selectedResult.metrics.peakLag??'—'}小时；正值表示模拟偏高/偏晚。峰时差按本场评价窗口内最大峰计算。</p></>:<div className="flood-empty"><Activity size={30}/><p>尚无本次场次结果。请先在数据管理确认输入，再到模型率定和验证运行计算。</p></div>:null}
   {displayView==='summary'?result?<><div className="section-title"><h2>全部场次评价汇总</h2><button onClick={()=>download('洪水场次指标汇总.csv',csv([['event','group','n',...metricColumns.map(([k])=>k)],...result.events.map(e=>[e.name,e.group,e.metrics.n,...metricColumns.map(([k])=>e.metrics[k])])]),'text/csv;charset=utf-8')}><Download size={15}/>导出指标CSV</button></div><p className="help">逐场等权平均用于比较“平均一场洪水”的表现；有效配对合并指标由所有对应小时重新计算，两者数值可能不同。</p><div className="table-scroll"><table data-testid="batch-summary"><thead><tr><th>分组与汇总方法</th><th>场次/配对数</th>{metricColumns.slice(0,4).map(([k,l])=><th key={k}>{l}</th>)}</tr></thead><tbody>{Object.entries(result.summary).flatMap(([group,s])=>[['逐场等权平均',s.eventMean,`${s.events}场`],['有效配对合并',s.pooled,`${s.validPairs}小时`]].map(([method,m,n])=><tr key={group+method}><td>{GROUP_NAMES[group]} · {method}</td><td>{n}</td>{metricColumns.slice(0,4).map(([k])=><td key={k}>{number(m[k],4)}</td>)}</tr>))}</tbody></table></div><div className="table-scroll"><table><thead><tr><th>场次</th><th>分组</th><th>有效Q</th>{metricColumns.map(([k,l])=><th key={k}>{l}</th>)}</tr></thead><tbody>{result.events.map(e=><tr key={e.id}><td><button className="event-select" onClick={()=>{setSelectedId(e.id);setView('results');setShowHistory(false);}}>{e.name}</button></td><td>{GROUP_NAMES[e.group]}</td><td>{e.metrics.n}</td>{metricColumns.map(([k])=><td key={k}>{number(e.metrics[k],3)}</td>)}</tr>)}</tbody></table></div><p className="help">“—”表示该指标无法定义（如恒定观测）；逐场平均只对有定义的场次计算，不以0代替。合并指标不计算跨场峰时差。</p></>:<p className="flood-empty">运行后展示每场指标与率定/验证两组汇总。</p>:null}
   {displayView==='analysis'?<><div className="section-title"><h2>分析报告 · 大语言模型解释与对比</h2><span className="secondary">计算证据 + DeepSeek报告</span></div><p className="help">分析包含全部率定/验证场次的指标、评价窗口、统一参数和数据质量。只发送摘要证据，不上传完整逐小时序列。</p><div className="report-request"><label>报告分析重点<textarea aria-label="报告分析重点" value={focus} disabled={locked} maxLength={2500} rows={3} onChange={e=>setFocus(e.target.value)}/></label><label>结果对比基线<select aria-label="报告对比基线" value={comparisonChoice} disabled={locked} onChange={e=>setComparisonChoice(e.target.value)}><option value="none">仅解释本次结果</option><option value="initial" disabled={!result?.baseline}>本次率定开始时的参数</option>{historyOptions.map(t=><option key={t.created} value={'trial:'+t.created}>同数据历史试验 · {new Date(t.created).toLocaleString('zh-CN',{hour12:false})}</option>)}</select></label><p className="help">基线按同一数据和评价窗口计算。历史对比仅用于解释，不进入参数寻优或根据验证结果选参。</p></div><div className="button-row"><button className="primary" disabled={locked||!result} onClick={generate}><FileText size={16}/>{reportBusy?'生成中…':'生成分析报告'}</button><button disabled={!result} onClick={()=>download('多场洪水计算证据.json',JSON.stringify(evidence,null,2),'application/json')}>导出计算证据</button>{report?<button onClick={()=>download('多场洪水分析报告.md',reportText,'text/markdown;charset=utf-8')}>导出报告</button>:null}<button disabled={!result&&!report} onClick={()=>download('多场洪水分析报告.html',reportHtml(reportText),'text/html;charset=utf-8')}>导出可打印报告</button></div>{!status?.keyConfigured?<button onClick={onSettings}>配置DeepSeek连接</button>:null}{comparison?<section className="comparison-evidence"><h3>对比证据（数值计算）</h3><p className="help">{comparison.baseline.source}</p><div className="table-scroll"><table><thead><tr><th>分组</th><th>指标</th><th>基线</th><th>本次</th><th>本次减基线</th></tr></thead><tbody>{['calibration','validation'].flatMap(group=>['NSE','KGE','RMSE','PBIAS'].map(key=><tr key={group+key}><td>{GROUP_NAMES[group]}</td><td>{key}</td><td>{number(comparison.baseline.metrics[group].eventMean[key],4)}</td><td>{number(result.summary[group].eventMean[key],4)}</td><td>{number(comparison.deltas[group][key],4)}</td></tr>))}</tbody></table></div><p className="help">{comparison.definition}</p></section>:null}{report?<><p className="help">{report.signature!==signature?'数据或配置已变化，以下为旧快照报告，请重新生成。':`模型响应：${report.model}；依据生成时的全部场次证据。`}</p><article className="report-narrative">{report.content.split('\n').map((line,i)=><p key={i}>{line||'\u00a0'}</p>)}</article></>:<p className="flood-empty">尚未收到DeepSeek分析。账户需要有可用API额度；未返回时不会生成替代性AI结论。</p>}</>:null}
  </section>:null}  </div>;})}<div className="workflow-stage" id="section-trials" data-workflow-section="trials" style={['trials','long'].includes(activeView)?undefined:{display:'none'}}><TrialRecords periodTrials={periodTrials} batchTrials={trials} singleTrials={singleTrials} fingerprint={fingerprint} singleFingerprint={singleFingerprint} onRestoreBatch={restoreBatch} onRestoreSingle={onRestoreSingle} disabled={locked}/></div>
 </div><AgentPanel agent={agent} status={status} onSettings={onSettings} calibrating={running||reportBusy||periodReportBusy||reading||externalBusy}/></div>;
}
