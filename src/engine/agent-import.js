import {checkEvents} from './events.js';
import {inspectData} from './data.js';
export function selectImport(scan,{mode='events',spatialSource,source}={},currentBasin){
 if(!scan)throw new Error('请先导入并检查数据目录或文件');
 if(!['events','continuous'].includes(mode))throw new Error('数据用途须为 events 或 continuous');
 let spatial;
 if(spatialSource){spatial=scan.spatial.find(x=>x.path===spatialSource);if(!spatial&&scan.spatial.length===1)spatial=scan.spatial[0];if(!spatial&&scan.spatial.length===0&&(currentBasin?.confirmedAt||Number(scan.loaded.area)>0))spatial=null;else if(!spatial)throw new Error('发现多个空间文件，需在数据面板选择一个');}
 else if(scan.spatial.length===1)spatial=scan.spatial[0];
 else if(scan.spatial.length>1)throw new Error('存在多个空间候选，请先让用户选择 spatialSource；不能擅自合并面积');
 let basin=spatial?{...spatial.bundle.records[0],kind:spatial.bundle.kind,raster:spatial.bundle.raster,source:spatial.path}:currentBasin;
 const a=Number(basin?.values?.area),b=Number(scan.loaded.area);
 const trusted=Number.isFinite(a)&&a>0&&(spatial||basin.confirmedAt||!String(basin.provenance?.area||'示例').includes('示例'));
 if(trusted&&b>0&&Math.abs(a-b)/a>.01)throw new Error('空间面积与时序来源的面积相差超过1%，请先核对是否同一流域');
 if(!trusted&&b>0)basin={...basin,values:{...basin?.values,area:b,name:scan.loaded.basinName||basin?.values?.name},provenance:{...basin?.provenance,area:'导入文件中明确的流域面积'}};
 else if(!trusted)throw new Error('缺少真实流域面积，请在面板填写，或回复“流域面积 xxx km²”；不会使用示例面积计算');
 basin={...basin,confirmedAt:new Date().toISOString(),confirmationMethod:'已核对导入数据或用户提供的面积'};
 let events=scan.loaded.events;if(source)events=events.filter(e=>e.id===source||e.name===source||e.source===source);
 if(!events.length)throw new Error('未识别到所选的小时降雨/蒸发数据，请补充或在面板映射列');
 if(mode==='continuous'){
  if(events.length!==1)throw new Error('多个时序来源可用，请先指定 source；不能自动拼接场次');
  const e=events[0],dataset={name:e.source||e.name,rows:e.rows,stepHours:1,synthetic:false},quality=inspectData(dataset);
  if(!quality.ok)throw new Error(quality.errors.join('；'));return {basin,dataset,events:[],mode,quality};
 }
 return {basin,events,mode,quality:checkEvents(events)};
}
export function userArea(text,area){const match=String(text).match(/(?:流域面积|面积|area)\s*(?:为|是|[:：=])?\s*(\d+(?:\.\d+)?)\s*(?:km(?:2|²|\^2)|平方千米|平方公里)/i);return !!match&&Number(match[1])===area&&Number.isFinite(area)&&area>0;}
export function analysisOnly(text){if(/请重新|重跑(?:一次|一下)|重新(?:运行|模拟|率定)(?:一下|一次)/.test(text))return false;if(/为什么|为何|^解释|^分析当前/.test(text))return true;if(/^(?:重新|再次)(?:运行|模拟|率定)/.test(text))return false;return /原因|解释|分析|偏高|偏低/.test(text)&&!/^(?:请|帮我)?(?:模拟|运行|率定)|(?:使用|用)[^，。？?]{0,35}(?:模拟|率定)|开始率定/.test(text);}
