export const ELEVATION_STOPS=[[0,[65,126,82]],[.22,[88,149,86]],[.43,[131,169,99]],[.63,[177,185,122]],[.8,[198,180,146]],[1,[237,235,224]]];
export function elevationColor(t){t=Math.max(0,Math.min(1,t));const i=ELEVATION_STOPS.findIndex(s=>s[0]>=t);if(i<=0)return [...ELEVATION_STOPS[0][1]];const [a,ca]=ELEVATION_STOPS[i-1],[b,cb]=ELEVATION_STOPS[i],u=(t-a)/(b-a);return ca.map((v,k)=>Math.round(v+(cb[k]-v)*u));}
// Interpolate on the exact triangle mesh, never across masked holes.
export function sampleTerrain(g,col,row){
 const w=g.width,h=g.height;if(w<2||h<2||col<0||row<0||col>w-1||row>h-1)return null;
 const c=Math.min(Math.floor(col),w-2),r=Math.min(Math.floor(row),h-2),u=col-c,v=row-r,a=r*w+c,b=a+1,d=a+w,e=d+1;
 const pairs=u+v<=1?[[a,1-u-v],[b,u],[d,v]]:[[b,1-v],[e,u+v-1],[d,1-u]];
 if(pairs.some(([i])=>!g.valid[i]))return null;return pairs.reduce((sum,[i,weight])=>sum+g.vertices[i][1]*weight,0);
}
// Neighbour links visualize the supplied raster mask; they are not a routed vector network.
export function streamEdges(g){const edges=[],{width:w,height:h,valid,stream}=g;const wet=i=>valid[i]&&Number(stream[i])>.5;for(let r=0;r<h;r++)for(let c=0;c<w;c++){const i=r*w+c;if(!wet(i))continue;for(const[dr,dc]of [[0,1],[1,0],[1,1],[1,-1]]){const nr=r+dr,nc=c+dc,j=nr*w+nc;if(nr>=h||nc<0||nc>=w||!wet(j))continue;if(dr&&dc&&(wet(r*w+nc)||wet(nr*w+c)))continue;edges.push([i,j]);}}return edges;}
export function terrainGrid(raster){
 const {width:w,height:h,mask,channels=[]}=raster,dem=channels.find(c=>c.name==='dem'),stream=channels.find(c=>c.name==='stream');
 const hasElevation=!!(dem&&dem.values.length===w*h&&Number.isFinite(raster.demMin)&&Number.isFinite(raster.demMax));
 const metric=Array.isArray(raster.transform)&&raster.transform.length>=6&&raster.transform.every(Number.isFinite)&&Math.abs(raster.transform[0]*raster.transform[4]-raster.transform[1]*raster.transform[3])>0&&/^EPSG:(?:32[67](?:0[1-9]|[1-5]\d|60)|3857)$/.test(raster.crs||'');
 const t=metric?raster.transform:[1,0,0,0,1,0],vertices=[],valid=[],heights=[];
 for(let r=0;r<h;r++)for(let c=0;c<w;c++){const i=r*w+c,e=hasElevation?Number(dem.values[i])*(raster.demMax-raster.demMin)+raster.demMin:0;valid.push(!!mask[i]&&Number.isFinite(e));if(valid[i])heights.push(e);vertices.push([t[0]*(c+.5)+t[1]*(r+.5)+t[2],Number.isFinite(e)?e:0,t[3]*(c+.5)+t[4]*(r+.5)+t[5]]);}
 const indices=[];for(let r=0;r<h-1;r++)for(let c=0;c<w-1;c++){const a=r*w+c,b=a+1,d=a+w,e=d+1;if(valid[a]&&valid[b]&&valid[d])indices.push(a,b,d);if(valid[b]&&valid[e]&&valid[d])indices.push(b,e,d);}
 return {vertices,indices,valid,hasElevation,metric,elevationMin:heights.length?heights.reduce((a,b)=>Math.min(a,b),Infinity):null,elevationMax:heights.length?heights.reduce((a,b)=>Math.max(a,b),-Infinity):null,stream:stream?.values||[],width:w,height:h};
}
