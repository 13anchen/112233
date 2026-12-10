import React,{useEffect,useState,lazy,Suspense} from 'react';
import BasinManager from './BasinManager';
import DataManager from './DataManager';
import FolderImport from './FolderImport';
const BasinMap3D=lazy(()=>import('./BasinMap3D'));
export default function DataPreparation({basin,onBasin,onError,disabled,dataset,config,onData,onEditData,onFolderEvents,request,children,importSession,onScan}){
 const[incomingBundle,setIncomingBundle]=useState(null),[spatialPreview,setSpatialPreview]=useState(null),[mapLayers,setMapLayers]=useState(null);
 const go=key=>document.getElementById('data-'+key)?.scrollIntoView({behavior:'smooth',block:'start'});
 useEffect(()=>{if(request?.tab)go(request.tab==='single'?'continuous':request.tab);},[request]);
 useEffect(()=>{if(!importSession)return;setMapLayers(importSession.mapLayers);if(importSession.spatial.length===1)setIncomingBundle({bundle:importSession.spatial[0].bundle});},[importSession]);
 return <div className="data-preparation">
  <section className="panel preparation-heading"><h2>数据准备与预览</h2><p className="help">在右侧告诉DeepSeek文件位置和任务，或在下方选择文件夹。识别内容统一显示在这里，可检查和修改后继续。</p></section>
  <Suspense fallback={<section className="panel">正在加载三维地图…</section>}><BasinMap3D basin={spatialPreview||basin} mapLayers={mapLayers} preview={!!spatialPreview&&!spatialPreview.confirmedAt}/></Suspense>
  <div id="data-folder"><FolderImport incomingResult={importSession} onScan={onScan} basin={basin} disabled={disabled} onError={onError} onMapLayers={setMapLayers} onSpatial={bundle=>{setIncomingBundle({bundle});go('spatial');}} onEvents={onFolderEvents} onPreview={go}/></div>
  <div id="data-spatial"><BasinManager showPreview={false} basin={basin} incomingBundle={incomingBundle} onPreview={setSpatialPreview} onApply={onBasin} onError={onError} disabled={disabled}/></div>
  <div id="data-events" className="preparation-event-inputs">{children}</div>
  <div id="data-continuous"><details className="panel continuous-preview" open={!!dataset.rows.length}><summary>连续时序预览与高级字段映射</summary><DataManager dataset={dataset} config={config} onData={onData} onEditData={onEditData} onError={onError} disabled={disabled}/></details></div>
 </div>;
}
