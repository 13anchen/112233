import React,{useState,useEffect,useCallback,useRef} from 'react';
import {Waves,Database,Activity,FileText,NotebookText,Settings as SettingsIcon,Menu,X} from 'lucide-react';
import FloodWorkbench from './components/FloodWorkbench';
import Settings from './components/Settings';
import {getStatus} from './lib/api';
const NAV=[['data',Database,'数据管理'],['events',Waves,'模型率定和验证'],['analysis',Activity,'模型结果'],['batch-report',FileText,'分析报告'],['trials',NotebookText,'试验记录']];
export default function App(){
 const[active,setActive]=useState('data'),[mobileNav,setMobileNav]=useState(false),[settings,setSettings]=useState(false),[status,setStatus]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[dataRequest,setDataRequest]=useState(null);
 const[basin,setBasin]=useState({values:{name:'未导入流域属性',area:null},provenance:{},source:'未导入空间文件',unknown:{}});
 const[dataset,setDataset]=useState({name:'尚未导入连续时序',rows:[],stepHours:1,synthetic:false}),[config,setConfig]=useState({model:'gr4h',area:null});
 const settingsClose=useRef();
 const refresh=useCallback(async()=>{try{setStatus(await getStatus());}catch(e){setError(e.message);}},[]);
 useEffect(()=>{refresh();},[refresh]);
 useEffect(()=>{let frame=0;const update=()=>{frame=0;const line=Math.min(innerHeight*.3,180);let current='data';for(const[key]of NAV){const el=document.getElementById('section-'+key);if(el&&el.getBoundingClientRect().top<=line)current=key;}if(innerHeight+scrollY>=document.documentElement.scrollHeight-5)current='trials';setActive(current);};const onScroll=()=>{if(!frame)frame=requestAnimationFrame(update);};window.addEventListener('scroll',onScroll,{passive:true});window.addEventListener('resize',onScroll);update();return()=>{window.removeEventListener('scroll',onScroll);window.removeEventListener('resize',onScroll);cancelAnimationFrame(frame);};},[]);
 useEffect(()=>{if(!settings)return;const focus=document.activeElement;settingsClose.current?.focus();const key=e=>{if(e.key==='Escape')setSettings(false);};window.addEventListener('keydown',key);return()=>{window.removeEventListener('keydown',key);focus?.focus?.();};},[settings]);
 const navigate=useCallback((key,tab)=>{setMobileNav(false);if(key==='data'&&tab)setDataRequest({tab,request:Date.now()});else document.getElementById('section-'+key)?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'start'});},[]);
 function applyBasin(next){setBasin(next);setConfig(c=>({...c,area:next.values.area}));}
 function loadData(next){setDataset(next);}
 return <div className="app-shell continuous-app"><nav className={'sidebar '+(mobileNav?'open':'')} aria-label="工作区栏目"><a className="brand" href="#section-data" onClick={e=>{e.preventDefault();navigate('data');}}><div className="brand-title"><Waves size={24}/><strong>HYDROLAB</strong></div><span>水文模拟智能体</span></a><div className="navigation">{NAV.map(([key,Icon,label])=><button key={key} className={active===key?'active':''} aria-current={active===key?'location':undefined} onClick={()=>navigate(key)}><Icon size={19}/>{label}</button>)}</div><div className="sidebar-bottom"><div className="local-indicator"><span/>{status?.mode==='hosted'?'在线工作空间':'本机工作空间'}</div><button onClick={()=>{setSettings(true);setMobileNav(false);}}><SettingsIcon size={19}/>设置</button></div></nav>{mobileNav?<button className="nav-backdrop" aria-label="收起导航" onClick={()=>setMobileNav(false)}/>:null}
 <main><header className="page-header"><div className="title-block"><button className="mobile-menu icon-button" aria-label="打开导航" onClick={()=>setMobileNav(v=>!v)}><Menu/></button><h1>水文模拟工作区</h1><p>准备数据、率定验证与解释分析，在同一页面连续完成。</p></div><span className="help">{busy?'任务进行中':'可在右侧指定模拟时段'}</span></header>{error?<div className="flood-error" role="alert">{error}<button onClick={()=>setError('')}>关闭</button></div>:null}<FloodWorkbench basin={basin} onBasin={applyBasin} status={status} onSettings={()=>setSettings(true)} onBusy={setBusy} onNavigate={navigate} activeView="long" dataRequest={dataRequest} singleDataset={dataset} singleConfig={config} onSingleData={loadData} onEditSingleData={loadData}/></main>
 {settings?<div className="settings-overlay" role="dialog" aria-modal="true" aria-label="DeepSeek 连接设置"><div><button ref={settingsClose} className="settings-close" aria-label="关闭设置" onClick={()=>setSettings(false)}><X size={18}/>返回工作区</button><Settings status={status} onUpdate={refresh} onError={setError}/></div></div>:null}</div>;
}

