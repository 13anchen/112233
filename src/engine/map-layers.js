import proj4 from 'proj4';

const key=s=>String(s).toLowerCase().replace(/[\s_()（）°]/g,'');
const aliases={name:['name','stationname','stnm','站名','站点名称','测站名称','名称','河名','河流名称','rivername','rvnm'],id:['id','stationid','stationcode','stcd','站号','站码','站点编号'],lon:['lon','lng','longitude','经度','经度e'],lat:['lat','latitude','纬度','纬度n'],x:['x','easting','东坐标'],y:['y','northing','北坐标'],crs:['crs','epsg','坐标系'],type:['type','stationtype','类型','站点类型']};
function field(row,type){const k=Object.keys(row).find(k=>aliases[type].includes(key(k)));return k===undefined?undefined:row[k];}
const present=v=>v!==null&&v!==undefined&&String(v).trim()!=='';
function wgs(c){if(!Array.isArray(c)||c.length<2||!c.slice(0,2).every(v=>present(v)&&Number.isFinite(Number(v)))||Math.abs(Number(c[0]))>180||Math.abs(Number(c[1]))>90)throw new Error('坐标缺失或超出 WGS84 经纬度范围');return c.slice(0,2).map(Number);}
export function projectCoordinate(c,from,to){const p=proj4(from,to,c.slice(0,2));if(!p.every(Number.isFinite))throw new Error('坐标转换失败，请核对坐标系');return p;}
export function stationTable(rows,source){
 if(!rows.length)return null;
 const header=rows[0],has=type=>Object.keys(header).some(k=>aliases[type].includes(key(k)));
 if(!(has('name')||has('id'))||!((has('lon')&&has('lat'))||(has('x')&&has('y'))))return null;
 const stations=[],warnings=[];
 rows.forEach((row,i)=>{try{
  const name=field(row,'name'),id=field(row,'id');if(!present(name)&&!present(id))throw new Error('缺少站名及站号');
  let crs=field(row,'crs'),coordinate;
  if(present(crs)&&/^\d+$/.test(String(crs)))crs='EPSG:'+crs;
  if(has('lon')&&has('lat')){if(present(crs)&&!['EPSG:4326','WGS84','WGS 84'].includes(String(crs).toUpperCase()))throw new Error('经纬度列须为 WGS84；其他坐标系请提供 x、y 及 crs');coordinate=wgs([field(row,'lon'),field(row,'lat')]);}
  else{if(!present(crs))throw new Error('x/y 缺少明确坐标系 crs');const xy=[field(row,'x'),field(row,'y')];if(!xy.every(v=>present(v)&&Number.isFinite(Number(v))))throw new Error('x/y 坐标缺失或无效');coordinate=wgs(projectCoordinate(xy.map(Number),String(crs),'EPSG:4326'));}
  stations.push({name:String(present(name)?name:id),id:present(id)?String(id):'',type:String(field(row,'type')||'测站'),coordinate,properties:{...row},source});
 }catch(e){warnings.push(`${source} 第${i+2}行：${e.message}，未绘制该站点`);}});
 return {stations,rivers:[],boundaries:[],warnings};
}
export function geoLayers(json,source){
 const crs=json.crs?.properties?.name;
 if(crs&&!/4326|CRS84/i.test(crs))throw new Error('GeoJSON 需为 WGS84 经纬度；投影数据请提供含 PRJ 的 Shapefile');
 const features=json.type==='FeatureCollection'?json.features:json.type==='Feature'?[json]:[{type:'Feature',properties:{},geometry:json}];
 const result={stations:[],rivers:[],boundaries:[],warnings:[]};
 const check=v=>{if(!Array.isArray(v)||!v.length)throw new Error('坐标缺失');if(typeof v[0]==='number')wgs(v);else v.forEach(check);};
 for(const [i,f]of features.entries()){
  const g=f.geometry,p=f.properties||{};if(!g)continue;check(g.coordinates);
  const entry={name:String(field(p,'name')||p.river_name||p.河流名称||`要素 ${i+1}`),id:String(field(p,'id')??''),properties:p,source};
  const stationHint=/station|gauge|测站|站点|雨量|水文|站/.test((source+' '+entry.name+' '+(field(p,'type')||'')).toLowerCase())||Object.keys(p).some(k=>['stationid','stationcode','stcd','站号','站码','stnm'].includes(key(k)));
  const riverHint=/river|stream|waterway|channel|drainage|河|水系|支流/.test((source+' '+entry.name).toLowerCase())||Object.keys(p).some(k=>['rivername','rvnm','河名','河流名称','waterway'].includes(key(k)));
  if(g.type==='Point'&&stationHint)result.stations.push({...entry,type:String(field(p,'type')||'测站'),coordinate:wgs(g.coordinates)});
  else if(g.type==='MultiPoint'&&stationHint)g.coordinates.forEach((c,j)=>result.stations.push({...entry,name:entry.name+' '+(j+1),type:'测站',coordinate:wgs(c)}));
  else if(['LineString','MultiLineString'].includes(g.type)&&riverHint)result.rivers.push({...entry,lines:g.type==='LineString'?[g.coordinates]:g.coordinates});
  else if(['Polygon','MultiPolygon'].includes(g.type))result.boundaries.push({...entry,geometry:g});
  else result.warnings.push(`${source}：${g.type}要素用途未明确，未作为测站或河网绘制；可使用 station / river 文件名或补充站号、河名字段`);
 }
 return result;
}
export async function readMapTable(file){
 if(/\.csv$/i.test(file.name)){const {default:Papa}=await import('papaparse');const text=await file.text();if(!stationTable(Papa.parse(text,{header:true,skipEmptyLines:'greedy',preview:1}).data,file.name))return null;const parsed=Papa.parse(text,{header:true,skipEmptyLines:'greedy'});const result=stationTable(parsed.data,file.name);if(result&&parsed.errors.length)throw new Error(parsed.errors[0].message);return result;}
 const X=await import('xlsx'),book=X.read(await file.arrayBuffer(),{type:'array'}),result={stations:[],rivers:[],boundaries:[],warnings:[]},stationSheets=[];
 for(const name of book.SheetNames){const r=stationTable(X.utils.sheet_to_json(book.Sheets[name],{defval:'',raw:false}),file.name+'/'+name);if(r){stationSheets.push(name);for(const k of ['stations','warnings'])result[k].push(...r[k]);}}
 return stationSheets.length?{...result,stationSheets,otherSheets:book.SheetNames.filter(n=>!stationSheets.includes(n))}:null;
}
