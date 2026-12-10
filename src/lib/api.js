let csrf='',statusRequest=null;
async function loadStatus(){const response=await fetch('/api/status');if(!response.ok)throw new Error('无法连接本机服务');const data=await response.json();csrf=data.csrfToken;return data;}
export async function getStatus(){if(!statusRequest)statusRequest=loadStatus().finally(()=>{statusRequest=null;});return statusRequest;}
export async function api(path,body={}){if(!csrf)await getStatus();const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-Hydrolab-Token':csrf},body:JSON.stringify(body)});const data=await response.json();if(!response.ok)throw new Error(data.error||'请求失败');return data;}
export async function readLocalFile(id,path){if(!csrf)await getStatus();const response=await fetch('/api/local/read',{method:'POST',headers:{'Content-Type':'application/json','X-Hydrolab-Token':csrf},body:JSON.stringify({id,path})});if(!response.ok){const data=await response.json();throw new Error(data.error||'文件读取失败');}return new File([await response.blob()],path);}
export function download(name,content,type='text/plain;charset=utf-8'){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export const number=(value,digits=3)=>Number.isFinite(value)?value.toFixed(digits):'—';
