/* Lightweight, orthographic 3-D toy world. All meshes and textures are generated locally. */
(function () {
  'use strict';
  const canvas = document.getElementById('world');
  if (!canvas) return;
  const PI=Math.PI, TAU=PI*2, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const fern='#54866a', teal='#437c75', bark='#986244', plum='#8060a0', cream='#ffe4ac', ink='#493e43', red='#d75f48';
  const roomColors=['#e8aa78','#8fbd89','#f6b886','#a997d1','#7fb4ba','#8ca4d1'];
  const dogColors=['#d48c54','#ddd0ae','#aa6950','#aa8ac1','#7e8c98','#dfa854'];
  const accents=['#4ca69d','#e7a14a','#72ac9f','#ecb667','#d68d6e','#ad84b7'];
  let mesh=[], batch, group='', pickCallback=()=>{}, view='front', room=0;
  let yaw=.42, goalYaw=yaw, pitch=.30, zoom=1, width=1,height=1, scale=1,cx=0,cy=0, targetY=0;
  let avatar={x:-.75,z:1.55},dest={...avatar}, rideState=null, raf=0, last=0, invalid=true, dynamic;
  let gl=null,ctx=null,program=null,attr={},uniform={}, buffer=null;
  const colorCache=new Map();
  function rgb(hex){
    if(!colorCache.has(hex)) colorCache.set(hex,[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255));
    return colorCache.get(hex);
  }
  function face(points,color,shade=1) {
    const a=points[0], b=points[1], c=points[2];
    const u=b.map((v,i)=>v-a[i]), v=c.map((n,i)=>n-a[i]);
    const normal=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const l=Math.hypot(...normal)||1, light=(normal[0]*-.34+normal[1]*.81+normal[2]*.47)/l;
    const factor=(.84+.19*light)*shade;
    const col=rgb(color).map(n=>clamp(n*factor+.017,0,1));
    mesh.push({p:points,c:col,css:'rgb('+col.map(n=>Math.round(n*255)).join(',')+')',id:group});
  }
  function tagged(id,fn){const before=group;group=id;fn();group=before}
  // Rings follow clockwise order when viewed from above. Top and side normals face outward.
  function stack(rings,colors){
    const count=rings[0].length;
    for(let j=0;j<rings.length-1;j++){
      for(let i=0;i<count;i++){let k=(i+1)%count;face([rings[j][i],rings[j+1][i],rings[j+1][k],rings[j][k]],colors[j]||colors[0]);}
    }
    face([...rings[rings.length-1]].reverse(),colors[colors.length-1]);
  }
  function disk(x,y,z,rx,rz,h,c,n=12,top=c,r2=1,angle=0){
    const ring=(yy,m)=>Array.from({length:n},(_,i)=>{const a=TAU*i/n+angle;return [x+Math.cos(a)*rx*m,yy,z+Math.sin(a)*rz*m]});
    stack([ring(y,1),ring(y+h,r2)],[c,top]);
  }
  function box(x,y,z,w,h,d,c,top=c){
    const X=w/2,Z=d/2,bevel=Math.min(X*.16,Z*.16,.095);
    const outline=[[-X+bevel,-Z],[X-bevel,-Z],[X,-Z+bevel],[X,Z-bevel],[X-bevel,Z],[-X+bevel,Z],[-X,Z-bevel],[-X,-Z+bevel]];
    const ring=yy=>outline.map(([a,b])=>[x+a,yy,z+b]);
    stack([ring(y),ring(y+h)],[c,top]);
  }
  function ball(x,y,z,rx,ry,rz,c,n=10){
    const levels=[-.98,-.68,-.17,.40,.79,.99];
    const rings=levels.map((t,j)=>Array.from({length:n},(_,i)=>{
      const a=(i+.07*(j%2))*TAU/n,r=Math.sqrt(1-t*t);
      return [x+rx*Math.cos(a)*r,y+ry*t,z+rz*Math.sin(a)*r];
    }));
    stack(rings,levels.map(()=>c));
  }
  function cone(x,y,z,r,h,c,n=8){disk(x,y,z,r,r,h,c,n,c,.025);}
  function mark(x,y,z,rx,ry,c,back=false){
    let points=Array.from({length:12},(_,i)=>[x+rx*Math.cos(TAU*i/12),y+ry*Math.sin(TAU*i/12),z]);
    if(back)points.reverse();face(points,c);
  }
  function paw(x,y,z,size,c,back=false){
    mark(x,y,z,size*.27,size*.21,c,back);
    [[-.30,.24],[-.09,.38],[.15,.37],[.34,.19]].forEach(([dx,dy])=>mark(x+dx*size,y+dy*size,z,size*.095,size*.13,c,back));
  }
  function tree(x,z,s,type=0){
    disk(x,-.005,z,s*.48,s*.36,.035,'#82a778',10);
    disk(x,0,z,.13*s,.14*s,1.05*s,bark,8);
    if(type===0){cone(x,.59*s,z,.72*s,1.38*s,'#508974');cone(x,1.18*s,z,.57*s,1.15*s,'#6a9f80');cone(x,1.75*s,z,.39*s,.95*s,'#83b48a');}
    else {ball(x,1.65*s,z,.78*s,1.06*s,.66*s,type===1?'#9fbb73':'#e2a464',9);
      ball(x-.34*s,1.40*s,z+.18*s,.45*s,.62*s,.45*s,type===1?'#adcb85':'#eeb979',8);}
  }
  function flower(x,y,z,c,s=1){
    disk(x,y,z,.024*s,.024*s,.23*s,'#518969',5);
    for(let i=0;i<5;i++){const a=i*TAU/5;ball(x+Math.cos(a)*.065*s,y+.25*s+Math.sin(a)*.065*s,z,.062*s,.056*s,.045*s,c,6);}
    ball(x,y+.25*s,z+.03*s,.047*s,.049*s,.028*s,'#efb841',7);
  }
  function parcel(x,y,z,s=1){
    box(x,y,z,1*s,.66*s,.75*s,'#a784c7');
    box(x,y+.60*s,z,1.09*s,.16*s,.84*s,'#775691','#b592cf');
    box(x,y+.765*s,z,.19*s,.015*s,.84*s,'#e2c5e2');
    box(x,y+.21*s,z+.38*s,.60*s,.36*s,.035*s,'#f5dcbd');
    mark(x-.14*s,y+.45*s,z+.403*s,.028*s,.045*s,ink);
    mark(x+.14*s,y+.45*s,z+.403*s,.028*s,.045*s,ink);
    face([[x-.054*s,y+.385*s,z+.403*s],[x+.054*s,y+.385*s,z+.403*s],[x,y+.33*s,z+.403*s]],ink);
    ball(x+.55*s,y+.65*s,z-.12*s,.25*s,.10*s,.11*s,'#9f78ba',8);
    ball(x+.72*s,y+.75*s,z-.12*s,.10*s,.17*s,.095*s,'#9f78ba',8);
  }
  function dog(x,y,z,s,index=0){
    const coat=dogColors[index%6], patch=index===1?'#91795c':index===4?'#506576':'#875a53';
    for(const dx of [-.21,.21])for(const dz of [-.23,.18])
      ball(x+dx*s,y+.19*s,z+dz*s,.13*s,.18*s,.15*s,coat,7);
    ball(x,y+.47*s,z-.05*s,.39*s,.35*s,.50*s,coat,10);
    ball(x+.17*s,y+.75*s,z-.49*s,.14*s,.32*s,.12*s,coat,8);
    disk(x,y+.66*s,z+.17*s,.32*s,.26*s,.13*s,accents[index%6],10);
    ball(x,y+.98*s,z+.22*s,.47*s,.43*s,.36*s,coat,12);
    for(const side of [-1,1]){
      ball(x+side*.425*s,y+.96*s,z+.18*s,.15*s,.34*s,.175*s,patch,9);
      ball(x+side*.17*s,y+1.06*s,z+.53*s,.056*s,.073*s,.055*s,ink,9);
      ball(x+side*.17*s-.015*s,y+1.085*s,z+.574*s,.017*s,.019*s,.014*s,'#fff6d7',6);
    }
    ball(x,y+.886*s,z+.53*s,.26*s,.17*s,.17*s,'#f6d5a7',10);
    ball(x,y+.953*s,z+.667*s,.111*s,.079*s,.07*s,ink,9);
    ball(x+.045*s,y+.792*s,z+.636*s,.067*s,.069*s,.046*s,'#e78e88',8);
    if(index===1){
      disk(x,y+1.32*s,z+.19*s,.43*s,.35*s,.045*s,'#dfba78',12);
      disk(x,y+1.35*s,z+.19*s,.27*s,.23*s,.15*s,'#e6c583',10);
      ball(x+.24*s,y+1.41*s,z+.34*s,.078*s,.063*s,.04*s,'#cb7e86',7);
    }
    if(index===3){
      for(const side of [-1,1])ball(x+side*.46*s,y+.99*s,z+.23*s,.14*s,.17*s,.17*s,'#668f99',8);
      box(x,y+1.34*s,z+.22*s,.64*s,.06*s,.10*s,'#719ba6');
    }
    if(index===4){
      for(const side of [-1,1]){
        ball(x+side*.17*s,y+1.26*s,z+.43*s,.13*s,.095*s,.06*s,'#725d51',8);
        ball(x+side*.17*s,y+1.27*s,z+.475*s,.095*s,.063*s,.035*s,'#a7cfcc',8);
      }
    }
    if(index===2){disk(x,y+1.33*s,z+.20*s,.25*s,.22*s,.12*s,'#fff2cf');ball(x,y+1.48*s,z+.20*s,.32*s,.16*s,.25*s,'#fff2cf');}
    if(index===5){cone(x,y+1.33*s,z+.15*s,.28*s,.42*s,'#8874ae');}
  }
  function windowFront(x,y,z,w,h){
    box(x,y,z,w+.14,h+.12,.16,'#cc9564');
    box(x,y+.07,z+.086,w,h-.02,.05,'#648f94');
    box(x,y+.18,z+.112,w-.17,h-.24,.018,'#acd5cb');
    box(x,y+.12,z+.127,.085,h-.1,.02,cream);
    box(x,y+h*.5,z+.128,w,.074,.026,cream);
    box(x,y-.015,z+.12,w+.32,.13,.33,'#f3c182');
  }
  function windowSide(x,y,z,w,h){
    box(x,y,z,.14,h,w,'#bb8963');
    box(x+.08,y+.08,z,.04,h-.17,w-.16,'#8fbab7');
    box(x+.12,y+.05,z,.06,h-.08,.07,cream);
    box(x+.12,y+h*.48,z,.06,.07,w,cream);
  }
  function roof(){
    // Red-orange pitched roof and two raised ears, as on the original drawing.
    let f=1.78,b=-1.76,X=2.74,e=4.31,r=5.84;
    face([[-X,e,f],[X,e,f],[0,r,f]],'#e59a58');
    face([[X,e,b],[-X,e,b],[0,r,b]],'#db945d');
    for(const side of [-1,1]){
      const edge=X*side;
      face([[0,r,b],[0,r,f],[edge,e,f],[edge,e,b]],'#db7551');
      for(let i=0;i<4;i++){
        const t=i/4, n=(i+1)/4,segments=6;
        for(let j=0;j<segments;j++){
          const z0=b+(f-b)*j/segments,z1=b+(f-b)*(j+1)/segments-.025;
          const off=.028*(1+i*.15), c=['#e88053','#ec9260','#e58a58','#e59363'][(j*5+i*3+(side+1))%4];
          face([[edge*t,r+(e-r)*t+off,z0],[edge*t,r+(e-r)*t+off,z1],[edge*n,r+(e-r)*n+off,z1],[edge*n,r+(e-r)*n+off,z0]],c);
        }
      }
      box(side*2.72,4.22,0,.16,.17,f-b+.12,'#ad6449');
      ball(side*1.38,5.57,-.35,.29,.64,.31,'#d9884e',9);
      ball(side*1.38,5.72,-.15,.15,.39,.12,'#f8b57a',8);
    }
    box(0,5.80,0,.17,.14,3.68,'#f3a471');
    for(const side of [-1,1]){mark(side*.42,4.94,1.784,.085,.11,ink);mark(side*.42-.02,4.975,1.79,.024,.025,'#fff2dc');}
    ball(0,4.63,1.81,.37,.19,.12,'#f7c286');
    ball(0,4.75,1.925,.146,.095,.055,ink);
    box(.87,4.99,-.76,.46,.79,.46,'#c66a53');box(.87,5.74,-.76,.57,.14,.55,'#ed936e');
  }
  function ground(){
    disk(0,-.97,0,6.20,4.66,.51,'#ba976f',24,'#d2ad7d',1.05);
    disk(0,-.51,0,6.50,4.87,.39,'#87a578',24,'#aad198',1.002);
    disk(0,-.12,0,6.52,4.89,.12,'#9fbe84',24,'#b8d393');
    for(let i=0;i<6;i++)disk(.19*Math.sin(i*.9),.013,1.9+i*.47,.57-i*.016,.24,.06,'#c1ab89',9,'#e7cfac',.96,i*.47);
    [[-4,-1.75,1.1,0],[-5,-.1,.85,1],[-4.05,1.35,.58,1],[3.7,-2.4,1.19,0],[4.75,-.8,1.07,1],[5.10,1.04,.63,0],[-2.7,-3.46,.71,2],[2.25,-3.5,.7,1]].forEach(a=>tree(...a));
    for(let i=0;i<10;i++){
      const x=-4.2+i*.9;box(x,0,-2.83,.13,.57,.11,'#e9c79a');cone(x,.57,-2.83,.10,.12,'#ecd0a5',4);
    }
    box(-.18,.24,-2.83,8.18,.13,.08,'#dec095');
    for(let j=0;j<17;j++){
      const a=(j*2.39996),r=3.69+(j%3)*.30,x=Math.cos(a)*r*1.2,z=Math.sin(a)*r*.88;
      if(Math.abs(x)<1.12&&z>0)continue;
      if(j%4===0){ball(x,.12,z,.32,.23,.23,'#98aba0',8);}
      else {for(let k=0;k<3;k++)flower(x+k*.12,0,z+.06*(k%2),['#fff0bf','#d798aa','#a28bc1'][j%3],.66+(k%2)*.28);}
    }
  }
  function tower(){
    ground();
    // The rear remains open like a dollhouse, revealing the two-by-three room layout.
    box(0,.03,0,4.94,.23,3.26,'#ab7960','#f4c995');
    box(0,.25,1.39,4.78,3.96,.21,'#edc78d');
    for(const side of [-1,1]){
      box(side*2.29,.25,0,.20,3.99,2.87,'#efcc9a');
      box(side*2.41,.26,1.41,.18,3.98,.24,'#b97d56');
      box(side*2.40,.24,-1.42,.18,4.01,.25,'#b97d56');
    }
    for(let f=0;f<3;f++){
      const y=.26+1.32*f;
      if(f>0)box(0,y-.10,0,4.9,.15,3.10,'#b28264','#f8dbaf');
      for(let side=0;side<2;side++){
        const idx=f*2+side,x=(side?1:-1)*1.40;
        tagged('room'+idx,()=>{
          box(x,y,.86,1.82,1.20,.13,roomColors[idx]);
          box(x,y,-.56,1.71,.09,1.2,accents[idx]);
          // Tiny residents, furnishings and purple boxes are visible from the back.
          box(x-.41,y+.1,-.59,.45,.33,.42,'#d09265');
          disk(x-.41,y+.44,-.6,.18,.16,.15,roomColors[(idx+2)%6],9);
          box(x+.38,y+.09,-.8,.48,.31,.36,'#ac86be');
          box(x+.38,y+.4,-.8,.53,.08,.39,'#85669a');
          mark(x,y+.82,.78,.22,.20,cream,true);paw(x,y+.78,.77,.32,'#ba8c65',true);
        });
      }
    }
    for(const side of [-1,1]){
      box(side*.48,.26,-1.30,.11,4.02,.14,'#a87e65');
      windowFront(side*1.49,.71,1.525,.94,.94);
      windowFront(side*1.49,2.53,1.525,.94,1.02);
      for(const z of [-.70,.65])windowSide(2.39,1.22+(z>0?.92:0),z,.75,1.1);
    }
    tagged('door',()=>{
      box(0,.22,1.60,1.24,1.63,.19,'#bf875b');
      ball(0,1.72,1.61,.62,.47,.09,'#bf875b');
      box(0,.24,1.71,1.02,1.43,.10,teal); ball(0,1.64,1.71,.51,.39,.055,teal);
      paw(0,1.56,1.785,.54,'#eac683');ball(.35,.91,1.78,.07,.07,.06,'#edba67',8);
      box(0,.1,1.84,1.58,.16,.55,'#be9c7e','#f7d3a1');
    });
    windowFront(0,2.66,1.54,.72,.76);
    for(const x of [-.76,.76])box(x,.25,1.54,.11,3.89,.18,'#cca174');
    box(0,2.29,1.54,4.87,.13,.20,'#cc9a6b');
    box(0,4.16,0,5.10,.18,3.27,'#b77751');roof();
    tagged('box',()=>parcel(-1.85,.02,2.24,.86));
    tagged('dog',()=>dog(1.70,.005,2.47,.84,0));
    tagged('lift',()=>{
      // Glass-free lift cage, guide rails and striped gate.
      for(const x of [-.44,.44]){box(x,.17,-1.48,.10,3.97,.13,'#62928e');}
      box(0,4,-1.48,.96,.16,.17,'#739c9b');
    });
  }
  function lamp(x,y,z,c){
    disk(x,y,z,.20,.20,.06,'#8f755e');disk(x,y+.06,z,.039,.039,.47,'#ad906d');
    disk(x,y+.50,z,.27,.26,.21,c,9,c,.66);
  }
  function shelf(x,y,z,w){
    box(x,y,z,w,.13,.55,'#b98662'); for(const dx of [-1,1])box(x+dx*w*.32,y-.20,z+.06,.09,.22,.22,'#9d7158');
  }
  function table(x,z,w,d,h){
    for(const dx of [-1,1])for(const dz of [-1,1])box(x+dx*(w*.42),0,z+dz*(d*.36),.14,h,.14,bark);
    box(x,h,z,w,.15,d,'#bc8c68','#e5b885');
  }
  function plant(x,z,s){
    disk(x,.01,z,.32*s,.31*s,.43*s,'#ce8665',9,'#916748',1.12);
    for(let j=0;j<5;j++){
      const a=j*TAU/5;
      ball(x+Math.cos(a)*.16*s,.55*s+(j%2)*.15*s,z+Math.sin(a)*.15*s,.15*s,.39*s,.13*s,j%2?'#81a972':'#608f71',8);
    }
  }
  function furniture(i){
    if(i===0){
      for(let j=0;j<3;j++){shelf(-1.58,1+j*.61,-1.68,2.07);for(let k=0;k<3;k++)parcel(-2.18+k*.55,1.14+j*.61,-1.65,.42);}
      table(1.69,-1.13,1.65,1.04,.79);box(1.62,.95,-1.14,.57,.08,.38,'#fff0cb');lamp(2.12,.94,-1.25,'#dfac68');
    }else if(i===1){
      for(let k=0;k<3;k++){box(-1.83,.06,-1.30+k*.62,1.46,.47,.47,'#bc8663','#947558');for(let j=0;j<3;j++)flower(-2.32+j*.45,.53,-1.3+k*.62,'#e4a0b3',1.10);}
      plant(2,-1.22,1.46);shelf(.45,1.55,-1.66,1.54);for(let j=0;j<3;j++)disk(.08+j*.39,1.69,-1.66,.13,.13,.28,roomColors[j],9);
    }else if(i===2){
      box(-1.19,.06,-1.39,2.63,.91,.91,'#74aa9d');box(-1.19,.95,-1.39,2.73,.13,1.0,'#f7dfb1');
      for(let j=0;j<3;j++){box(-1.98+j*.77,.25,-.91,.65,.51,.04,'#a8c7ad');box(-1.98+j*.77,.62,-.87,.19,.05,.05,'#986f56');}
      box(1.30,.08,-1.49,1.30,1.8,.80,'#e8b583');box(1.30,.37,-1.07,.93,.69,.06,'#719093');
      for(const x of [.94,1.28,1.62])ball(x,1.39,-1.045,.075,.078,.06,'#a97865',8);
      for(let j=0;j<3;j++)ball(-2.1+j*.43,1.16,-1.37,.17,.09,.13,'#d58b54',8);
    }else if(i===3){
      box(-1.61,.07,-1.13,1.87,.92,.65,'#8e6966');box(-1.61,.98,-1.35,1.92,.37,.42,'#9c7773');
      for(let j=0;j<9;j++){box(-2.42+j*.20,.95,-.82,.185,.09,.35,'#fff1ce');if(j%3!==0)box(-2.51+j*.20,1.03,-.91,.11,.09,.20,ink);}
      for(let j=0;j<3;j++){const x=.85+j*.53;disk(x,.05,-.96,.28,.28,.55+j*.15,['#ba8083','#83a6ab','#dfae64'][j],10,'#f7d7a4');}
      shelf(1.32,1.89,-1.64,1.72);lamp(1.7,2.02,-1.60,'#b9a3d3');
    }else if(i===4){
      table(-1.39,-1.19,2.02,.88,.90);
      for(let j=0;j<4;j++)box(-2+j*.36,1.05,-1.18,.28,.28+j*.04,.28,roomColors[j]);
      box(1.38,.05,-1.28,1.50,.98,.86,'#81a7a5');
      for(let j=0;j<3;j++){box(1.38,.15+j*.26,-.835,1.24,.20,.05,'#a9c8b2');box(1.38,.20+j*.26,-.785,.28,.06,.06,'#947c60');}
      for(let j=0;j<4;j++){disk(.89+j*.31,1.04,-1.38,.12,.12,.22+j*.08,'#cb936e',8);}
    }else{
      for(let j=0;j<5;j++){
        const x=-2.36+j*.42,y=1.62+(j%3)*.39;mark(x,y,-1.945,.075,.075,'#ffdf8e');
        if(j%2===0)mark(x+.12,y+.16,-1.944,.035,.034,'#fff2bd');
      }
      table(1.59,-1.31,1.56,.86,.72);
      ball(1.48,1.33,-1.28,.45,.45,.45,'#83a8bc',12);disk(1.48,.89,-1.28,.19,.19,.17,'#c49b68',9);
      for(let j=0;j<3;j++)box(-1.8,.07+j*.18,-1.33,1.08,.17,.63,roomColors[j]);
    }
  }
  function interior(i){
    box(0,-.45,0,6.44,.46,4.91,'#bd9776','#e9cca2');
    for(let j=0;j<10;j++)box(-2.86+j*.635,.006,0,.623,.025,4.70,j%2?'#e4c396':'#efd2aa');
    box(0,.02,-2.09,6.32,2.95,.22,roomColors[i]);
    box(-3.03,.02,0,.20,2.94,4.36,roomColors[i]);
    box(0,.10,-1.96,6.12,.20,.12,'#fae2bd');
    box(-2.92,.10,0,.12,.20,4.16,'#fae2bd');
    box(0,2.88,-2.10,6.42,.14,.30,'#e5ca9c');
    box(-3.03,2.88,0,.29,.14,4.44,'#e5ca9c');
    windowFront(-.06,1.61,-1.94,.91,.89);
    disk(.02,.036,.60,1.52,.85,.027,accents[i],20,'#f3d0a2');
    disk(.02,.066,.60,1.39,.75,.02,accents[i],20);
    disk(.02,.088,.60,1.23,.62,.012,roomColors[i],20);
    furniture(i);
    tagged('lift',()=>{
      box(2.58,.04,-1.66,.82,1.98,.32,'#b78c6e');
      box(2.58,.10,-1.46,.64,1.79,.09,teal);box(2.58,.11,-1.403,.036,1.74,.026,'#d8c6a5');
      mark(2.59,2.21,-1.94,.17,.17,'#f4d79b');mark(2.84,1.11,-1.385,.052,.052,'#eeb66d');
    });
    tagged('box',()=>parcel(-1.99,.04,.85,.98));
    tagged('dog',()=>dog(1.17,.055,.15,1.01,i));
  }
  function buildMeshes(){
    mesh=[];group='';if(view==='room')interior(room);else tower();
    batch=pack(mesh);mesh=[];invalid=true;
  }
  function pack(faces){
    const data=[];
    faces.forEach(f=>{for(let i=1;i<f.p.length-1;i++)for(const p of [f.p[0],f.p[i],f.p[i+1]]) data.push(...p,...f.c);});
    let handle=null;
    if(gl){handle=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,handle);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);}
    return {faces,handle,count:data.length/6};
  }
  function clearBatch(b){if(gl&&b&&b.handle)gl.deleteBuffer(b.handle);}
  function rebuild(){clearBatch(batch);buildMeshes();request();}
  function initGL(){
    try{gl=canvas.getContext('webgl',{alpha:true,antialias:true,depth:true,premultipliedAlpha:true,preserveDrawingBuffer:false});}catch(e){}
    if(!gl){ctx=canvas.getContext('2d');return;}
    const make=(type,src)=>{let s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);return s};
    const vs=make(gl.VERTEX_SHADER,'attribute vec3 pos;attribute vec3 col;varying vec3 color;uniform vec2 size;uniform vec2 center;uniform vec4 rot;uniform vec3 offset;uniform float mag;void main(){vec3 p=pos+offset;float d=p.x*rot.x+p.z*rot.y;float x=p.x*rot.y-p.z*rot.x;float y=p.y*rot.w-d*rot.z;gl_Position=vec4((x*mag+center.x)*2.0/size.x-1.0,(y*mag-center.y)*2.0/size.y+1.0,-(d*rot.w+p.y*rot.z)*.045,1.0);color=col;}');
    const fs=make(gl.FRAGMENT_SHADER,'precision mediump float;varying vec3 color;void main(){gl_FragColor=vec4(color,1.0);}');
    program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);gl.useProgram(program);
    for(const key of ['pos','col'])attr[key]=gl.getAttribLocation(program,key);
    for(const key of ['size','center','rot','offset','mag'])uniform[key]=gl.getUniformLocation(program,key);
    gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.clearColor(0,0,0,0);
  }
  function scenery(){
    const bg=document.createElement('canvas');bg.width=Math.max(360,Math.min(1200,width));bg.height=Math.max(240,Math.min(760,height));
    const g=bg.getContext('2d'),w=bg.width,h=bg.height;
    const grad=g.createLinearGradient(0,0,0,h);grad.addColorStop(0,'#c5e4df');grad.addColorStop(.62,'#e9efcf');grad.addColorStop(1,'#c4ddac');g.fillStyle=grad;g.fillRect(0,0,w,h);
    g.fillStyle='#fff2c3';g.beginPath();g.arc(w*.79,h*.16,Math.min(w,h)*.069,0,TAU);g.fill();
    function cloud(x,y,s){g.fillStyle='rgba(255,255,237,.67)';g.beginPath();for(const [a,b,r] of [[0,0,15],[13,-7,18],[30,0,14],[43,4,10]]){g.moveTo(x+(a+r)*s,y+b*s);g.arc(x+a*s,y+b*s,r*s,0,TAU);}g.fill();}
    cloud(.12*w,.19*h,.75);cloud(.69*w,.09*h,.54);cloud(.88*w,.34*h,.64);cloud(.34*w,.12*h,.39);
    for(let j=0;j<3;j++){
      g.fillStyle=['#c9dfbb','#b9d6ad','#aacda0'][j];g.beginPath();g.moveTo(0,h);
      for(let i=0;i<=100;i++){let t=i/100,y=h*(.69+j*.087+.044*Math.sin(t*9+j*2)+.037*Math.cos(t*14-j));g.lineTo(t*w,y);}
      g.lineTo(w,h);g.fill();
    }
    canvas.style.backgroundImage='url('+bg.toDataURL()+')';canvas.style.backgroundSize='100% 100%';
  }
  function measure(){
    const r=canvas.getBoundingClientRect();if(r.width<=1||r.height<=1)return;
    const W=Math.round(r.width),H=Math.round(r.height);
    if(W!==width||H!==height){width=W;height=H;const dpr=gl?Math.min(window.devicePixelRatio||1,1.35,1400/W,1050/H):Math.min(1,960/W,700/H);canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);if(gl)gl.viewport(0,0,canvas.width,canvas.height);scenery();}
    const isRoom=view==='room';scale=Math.min(width/(isRoom?8.25:14.2),height/(isRoom?5.82:9.45))*zoom;
    cx=width*.50;cy=height*.50+(isRoom?.94:2.08)*scale;
  }
  function project(p,off=[0,0,0]){
    const x=p[0]+off[0],y=p[1]+off[1],z=p[2]+off[2],si=Math.sin(yaw),co=Math.cos(yaw),d=x*si+z*co,sp=Math.sin(pitch),cp=Math.cos(pitch);
    return [cx+(x*co-z*si)*scale,cy-(y*cp-d*sp)*scale,d*cp+y*sp];
  }
  function liftY(t){
    if(!rideState)return .26+Math.floor(room/2)*1.32;
    let p=clamp((t-rideState.start)/rideState.duration,0,1);p=p*p*(3-2*p);
    return .26+(rideState.a+(rideState.b-rideState.a)*p)*1.32;
  }
  function activeParts(t){
    const off=view==='room'?[avatar.x,0,avatar.z]:[0,liftY(t),0];return [[batch,[0,0,0]],[dynamic,off]];
  }
  function buildDynamic(){
    clearBatch(dynamic);mesh=[];
    if(view==='room'){
      // The golden pup wearing a teal collar is the player's explorer.
      dog(0,.09,0,.66,0);
    }else tagged('lift',()=>{
      box(0,.0,-1.31,.88,.11,.78,'#7b9e98','#bdd1b4');
      for(const x of [-.37,.37])box(x,.11,-1.64,.08,.65,.08,'#e0b777');
      box(0,.48,-1.64,.79,.14,.09,'#e2b778');box(0,.22,-1.64,.79,.08,.09,'#e2b778');
      dog(0,.11,-1.3,.49,0);
    });
    dynamic=pack(mesh);mesh=[];
  }
  // Keep a depth-tested copy of the stationary set for devices without hardware 3-D.
  // The lift and player can move without re-rasterizing the house.
  let swCache=null;
  function raster(part,off,pixels,depth,w,h){
    const dx=w/width,dy=h/height,s=Math.sin(yaw),c=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch);
    for(const f of part.faces){
      const color=f.packedColor||(f.packedColor=(255<<24)|(Math.round(f.c[2]*255)<<16)|(Math.round(f.c[1]*255)<<8)|Math.round(f.c[0]*255));
      const p=f.p.map(q=>{
        const x=q[0]+off[0],y=q[1]+off[1],z=q[2]+off[2],d=x*s+z*c;
        return [(cx+(x*c-z*s)*scale)*dx,(cy-(y*cp-d*sp)*scale)*dy,d*cp+y*sp];
      });
      const a=p[0];
      for(let i=1;i<p.length-1;i++){
        let b=p[i],c=p[i+1];
        let area=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
        if(Math.abs(area)<.004)continue;
        if(area<0){const swap=b;b=c;c=swap;area=-area;}
        const left=Math.max(0,Math.ceil(Math.min(a[0],b[0],c[0])-.5)),right=Math.min(w-1,Math.floor(Math.max(a[0],b[0],c[0])-.5));
        const top=Math.max(0,Math.ceil(Math.min(a[1],b[1],c[1])-.5)),bottom=Math.min(h-1,Math.floor(Math.max(a[1],b[1],c[1])-.5));
        const ax=b[1]-c[1],ay=c[0]-b[0],bx=c[1]-a[1],by=a[0]-c[0];
        let eA=ax*(left+.5-b[0])+ay*(top+.5-b[1]),eB=bx*(left+.5-c[0])+by*(top+.5-c[1]);
        const za=(a[2]-c[2])/area,zb=(b[2]-c[2])/area;
        for(let iy=top;iy<=bottom;iy++,eA+=ay,eB+=by){
          let ea=eA,eb=eB,at=iy*w+left;
          for(let ix=left;ix<=right;ix++,at++,ea+=ax,eb+=bx){
            if(ea<-.00005||eb<-.00005||ea+eb>area+.00005)continue;
            const z=c[2]+ea*za+eb*zb;
            if(z>=depth[at]-.000002){depth[at]=z;pixels[at]=color;}
          }
        }
      }
    }
  }
  function paintSoftware(parts){
    const w=canvas.width,h=canvas.height,n=w*h;
    if(!swCache||swCache.w!==w||swCache.h!==h){
      const image=ctx.createImageData(w,h);
      swCache={w,h,image,pixels:new Uint32Array(image.data.buffer),depth:new Float32Array(n),fixedPixels:new Uint32Array(n),fixedDepth:new Float32Array(n)};
    }
    const cache=swCache;
    if(cache.batch!==batch||cache.yaw!==yaw||cache.scale!==scale||cache.pitch!==pitch){
      cache.fixedPixels.fill(0);cache.fixedDepth.fill(-Infinity);
      raster(parts[0][0],parts[0][1],cache.fixedPixels,cache.fixedDepth,w,h);
      Object.assign(cache,{batch,yaw,scale,pitch});
    }
    cache.pixels.set(cache.fixedPixels);cache.depth.set(cache.fixedDepth);
    raster(parts[1][0],parts[1][1],cache.pixels,cache.depth,w,h);
    ctx.putImageData(cache.image,0,0);
  }
  function paint(t){
    measure();if(!batch||!width)return;
    const parts=activeParts(t);
    if(gl){
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.uniform2f(uniform.size,width,height);gl.uniform2f(uniform.center,cx,cy);gl.uniform4f(uniform.rot,Math.sin(yaw),Math.cos(yaw),Math.sin(pitch),Math.cos(pitch));gl.uniform1f(uniform.mag,scale);
      for(const [part,off] of parts){gl.bindBuffer(gl.ARRAY_BUFFER,part.handle);gl.enableVertexAttribArray(attr.pos);gl.enableVertexAttribArray(attr.col);gl.vertexAttribPointer(attr.pos,3,gl.FLOAT,false,24,0);gl.vertexAttribPointer(attr.col,3,gl.FLOAT,false,24,12);gl.uniform3f(uniform.offset,...off);gl.drawArrays(gl.TRIANGLES,0,part.count);}
    }else if(ctx){
      paintSoftware(parts);
    }
  }
  function frame(t){
    raf=0;const dt=Math.min(.06,Math.max(.001,(t-last)/1000));last=t;
    const diff=goalYaw-yaw; yaw+=diff*(1-Math.exp(-dt*10));
    if(Math.abs(diff)<.002)yaw=goalYaw;
    const dx=dest.x-avatar.x,dz=dest.z-avatar.z,dist=Math.hypot(dx,dz);
    if(dist>.005){const k=Math.min(1,dt*3/dist);avatar.x+=dx*k;avatar.z+=dz*k;}
    paint(t);invalid=false;
    if(rideState&&t>=rideState.start+rideState.duration){
      let cb=rideState.done;rideState=null;if(cb)cb();
    }
    if(rideState||Math.abs(goalYaw-yaw)>.001||dist>.005||invalid)request();
  }
  function request(){if(!raf)raf=requestAnimationFrame(frame);}
  function set(v,i){
    view=['front','back','room'].includes(v)?v:'front';room=clamp(Math.floor(Number(i)||0),0,5);
    if(rideState)rideState=null;
    yaw=goalYaw=view==='back'?PI+.33:view==='room'?.31:.42;
    pitch=view==='room'?.38:.30;
    avatar={x:-.72,z:1.48};dest={...avatar};buildDynamic();rebuild();
  }
  function turn(){
    if(view==='room'){goalYaw=goalYaw>.05?-.36:.38;}
    else {view=view==='front'?'back':'front';const desired=view==='back'?PI+.33:.42;let d=(desired-goalYaw)%TAU;if(d<0)d+=TAU;goalYaw+=d;}
    request();return view;
  }
  function ride(from,to,cb){
    const fromFloor=clamp(Math.floor(Number(from)||0),0,2),toFloor=clamp(Math.floor(Number(to)||0),0,2);
    set('back',toFloor*2);
    rideState={a:fromFloor,b:toFloor,start:performance.now(),duration:1050+310*Math.abs(fromFloor-toFloor),done:cb};request();
  }
  function walk(dx,dz){if(view!=='room'||!Number.isFinite(dx)||!Number.isFinite(dz))return;dest={x:clamp(dest.x+dx,-2.65,2.64),z:clamp(dest.z+dz,-.35,2.02)};request();}
  // Find the foremost surface under a tap, respecting walls and furniture.
  function pick(x,y){
    let hit='',nearest=-Infinity;
    for(const [part,off] of activeParts(performance.now()))for(const f of part.faces){
      const p=f.p.map(v=>project(v,off)),a=p[0];
      for(let i=1;i<p.length-1;i++){
        const b=p[i],c=p[i+1],d=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);if(Math.abs(d)<.01)continue;
        const u=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/d;
        const v=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/d,w=1-u-v;
        if(u<0||v<0||w<0)continue;
        const depth=u*a[2]+v*b[2]+w*c[2];if(depth>nearest){nearest=depth;hit=f.id;}
      }
    }
    if(hit){pickCallback(hit);return;}
    if(view==='room'){
      const xx=(x-cx)/scale,dd=(y-cy)/(Math.sin(pitch)*scale);
      dest={x:clamp(xx*Math.cos(yaw)+dd*Math.sin(yaw),-2.68,2.64),z:clamp(-xx*Math.sin(yaw)+dd*Math.cos(yaw),-.35,2.02)};request();
    }
  }
  let drag=null;canvas.style.touchAction='none';
  canvas.addEventListener('pointerdown',e=>{if(rideState||!e.isPrimary)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,angle:goalYaw,moved:false};if(canvas.setPointerCapture)canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;const dx=e.clientX-drag.x;
    if(Math.hypot(dx,e.clientY-drag.y)>7)drag.moved=true;
    if(drag.moved){goalYaw=drag.angle-dx*.009;if(view==='room')goalYaw=clamp(goalYaw,-.63,.95);request();}
  });
  canvas.addEventListener('pointerup',e=>{if(!drag||e.pointerId!==drag.id)return;const r=canvas.getBoundingClientRect();if(!drag.moved)pick(e.clientX-r.left,e.clientY-r.top);drag=null;});
  canvas.addEventListener('pointercancel',()=>{drag=null;});
  window.addEventListener('resize',request);
  if(window.ResizeObserver)new ResizeObserver(request).observe(canvas);
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();});
  canvas.addEventListener('webglcontextrestored',()=>{initGL();buildDynamic();rebuild();});
  initGL();set('front',0);
  window.World={set,turn,ride,walk,onPick:fn=>{pickCallback=typeof fn==='function'?fn:()=>{};}};
})();
