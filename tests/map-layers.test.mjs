import test from 'node:test';
import assert from 'node:assert/strict';
import {stationTable,geoLayers,readMapTable,projectCoordinate} from '../src/engine/map-layers.js';
import {scanFolder} from '../src/engine/folder-import.js';
import {elevationColor,streamEdges,sampleTerrain,terrainGrid} from '../src/engine/terrain.js';
import {zipSync,strToU8} from 'fflate';
import * as XLSX from 'xlsx';
test('station table recognizes Chinese fields, preserves IDs and rejects absent coordinates',()=>{
 const r=stationTable([{'站名':'雨量甲','站号':'00123','经度':111,'纬度':32,'类型':'雨量站'},{'站名':'缺坐标','站号':'009','经度':'','纬度':32}], 'stations.csv');
 assert.equal(r.stations.length,1);assert.equal(r.stations[0].id,'00123');assert.deepEqual(r.stations[0].coordinate,[111,32]);assert.equal(r.warnings.length,1);
 assert.equal(stationTable([{date:'2020',P:1,Q:2}],'event.csv'),null);
});
test('GeoJSON accepts real points/lines and refuses ambiguous projected coordinates',()=>{
 const r=geoLayers({type:'FeatureCollection',features:[{type:'Feature',properties:{name:'站甲'},geometry:{type:'Point',coordinates:[111,32]}},{type:'Feature',properties:{name:'支流'},geometry:{type:'LineString',coordinates:[[111,32],[111.01,32.01]]}}]},'map.geojson');
 assert.equal(r.stations.length,1);assert.equal(r.rivers.length,1);assert.equal(r.rivers[0].name,'支流');
 assert.throws(()=>geoLayers({type:'Point',coordinates:[500000,3500000]},'bad.geojson'),/坐标/);
 assert.throws(()=>geoLayers({type:'FeatureCollection',crs:{properties:{name:'EPSG:3857'}},features:[]},'bad.geojson'),/WGS84/);
});
test('explicit projected station CRS converts to WGS84 without guessing x/y CRS',async()=>{
 const xy=projectCoordinate([111,32],'EPSG:4326','EPSG:32649');assert.ok(Math.abs(xy[0]-500000)<1);
 const r=await readMapTable(new File(['station_name,station_id,x,y,crs\nA,0001,'+xy.join(',')+',EPSG:32649'],'s.csv'));
 assert.equal(r.stations[0].id,'0001');assert.ok(Math.abs(r.stations[0].coordinate[1]-32)<1e-7);
 const bad=stationTable([{name:'A',x:500000,y:3500000}],'s.csv');assert.equal(bad.stations.length,0);assert.match(bad.warnings[0],/坐标系/);
});
test('folder routes station CSV and GeoJSON separately from hourly events',async()=>{
 const r=await scanFolder([new File(['name,id,lon,lat\nA,0001,111,32'],'stations.csv'),new File([JSON.stringify({type:'LineString',coordinates:[[111,32],[111.01,32.01]]})],'river.geojson')]);
 assert.equal(r.mapLayers.stations.length,1);assert.equal(r.mapLayers.rivers.length,1);assert.equal(r.loaded.events.length,0);assert.ok(!r.issues.some(s=>s.includes('时序需')));
 assert.equal(r.inventory.find(f=>f.path==='stations.csv').kind,'stations');
});
test('hypsometric colors are green, tan and pale at the source range extremes',()=>{
 assert.deepEqual(elevationColor(0),[65,126,82]);assert.deepEqual(elevationColor(1),[237,235,224]);
 assert.ok(elevationColor(.7)[0]>elevationColor(.7)[2]);
});
test('raster stream edges stay within supplied mask and do not cross gaps',()=>{
 const g={width:3,height:2,stream:[1,1,0,0,0,1],valid:[1,1,1,1,1,0]};assert.deepEqual(streamEdges(g),[[0,1]]);
});
test('station draping matches rendered triangle elevations and refuses holes',()=>{
 const g=terrainGrid({width:2,height:2,mask:[1,1,1,1],channels:[{name:'dem',values:[0,.2,.4,1]}],demMin:100,demMax:200});
 assert.equal(sampleTerrain(g,.25,.25),115);assert.equal(sampleTerrain(g,.75,.75),165);g.valid[3]=false;assert.equal(sampleTerrain(g,.75,.75),null);assert.equal(sampleTerrain(g,5,5),null);
});
test('unidentified road lines and landmarks are not invented as river or station data',()=>{
 const r=geoLayers({type:'FeatureCollection',features:[{geometry:{type:'Point',coordinates:[111,32]},properties:{name:'纪念碑'}},{geometry:{type:'LineString',coordinates:[[111,32],[111.01,32]]},properties:{name:'道路'}}]},'roads.geojson');assert.equal(r.stations.length,0);assert.equal(r.rivers.length,0);assert.equal(r.warnings.length,2);
});
test('ZIP recognizes map files while mixed workbooks retain both stations and hourly events',async()=>{
 const b=XLSX.utils.book_new();XLSX.utils.book_append_sheet(b,XLSX.utils.json_to_sheet([{station_name:'A',station_id:'0001',lon:111,lat:32}]),'stations');XLSX.utils.book_append_sheet(b,XLSX.utils.json_to_sheet(Array.from({length:35},(_,i)=>({date:new Date(Date.UTC(2020,0,1,i)).toISOString(),P:1,PET:.1,Q:i+1}))), 'calibration');
 const bytes=XLSX.write(b,{type:'array',bookType:'xlsx'}),z=zipSync({'river.geojson':strToU8(JSON.stringify({type:'LineString',coordinates:[[111,32],[111.01,32]]}))});
 const r=await scanFolder([new File([bytes],'mixed.xlsx'),new File([z],'map.zip')]);assert.equal(r.mapLayers.stations.length,1);assert.equal(r.mapLayers.rivers.length,1);assert.equal(r.loaded.events.length,1);assert.equal(r.loaded.events[0].rows.length,35);
});
