import React,{useState,useEffect} from 'react';
import {api,download} from '../lib/api';
import {periodEvidence} from '../engine/period-simulation';
export default function PeriodReport({value,basin,onError,onBusy,disabled}){
 const[report,setReport]=useState(null),[busy,setBusy]=useState(false);
 useEffect(()=>{setReport(null);},[value]);
 async function generate(){setBusy(true);onBusy(true);try{const response=await api('/api/report',{evidence:periodEvidence(value,basin)});setReport(response);}catch(e){onError(e.message);}finally{setBusy(false);onBusy(false);}}
 return <section className="panel period-report"><div className="section-title"><h2>指定时段分析报告</h2><button className="primary" disabled={!value||disabled||busy} onClick={generate}>{busy?'DeepSeek分析中…':'生成时段分析报告'}</button></div><p className="help">{value?`${value.source} · ${value.start.slice(0,16)} 至 ${value.end.slice(0,16)}。只发送指标、参数和时段摘要，不发送完整逐小时序列。`:'先在右侧指定需要模拟的时段；计算完成后可在这里生成报告，也可直接请DeepSeek解释当前结果。'}</p>{report?<><button onClick={()=>download('指定时段分析报告.md',report.content,'text/markdown;charset=utf-8')}>导出时段报告</button><p className="help">真实模型响应：{report.model}</p><article className="report-narrative">{report.content.split('\n').map((line,i)=><p key={i}>{line||'\u00a0'}</p>)}</article></>:null}</section>;
}
