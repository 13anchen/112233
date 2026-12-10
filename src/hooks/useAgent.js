import {useState,useRef} from 'react';
import {api} from '../lib/api';
export function useAgent({context,executeTool,onError,onStop,beforeSend}){
 const callbacks=useRef();callbacks.current={context,executeTool,onError,onStop,beforeSend};
 const[messages,setMessages]=useState([]),[busy,setBusy]=useState(false),[phase,setPhase]=useState('等待任务'),history=useRef([]),abort=useRef(false);
 const add=m=>setMessages(old=>[...old,{id:crypto.randomUUID(),...m}]);
 async function send(text){if(!text.trim()||busy)return;setBusy(true);abort.current=false;add({role:'user',content:text});history.current.push({role:'user',content:text});let calibrationCalls=0;
 try{
  if(callbacks.current.beforeSend){setPhase('正在定位用户指定的数据');for(const content of await callbacks.current.beforeSend(text)||[])add({role:'local_notice',content});await new Promise(resolve=>setTimeout(resolve,0));}
  for(let round=0;round<7;round++){
   if(abort.current)throw new Error('智能体任务已停止');setPhase('DeepSeek 正在规划');
   const {message}=await api('/api/chat',{messages:history.current,context:callbacks.current.context(),finalOnly:round===6});
   if(abort.current)throw new Error('智能体任务已停止');
   history.current.push(message);
   if(message.content)add({role:'assistant',content:message.content});
   if(!message.tool_calls?.length){setPhase('任务完成');break;}
   for(const call of message.tool_calls){
    const name=call.function.name,id=crypto.randomUUID();setMessages(old=>[...old,{id,role:'tool_event',name,status:'running',content:'正在执行'}]);setPhase('正在调用工具');
    let result;try{
     if(abort.current)throw new Error('任务已停止');
     let args;try{args=JSON.parse(call.function.arguments||'{}');}catch{throw new Error('模型返回了无效工具参数');}
     if(!args||Array.isArray(args)||typeof args!=='object')throw new Error('工具参数必须为对象');
     if(['calibrate_model','train_ml_model'].includes(name)&&++calibrationCalls>2)throw new Error('已达到本轮2次率定/训练的计算预算');
     result=await callbacks.current.executeTool(name,args);
     await new Promise(resolve=>setTimeout(resolve,0));
     setMessages(old=>old.map(m=>m.id===id?{...m,status:'done',content:result.summary||'执行完成'}:m));
    }catch(e){result={error:e.message};setMessages(old=>old.map(m=>m.id===id?{...m,status:'error',content:e.message}:m));}
    history.current.push({role:'tool',tool_call_id:call.id,content:JSON.stringify(result)});
   }
  }
 }catch(e){add({role:'error',content:e.message});setPhase('需要处理');onError(e.message);if(history.current.at(-1)?.role==='user')history.current.pop();}
 finally{setBusy(false);}
 }
 function clear(){if(busy)return;history.current=[];setMessages([]);setPhase('等待任务');}
 function stop(){abort.current=true;onStop?.();setPhase('正在停止');}
 return {messages,busy,phase,send,clear,stop};
}
