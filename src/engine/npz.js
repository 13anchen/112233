import {unzipSync} from 'fflate';
export function parseNpy(bytes){
 if(bytes.length<10||bytes[0]!==147||new TextDecoder().decode(bytes.subarray(1,6))!=='NUMPY')throw new Error('不是有效NPY数组');
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),major=bytes[6],offset=major===1?10:12;
 if(![1,2,3].includes(major))throw new Error('不支持的NPY版本');const length=major===1?v.getUint16(8,true):v.getUint32(8,true);if(length>100000||offset+length>bytes.length)throw new Error('NPY头部损坏');
 const header=new TextDecoder(major===3?'utf-8':'latin1').decode(bytes.subarray(offset,offset+length)),descr=header.match(/['"]descr['"]\s*:\s*['"]([^'"]+)['"]/)?.[1],shapeText=header.match(/['"]shape['"]\s*:\s*\(([^)]*)\)/)?.[1];
 if(!descr||shapeText===undefined)throw new Error('结构化或对象型NPY暂不能自动解码；请提供数值／字符串数组');
 const shape=shapeText.split(',').map(s=>s.trim()).filter(Boolean).map(Number);if(shape.some(n=>!Number.isInteger(n)||n<0))throw new Error('NPY维度无效');
 const size=shape.reduce((a,b)=>a*b,1),match=descr.match(/^([<>=|])?([a-zA-Z?])(\d+)?(?:\[([^\]]+)\])?$/);if(!match)throw new Error('不支持的数组类型 '+descr);
 const endian=match[1]||'=',kind=match[2],count=Number(match[3]||1),itemSize=kind==='U'?4*count:count,start=offset+length,little=endian!=='>';
 if(kind==='O'||kind==='V')return {shape,dtype:descr,size,unsupported:'对象／结构化数组未解码，不执行pickle',values:[],fortran:false};
 if(!Number.isSafeInteger(size)||!Number.isSafeInteger(size*itemSize)||start+size*itemSize>bytes.length)throw new Error('数组长度与维度不一致');
 const fortran=/['"]fortran_order['"]\s*:\s*True/.test(header),raw=new Array(size),text=new TextDecoder('utf-8');
 for(let i=0;i<size;i++){
  const j=start+i*itemSize;
  if(kind==='f'&&count===4)raw[i]=v.getFloat32(j,little);else if(kind==='f'&&count===8)raw[i]=v.getFloat64(j,little);
  else if(kind==='i'&&count===1)raw[i]=v.getInt8(j);else if(kind==='u'&&count===1)raw[i]=v.getUint8(j);
  else if(kind==='i'&&count===2)raw[i]=v.getInt16(j,little);else if(kind==='u'&&count===2)raw[i]=v.getUint16(j,little);
  else if(kind==='i'&&count===4)raw[i]=v.getInt32(j,little);else if(kind==='u'&&count===4)raw[i]=v.getUint32(j,little);
  else if((kind==='i'||kind==='u')&&count===8){const n=kind==='i'?v.getBigInt64(j,little):v.getBigUint64(j,little);raw[i]=n<=BigInt(Number.MAX_SAFE_INTEGER)&&n>=BigInt(Number.MIN_SAFE_INTEGER)?Number(n):n.toString();}
  else if(kind==='b'||kind==='?')raw[i]=!!v.getUint8(j);
  else if(kind==='U'){let s='';for(let k=0;k<count;k++){const c=v.getUint32(j+k*4,little);if(c)s+=String.fromCodePoint(c);}raw[i]=s;}
  else if(kind==='S')raw[i]=text.decode(bytes.subarray(j,j+count)).replace(/\0+$/,'');
  else if(kind==='M'&&count===8){const n=Number(v.getBigInt64(j,little)),unit=match[4],factor={D:86400000,h:3600000,m:60000,s:1000,ms:1,us:.001,ns:.000001}[unit];raw[i]=factor&&Number.isFinite(n)&&Math.abs(n)<9e18?new Date(n*factor).toISOString():null;}
  else return {shape,dtype:descr,size,unsupported:'尚不支持该dtype：'+descr,values:[],fortran};
 }
 let values=raw;
 if(fortran&&shape.length>1){values=new Array(size);for(let i=0;i<size;i++){let rest=i,idx=0,stride=1;const coords=new Array(shape.length);for(let d=shape.length-1;d>=0;d--){coords[d]=rest%shape[d];rest=Math.floor(rest/shape[d]);}for(let d=0;d<shape.length;d++){idx+=coords[d]*stride;stride*=shape[d];}values[i]=raw[idx];}}
 let min=Infinity,max=-Infinity,missing=0,sum=0,numeric=0;for(const value of values){if(typeof value==='number'){if(Number.isFinite(value)){min=Math.min(min,value);max=Math.max(max,value);sum+=value;numeric++;}else missing++;}}
 return {shape,dtype:descr,size,fortran,values,stats:{min:numeric?min:null,max:numeric?max:null,mean:numeric?sum/numeric:null,missing,numeric}};
}
export function readNpz(buffer){const zip=unzipSync(new Uint8Array(buffer),{filter:file=>file.name.endsWith('.npy')}),arrays={};for(const[name,bytes]of Object.entries(zip))arrays[name.replace(/\.npy$/i,'')]=parseNpy(bytes);if(!Object.keys(arrays).length)throw new Error('NPZ中没有NPY数组');return arrays;}
export function npzTable(arrays){
 const vectors=Object.entries(arrays).filter(([,a])=>!a.unsupported&&a.shape.length===1&&a.size>=30&&a.size<=30000);let n=0;for(const[,a]of vectors)if(!n)n=a.size;
 const usable=vectors.filter(([,a])=>a.size===n);if(usable.length>=2)return Array.from({length:n},(_,i)=>Object.fromEntries(usable.map(([k,a])=>[k,a.values[i]])));
 const names=arrays.columns||arrays.feature_names,data=arrays.data||arrays.inputs;if(names&&data&&!data.unsupported&&data.shape.length===2&&names.size===data.shape[1])return Array.from({length:data.shape[0]},(_,i)=>Object.fromEntries(names.values.map((k,j)=>[k,data.values[i*data.shape[1]+j]])));
 throw new Error('未找到可直接映射的时序列；需要等长一维数组或 data[时间,变量]+columns。空间权重NPZ请在“流域属性”导入。');
}
