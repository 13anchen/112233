import React,{useEffect,useRef,useState} from 'react';
import {Map,RotateCcw,Move3d,Plus,Minus,Navigation2,Download} from 'lucide-react';
import {ELEVATION_STOPS} from '../engine/terrain';
import {createTerrainScene} from './terrain-scene';

const EMPTY={stations:[],rivers:[],boundaries:[]};
const INITIAL={terrain:true,shade:true,boundary:true,rivers:true,stations:true,labels:true};
const fmt=(v,d=2)=>v!==null&&v!==undefined&&Number.isFinite(Number(v))?Number(v).toFixed(d):'未提供';

export default function BasinMap3D({basin,mapLayers,preview=false}){
 const host=useRef(),controller=useRef(),settings=useRef(),[interact,setInteract]=useState(false),[vertical,setVertical]=useState(2),[layers,setLayers]=useState(INITIAL),[failure,setFailure]=useState(''),[stats,setStats]=useState(null),[labels,setLabels]=useState([]),[north,setNorth]=useState(0),[selected,setSelected]=useState(null);
 settings.current={interact,vertical,layers};
 const raster=basin?.raster,geometry=basin?.geometry,data=mapLayers||EMPTY;
 useEffect(()=>{
  let disposed=false,scene;setFailure('');setStats(null);setLabels([]);setSelected(null);
  if(raster||geometry)createTerrainScene(host.current,{raster,geometry,data,settings,isCurrent:()=>!disposed,onStats:s=>{if(!disposed)setStats(s);},onLabels:s=>{if(!disposed)setLabels(s);},onNorth:s=>{if(!disposed)setNorth(s);},onSelect:s=>{if(!disposed)setSelected(s);}}).then(s=>{if(disposed)s?.dispose();else {scene=s;controller.current=s;}}).catch(e=>{if(!disposed)setFailure('三维显示暂不可用：'+e.message);});
  return()=>{disposed=true;scene?.dispose();controller.current=null;};
 },[raster,geometry,mapLayers]);
 useEffect(()=>{controller.current?.draw();},[interact,vertical,layers]);
 const chooseStation=s=>setSelected({...s,kind:'station'});
 const gradient=ELEVATION_STOPS.map(([t,c])=>`rgb(${c.join(',')}) ${t*100}%`).join(',');
 return <section className="panel basin-map-panel"><div className="section-title"><div className="heading-icon"><Map size={21}/><h2>流域三维地图</h2></div><span className="secondary">{preview?'待确认空间预览':'当前流域空间视图'}</span></div>
  <div className="terrain-layout"><div className="terrain-main"><div className="terrain-stage">
   <div className="basin-map-scene" ref={host}>{!raster&&!geometry?<div className="map-empty"><Map size={42}/><h3>导入空间数据，查看流域的三维形态</h3><p>有 DEM 就展示真实地形；只有边界则显示平面轮廓。站点和河网从上传文件识别。</p></div>:null}</div>
   {stats&&!failure?<><div className="terrain-frame" aria-hidden="true"/><div className="map-caption">{basin?.values?.name||'当前流域'} · {stats.hasElevation?'DEM 高程':'边界'} / 河网 / 测站</div><div className="map-north"><Navigation2 size={22} style={{transform:`rotate(${north}deg)`}}/><span>N</span></div><div className="terrain-zoom"><button aria-label="放大地图" onClick={()=>controller.current?.zoom(1.25)}><Plus size={18}/></button><button aria-label="缩小地图" onClick={()=>controller.current?.zoom(.8)}><Minus size={18}/></button><button aria-label="全流域视角" onClick={()=>controller.current?.reset()}>全域</button></div>{stats.hasElevation?<div className="elevation-legend"><span>DEM 高程 · m</span><i style={{background:`linear-gradient(90deg,${gradient})`}}/><div><span>{fmt(stats.min,0)}</span><span>{fmt(stats.max,0)}</span></div></div>:null}
   {layers.stations?labels.filter(s=>s.visible).map(s=><button className="map-station" key={s.index} style={{left:s.x,top:s.y}} aria-label={`查看地图站点 ${s.name}`} onClick={()=>chooseStation(s)}><i/>{layers.labels?<span>{s.name}</span>:null}</button>):null}</>:null}
  </div><div className="terrain-location">{stats?.bounds||'导入数据后显示空间范围'}<span>{stats?.crs||'坐标系未提供'}</span></div><div className="map-layer-controls">{[['terrain','DEM 地形'],['shade','地形阴影'],['boundary','流域 / 分区边界'],['rivers','河网'],['stations','测站'],['labels','站名']].map(([key,name])=><label key={key}><input type="checkbox" checked={layers[key]} onChange={e=>setLayers(v=>({...v,[key]:e.target.checked}))}/>{name}</label>)}</div></div>
  <aside className="terrain-info" aria-label="地图信息"><h3>{basin?.values?.name||'流域信息'}</h3><dl><div><dt>流域面积</dt><dd>{Number(basin?.values?.area)>0?`${fmt(basin.values.area)} km²`:'未确认'}</dd></div><div><dt>子流域</dt><dd>{raster?.subbasins?`${raster.subbasins} 个`:'未提供'}</dd></div><div><dt>坐标系</dt><dd>{stats?.crs||'未提供'}</dd></div><div><dt>当前栅格</dt><dd>{raster?`${raster.width} × ${raster.height}`:'无栅格'}</dd></div><div><dt>展示分辨率</dt><dd>{stats?.resolution||'无 DEM'}</dd></div>{stats?.sourceResolution?<div><dt>原始分辨率</dt><dd>{stats.sourceResolution}</dd></div>:null}<div><dt>测站</dt><dd>{data.stations.length?`${stats?.stationCount??0} / ${data.stations.length} 个`:'未提供'}</dd></div><div><dt>河网</dt><dd>{data.rivers.length?`${stats?.drawnRivers??0} 条矢量`:(stats?.wetCount?`${stats.wetCount} 栅格点`:'未提供')}</dd></div></dl>
   <h4>地图选中对象</h4><div className="map-selection" aria-live="polite">{selected?<><strong>{selected.name}</strong>{selected.id?<p>站号：{selected.id}</p>:null}{selected.type?<p>类型：{selected.type}</p>:null}{selected.coordinate?<p>经度 {fmt(selected.coordinate[0],5)}°<br/>纬度 {fmt(selected.coordinate[1],5)}°</p>:null}{selected.elevation!==undefined&&selected.elevation!==null?<p>高程 {fmt(selected.elevation,1)} m（网格插值）</p>:null}{selected.kind==='raster-river'?<p>{selected.cells}个有效河网格点；相邻格点连线仅为掩膜展示，不代表已校核的河道拓扑。</p>:null}{selected.kind==='river'?<p>{selected.lines.length}段线几何；名称及属性来自文件。</p>:null}{selected.source?<p className="help">来源：{selected.source}</p>:null}{selected.properties&&Object.keys(selected.properties).length?<details><summary>原始属性</summary>{Object.entries(selected.properties).map(([k,v])=><p key={k}>{k}：{String(v??'未提供')}</p>)}</details>:null}</>:<p>点击测站、河网或地形，查看对应信息。</p>}</div>
   {data.stations.length?<details className="map-feature-list"><summary>站点信息 · {data.stations.length}个</summary>{data.stations.map((s,i)=><button key={i} onClick={()=>chooseStation(s)}>{s.name}{s.id?' · '+s.id:''}</button>)}</details>:<p className="help">未提供站点坐标，未绘制站点。</p>}
   {data.rivers.length?<details className="map-feature-list"><summary>河网信息 · {data.rivers.length}条</summary>{data.rivers.map((r,i)=><button key={i} onClick={()=>setSelected({...r,kind:'river'})}>{r.name}</button>)}</details>:stats?.wetCount?<button className="raster-river-info" onClick={()=>setSelected({kind:'raster-river',name:'NPZ 栅格河网',cells:stats.wetCount,source:'NPZ · stream 通道'})}>查看栅格河网信息</button>:<p className="help">未提供可用河网。</p>}
  </aside></div>
  {failure?<p role="alert">{failure}。空间属性、二维预览及水文计算仍可使用。</p>:null}
  <div className="map-controls"><button aria-pressed={interact} disabled={!stats||!!failure} onClick={()=>setInteract(v=>!v)}><Move3d size={16}/>{interact?'结束地图交互，继续滑动页面':'开启地图交互'}</button><button disabled={!stats} onClick={()=>controller.current?.reset()}><RotateCcw size={16}/>复位视角</button><button disabled={!stats} onClick={()=>controller.current?.export()}><Download size={16}/>导出地形 PNG</button>{stats?.hasElevation?<label>垂向夸张 {vertical}×<input aria-label="地形垂向夸张" type="range" min="1" max="5" step=".25" value={vertical} onChange={e=>setVertical(Number(e.target.value))}/></label>:null}</div>
  <p className="help">{stats?.hasElevation?`DEM高程 ${fmt(stats.min,1)}–${fmt(stats.max,1)} m。${stats.metric?'水平与高程按米统一渲染。':'水平比例示意，缺少可信米制坐标。'}`:'未提供可反归一化的 DEM，不表示真实地形起伏。'} 默认滑动整页；开启交互后拖拽旋转、右键平移、滚轮缩放。当前栅格分辨率决定可显示的细节；细化配色不会增加数据精度。河网为青色、站点为金色，图层仅用于空间检查。</p>{stats?.warnings.map((w,i)=><p className="help" key={i}>{w}</p>)}
 </section>;
}
