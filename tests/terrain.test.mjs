import test from 'node:test';
import assert from 'node:assert/strict';
import {terrainGrid} from '../src/engine/terrain.js';
test('terrain uses denormalized DEM, metric transform and valid cells only',()=>{
 const raster={width:3,height:3,mask:[1,1,1,1,1,1,1,1,0],channels:[{name:'dem',values:[0,.1,.2,.3,.4,.5,.6,.7,1]}],demMin:100,demMax:1100,crs:'EPSG:32649',transform:[100,0,0,0,-100,300]};
 const g=terrainGrid(raster);assert.equal(g.elevationMin,100);assert.equal(g.elevationMax,800);assert.equal(g.metric,true);assert.equal(g.indices.length,21);assert.equal(g.vertices[4][1],500);assert.ok(g.indices.every(i=>i!==8));
});
test('missing DEM never becomes fictitious relief',()=>{
 const r={width:2,height:2,mask:[1,1,1,1],channels:[]};assert.equal(terrainGrid(r).hasElevation,false);assert.ok(terrainGrid(r).vertices.every(v=>v[1]===0));
});
