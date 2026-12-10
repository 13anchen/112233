import {terrainGrid,elevationColor,streamEdges,sampleTerrain} from '../engine/terrain';
import {projectCoordinate} from '../engine/map-layers';

export async function createTerrainScene(host,{raster,geometry,data,settings,isCurrent,onStats,onLabels,onNorth,onSelect}){
 const T=await import('three'),{OrbitControls}=await import('three/addons/controls/OrbitControls.js');
 if(!isCurrent())return null;
 const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setClearColor(0x12323f);renderer.outputColorSpace=T.SRGBColorSpace;
 host.replaceChildren(renderer.domElement);renderer.domElement.setAttribute('aria-label','流域三维空间地图');renderer.domElement.setAttribute('role','img');
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,.65,-.65,.01,100),group=new T.Group();scene.add(group);scene.add(new T.HemisphereLight(0xffffff,0x1b3741,1.1));const sun=new T.DirectionalLight(0xffffff,1.2);sun.position.set(-1.5,3,-2);scene.add(sun);
 const terrain=new T.Group(),rivers=new T.Group(),boundary=new T.Group();group.add(terrain,rivers,boundary);
 const resources=[],track=x=>{resources.push(x);return x;},pickables=[],stationPositions=[],warnings=[];
 let disposed=false,controls,resize;
 const dispose=()=>{disposed=true;resize?.disconnect();controls?.dispose();resources.forEach(r=>r.dispose?.());renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove();};
 try{
 const line=(positions,color,parent,item,opacity=1)=>{if(!positions.length)return;const g=track(new T.BufferGeometry());g.setAttribute('position',new T.Float32BufferAttribute(positions,3));const m=track(new T.LineBasicMaterial({color,transparent:opacity<1,opacity,depthWrite:false}));const o=new T.LineSegments(g,m);o.userData.item=item;parent.add(o);if(item)pickables.push(o);return o;};
 let grid,project,unproject,extent=1,base=0,heightScale=1,positions=[],info={},material,flatMaterial;
 if(raster){
  grid=terrainGrid(raster);let minX=Infinity,maxX=-Infinity,minN=Infinity,maxN=-Infinity;
  grid.vertices.forEach((p,i)=>{if(grid.valid[i]){minX=Math.min(minX,p[0]);maxX=Math.max(maxX,p[0]);minN=Math.min(minN,p[2]);maxN=Math.max(maxN,p[2]);}});if(!Number.isFinite(minX))throw new Error('空间掩膜没有有效格点');
  extent=Math.max(maxX-minX,maxN-minN,1);const cx=(minX+maxX)/2,cn=(minN+maxN)/2;base=grid.elevationMin||0;const relief=(grid.elevationMax-base)||1;heightScale=grid.metric?extent:relief*5;
  const colors=[];grid.vertices.forEach(v=>{positions.push((v[0]-cx)/extent,(v[1]-base)/heightScale,-(v[2]-cn)/extent);const rgb=elevationColor((v[1]-base)/relief),color=new T.Color().setRGB(...rgb.map(x=>x/255),T.SRGBColorSpace);colors.push(color.r,color.g,color.b);});
  const g=track(new T.BufferGeometry());g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(grid.indices);g.computeVertexNormals();
  material=track(new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));flatMaterial=track(new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));const mesh=new T.Mesh(g,material);mesh.userData.item={kind:'terrain'};terrain.add(mesh);pickables.push(mesh);
  const edges=streamEdges(grid),streamPoints=[];for(const[a,b]of edges)for(const i of [a,b])streamPoints.push(positions[i*3],positions[i*3+1]+.0015,positions[i*3+2]);
  const wetCount=grid.valid.reduce((n,v,i)=>n+(v&&grid.stream[i]>.5?1:0),0);
  line(streamPoints,0x59d8e0,rivers,{kind:'raster-river',name:'NPZ 栅格河网',cells:wetCount,source:'NPZ · stream 通道'});
  const isolated=[],linked=new Set(edges.flat());grid.valid.forEach((v,i)=>{if(v&&grid.stream[i]>.5&&!linked.has(i))isolated.push(positions[i*3],positions[i*3+1]+.0015,positions[i*3+2]);});
  if(isolated.length){const g=track(new T.BufferGeometry());g.setAttribute('position',new T.Float32BufferAttribute(isolated,3));rivers.add(new T.Points(g,track(new T.PointsMaterial({color:0x59d8e0,size:1.6,sizeAttenuation:false}))));}
  const outer=[],sub=[];const addEdge=(arr,a,b)=>{for(const i of [a,b])arr.push(positions[i*3],positions[i*3+1]+.001,positions[i*3+2]);};
  const edgeCounts=new Map();for(let i=0;i<grid.indices.length;i+=3){const v=grid.indices.slice(i,i+3);for(const[a,b]of [[v[0],v[1]],[v[1],v[2]],[v[2],v[0]]]){const k=Math.min(a,b)+','+Math.max(a,b);edgeCounts.set(k,(edgeCounts.get(k)||0)+1);}}
  for(const[k,n]of edgeCounts)if(n===1)addEdge(outer,...k.split(',').map(Number));
  if(raster.labels)for(let r=0;r<raster.height;r++)for(let c=0;c<raster.width;c++){const i=r*raster.width+c;for(const[dr,dc]of [[0,1],[1,0]]){const j=(r+dr)*raster.width+c+dc;if(r+dr>=raster.height||c+dc>=raster.width||!grid.valid[i]||!grid.valid[j]||raster.labels[i]===raster.labels[j])continue;
   const endpoints=dc?[[c+.5,r-.5],[c+.5,r+.5]]:[[c-.5,r+.5],[c+.5,r+.5]],edge=[];
   for(const[col,row]of endpoints){const h=sampleTerrain(grid,col,row);if(h===null)break;const t=(grid.metric?raster.transform:null)||[1,0,0,0,1,0],x=t[0]*(col+.5)+t[1]*(row+.5)+t[2],n=t[3]*(col+.5)+t[4]*(row+.5)+t[5];edge.push((x-cx)/extent,(h-base)/heightScale+.001,-(n-cn)/extent);}if(edge.length===6)sub.push(...edge);
  }}
  line(outer,0xe5e3c5,boundary,null,.8);line(sub,0xe8e9d8,boundary,null,.4);
  const t=raster.transform;
  if(grid.metric){
   const det=t[0]*t[4]-t[1]*t[3];
   project=c=>{const[x,n]=projectCoordinate(c,'EPSG:4326',raster.crs),col=(t[4]*(x-t[2])-t[1]*(n-t[5]))/det-.5,row=(-t[3]*(x-t[2])+t[0]*(n-t[5]))/det-.5;
    if(col<-.5||row<-.5||col>raster.width-.5||row>raster.height-.5)return null;
    const h=sampleTerrain(grid,col,row);
    return {point:new T.Vector3((x-cx)/extent,(h===null?0:h-base)/heightScale+.002,-(n-cn)/extent),onTerrain:h!==null};};
   unproject=p=>projectCoordinate([p.x*extent+cx,cn-p.z*extent],raster.crs,'EPSG:4326');
   try{const corners=[[minX,minN],[maxX,maxN]].map(c=>projectCoordinate(c,raster.crs,'EPSG:4326'));info.bounds=`${corners[0][0].toFixed(3)}–${corners[1][0].toFixed(3)}°E / ${corners[0][1].toFixed(3)}–${corners[1][1].toFixed(3)}°N`;}catch{/* Optional bounds do not prevent DEM display. */}
  }else warnings.push('缺少可信米制地理变换，站点与矢量河道暂不叠加，避免错位。');
  info={...info,hasElevation:grid.hasElevation,metric:grid.metric,min:grid.elevationMin,max:grid.elevationMax,crs:raster.crs,kind:'raster',wetCount,resolution:grid.metric?`${Math.hypot(t[0],t[3]).toFixed(2)} × ${Math.hypot(t[1],t[4]).toFixed(2)} m`:'未提供',sourceResolution:raster.sourceTransform?`${Math.hypot(raster.sourceTransform[0],raster.sourceTransform[3]).toFixed(2)} × ${Math.hypot(raster.sourceTransform[1],raster.sourceTransform[4]).toFixed(2)} m`:null};
 }else{
  const polygons=geometry.type==='Polygon'?[geometry.coordinates]:geometry.type==='MultiPolygon'?geometry.coordinates:[];if(!polygons.length)throw new Error('请选择流域多边形作为空间底图');
  const points=polygons.flat(2);let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;points.forEach(p=>{minX=Math.min(minX,p[0]);maxX=Math.max(maxX,p[0]);minY=Math.min(minY,p[1]);maxY=Math.max(maxY,p[1]);});const cx=(minX+maxX)/2,cy=(minY+maxY)/2,cos=Math.cos(cy*Math.PI/180);extent=Math.max((maxX-minX)*cos,maxY-minY)||1;
  project=c=>({point:new T.Vector3((c[0]-cx)*cos/extent,.002,-(c[1]-cy)/extent),onTerrain:false});unproject=p=>[p.x*extent/cos+cx,cy-p.z*extent];
  const ring=r=>r.map(p=>new T.Vector2((p[0]-cx)*cos/extent,(p[1]-cy)/extent));
  material=track(new T.MeshLambertMaterial({color:0x53875c,side:T.DoubleSide}));flatMaterial=track(new T.MeshBasicMaterial({color:0x53875c,side:T.DoubleSide}));
  for(const poly of polygons){const shape=new T.Shape(ring(poly[0]));shape.holes=poly.slice(1).map(r=>new T.Path(ring(r)));const g=track(new T.ShapeGeometry(shape));g.rotateX(-Math.PI/2);terrain.add(new T.Mesh(g,material));for(const r of poly){const p=[];for(let i=1;i<r.length;i++)for(const c of [r[i-1],r[i]])p.push(...project(c).point.toArray());line(p,0xe5e3c5,boundary);}}
  info={hasElevation:false,kind:'boundary',crs:'EPSG:4326',bounds:`${minX.toFixed(3)}–${maxX.toFixed(3)}°E / ${minY.toFixed(3)}–${maxY.toFixed(3)}°N`};
 }
 let drawnRivers=0;
 const drape=points=>{const values=[];if(!project)return values;for(let i=1;i<points.length;i++){const ca=points[i-1],cb=points[i],a=project(ca),b=project(cb);const steps=a&&b?Math.max(1,Math.ceil(a.point.distanceTo(b.point)*Math.max(raster?.width||20,raster?.height||20)*2)):32;let prev=a;for(let j=1;j<=steps;j++){const u=j/steps,p=project([ca[0]+(cb[0]-ca[0])*u,ca[1]+(cb[1]-ca[1])*u]);if(prev&&p)values.push(...prev.point.toArray(),...p.point.toArray());prev=p;}}return values;};
 for(const river of data.rivers){const values=river.lines.flatMap(drape);if(values.length){line(values,0x56d9e6,rivers,{...river,kind:'river'});drawnRivers++;}}
 for(const item of data.boundaries){const polys=item.geometry.type==='Polygon'?[item.geometry.coordinates]:item.geometry.coordinates;line(polys.flat().flatMap(drape),0xf1ebce,boundary,null,.6);}
 let outside=0;for(const[index,station]of data.stations.entries()){const p=project?.(station.coordinate);if(!p||Math.abs(p.point.x)>1||Math.abs(p.point.z)>1){outside++;continue;}stationPositions.push({...station,index,point:p.point,onTerrain:p.onTerrain});}
 if(outside)warnings.push(`${outside}个站点未在当前底图范围内定位；请核对流域及坐标系，可在站点列表查看原始信息。`);
 onStats({...info,stationCount:stationPositions.length,outside,drawnRivers,warnings});
 controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=false;controls.minZoom=.4;controls.maxZoom=8;controls.maxPolarAngle=Math.PI*.49;
 const reset=()=>{camera.position.set(0,1.45,.65);camera.zoom=1;controls.target.set(0,.04,0);camera.updateProjectionMatrix();controls.update();};reset();
 const draw=()=>{if(disposed)return;const s=settings.current;group.scale.y=s.vertical;terrain.visible=s.layers.terrain;boundary.visible=s.layers.boundary;rivers.visible=s.layers.rivers;terrain.children.forEach(m=>{if(m.isMesh)m.material=s.layers.shade?material:flatMaterial;});controls.enabled=s.interact;renderer.domElement.style.touchAction=s.interact?'none':'pan-y';renderer.render(scene,camera);
  const w=host.clientWidth||1,h=host.clientHeight||1;onLabels(stationPositions.map(st=>{const p=st.point.clone();p.y*=s.vertical;p.project(camera);return {...st,x:(p.x+1)*w/2,y:(1-p.y)*h/2,visible:p.z>=-1&&p.z<=1&&Math.abs(p.x)<.94&&Math.abs(p.y)<.94};}));onNorth(-controls.getAzimuthalAngle()*180/Math.PI);
 };
 controls.addEventListener('change',draw);
 let down;renderer.domElement.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY];});renderer.domElement.addEventListener('pointerup',e=>{if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;const rect=renderer.domElement.getBoundingClientRect(),ray=new T.Raycaster();ray.params.Line.threshold=.006;ray.setFromCamera(new T.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1),camera);scene.updateMatrixWorld(true);
  const hit=ray.intersectObjects(pickables.filter(o=>o.parent.visible),false)[0];if(!hit)return;const item=hit.object.userData.item;
  if(item.kind==='terrain'){const p=group.worldToLocal(hit.point.clone());onSelect({kind:'terrain',name:'DEM 查询点',coordinate:unproject?.(p),elevation:grid?.hasElevation?p.y*heightScale+base:null});}else onSelect(item);
 });
 resize=new ResizeObserver(()=>{if(disposed)return;const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;renderer.setSize(w,h);const half=Math.max(.51,.64/(w/h));camera.left=-half*w/h;camera.right=half*w/h;camera.top=half;camera.bottom=-half;camera.updateProjectionMatrix();draw();});resize.observe(host);draw();
 return {draw,dispose,reset:()=>{reset();draw();},zoom:f=>{camera.zoom=Math.max(.4,Math.min(8,camera.zoom*f));camera.updateProjectionMatrix();draw();},export:()=>{draw();const a=document.createElement('a');a.download='流域三维地形.png';a.href=renderer.domElement.toDataURL('image/png');a.click();}};
 }catch(e){dispose();throw e;}
}
