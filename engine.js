export class ParticleEngine {
 constructor(canvas) {
  this.canvas=canvas;
  this.gl=canvas.getContext('webgl',{alpha:true,antialias:true,preserveDrawingBuffer:false});
  if(!this.gl) throw new Error('WebGL unavailable');
  this.groups=[]; this.nodes=[]; this.selectedNode=0;
  this.pointer={x:0,y:0,active:false,mode:'repel',vx:0,vy:0};
  this.paused=false; this.globalGravity=0; this.globalFlow=0; this.globalFlowAngle=0;
  this.simSpeed=1; this.last=0; this.frames=0; this.fps=0;
  this.trail=.08; this.trailOpacity=.85; this.bg='#03030a';
  this.initGL(); this.resize(); window.addEventListener('resize',()=>this.resize());
  this.seed(); requestAnimationFrame(t=>this.loop(t));
 }
 initGL(){
  const gl=this.gl;
  const shader=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s;};
  const program=(vs,fs)=>{const p=gl.createProgram();gl.attachShader(p,shader(gl.VERTEX_SHADER,vs));gl.attachShader(p,shader(gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));return p;};
  const pvs=`attribute vec2 a_pos;attribute float a_size;attribute vec3 a_color;attribute float a_alpha;attribute float a_blur;uniform vec2 u_res;varying vec3 v_color;varying float v_alpha;varying float v_blur;void main(){vec2 p=(a_pos/u_res)*2.0-1.0;gl_Position=vec4(p.x,-p.y,0.0,1.0);gl_PointSize=a_size;v_color=a_color;v_alpha=a_alpha;v_blur=a_blur;}`;
  const pfs=`precision mediump float;varying vec3 v_color;varying float v_alpha;varying float v_blur;void main(){vec2 q=gl_PointCoord-0.5;float d=length(q);if(d>0.5)discard;float edge;if(v_blur<=0.001){edge=1.0;}else{edge=1.0-smoothstep(0.5-v_blur*0.48,0.5,d);}gl_FragColor=vec4(v_color,v_alpha*edge);}`;
  this.program=program(pvs,pfs); this.buf=gl.createBuffer();
  this.aPos=gl.getAttribLocation(this.program,'a_pos');this.aSize=gl.getAttribLocation(this.program,'a_size');this.aColor=gl.getAttribLocation(this.program,'a_color');this.aAlpha=gl.getAttribLocation(this.program,'a_alpha');this.aBlur=gl.getAttribLocation(this.program,'a_blur');this.uRes=gl.getUniformLocation(this.program,'u_res');
  const fvs=`attribute vec2 a_pos;varying vec2 v_uv;void main(){gl_Position=vec4(a_pos,0.0,1.0);v_uv=a_pos*0.5+0.5;}`;
  const ffs=`precision mediump float;uniform sampler2D u_texture;uniform float u_fade;varying vec2 v_uv;void main(){gl_FragColor=texture2D(u_texture,v_uv)*u_fade;}`;
  this.blitProgram=program(fvs,ffs);this.blitBuf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.blitBuf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  this.blitPos=gl.getAttribLocation(this.blitProgram,'a_pos');this.blitTex=gl.getUniformLocation(this.blitProgram,'u_texture');this.blitFade=gl.getUniformLocation(this.blitProgram,'u_fade');
  gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);
 }
 createTrailTargets(){
  const gl=this.gl;
  if(this.trailTargets){for(const t of this.trailTargets){gl.deleteFramebuffer(t.framebuffer);gl.deleteTexture(t.texture);}}
  this.trailTargets=[];
  for(let i=0;i<2;i++){
   const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,this.w,this.h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
   const framebuffer=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
   if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw new Error('Trail buffer unavailable');
   gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);this.trailTargets.push({texture,framebuffer});
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);this.trailRead=0;
 }
 resize(){
  const d=Math.min(window.devicePixelRatio||1,2);this.dpr=d;
  this.w=Math.max(1,Math.floor(this.canvas.clientWidth*d));this.h=Math.max(1,Math.floor(this.canvas.clientHeight*d));
  this.canvas.width=this.w;this.canvas.height=this.h;this.gl.viewport(0,0,this.w,this.h);
  this.gl.useProgram(this.program);this.gl.uniform2f(this.uRes,this.w,this.h);this.createTrailTargets();
 }
 seed(){
  this.groups=[
   {name:'Flow',count:1800,size:2.2,speed:1.2,swirl:1.4,attract:.15,trail:1,trailPersistence:88,trailOpacity:85,trailEnabled:true,opacity:100,blur:0,color:'#4bd9ee',colors:['#4bd9ee'],life:0,fadeIn:1.2,fadeOut:1.5,enabled:true},
   {name:'Embers',count:360,size:4.2,speed:.55,swirl:.45,attract:-.25,trail:.25,trailPersistence:88,trailOpacity:85,trailEnabled:true,opacity:100,blur:0,color:'#ffb347',colors:['#ffb347'],life:0,fadeIn:1.2,fadeOut:1.5,enabled:true},
   {name:'Orbiters',count:120,size:5,speed:.8,swirl:2.2,attract:.55,trail:.05,trailPersistence:88,trailOpacity:85,trailEnabled:true,opacity:100,blur:0,color:'#b5ffdf',colors:['#b5ffdf'],life:0,fadeIn:1.2,fadeOut:1.5,enabled:true}
  ];this.rebuild();
 }
 rebuild(){
  this.particles=[];
  this.groups.forEach((g,gi)=>{
   g.count=Math.max(1,Math.min(50000,Number(g.count)||1));
   g.color=g.color||((g.colors&&g.colors[0])||'#4bd9ee');g.colors=[g.color];g._rgb=hex(g.color);
   for(let i=0;i<g.count;i++){
    const a=Math.random()*Math.PI*2,r=Math.random()*Math.min(this.w,this.h)*.48;
    this.particles.push({x:this.w/2+Math.cos(a)*r,y:this.h/2+Math.sin(a)*r,vx:(Math.random()-.5)*g.speed*2,vy:(Math.random()-.5)*g.speed*2,age:g.life>0?Math.random()*g.life*.8:0,lifeMax:g.life>0?g.life*(.72+Math.random()*.56):0,group:gi,phase:Math.random()*6.28});
   }
  });
  this.particleData=new Float32Array(this.particles.length*8);
 }
 addNode(x=this.w/2,y=this.h/2){
  const palette=['#bda5ff','#46d9e9','#ff78c8','#ffc36b'],c=palette[this.nodes.length%palette.length];
  this.nodes.push({x,y,strength:1,radius:220,mode:'attract',opacity:.85,color:c,borderColor:c,size:18,shape:'circle',visible:true,showRadius:true,thickness:2,trail:1});
  this.selectedNode=this.nodes.length-1;return this.nodes[this.selectedNode];
 }
 drawPoints(data,count){
  if(!count)return;const gl=this.gl;
  gl.useProgram(this.program);gl.bindBuffer(gl.ARRAY_BUFFER,this.buf);gl.bufferData(gl.ARRAY_BUFFER,data.subarray?data.subarray(0,count*8):new Float32Array(data),gl.DYNAMIC_DRAW);
  const stride=32;[[this.aPos,2,0],[this.aSize,1,8],[this.aColor,3,12],[this.aAlpha,1,24],[this.aBlur,1,28]].forEach(([loc,n,off])=>{gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,n,gl.FLOAT,false,stride,off);});
  gl.drawArrays(gl.POINTS,0,count);
 }
 step(dt,time){
  if(this.paused)return;
  const gl=this.gl,dpr=this.dpr||1,cx=this.w/2,cy=this.h/2;
  const particleData=this.particleData||(this.particleData=new Float32Array(this.particles.length*8));let at=0;
  for(const p of this.particles){
   const g=this.groups[p.group];if(!g||!g.enabled)continue;
   let fx=0,fy=0;const dx=cx-p.x,dy=cy-p.y,dist=Math.hypot(dx,dy)+1,ang=Math.atan2(dy,dx);
   fx+=Math.cos(ang+Math.PI/2)*g.swirl*.055+dx/dist*g.attract*.018;
   fy+=Math.sin(ang+Math.PI/2)*g.swirl*.055+dy/dist*g.attract*.018;
   fy+=Number(this.globalGravity||0)*.018;
   const flow=Number(this.globalFlow||0),fa=Number(this.globalFlowAngle||0)*Math.PI/180;fx+=Math.cos(fa)*flow*.018;fy+=Math.sin(fa)*flow*.018;
   for(const n of this.nodes){
    const nx=n.x-p.x,ny=n.y-p.y,nd=Math.hypot(nx,ny)+1,radius=Math.max(1,(Number(n.radius)||0)*dpr);
    if(nd<radius&&n.strength>0){const falloff=1-nd/radius;let f=Number(n.strength)*.72*falloff*falloff;
     if(n.mode==='repel')f=-f;
     if(n.mode==='orbit'){fx+=(-ny/nd)*f;fy+=(nx/nd)*f;}
     else{fx+=nx/nd*f;fy+=ny/nd*f;}
    }
   }
   if(this.pointer.active){const px=this.pointer.x-p.x,py=this.pointer.y-p.y,pd=Math.hypot(px,py)+1;if(pd<170*dpr){let f=(1-pd/(170*dpr))*.6;if(this.pointer.mode==='repel')f=-f;if(this.pointer.mode==='swirl'){fx+=-py/pd*f;fy+=px/pd*f;}else{fx+=px/pd*f;fy+=py/pd*f;}}}
   const damping=Math.pow(.94,dt*60);p.vx=(p.vx+fx*dt*60)*damping;p.vy=(p.vy+fy*dt*60)*damping;
   const max=g.speed*4+1,sp=Math.hypot(p.vx,p.vy);if(sp>max){p.vx*=max/sp;p.vy*=max/sp;}
   p.x+=p.vx*dt*60;p.y+=p.vy*dt*60;p.age+=dt;
   if(p.x<0)p.x+=this.w;if(p.x>this.w)p.x-=this.w;if(p.y<0)p.y+=this.h;if(p.y>this.h)p.y-=this.h;
   if(g.life>0&&p.age>p.lifeMax){p.x=Math.random()*this.w;p.y=Math.random()*this.h;p.vx=(Math.random()-.5)*g.speed*2;p.vy=(Math.random()-.5)*g.speed*2;p.age=0;p.lifeMax=g.life*(.72+Math.random()*.56);p.phase=Math.random()*6.28;}
   let lifeAlpha=1;if(g.life>0){const fadeIn=Math.max(.05,g.fadeIn||1.2),fadeOut=Math.max(.05,g.fadeOut||1.5);lifeAlpha=Math.max(0,Math.min(1,p.age/fadeIn,(p.lifeMax-p.age)/fadeOut));}
   const rgb=g._rgb||(g._rgb=hex(g.color||g.colors?.[0]||'#4bd9ee'));
   particleData[at++]=p.x;particleData[at++]=p.y;particleData[at++]=Math.max(1,Math.min(100,Number(g.size)||1))*(1+Math.min(2,sp*.05))*dpr;
   particleData[at++]=rgb[0];particleData[at++]=rgb[1];particleData[at++]=rgb[2];particleData[at++]=Math.max(0,Math.min(1,(Number(g.opacity??100)/100)*lifeAlpha*(g.trailEnabled===false?0:1)*Math.max(0,Math.min(2,Number(g.trail??1)))*Math.max(0,Math.min(1,Number(g.trailOpacity??85)/85))));particleData[at++]=Math.max(0,Math.min(1,Number(g.blur??0)/100));
  }
  this.drawPoints(particleData,at/8);
 }
 drawNodes(){
  const data=[];const dpr=this.dpr||1;
  for(const n of this.nodes){if(n.visible===false)continue;
   const c=hex(n.color||n.borderColor||'#bda5ff');data.push(n.x,n.y,Math.max(8,(n.size||18))*dpr,c[0],c[1],c[2],n.opacity??.85,0);
   if(n.showRadius){const bc=hex(n.borderColor||n.color||'#bda5ff'),r=(Number(n.radius)||0)*dpr;for(let k=0;k<48;k++){const a=k*Math.PI/24;data.push(n.x+Math.cos(a)*r,n.y+Math.sin(a)*r,Math.max(2,(n.thickness||2)*2)*dpr,bc[0],bc[1],bc[2],(n.opacity??.85)*.65,0);}}
  }
  if(data.length)this.drawPoints(new Float32Array(data),data.length/8);
 }
 renderTrails(){
  const gl=this.gl,read=this.trailTargets[this.trailRead],writeIndex=1-this.trailRead,write=this.trailTargets[writeIndex];
  gl.bindFramebuffer(gl.FRAMEBUFFER,write.framebuffer);gl.viewport(0,0,this.w,this.h);gl.disable(gl.BLEND);
  gl.useProgram(this.blitProgram);gl.bindBuffer(gl.ARRAY_BUFFER,this.blitBuf);gl.enableVertexAttribArray(this.blitPos);gl.vertexAttribPointer(this.blitPos,2,gl.FLOAT,false,0,0);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,read.texture);gl.uniform1i(this.blitTex,0);
  const active=this.groups.filter(g=>g.enabled!==false&&g.trailEnabled!==false);const persistence=active.length?active.reduce((a,g)=>a+Math.max(0,Math.min(100,Number(g.trailPersistence??88))),0)/active.length:0;const fade=1-Math.max(0,Math.min(.98,1-persistence/100));gl.uniform1f(this.blitFade,fade);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);this.trailRead=writeIndex;
 }
 present(){
  const gl=this.gl,target=this.trailTargets[this.trailRead];gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,this.w,this.h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.disable(gl.BLEND);gl.useProgram(this.blitProgram);gl.bindBuffer(gl.ARRAY_BUFFER,this.blitBuf);gl.enableVertexAttribArray(this.blitPos);gl.vertexAttribPointer(this.blitPos,2,gl.FLOAT,false,0,0);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,target.texture);gl.uniform1i(this.blitTex,0);gl.uniform1f(this.blitFade,1);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);this.drawNodes();
 }
 clear(){
  const gl=this.gl;for(const t of this.trailTargets){gl.bindFramebuffer(gl.FRAMEBUFFER,t.framebuffer);gl.viewport(0,0,this.w,this.h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);}
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,this.w,this.h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);this.trailRead=0;
 }
 loop(t){
  const frameDt=Math.min(.04,(t-(this.last||t))/1000);this.last=t;
  if(!this.paused){this.renderTrails();this.step(Math.min(.1,frameDt*Math.max(.05,Math.min(4,this.simSpeed||1))),t);this.present();this.frames++;if(this.frames%20===0)this.fps=Math.round(1/Math.max(.001,frameDt));}
  else{const gl=this.gl;gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,this.w,this.h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);this.present();}
  requestAnimationFrame(x=>this.loop(x));
 }
}
function hex(h){h=String(h||'#ffffff').replace('#','');if(h.length===3)h=h.split('').map(x=>x+x).join('');return [parseInt(h.slice(0,2),16)/255||0,parseInt(h.slice(2,4),16)/255||0,parseInt(h.slice(4,6),16)/255||0];}
