import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App';
import './styles.css';
class Boundary extends React.Component{constructor(p){super(p);this.state={error:null};}static getDerivedStateFromError(error){return{error};}render(){return this.state.error?<div style={{padding:40,color:'#e4edf5',fontFamily:'sans-serif'}}><h1>页面遇到错误</h1><p>请刷新页面重新载入；已保存的试验记录会保留。</p><pre>{this.state.error.message}</pre><button onClick={()=>location.reload()}>重新载入</button></div>:this.props.children;}}
createRoot(document.getElementById('root')).render(<Boundary><App/></Boundary>);
