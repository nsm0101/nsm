/* Lightweight, orthographic 3-D toy world. All meshes and textures are generated locally. */
(function () {
  'use strict';
  const canvas = document.getElementById('world');
  if (!canvas) return;
  const PI=Math.PI, TAU=PI*2, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const fern='#54866a', teal='#437c75', bark='#986244', plum='#8060a0', cream='#ffe4ac', ink='#493e43', red='#d75f48';
  const roomColors=['#e8b27d','#91c69e','#f5bbab','#a493ca','#84b4ae','#9e9ac7','#85c9ce','#8fa8ca'];
  const accents=['#5daaa0','#e5b764','#8ac8c0','#e8a7bd','#da9c72','#e1c381','#e8a3ae','#94cbcd'];
  let transform=null, hostBatch=null;
  let mesh=[], batch, group='', pickCallback=()=>{}, view='front', room=0;
  let yaw=.42, goalYaw=yaw, pitch=.30, zoom=1, width=1,height=1, scale=1,cx=0,cy=0, targetY=0;
  let avatar={x:-.75,z:1.55},dest={...avatar}, rideState=null, raf=0, last=0, invalid=true, dynamic;
  let layoutDirty=true, contextLost=false, hiddenAt=null;
  // Bound retained geometry on mobile: the two most recent scenes and two player meshes.
  const sceneCache=new Map(), playerCache=new Map();
  let gl=null,ctx=null,program=null,attr={},uniform={}, buffer=null;
  const colorCache=new Map();
  function rgb(hex){
    if(!colorCache.has(hex)) colorCache.set(hex,[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255));
    return colorCache.get(hex);
  }
  function face(points,color,shade=1) {
    if(transform){const [x,y,z,size,co,si]=transform;points=points.map(([a,b,c])=>[x+(co*a+si*c)*size,y+b*size,z+(co*c-si*a)*size]);}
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
  // Small local-coordinate sculptures share the same eyes, proportions and material palette.
  function model(x,y,z,s,angle,draw){
    const saved=transform;transform=[x,y,z,s,Math.cos(angle),Math.sin(angle)];draw();transform=saved;
  }
  function eyes(x,y,z,spread=.19){
    for(const side of [-1,1]){
      ball(x+side*spread,y,z,.066,.087,.055,ink,8);
      ball(x+side*spread-.018,y+.029,z+.044,.021,.024,.014,'#fff8de',6);
    }
  }
  function muzzle(y,z,color='#f8d9b2'){
    ball(0,y,z,.246,.154,.147,color,9);
    ball(0,y+.062,z+.105,.113,.079,.076,ink,8);
    ball(.043,y-.106,z+.089,.069,.060,.040,'#e99091',7);
  }
  function feet(color){
    for(const x of [-.23,.23])for(const z of [-.23,.24])ball(x,.17,z,.153,.160,.174,color,8);
  }
  function puggie(x,y,z,s,angle=0){
    model(x,y,z,s,angle,()=>{
      feet('#d98583');ball(0,.46,-.08,.36,.34,.44,'#f1a9a0',10);
      ball(.28,.59,-.47,.14,.16,.10,'#e99391',8);ball(.29,.62,-.50,.067,.066,.09,'#fac6ad',7);
      ball(0,.92,.12,.43,.39,.35,'#efab9f',11);
      for(const side of [-1,1]){
        ball(side*.37,1.08,.07,.16,.25,.15,'#9e6b55',8);
        ball(side*.38,1.11,.15,.09,.14,.07,'#eea8ab',7);
      }
      eyes(0,.99,.425,.16);ball(0,.857,.455,.218,.143,.15,'#dd838c',10);
      for(const side of [-1,1])mark(side*.081,.87,.593,.031,.040,'#995c67');
      disk(0,.35,-.015,.367,.368,.29,'#80ad78',10);disk(0,.64,.03,.33,.28,.085,'#67a176',10);
      box(.24,.32,.257,.32,.25,.18,'#bb825c');box(.24,.51,.27,.35,.066,.20,'#e7ae77');
      mark(.24,.44,.36,.035,.036,'#f3cf84');
    });
  }
  function doozie(x,y,z,s){
    model(x,y,z,s,-.12,()=>{
      for(const side of [-1,1]){
        box(side*.13,.11,0,.19,.43,.18,'#8276a4');ball(side*.13,.087,.05,.155,.10,.20,'#dc9569',8);
      }
      disk(0,.49,0,.32,.21,.50,'#a67bab',10,'#b993bc',.82);
      for(const side of [-1,1]){
        ball(side*.30,.78,0,.125,.18,.14,'#e4b663',8);
        ball(side*.34,.63,.026,.092,.17,.10,'#bc886a',8);
      }
      ball(0,1.17,0,.32,.34,.28,'#c99676',12);
      ball(0,1.37,-.08,.35,.23,.29,'#694e4c',11);
      ball(-.22,1.32,.13,.16,.15,.11,'#765653',8);
      for(const side of [-1,1]){
        ball(side*.32,1.19,-.09,.17,.22,.14,'#70524f',8);
        ball(side*.31,1.35,-.09,.11,.075,.11,'#e6ab70',7);
      }
      eyes(0,1.20,.25,.12);ball(0,1.115,.269,.063,.057,.049,'#b97f64',7);
      mark(.01,1.047,.264,.063,.025,'#964f55');paw(0,.78,.21,.28,'#ffe6a1');
    });
  }
  function host(index,x,y,z,s,angle=0){
    model(x,y,z,s,angle,()=>{
      if(index===0){
        const kraft='#e1a064',tape='#f2d399';
        for(const side of [-1,1])for(const dz of [-.20,.20])box(side*.22,.04,dz,.21,.22,.19,'#af805b');
        box(0,.22,-.03,.73,.46,.71,kraft);box(0,.65,.12,.88,.64,.65,'#e2b47c');
        box(0,1.29,.12,.14,.027,.64,tape);ball(0,1.33,.12,.32,.17,.28,'#da6958',9);ball(0,1.33,.39,.32,.05,.19,'#5689a3',9);
        for(const side of [-1,1]){box(side*.49,.89,.04,.16,.38,.30,'#ab7855');}
        box(.12,.47,-.50,.14,.34,.14,kraft);eyes(0,1.05,.451,.19);muzzle(.85,.48,'#f6d1a0');
        box(0,.26,.331,.17,.32,.025,tape);return;
      }
      if(index===6){
        // Curled seahorse tail and upright swimmer silhouette.
        ball(0,.62,0,.33,.47,.29,'#72c9bf');ball(.04,.27,-.14,.21,.20,.23,'#78cbbf');
        ball(.24,.16,-.07,.20,.15,.15,'#70bdb8');ball(.39,.24,-.03,.105,.15,.10,'#7bcac0');
        ball(0,1.09,.16,.42,.35,.32,'#e9a9bf');
        for(const side of [-1,1]){
          ball(side*.35,1.14,.08,.13,.20,.15,'#b49acb',8);
          ball(side*.34,.66,.00,.19,.17,.067,'#dfadc8',8);
        }
        eyes(0,1.17,.42,.17);muzzle(.99,.47,'#bde9d9');
        for(let i=0;i<3;i++)cone(-.16+i*.16,1.36,.11,.105,.18+(i===1?.12:0),'#e89dba',7);
        for(let i=0;i<3;i++)mark(-.12+i*.10,.57+Math.sin(i)*.09,.291,.05,.048,'#f4ca90');
        return;
      }
      const coat=['','#c1a2da','#ffe2c9','#ecd3a6','#e9c99a','#bca7d3','','#82b6d6'][index];
      feet(index===4?'#bd865e':coat);
      if(index===4){
        // Breadington has the broad crust and scoring of a little baked loaf.
        box(0,.20,-.08,.83,.48,.89,'#bb8155');ball(0,.64,-.11,.46,.36,.48,'#dea468');
        for(const p of [-.31,-.1,.11])box(-.03,.89,p,.33,.036,.073,'#edc491');
      }else ball(0,.47,-.04,.36,.35,.44,coat);
      ball(.14,.69,-.45,.12,.24,.13,coat,8);
      if(index===7){
        box(0,.23,-.06,.68,.41,.64,'#d96767');box(0,.70,.14,.86,.62,.63,'#9fcadf');box(0,.80,.464,.69,.40,.042,'#445e72');
        for(const side of [-1,1]){box(side*.45,.91,.07,.16,.31,.27,'#62798b');box(side*.18,.92,.491,.26,.20,.023,side<0?'#cfa0dc':'#f2b982');box(side*.17,.96,.518,.085,.10,.023,'#475977');}
        box(0,.87,.492,.13,.04,.024,'#b2ded5');
        box(.18,.43,.35,.17,.08,.025,'#eda1ab');box(-.16,.41,.36,.15,.055,.026,'#586783');
        box(-.16,.365,.364,.052,.15,.026,'#586783');cone(.22,1.33,.02,.083,.18,'#e6be7f');return;
      }
      ball(0,.98,.20,.44,.39,.33,coat,11);
      for(const side of [-1,1]){
        if(index===3){ball(side*.37,1.29,.14,.17,.17,.12,'#98799b',8);ball(side*.37,1.31,.22,.095,.095,.053,'#d6a3b5',7);}
        else if(index===5){
          ball(side*.43,.93,.08,.20,.43,.14,side<0?'#c6b0d8':'#99abcf',9);
          for(let j=0;j<3;j++)mark(side*.45,.64+j*.14,.222,.074,.030,'#e6d1d9');
        }else{ball(side*.416,.97,.14,.14,.27,.15,index===2||index===4?'#aa795b':coat,8);}
      }
      eyes(0,1.06,.488,.165);muzzle(.89,.511,index===2?'#ffe0ba':index===3?'#d9b7b6':'#f1d6b6');
      if(index===1){
        for(const side of [-1,1]){
          ball(side*.48,.87,-.19,.33,.49,.075,'#e5b7d5',9);
          ball(side*.42,.60,-.20,.25,.20,.09,'#b9dcd0',8);
          ball(side*.48,.87,-.105,.14,.28,.031,'#f4d8dd',8);
        }
        for(let j=0;j<3;j++)ball(-.19+j*.16,1.36,.21,.10,.10,.085,['#f5bd8c','#df9db6','#f5d587'][j],7);
      }else if(index===2){
        for(let j=0;j<3;j++)ball(.055*Math.sin(j*2),1.34+j*.13,.18,.34-j*.077,.16-j*.018,.28-j*.051,['#fff0ce','#eba1b2','#ffe4c0'][j],10);
        ball(.09,1.68,.17,.085,.086,.085,'#c96e79',8);
        disk(0,.64,.10,.34,.28,.12,'#a38aba',10);for(let j=0;j<4;j++)ball(-.22+j*.13,1.36,.40,.035,.022,.022,accents[j],7);
      }else if(index===3){
        for(const side of [-1,1])ball(side*.44,1.04,.13,.14,.21,.18,'#647c9f',8);
        ball(0,1.40,.15,.35,.16,.28,'#8294c6',9);ball(0,1.40,.36,.35,.05,.16,'#a289c5',9);box(0,1.36,.10,.72,.085,.14,'#586989');disk(0,.65,.04,.34,.26,.09,'#e3b973');
        mark(0,.59,.32,.094,.099,'#edc683');
      }else if(index===4){
        disk(0,1.32,.15,.35,.32,.05,'#4a4c53',10);disk(0,1.36,.15,.23,.21,.27,'#4f5258',10);disk(0,1.38,.15,.235,.22,.055,'#9ba9a2',10);box(0,.60,.30,.64,.095,.12,'#93a4a4');
        ball(.39,.45,.13,.13,.15,.15,'#a1ada9',8);ball(.47,.46,.19,.054,.063,.074,'#627a7c',7);
      }else if(index===5){
        for(const side of [-1,1]){mark(side*.165,1.06,.504,.137,.127,'#dd8fab');mark(side*.165,1.06,.506,.099,.088,'#f1d9e2');mark(side*.165,1.06,.508,.052,.059,ink);}box(0,1.076,.50,.125,.03,.016,'#dd8fab');for(let j=0;j<3;j++)ball(-.22+j*.14,1.32,.24,.115,.11,.085,['#e3a5b6','#b6c8d6','#d6c391'][j],7);cone(0,1.34,.18,.115,.34,'#f1ce8d',9);disk(0,1.45,.18,.08,.08,.045,'#eeddb0',9);
        ball(0,.48,.354,.17,.17,.063,'#ffe798',10);mark(-.035,.52,.413,.045,.045,'#fff3b8');
      }
    });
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
    // The rear remains open like a dollhouse, revealing the four floors and eight room bays.
    box(0,.03,0,4.94,.23,3.26,'#ab7960','#f4c995');
    box(0,.25,1.39,4.78,5.28,.21,'#edc78d');
    for(const side of [-1,1]){
      box(side*2.29,.25,0,.20,5.31,2.87,'#efcc9a');
      box(side*2.41,.26,1.41,.18,5.30,.24,'#b97d56');
      box(side*2.40,.24,-1.42,.18,5.33,.25,'#b97d56');
    }
    for(let f=0;f<4;f++){
      const y=.26+1.32*f;
      if(f>0)box(0,y-.10,0,4.9,.15,3.10,'#b28264','#f8dbaf');
      for(let side=0;side<2;side++){
        const idx=f*2+side,x=(side?1:-1)*1.40;
        tagged('room'+idx,()=>{
          box(x,y,.86,1.82,1.20,.13,roomColors[idx]);
          box(x,y,-.56,1.71,.09,1.2,accents[idx]);
          // Tiny residents, furnishings and purple boxes are visible from the back.
          box(x-.41,y+.1,-.59,.45,.33,.42,'#d09265');
          disk(x-.41,y+.44,-.6,.18,.16,.15,roomColors[(idx+2)%8],9);
          box(x+.38,y+.09,-.8,.48,.31,.36,'#ac86be');
          box(x+.38,y+.4,-.8,.53,.08,.39,'#85669a');
          mark(x,y+.82,.78,.22,.20,cream,true);paw(x,y+.78,.77,.32,'#ba8c65',true);
        });
      }
    }
    for(const side of [-1,1]){
      box(side*.48,.26,-1.30,.11,5.34,.14,'#a87e65');
      windowFront(side*1.49,.71,1.525,.94,.94);
      windowFront(side*1.49,4.08,1.525,.87,.84);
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
    for(const x of [-.76,.76])box(x,.25,1.54,.11,5.21,.18,'#cca174');
    box(0,2.29,1.54,4.87,.13,.20,'#cc9a6b');
    box(0,3.86,1.54,4.87,.13,.20,'#cc9a6b');windowFront(0,4.18,1.54,.70,.62);
    box(0,5.48,0,5.10,.18,3.27,'#b77751');model(0,1.32,0,1,0,roof);
    tagged('box',()=>parcel(-1.85,.02,2.24,.86));
    tagged('doozie',()=>doozie(1.37,.005,2.14,1.07));tagged('dog',()=>puggie(2.05,.005,2.65,.88));
    tagged('lift',()=>{
      // Glass-free lift cage, guide rails and striped gate.
      for(const x of [-.44,.44]){box(x,.17,-1.48,.10,5.29,.13,'#62928e');}
      box(0,5.32,-1.48,.96,.16,.17,'#739c9b');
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
  function star(x,y,z,r,color){
    const points=[];
    for(let j=0;j<10;j++){
      const a=PI/2+j*PI/5,rad=j%2?r*.43:r;
      points.push([x+Math.cos(a)*rad,y+Math.sin(a)*rad,z]);
    }
    for(let i=0;i<10;i++)face([[x,y,z],points[i],points[(i+1)%10]],color);
  }
  function bow(x,y,z,color,s=1){
    face([[x-.23*s,y+.17*s,z],[x,y,z+.023],[x-.23*s,y-.17*s,z]],color);
    face([[x+.23*s,y-.17*s,z],[x,y,z+.023],[x+.23*s,y+.17*s,z]],color);
    ball(x,y,z+.03,.065*s,.064*s,.043*s,'#efc592',7);
  }
  function note(x,y,z,s,color){
    box(x,y,z,.042*s,.34*s,.032*s,color);
    ball(x-.066*s,y,z,.096*s,.062*s,.035*s,color,8);
    box(x+.068*s,y+.29*s,z,.17*s,.062*s,.036*s,color);
  }
  function iceCream(x,y,z,color,s){
    disk(x,y,z,.05*s,.05*s,.34*s,'#dcaa72',8,'#e3b17a',3.3);
    ball(x,y+.38*s,z,.19*s,.18*s,.19*s,color,9);
    ball(x+.04*s,y+.54*s,z,.065*s,.064*s,.064*s,'#da8791',7);
  }
  function cabinet(x,z,c,actionColor){
    box(x,.03,z,.91,.93,.85,c);box(x,.94,z-.055,.93,.91,.72,c);
    box(x,1.19,z+.318,.77,.52,.04,'#42536a');box(x,1.25,z+.348,.63,.38,.025,'#74a2b3');
    for(let j=0;j<4;j++){box(x-.24+j*.13,1.32+((j+1)%2)*.12,z+.369,.07,.09,.025,j%2?'#eac38c':'#b4e0cd');}
    box(x,1.80,z-.026,.99,.20,.79,actionColor);star(x,1.90,z+.377,.070,'#ffe4a6');
    box(x,.91,z+.16,1.01,.10,.80,actionColor);disk(x-.22,1.01,z+.40,.037,.037,.12,'#5f606e',7);
    ball(x-.22,1.16,z+.40,.071,.071,.071,'#cd7881',7);
    for(const off of [0,.15])disk(x+.10+off,1.012,z+.39,.055,.055,.040,'#f1c285',7);
  }
  function furniture(i){
    if(i===0){
      for(let j=0;j<3;j++){shelf(-1.58,1+j*.61,-1.68,2.07);for(let k=0;k<3;k++)parcel(-2.18+k*.55,1.14+j*.61,-1.65,.42);}
      table(1.69,-1.13,1.65,1.04,.79);box(1.62,.95,-1.14,.57,.08,.38,'#fff0cb');lamp(2.12,.94,-1.25,'#dfac68');
      for(let j=0;j<3;j++)box(.98+j*.17,.95,-.91,.11,.31+j*.06,.10,['#d18784','#79a8b1','#c49ac4'][j]);
      box(-2.83,1.17,.33,.10,.95,1.11,'#b58461');for(let j=0;j<3;j++)box(-2.76,1.35+j*.20,.27,.04,.10,.65,roomColors[j]);
    }else if(i===1){
      for(let k=0;k<3;k++){box(-1.83,.06,-1.30+k*.62,1.46,.47,.47,'#bc8663','#947558');for(let j=0;j<3;j++)flower(-2.32+j*.45,.53,-1.3+k*.62,'#e4a0b3',1.10);}
      for(let j=0;j<4;j++){const x=-2.32+j*.40;note(x,1.68+.16*(j%2),-1.94,.86,['#bd809c','#c69b5d','#709f9f','#aa84b3'][j]);}
      for(let j=0;j<3;j++)disk(-2.12+j*.55,.05,1.64,.18,.135,.042,'#c2b394',7);plant(2,-1.22,1.46);shelf(.45,1.55,-1.66,1.54);for(let j=0;j<3;j++)disk(.08+j*.39,1.69,-1.66,.13,.13,.28,roomColors[j],9);
    }else if(i===2){
      box(-1.19,.06,-1.39,2.63,.91,.91,'#74aa9d');box(-1.19,.95,-1.39,2.73,.13,1.0,'#f7dfb1');
      for(let j=0;j<3;j++){box(-1.98+j*.77,.25,-.91,.65,.51,.04,'#a8c7ad');box(-1.98+j*.77,.62,-.87,.19,.05,.05,'#986f56');}
      box(1.30,.08,-1.49,1.30,1.8,.80,'#e8b583');box(1.30,.37,-1.07,.93,.69,.06,'#719093');
      for(const x of [.94,1.28,1.62])ball(x,1.39,-1.045,.075,.078,.06,'#a97865',8);
      for(let j=0;j<3;j++)iceCream(-2.08+j*.44,1.1,-1.37,['#afd3bd','#e7acb5','#e8cd9b'][j],.95);
      for(let j=0;j<6;j++)box(-2.3+j*.37,2.42,-1.72,.37,.24,.38,j%2?'#ecb39e':'#f6dfba');
      shelf(-1.68,1.90,-1.68,1.55);for(let j=0;j<3;j++)disk(-2.14+j*.43,2.04,-1.61,.125,.125,.22,['#d69096','#d4b175','#9eb99a'][j],8);
    }else if(i===3){
      box(-1.61,.07,-1.13,1.87,.92,.65,'#8e6966');box(-1.61,.98,-1.35,1.92,.37,.42,'#9c7773');
      for(let j=0;j<9;j++){box(-2.42+j*.20,.95,-.82,.185,.09,.35,'#fff1ce');if(j%3!==0)box(-2.51+j*.20,1.03,-.91,.11,.09,.20,ink);}
      for(let j=0;j<3;j++){const x=.85+j*.53;disk(x,.05,-.96,.28,.28,.55+j*.15,['#ba8083','#83a6ab','#dfae64'][j],10,'#f7d7a4');}
      shelf(1.32,1.89,-1.64,1.72);lamp(1.7,2.02,-1.60,'#b9a3d3');
      for(const x of [-2.13,-1.08]){disk(x,1.34,-1.31,.25,.20,.036,'#55566c',12);disk(x,1.38,-1.31,.075,.065,.015,'#d89ab2',9);}
      for(let j=0;j<3;j++)note(-2.44+j*.51,1.85+(j%2)*.22,-1.945,1,'#f0ca8b');
      for(let r=0;r<2;r++)for(let c=0;c<3;c++)box(-.69+c*.44,.04,-.72+r*.41,.407,.033,.38,roomColors[(r*3+c+1)%8]);
    }else if(i===4){
      table(-1.39,-1.19,2.02,.88,.90);
      for(let j=0;j<4;j++)box(-2+j*.36,1.05,-1.18,.28,.28+j*.04,.28,roomColors[j]);
      box(1.38,.05,-1.28,1.50,.98,.86,'#81a7a5');
      for(let j=0;j<3;j++){box(1.38,.15+j*.26,-.835,1.24,.20,.05,'#a9c8b2');box(1.38,.20+j*.26,-.785,.28,.06,.06,'#947c60');}
      for(let j=0;j<4;j++){disk(.89+j*.31,1.04,-1.38,.12,.12,.22+j*.08,'#cb936e',8);}
      box(-1.68,1.57,-1.94,1.83,.90,.11,'#bc946e');
      for(let j=0;j<3;j++){const x=-2.21+j*.50;box(x,1.78,-1.85,.085,.42,.075,'#7e989e');box(x,2.13,-1.84,.24,.11,.08,'#839fa3');}
      for(let j=0;j<2;j++){disk(-.56,1.06+j*.11,-1.0,.21,.21,.09,'#9ba7a7',10);disk(-.56,1.155+j*.11,-1.0,.093,.09,.009,'#6d7878',9);}
    }else if(i===5){
      for(let j=0;j<5;j++){
        const x=-2.36+j*.42,y=1.62+(j%3)*.39;mark(x,y,-1.945,.075,.075,'#ffdf8e');
        if(j%2===0)mark(x+.12,y+.16,-1.944,.035,.034,'#fff2bd');
      }
      table(1.59,-1.31,1.56,.86,.72);
      ball(1.48,1.33,-1.28,.45,.45,.45,'#83a8bc',12);disk(1.48,.89,-1.28,.19,.19,.17,'#c49b68',9);
      box(-1.58,.12,-1.10,1.85,.27,.95,'#b899a8');box(-1.58,.39,-1.10,1.85,.20,.96,'#e2cbd9');
      box(-1.32,.59,-1.10,1.28,.070,.97,'#9cacc7');ball(-2.20,.63,-1.10,.21,.12,.36,'#f0d8bd',9);
      for(let j=0;j<4;j++)star(-2.40+j*.45,2.40+.14*Math.sin(j*2),-1.935,.11,'#ffdc97');
      lamp(.84,.87,-1.36,'#e3bfdf');
    }else if(i===6){
      // Dress-up rail, fabric samples, seashell mirror and sea garden.
      for(const x of [-2.35,-.86]){disk(x,.05,-1.12,.19,.18,.085,'#bc9a78');box(x,.13,-1.12,.09,1.74,.09,'#c5a17d');}
      box(-1.60,1.82,-1.12,1.58,.082,.085,'#f4d5a6');
      for(let j=0;j<4;j++){const x=-2.15+j*.37;box(x,1.60,-1.12,.04,.21,.05,'#e0c09b');
        disk(x,1.05,-1.10,.20,.125,.56,['#e9ada8','#b49bc7','#b7d5b1','#e1c693'][j],8,cream,.51);}
      box(1.25,.07,-1.37,1.36,.61,.72,'#d1a4a7');ball(1.23,1.58,-1.69,.58,.74,.08,'#e8c09f',12);
      ball(1.23,1.59,-1.61,.48,.62,.041,'#a8d4d7',12);bow(1.22,2.23,-1.52,'#d58eaa',.87);
      for(let j=0;j<3;j++)mark(-2.30+j*.42,2.36+(j%2)*.20,-1.944,.095,.095,'#c1e7df');
      for(let j=0;j<4;j++)ball(-2.56,.34+j*.19,-.37+Math.sin(j)*.08,.09,.21,.09,'#77b4a1',7);
    }else{
      cabinet(-2.06,-1.28,'#788da8','#c6a2ca');cabinet(-.86,-1.28,'#7daaa7','#e4af88');
      box(1.27,.07,-1.43,1.54,.74,.73,'#8fa9b6');box(1.27,.83,-1.43,1.62,.10,.83,'#d6c1aa');
      box(1.27,1.12,-1.61,.91,.56,.12,'#5e6c88');box(1.27,1.19,-1.539,.75,.39,.034,'#8abebd');
      for(let j=0;j<4;j++)box(.99+j*.16,1.25+(j%2)*.11,-1.51,.085,.065,.04,'#e8cb91');
      box(1.27,.94,-1.60,.09,.22,.10,'#657988');star(1.25,2.28,-1.94,.19,'#f3d08b');
      for(let j=0;j<4;j++)box(-2.46+j*.42,2.35+(j%2)*.16,-1.93,.16,.14,.03,roomColors[j+2]);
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
    if(i===0)tagged('doozie',()=>doozie(-.63,.045,-.63,.96));
  }
  function buildMeshes(){
    const key=view==='room'?'room'+room:'outside';
    if(sceneCache.has(key)){
      batch=sceneCache.get(key).scene;sceneCache.delete(key);
    }else{
      mesh=[];group='';if(view==='room')interior(room);else tower();
      batch=pack(mesh);mesh=[];
    }
    sceneCache.set(key,{scene:batch,host:hostBatch});
    if(sceneCache.size>2){
      const oldest=sceneCache.keys().next().value;
      const entry=sceneCache.get(oldest);clearBatch(entry.scene);clearBatch(entry.host);sceneCache.delete(oldest);
    }
    invalid=true;
  }
  function pack(faces){
    // Software rendering uses faces directly; do not allocate a GPU vertex array there.
    let handle=null,count=0;
    if(gl){
      for(const f of faces)count+=(f.p.length-2)*3;
      const data=new Float32Array(count*6);let at=0;
      for(const f of faces)for(let i=1;i<f.p.length-1;i++){
        for(let j=0;j<3;j++){
          const p=f.p[j===0?0:i+j-1];
          data[at++]=p[0];data[at++]=p[1];data[at++]=p[2];
          data[at++]=f.c[0];data[at++]=f.c[1];data[at++]=f.c[2];
        }
      }
      handle=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,handle);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
    }
    return {faces,handle,count};
  }
  function clearBatch(b){if(gl&&b&&b.handle)gl.deleteBuffer(b.handle);}
  function rebuild(){buildMeshes();request();}
  function initGL(){
    try{gl=canvas.getContext('webgl',{alpha:true,antialias:true,depth:true,premultipliedAlpha:true,preserveDrawingBuffer:false});}catch(e){}
    if(!gl){ctx=canvas.getContext('2d');return;}
    const make=(type,src)=>{let s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);return s};
    const vs=make(gl.VERTEX_SHADER,'attribute vec3 pos;attribute vec3 col;varying vec3 color;uniform vec2 size;uniform vec2 center;uniform vec4 rot;uniform vec3 offset;uniform float mag;void main(){vec3 p=pos+offset;float d=p.x*rot.x+p.z*rot.y;float x=p.x*rot.y-p.z*rot.x;float y=p.y*rot.w-d*rot.z;gl_Position=vec4((x*mag+center.x)*2.0/size.x-1.0,(y*mag-center.y)*2.0/size.y+1.0,-(d*rot.w+p.y*rot.z)*.045,1.0);color=col;}');
    const fs=make(gl.FRAGMENT_SHADER,'precision mediump float;varying vec3 color;void main(){gl_FragColor=vec4(color,1.0);}');
    program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);gl.useProgram(program);gl.deleteShader(vs);gl.deleteShader(fs);
    for(const key of ['pos','col']){attr[key]=gl.getAttribLocation(program,key);gl.enableVertexAttribArray(attr[key]);}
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
    if(!layoutDirty)return;
    const r=canvas.getBoundingClientRect();if(r.width<=1||r.height<=1)return;
    layoutDirty=false;
    const W=Math.round(r.width),H=Math.round(r.height);
    if(W!==width||H!==height){width=W;height=H;const dpr=gl?Math.min(window.devicePixelRatio||1,1.35,1400/W,1050/H):Math.min(1,720/W,540/H);canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);if(gl)gl.viewport(0,0,canvas.width,canvas.height);scenery();}
    const isRoom=view==='room';scale=Math.min(width/(isRoom?8.25:14.2),height/(isRoom?5.82:10.9))*zoom;
    cx=width*.50;cy=height*.50+(isRoom?.94:2.72)*scale;
  }
  function project(p,off,rotation){
    const [si,co,sp,cp]=rotation,x=p[0]+off[0],y=p[1]+off[1],z=p[2]+off[2],d=x*si+z*co;
    return [cx+(x*co-z*si)*scale,cy-(y*cp-d*sp)*scale,d*cp+y*sp];
  }
  function liftY(t){
    if(!rideState)return .26+Math.floor(room/2)*1.32;
    let p=clamp((t-rideState.start)/rideState.duration,0,1);p=p*p*(3-2*p);
    return .26+(rideState.a+(rideState.b-rideState.a)*p)*1.32;
  }
  function activeParts(t){
    const off=view==='room'?[avatar.x,0,avatar.z]:[0,liftY(t),0],parts=[[batch,[0,0,0]],[dynamic,off]];
    // Keep hosts still at rest instead of waking the entire renderer for a tiny bob.
    if(hostBatch)parts.push([hostBatch,[1.10,.06,.26]]);return parts;
  }
  function buildDynamic(){
    hostBatch=null;
    if(view==='room'){
      const cached=sceneCache.get('room'+room);
      if(cached)hostBatch=cached.host;
      else{mesh=[];group='';tagged('dog',()=>host(room,0,0,0,1.14));hostBatch=pack(mesh);mesh=[];}
    }
    const key=view==='room'?'room':'outside';
    if(playerCache.has(key)){dynamic=playerCache.get(key);return;}
    mesh=[];group='';
    if(view==='room'){
      // Puggie Paws is the explorer in every room.
      puggie(0,.09,0,.79);
    }else tagged('lift',()=>{
      box(0,.0,-1.31,.88,.11,.78,'#7b9e98','#bdd1b4');
      for(const x of [-.37,.37])box(x,.11,-1.64,.08,.65,.08,'#e0b777');
      box(0,.48,-1.64,.79,.14,.09,'#e2b778');box(0,.22,-1.64,.79,.08,.09,'#e2b778');
      puggie(0,.11,-1.3,.52,PI);
    });
    dynamic=pack(mesh);playerCache.set(key,dynamic);mesh=[];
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
    for(let i=1;i<parts.length;i++)raster(parts[i][0],parts[i][1],cache.pixels,cache.depth,w,h);
    ctx.putImageData(cache.image,0,0);
  }
  function paint(t){
    measure();if(!batch||!width)return;
    const parts=activeParts(t);
    if(gl){
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.uniform2f(uniform.size,width,height);gl.uniform2f(uniform.center,cx,cy);gl.uniform4f(uniform.rot,Math.sin(yaw),Math.cos(yaw),Math.sin(pitch),Math.cos(pitch));gl.uniform1f(uniform.mag,scale);
      for(const [part,off] of parts){gl.bindBuffer(gl.ARRAY_BUFFER,part.handle);gl.vertexAttribPointer(attr.pos,3,gl.FLOAT,false,24,0);gl.vertexAttribPointer(attr.col,3,gl.FLOAT,false,24,12);gl.uniform3f(uniform.offset,...off);gl.drawArrays(gl.TRIANGLES,0,part.count);}
    }else if(ctx){
      paintSoftware(parts);
    }
  }
  function frame(t){
    raf=0;if(contextLost||document.hidden)return;
    const dt=Math.min(.06,Math.max(.001,(t-last)/1000));last=t;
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
  function request(){invalid=true;if(!raf&&!contextLost&&!document.hidden)raf=requestAnimationFrame(frame);}
  function set(v,i){
    layoutDirty=true;
    view=['front','back','room'].includes(v)?v:'front';room=clamp(Math.floor(Number(i)||0),0,7);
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
    const fromFloor=clamp(Math.floor(Number(from)||0),0,3),toFloor=clamp(Math.floor(Number(to)||0),0,3);
    set('back',toFloor*2);
    rideState={a:fromFloor,b:toFloor,start:performance.now(),duration:1050+310*Math.abs(fromFloor-toFloor),done:cb};request();
  }
  function walk(dx,dz){if(view!=='room'||!Number.isFinite(dx)||!Number.isFinite(dz))return;dest={x:clamp(dest.x+dx,-2.65,2.64),z:clamp(dest.z+dz,-.35,2.02)};request();}
  // Find the foremost surface under a tap, respecting walls and furniture.
  function pick(x,y){
    measure();
    let hit='',nearest=-Infinity;
    const rotation=[Math.sin(yaw),Math.cos(yaw),Math.sin(pitch),Math.cos(pitch)];
    for(const [part,off] of activeParts(performance.now()))for(const f of part.faces){
      const p=f.p.map(v=>project(v,off,rotation)),a=p[0];
      // Most faces cannot contain this tap; skip their triangle tests.
      if(p.every(v=>v[0]<x)||p.every(v=>v[0]>x)||p.every(v=>v[1]<y)||p.every(v=>v[1]>y))continue;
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
  function resized(){layoutDirty=true;request();}
  window.addEventListener('resize',resized);
  if(window.ResizeObserver)new ResizeObserver(resized).observe(canvas);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){
      hiddenAt=performance.now();drag=null;cancelAnimationFrame(raf);raf=0;
    }else{
      if(rideState&&hiddenAt!==null)rideState.start+=performance.now()-hiddenAt;
      hiddenAt=null;last=performance.now();resized();
    }
  });
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();contextLost=true;drag=null;cancelAnimationFrame(raf);raf=0;
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    // Android can discard GPU resources while another app is in front.
    sceneCache.clear();playerCache.clear();swCache=null;
    contextLost=false;layoutDirty=true;initGL();buildDynamic();rebuild();
  });
  // The host restores the saved view with World.set; avoid building the exterior twice.
  initGL();
  window.World={set,turn,ride,walk,onPick:fn=>{pickCallback=typeof fn==='function'?fn:()=>{};}};
})();
