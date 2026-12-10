import {api} from './api';
export async function mlJob(body,{onProgress,onJob,signal}={}){
 const {id}=await api('/api/ml/jobs',body);onJob?.(id);
 while(true){
  if(signal?.aborted){await api('/api/ml/cancel',{id});throw new Error('已停止机器学习任务');}
  const job=await api('/api/ml/job',{id});if(job.progress)onProgress?.(job.progress);
  if(job.status==='done')return job.result;
  if(job.status==='error'||job.status==='cancelled')throw new Error(job.error||'已停止机器学习任务');
  await new Promise(resolve=>setTimeout(resolve,500));
 }
}
