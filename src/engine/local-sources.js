export function extractLocalPaths(text){
 const paths=[],pattern=/["“「]([^"”」]+)["”」]|([A-Za-z]:[\\/][^\r\n"“”「」'，。；;<>|?*]+)/g;
 for(const m of text.matchAll(pattern)){const p=(m[1]||m[2]).trim();if(/^[A-Za-z]:[\\/]/.test(p)||p.startsWith('/'))paths.push(p);}return [...new Set(paths)];
}
export const pathKey=p=>String(p).replaceAll('\\','/').replace(/\/$/,'').toLowerCase();
export function scanSummary(r){return {summary:`已检查${r.inventory.length}个文件，识别${r.loaded.events.length}场时序；${r.issues.length}项待处理`,status:r.issues.length?'needs_input':'ready_to_apply',files:r.inventory.slice(0,30),totalFiles:r.inventory.length,spatialCandidates:r.spatial.map(s=>({path:s.path,area:s.bundle.records[0]?.values.area,name:s.bundle.records[0]?.values.name})),events:r.loaded.events.slice(0,40).map(e=>({id:e.id,name:e.name,source:e.source,group:e.group,start:e.rows[0]?.date,end:e.rows.at(-1)?.date,rows:e.rows.length,observations:e.rows.filter(r=>r.q!==null).length})),totalEvents:r.loaded.events.length,area:r.loaded.area,issues:r.issues.slice(0,20),totalIssues:r.issues.length,warnings:r.warnings.slice(0,15),mapLayers:{stations:r.mapLayers.stations.length,rivers:r.mapLayers.rivers.length}};}
