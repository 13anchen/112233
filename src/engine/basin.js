import {unzipSync} from 'fflate';
export const BASIN_FIELDS=[['name','流域名称',''],['area','流域面积','km²'],['elevation','平均高程','m'],['slope','平均坡度','°'],['riverLength','主河道长度','km'],['longitude','出口经度','°E'],['latitude','出口纬度','°N'],['crs','坐标系','']];
const aliases={name:['name','basinname','catchmentname','流域名称','名称'],area:['area','areakm2','basinarea','流域面积','面积','aream2','areaha'],elevation:['elevation','elevmean','meanalt','demmean','平均高程','平均海拔'],slope:['slope','meanslope','坡度','平均坡度'],riverLength:['riverlength','lengthkm','主河道长度'],longitude:['lon','longitude','outletlon','经度'],latitude:['lat','latitude','outletlat','纬度'],crs:['crs','epsg','坐标系']};
const normalize=s=>String(s).toLowerCase().replace(/[\s_()（）/²°-]/g,'').replace('平方千米','km2').replace('平方米','m2');
export function recognizeAttributes(properties,source='属性表'){
 const values={},provenance={},unknown={...properties};
 for(const[key]of BASIN_FIELDS){const found=Object.keys(properties).find(k=>aliases[key].includes(normalize(k)));if(!found)continue;let value=properties[found];if(value===null||value===undefined||value==='')continue;if(!['name','crs'].includes(key)){value=Number(value);if(!Number.isFinite(value))continue;if(key==='area'&&!normalize(found).endsWith('km2')&&!normalize(found).endsWith('m2')&&!normalize(found).endsWith('ha'))continue;if(key==='area'&&normalize(found).endsWith('m2')&&!normalize(found).endsWith('km2'))value/=1e6;if(key==='area'&&normalize(found).endsWith('ha'))value/=100;}values[key]=value;provenance[key]=`${source} · ${found}`;delete unknown[found];}
 return {values,provenance,unknown};
}
export function validateBasin(basin){const v=basin.values,errors=[];if(v.area!==''&&v.area!==undefined&&(!Number.isFinite(Number(v.area))||Number(v.area)<=0))errors.push('流域面积必须大于0');for(const[k,lo,hi]of [['longitude',-180,180],['latitude',-90,90],['slope',0,90]])if(v[k]!==''&&v[k]!==undefined&&(!Number.isFinite(Number(v[k]))||Number(v[k])<lo||Number(v[k])>hi))errors.push(`${BASIN_FIELDS.find(f=>f[0]===k)[1]}范围无效`);return errors;}
export function spatialNpz(arrays,filename){
 let meta={};if(arrays.metadata?.values[0]){try{meta=JSON.parse(arrays.metadata.values[0]);}catch{throw new Error('metadata不是有效JSON');}}
 const weights=arrays.weights||arrays.membership,pixels=arrays.basin_pixels,staticArray=arrays.static;
 const inventory=Object.entries(arrays).map(([name,a])=>({name,shape:a.shape,dtype:a.dtype,size:a.size,stats:a.stats,warning:a.unsupported}));
 if(weights?.shape.length!==3){const scalar=Object.fromEntries(Object.entries(arrays).filter(([,a])=>a.size===1&&!a.unsupported).map(([k,a])=>[k,a.values[0]]));return {kind:'npz',inventory,metadata:meta,records:[{...recognizeAttributes({...meta,...scalar},filename),label:filename}],raster:null};}
 const[n,h,w]=weights.shape,cell=h*w,totalPixels=pixels?.values.reduce((a,b)=>a+Number(b),0),sourceCell=Number(meta.source_cell_area_m2),target=meta.target_transform,targetCell=target?Math.abs(target[0]*target[4]-target[1]*target[3]):null;
 if(pixels&&(pixels.size!==n||pixels.values.some(v=>!Number.isFinite(Number(v))||Number(v)<=0)))throw new Error('basin_pixels数量或数值与子流域维度不匹配');
 if(staticArray&&(staticArray.shape.length!==3||staticArray.shape[1]!==h||staticArray.shape[2]!==w))throw new Error('static栅格维度与空间权重不一致');
 const channels=meta.static_channels||[],demChannel=channels.indexOf('dem'),slopeChannel=channels.indexOf('meanSlope'),norm=meta.static_normalization||{};
 let allWeights=new Float64Array(cell),dominant=new Float64Array(cell),labels=new Int32Array(cell),records=[],areas=[];
 for(let b=0;b<n;b++){let sum=0,dem=0,slope=0;for(let j=0;j<cell;j++){const weight=weights.values[b*cell+j];if(!Number.isFinite(weight)||weight<0)throw new Error('空间权重存在负值或无效值');sum+=weight;if(demChannel>=0)dem+=weight*staticArray.values[demChannel*cell+j];if(slopeChannel>=0)slope+=weight*staticArray.values[slopeChannel*cell+j];}
  if(sum<=0)throw new Error(`子流域${b+1}的空间权重为空`);
  const area=pixels&&Number.isFinite(sourceCell)&&sourceCell>0?Number(pixels.values[b])*sourceCell/1e6:meta.mapping==='target-cell subbasin area fraction'&&targetCell?sum*targetCell/1e6:null;
  areas.push(area);const values={name:`子流域 ${meta.subbasin_values?.[b]??b+1}`,crs:meta.source_crs||''};const provenance={crs:'metadata.source_crs',name:'metadata.subbasin_values'};
  if(area!==null){values.area=area;provenance.area=pixels?'basin_pixels × source_cell_area_m2 / 10⁶':'membership求和 × 目标像元面积 / 10⁶';}
  if(sum>0&&demChannel>=0&&Number.isFinite(norm.dem_min)&&Number.isFinite(norm.dem_max)){values.elevation=dem/sum*(norm.dem_max-norm.dem_min)+norm.dem_min;provenance.elevation='DEM反归一化后的空间权重平均（重采样近似）';}
  if(sum>0&&slopeChannel>=0&&Number.isFinite(norm.meanSlope_min)&&Number.isFinite(norm.meanSlope_max)){values.slope=slope/sum*(norm.meanSlope_max-norm.meanSlope_min)+norm.meanSlope_min;provenance.slope='meanSlope反归一化后的空间权重平均（重采样近似）';}
  for(let j=0;j<cell;j++){const contribution=weights.values[b*cell+j]*(pixels?Number(pixels.values[b]):1);allWeights[j]+=contribution;if(contribution>dominant[j]){dominant[j]=contribution;labels[j]=b+1;}}
  records.push({values,provenance,unknown:{子流域编号:meta.subbasin_values?.[b]??b+1,权重和:sum,原始像元数:pixels?.values[b]??'未提供'},label:values.name,index:b,mask:Array.from({length:cell},(_,j)=>weights.values[b*cell+j]>0)});
 }
 const allValues={name:filename.replace(/_spatial_mapping\.npz$/i,'').replace(/\.npz$/i,''),crs:meta.source_crs||''},provenance={name:'NPZ文件名，可修改',crs:'metadata.source_crs'};
 if(areas.every(a=>Number.isFinite(a))){allValues.area=areas.reduce((a,b)=>a+b,0);provenance.area=pixels?'子流域原始有效像元数合计 × 原始像元面积':'各子流域有效面积之和';}
 if(areas.every(a=>Number.isFinite(a))&&records.every(r=>Number.isFinite(r.values.elevation))){allValues.elevation=records.reduce((s,r,i)=>s+r.values.elevation*areas[i],0)/allValues.area;provenance.elevation='各子流域近似平均高程按有效面积加权';}
 if(areas.every(a=>Number.isFinite(a))&&records.every(r=>Number.isFinite(r.values.slope))){allValues.slope=records.reduce((s,r,i)=>s+r.values.slope*areas[i],0)/allValues.area;provenance.slope='子流域坡度按有效面积加权';}
 records.unshift({values:allValues,provenance,unknown:{子流域数:n,原始像元总数:totalPixels??'未提供',空间通道:channels.join(', '),DEM最小高程:norm.dem_min,DEM最大高程:norm.dem_max},label:'全流域',index:-1});
 const raster={width:w,height:h,crs:meta.target_crs||meta.source_crs||'',transform:meta.target_transform,channels:channels.map((name,k)=>({name,values:staticArray?staticArray.values.slice(k*cell,(k+1)*cell):[]})),mask:Array.from(allWeights,v=>v>0),demMin:norm.dem_min,demMax:norm.dem_max,subbasins:n,labels:Array.from(labels),sourceShape:meta.source_shape,sourceTransform:meta.source_transform};
 return {kind:'npz',inventory,metadata:meta,records,raster,notes:['面积由原始有效像元统计推算，不按74×96整幅目标栅格估算。','文件未提供的坡度、河长、土地利用不会推断填写。','流域属性用于描述和流量单位换算；不会自动生成已率定模型参数。']};
}
export async function readShapefiles(files){
 const {default:shp}=await import('shpjs');let collections;
 if(files.length===1&&/\.zip$/i.test(files[0].name)){const bytes=await files[0].arrayBuffer();const prjFiles=unzipSync(new Uint8Array(bytes),{filter:f=>/\.prj$/i.test(f.name)});if(!Object.keys(prjFiles).length)throw new Error('ZIP缺少PRJ坐标系文件，请一并打包。');collections=await shp(bytes);}
 else{const main=files.find(f=>/\.shp$/i.test(f.name));if(!main)throw new Error('请选择.shp及其配套.dbf、.prj、.cpg文件，或上传ZIP');const base=main.name.slice(0,-4).toLowerCase(),part={};for(const ext of ['shp','dbf','prj','cpg']){const f=files.find(f=>f.name.toLowerCase()===base+'.'+ext);if(f)part[ext]=['prj','cpg'].includes(ext)?await f.text():await f.arrayBuffer();}if(!part.prj)throw new Error('缺少.prj坐标系文件，不能可靠识别坐标或计算面积。请一并选择.prj。');collections=await shp(part);}
 const list=(Array.isArray(collections)?collections:[collections]).flatMap(c=>c.features||[]);if(!list.length)throw new Error('未读取到空间要素');const {default:area}=await import('@turf/area');
 const records=list.map((feature,i)=>{const r=recognizeAttributes(feature.properties||{},'Shapefile属性表');r.label=r.values.name||`要素 ${i+1}`;r.values.name=r.label;r.geometry=feature.geometry;r.properties={...feature.properties};const checkCoordinates=value=>{if(!Array.isArray(value))return;if(typeof value[0]==='number'){if(!Number.isFinite(value[0])||!Number.isFinite(value[1])||Math.abs(value[0])>180||Math.abs(value[1])>90)throw new Error('坐标超出WGS84范围，PRJ可能缺失或不正确');}else value.forEach(checkCoordinates);};checkCoordinates(feature.geometry?.coordinates);const coords=JSON.stringify(feature.geometry?.coordinates||[]);if(!coords.length)throw new Error('空间要素缺少坐标');if(['Polygon','MultiPolygon'].includes(feature.geometry?.type)){const km2=area(feature)/1e6;if(!Number.isFinite(km2)||km2<=0)throw new Error('流域多边形面积无效');r.unknown['边界计算面积_km2']=km2;if(r.values.area===undefined){r.values.area=km2;r.provenance.area='按.prj转换为WGS84后的多边形球面面积近似';}}r.values.crs='EPSG:4326';r.provenance.crs='shpjs按PRJ转换';return r;});
 return {kind:'shapefile',records,notes:['面积优先采用已识别且单位明确的属性字段；另列边界计算面积供核对。','边界显示为WGS84经纬度轮廓；不是在线底图。'],inventory:[]};
}
