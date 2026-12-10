import React,{useState} from 'react';
import {Download} from 'lucide-react';
import Charts from './Charts';
import {MODELS} from '../engine/models';
import {number,download} from '../lib/api';
export default function PeriodResult({value}){
 const[tab,setTab]=useState('flow'),[period,setPeriod]=useState('all');
 if(!value)return <section className="panel period-result"><h2>指定时段模拟</h2><p className="help">在右侧告诉DeepSeek：“使用当前参数，模拟某年某月某日某时至某年某月某日某时”。它会检查数据覆盖范围后调用模拟工具，结果在这里展示。</p></section>;
 return <section className="panel period-result" data-testid="period-result"><div className="section-title"><h2>指定时段模拟结果</h2><button onClick={()=>download('时段模拟结果.json',JSON.stringify(value,null,2),'application/json')}><Download size={15}/>导出本次结果</button></div><p className="help">{value.source} · {MODELS[value.model].name} · {value.start.slice(0,16).replace('T',' ')} 至 {value.end.slice(0,16).replace('T',' ')}（含终点）</p><p className="help">{value.rows.length}个小时 · {value.metadata?'前置Q历史':'模型预热'}{value.preheatHours}小时 · {value.metadata?'复用已训练模型。':'使用当前参数。'}</p><Charts dataset={{name:value.source,rows:value.rows,stepHours:1,synthetic:false}} q={value.q} history={[]} tab={tab} setTab={setTab} period={period} setPeriod={setPeriod} config={{warmup:0,split:value.rows.length}} objective="NSE" eventWindow={{start:0,end:value.rows.length}} windowLabel="指定模拟时段"/><div className="metrics-strip">{[['NSE','NSE'],['KGE','KGE'],['RMSE','RMSE / m³·s⁻¹'],['PBIAS','PBIAS / %']].map(([k,label])=><div key={k}><span>{label}</span><strong>{number(value.metrics[k])}</strong></div>)}</div><p className="help">有效观测{value.metrics.n}条 · 洪峰偏差{number(value.metrics.peakError,2)}% · 峰时差{value.metrics.peakLag??'—'}小时。正值为模拟偏高/偏晚。</p><p className="help">参数可在唯一的“模型率定和验证”面板核对。结果原因可在右侧继续提问。</p>{value.warnings.map(w=><p className="help" key={w}>{w}</p>)}</section>;
}
