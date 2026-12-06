/* Room activities. The host owns the dialog, character introductions and save data. */
window.Activities = (() => {
  let run;
  const titles = ["Box puppet workshop", "The singing garden", "Build a sundae", "Mix a beat", "Duct tape rescue", "Bedtime nightlights", "Sea-glass style studio", "Asteroid arcade"];
  const colors = ["#8655a3", "#34805e", "#ad5529", "#935089", "#386a94", "#545da2", "#377a88", "#465396"];
  const noteNames = ["Do", "Re", "Mi", "Sol"];
  const noteColors = ["#b85239", "#9c661a", "#237568", "#7058a1"];
  const tones = [262, 294, 330, 392];
  const gameFns = [craft, garden, sundae, music, repair, stars, outfit, arcade];

  function make(tag, cls, txt) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (txt !== undefined) el.textContent = txt;
    return el;
  }
  function add(parent, tag, cls, txt) {
    const el = make(tag, cls, txt);
    parent.appendChild(el);
    return el;
  }
  function button(parent, txt, fn, cls = "act-key", label) {
    const el = add(parent, "button", cls, txt);
    el.type = "button";
    if (label) el.setAttribute("aria-label", label);
    el.addEventListener("click", () => { if (run && !run.solved) fn(el); });
    return el;
  }
  function say(message) { run.message.textContent = message; }
  function later(fn, delay) {
    const owner = run;
    const task = {fn, remaining:delay, due:0, id:null};
    owner.timers.add(task);
    if (!document.hidden) schedule(owner, task);
  }
  function schedule(owner, task) {
    task.due = performance.now() + task.remaining;
    task.id = setTimeout(() => {
      owner.timers.delete(task);
      if (run === owner) task.fn();
    }, task.remaining);
  }
  // Keep music cues in order when Android switches apps or locks the screen.
  document.addEventListener("visibilitychange", () => {
    if (!run) return;
    for (const task of run.timers) {
      if (document.hidden && task.id !== null) {
        clearTimeout(task.id);
        task.remaining = Math.max(0, task.due - performance.now());
        task.id = null;
      } else if (!document.hidden && task.id === null) schedule(run, task);
    }
  });
  function sound(frequency) { if (window.playTone) window.playTone(frequency); }
  function shuffle(list) {
    for (let i = list.length - 1; i > 0; --i) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }
  function win() {
    if (run.solved) return;
    run.solved = true;
    sound(523);
    run.board.querySelectorAll("button").forEach(b => b.disabled = true);
    run.hint.hidden = true;
    run.message.textContent = ["Nice work. Ready for the next one?", "You did it! One more to go.", "All three rounds complete!"][run.round];
    const next = add(run.foot, "button", "act-next", run.round < 2 ? "Next round" : "Finish activity");
    next.type = "button";
    next.addEventListener("click", () => {
      next.disabled = true;
      if (run.round < 2) { run.round++; show(); }
      else { const notify = run.notify; stop(); notify(); }
    }, {once:true});
    next.focus({preventScroll:true});
  }
  function show() {
    run.solved = false;
    if (run.onRound) run.onRound(run.round);
    run.root.replaceChildren();
    const heading = add(run.root, "div", "act-heading");
    add(heading, "strong", "", titles[run.index]);
    add(heading, "span", "act-round", "Round " + (run.round + 1) + " of 3");
    run.prompt = add(run.root, "p", "act-prompt");
    run.board = add(run.root, "div", "act-board");
    run.message = add(run.root, "p", "act-message", "");
    run.message.setAttribute("role", "status");
    run.foot = add(run.root, "div", "act-foot");
    run.hint = button(run.foot, "Get a hint", () => run.giveHint(), "act-hint");
    run.giveHint = () => {};
    gameFns[run.index]();
  }
  function start(index, container, notify, options = {}) {
    stop();
    container.replaceChildren();
    const root = add(container, "section", "dd-activity");
    root.style.setProperty("--act-color", colors[index]);
    run = {index, root, notify, onRound:options.onRound, round: Math.max(0,Math.min(2,Math.trunc(options.round) || 0)), timers:new Set()};
    show();
  }
  function stop() {
    if (!run) return;
    run.timers.forEach(task => clearTimeout(task.id));
    run.root.remove();
    run = null;
  }

  // All workbench illustrations are local vector shapes drawn onto small canvases.
  function workshop(label,background) {
    const canvas=add(run.board,"canvas","act-art");
    canvas.width=560;canvas.height=220;canvas.setAttribute("role","img");
    canvas.setAttribute("aria-label",label);
    const ctx=canvas.getContext("2d");
    const paint=(color,stroke)=>{
      ctx.fillStyle=color;ctx.fill();
      if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=2;ctx.stroke();}
    };
    const pen={
      clear(){ctx.setTransform(2,0,0,2,0,0);ctx.clearRect(0,0,280,110);
        ctx.fillStyle=background;ctx.fillRect(0,0,280,110);
        ctx.fillStyle="#ffffff55";
        for(let i=0;i<23;i++){ctx.beginPath();ctx.arc((i*47)%280,(i*29)%105,1.3,0,Math.PI*2);ctx.fill();}
      },
      oval(x,y,rx,ry,col,line){ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);paint(col,line);},
      rect(x,y,w,h,col,line){ctx.beginPath();ctx.rect(x,y,w,h);paint(col,line);},
      poly(points,col,line){ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();paint(col,line);},
      text(t,x,y,size,col){ctx.fillStyle=col;ctx.font="bold "+size+"px sans-serif";ctx.textAlign="center";ctx.fillText(t,x,y);},
      ctx
    };
    return pen;
  }
  function craft(){
    const stages=run.round+2, parts=[];
    const specs=[
      {ask:"Choose a cardboard base.",choices:["Box","Tube","Sheet"],right:"Box"},
      {ask:"Pick ears that flop.",choices:["Floppy ears","Antlers","Antennae"],right:"Floppy ears"},
      {ask:"Add the badge with five points.",choices:["Star badge","Moon badge","Heart badge"],right:"Star badge"},
      {ask:"Finish with a stripy tail.",choices:["Stripy tail","Dotty tail","Plain tail"],right:"Stripy tail"}
    ];
    run.prompt.textContent="Build BoxPup’s cardboard pal. Follow the craft card, then choose its paint.";
    const art=workshop("Cardboard puppet on the craft table","#f1dfc9");
    const cue=add(run.board,"strong","act-task"),tray=add(run.board,"div","act-options act-wrap");
    let paint="#cd9c65";
    function draw(){
      art.clear();art.oval(140,96,58,7,"#b895725c");art.rect(0,100,280,10,"#d8b284");
      if(!parts.length){art.poly([[106,81],[136,70],[177,81],[150,91]],"#dba76e","#98653f");return;}
      if(parts.length>3){art.poly([[166,78],[190,66],[195,53],[204,56],[199,76],[170,91]],"#c99068","#865740");art.rect(195,58,5,7,"#6c426b");art.rect(188,69,6,6,"#6c426b");}
      art.rect(117,66,49,25,paint,"#845b46");art.rect(124,88,8,10,"#956c57");art.rect(153,88,8,10,"#956c57");
      art.poly([[107,34],[162,34],[175,27],[121,27]],"#f4d19e","#845b46");
      art.poly([[162,34],[175,27],[175,65],[162,74]],"#ae8053","#845b46");art.rect(107,34,56,40,paint,"#845b46");
      if(parts.length>1){art.poly([[108,34],[99,34],[96,62],[104,67],[114,38]],"#784e42","#573b38");art.poly([[159,33],[169,29],[176,57],[167,62]],"#784e42","#573b38");}
      art.oval(123,48,3,4,"#382f38");art.oval(146,48,3,4,"#382f38");art.oval(135,60,11,7,"#f0d4ad");art.oval(135,57,5,3,"#382f38");
      if(parts.length>2)art.text("★",142,87,15,"#ffe483");
    }
    function stage(){
      draw();tray.replaceChildren();
      if(parts.length===stages){
        cue.textContent="Your finishing touch • Choose a paint color";
        [["Grape","#ae87c9"],["Clementine","#edaa62"],["Mint","#80ba98"]].forEach(([name,color])=>button(tray,name,()=>{
          paint=color;draw();cue.textContent=name+" box puppet"; win();
        },"act-material"));return;
      }
      const spec=specs[parts.length];cue.textContent=spec.ask;
      shuffle([...spec.choices]).forEach(item=>button(tray,item,()=>{
        if(item!==spec.right){say("Read the craft card again. You can try another piece.");return;}
        parts.push(item);sound(330+parts.length*55);say("Attached!");stage();
      },"act-material"));
    }
    run.giveHint=()=>say(parts.length===stages?"Any color finishes your puppet.":"Choose "+specs[parts.length].right.toLowerCase()+".");
    stage();
  }
  function garden(){
    const bed=shuffle([0,1,2,3]);
    const cycles=[[0,1],[0,0,1],[0,1,2]][run.round].map(i=>bed[i]);
    const shown=[4,6,7][run.round], missing=run.round+2;
    const glyphs=["✿","✦","❀","✹"],names=["Rose","Daisy","Lily","Aster"];
    run.prompt.textContent="PixiePup’s flowers sing a repeating pattern. Plant the missing flowers to finish their song.";
    const border=add(run.board,"div","act-flowerbed"), row=add(run.board,"div","act-song");
    const legend=add(run.board,"strong","act-task","Read the pattern from left to right.");
    const tray=add(run.board,"div","act-options act-wrap");
    let filled=0;
    const slots=[];
    for(let i=0;i<shown+missing;i++){
      let el=add(row,"span","act-song-note");slots.push(el);
      const note=cycles[i%cycles.length];
      el.textContent=i<shown?names[note]:"·";if(i<shown)el.style.color=noteColors[note];
    }
    function flower(note){
      const stem=add(border,"span","act-flower");
      stem.style.setProperty("--petal",noteColors[note]);stem.textContent=glyphs[note];
    }
    cycles.forEach(flower);
    bed.forEach(n=>button(tray,glyphs[n]+" "+names[n],()=>{
      const index=shown+filled,expected=cycles[index%cycles.length];
      if(n!==expected){say("Trace the repeating group from its first flower.");return;}
      slots[index].textContent=names[n];slots[index].style.color=noteColors[n];flower(n);sound(tones[n]);
      if(++filled===missing){legend.textContent="The flower choir is in bloom!";win();}else say("Planted! Which flower sings next?");
    },"act-material"));
    run.giveHint=()=>say("The repeating group is "+cycles.map(n=>names[n]).join(", ")+". Next comes "+names[cycles[(shown+filled)%cycles.length]]+".");
  }
  function sundae(){
    const scoops={"Vanilla":"#ffedbe","Cocoa":"#986950","Berry":"#e89eaa","Mint":"#91d2a6"};
    const names=shuffle(Object.keys(scoops)), recipe=[...names.slice(0,run.round+1),"Cherry"];
    const layers=[];
    run.prompt.textContent="Make CreamPup’s sundae. Read the recipe from bottom to top, then tap each ingredient in order.";
    const art=workshop("Layers of ice cream in a sundae glass","#fbe5d6");
    const ticket=add(run.board,"div","act-recipe");
    recipe.forEach((name,i)=>add(ticket,"span","",String(i+1)+". "+name));
    const tray=add(run.board,"div","act-options act-wrap");
    function draw(){
      art.clear();art.oval(140,101,40,4,"#dabca7");art.rect(137,78,6,19,"#87b6be");art.oval(140,97,22,3,"#a5d3d0","#66939a");
      art.poly([[110,64],[170,64],[157,86],[124,86]],"#c6e7da","#699da3");
      layers.forEach((name,i)=>{
        let y=63-i*13;
        if(name==="Cherry"){art.oval(140,y,7,7,"#bc3945");art.poly([[139,y-4],[143,y-16],[148,y-18],[145,y-14],[142,y-4]],"#527750");}
        else{art.oval(140,y,Math.max(19,29-i*3),12,scoops[name],"#9d745e");art.oval(133,y-3,6,2,"#ffffff66");}
      });
    }
    shuffle([...names,"Cherry"]).forEach(name=>button(tray,name,()=>{
      if(recipe[layers.length]!==name){say("Check the next ingredient on the recipe.");return;}
      layers.push(name);draw();ticket.children[layers.length-1].classList.add("act-filled");sound(330+layers.length*42);
      if(layers.length===recipe.length)win();else say("Layer added!");
    },"act-material"));
    run.giveHint=()=>say("Add "+recipe[layers.length].toLowerCase()+" next.");draw();
  }
  function repair(){
    const repairs=[[[2,0]],[[3,1],[2,0]],[[2,1],[4,0],[3,1]]][run.round];
    const objects=["lunchbox","radio","toy rover"];
    const object=objects[run.round], art=workshop("Damaged "+object+" with patches of silver duct tape","#e4e3ce");
    run.prompt.textContent="Crouton Breadington needs a repair. Choose a tape length, turn it to match the tear, then stick it down.";
    const cue=add(run.board,"strong","act-task"), row=add(run.board,"div","act-options act-wrap");
    let done=0, length=1, direction=0;
    const rolls=[2,3,4].map(n=>button(row,n+" squares",()=>{length=n;draw();},"act-material"));
    const controls=add(run.board,"div","act-options act-wrap");
    const rotate=button(controls,"",()=>{direction=1-direction;draw();},"act-link");
    button(controls,"Stick tape",()=>{
      const [n,d]=repairs[done];
      if(length!==n){say("Count the squares along this tear. Cut one piece that length.");return;}
      if(direction!==d){say("Good length! Turn the tape so it follows the tear.");return;}
      if(++done===repairs.length){draw();cue.textContent="The "+object+" is patched!";win();return;}
      length=1;direction=0;draw();say("Patched! Find the next tear.");
    },"act-link");
    function draw(){
      art.clear();art.oval(140,94,67,6,"#6e716453");
      const caseColor=["#c68859","#668ca0","#929353"][run.round];
      if(run.round===0){art.rect(120,23,40,15,"#a37249","#825741");art.rect(125,26,30,9,"#e4e3ce");}
      if(run.round===1){art.poly([[109,40],[129,10],[132,11],[113,42]],"#8b7770");}
      art.rect(79,38,122,44,caseColor,"#605348");
      if(run.round===0){art.rect(79,50,122,4,"#e5bd83");art.rect(132,47,12,11,"#796653");}
      if(run.round===1){art.oval(104,59,12,12,"#476773");art.rect(133,47,52,8,"#efe1aa");}
      if(run.round===2){art.poly([[108,39],[124,23],[154,23],[174,39]],"#b5c6b5","#757960");art.oval(100,84,11,11,"#53524d");art.oval(180,84,11,11,"#53524d");}
      repairs.forEach(([n,d],i)=>{
        if(i>done)return;
        const x=98+i*33,y=d?43:65;
        for(let s=0;s<n;s++){
          const px=x+(d?0:7*s),py=y+(d?7*s:0);
          if(i<done){art.rect(px-2,py-2,9,9,"#bfc9be","#99a39b");}
          else{art.rect(px,py,6,6,"#fee59d","#8b5b35");art.poly([[px,py+1],[px+3,py+4],[px+6,py+1],[px+4,py+6]],"#6d473a");}
        }
      });
      if(done<repairs.length)cue.textContent="Tear "+(done+1)+" of "+repairs.length+" · "+repairs[done][0]+" squares "+(repairs[done][1]?"down":"across");
      rotate.textContent="Turn tape · "+(direction?"Vertical ↕":"Horizontal ↔");
      rolls.forEach((b,i)=>{b.setAttribute("aria-pressed",String(length===i+2));b.classList.toggle("act-selected",length===i+2);});
    }
    run.giveHint=()=>say("Pick "+repairs[done][0]+" squares and set the tape "+(repairs[done][1]?"vertical.":"horizontal."));
    draw();
  }
  function outfit(){
    const garments=[
      ["Sailor cap","Sun hat","Tiara"],["Wave stripes","Polka dots","Coral vest"],["Bow","Shell","Star"]
    ];
    const clues=[
      ["a sailor’s cap","a hat with a wide brim","a sparkly crown"],
      ["stripes like waves","a polka-dot top","a coral-colored vest"],
      ["a bow at the tail","a seashell at the tail","a star at the tail"]
    ];
    const count=run.round+1, selected=[-1,-1,-1];
    const asks=Array.from({length:count},()=>Math.floor(Math.random()*3));
    run.prompt.textContent="Style Seaquin for the show. Try pieces on the model, then check your outfit against the request.";
    const art=workshop("Seaquin modeling the selected outfit","#c6e5e1");
    add(run.board,"strong","act-task","Design request · "+asks.map((v,i)=>clues[i][v]).join(" + "));
    function draw(){
      art.clear();art.oval(140,99,51,6,"#87bdb3");art.oval(138,75,27,18,"#d883ae","#477c83");
      art.poly([[158,78],[177,76],[197,59],[194,72],[204,73],[178,87],[154,87]],"#7cb3ac","#477c83");
      art.oval(128,49,23,22,"#f5bad0","#608b8e");art.oval(108,48,6,15,"#849faa");art.oval(147,49,6,14,"#849faa");
      art.oval(120,48,2.6,3,"#324b52");art.oval(135,48,2.6,3,"#324b52");art.oval(127,58,8,5,"#ede0cb");art.oval(127,55,3,2,"#324b52");
      if(selected[0]===0){art.poly([[108,32],[113,22],[138,21],[147,30],[142,35],[113,35]],"#fff5de","#7c9092");art.rect(111,31,32,4,"#597e91");}
      if(selected[0]===1){art.oval(127,30,27,4,"#d89964");art.oval(127,26,15,9,"#e6bb7f");}
      if(selected[0]===2){art.poly([[110,34],[107,20],[117,25],[127,15],[135,25],[146,18],[142,34]],"#e8bb67","#ba9050");art.oval(126,25,3,3,"#aa75b3");}
      if(selected[1]>=0){
        art.poly([[117,68],[149,68],[159,85],[116,85]],["#b4d1d6","#ddba76","#dd8977"][selected[1]],"#7b8e8c");
        if(selected[1]===0){art.rect(117,72,34,3,"#498592");art.rect(117,79,38,3,"#498592");}
        if(selected[1]===1)for(let j=0;j<5;j++)art.oval(122+(j%3)*10,73+Math.floor(j/3)*7,2,2,"#fff0bf");
        if(selected[1]===2){art.poly([[125,68],[135,81],[144,68]],"#f2cbb2");}
      }
      if(selected[2]===0){art.poly([[170,74],[179,79],[169,83]],"#ba729e");art.poly([[187,71],[177,78],[187,81]],"#ba729e");}
      if(selected[2]===1){art.text("◉",180,80,15,"#ab74a0");}
      if(selected[2]===2){art.text("★",179,81,16,"#e7ab3f");}
    }
    for(let group=0;group<count;group++){
      const row=add(run.board,"div","act-options act-wrap act-closet");
      const choices=garments[group].map((name,i)=>button(row,name,()=>{
        selected[group]=i;choices.forEach((b,j)=>{b.classList.toggle("act-selected",i===j);b.setAttribute("aria-pressed",String(i===j));});
        draw();say(name+" is on the model.");
      },"act-material"));
    }
    button(run.board,"Check outfit",()=>{
      const mismatch=asks.findIndex((a,i)=>a!==selected[i]);
      if(mismatch<0){win();return;}
      say("Still to match: "+clues[mismatch][asks[mismatch]]+".");
    },"act-link");
    run.giveHint=()=>{const i=asks.findIndex((a,j)=>a!==selected[j]);say(i<0?"The look matches! Tap Check outfit.":"Try "+garments[i][asks[i]]+".");};
    draw();
  }
  function arcade(){
    // Stars power the dock. The key opens the gate for the ship's return trip.
    const maps=[
      ["S.*#",".#..","...D"],
      ["S.*.#",".#.K#","..###","..+*D"],
      ["S..#*","##.#.",".*.+.","K#.#.",".*.#D"]
    ];
    const map=maps[run.round],w=map[0].length, flat=map.join(""),need=flat.split("*").length-1;
    const grid=add(run.board,"div","act-arcade");grid.style.setProperty("--cols",w);
    const status=add(run.board,"strong","act-task");
    let pos=flat.indexOf("S"),key=false;
    const collected=new Set(), cells=[];
    const adjacent=(a,b)=>Math.abs(a%w-b%w)+Math.abs(Math.floor(a/w)-Math.floor(b/w))===1;
    run.prompt.textContent="Pilot GamePup’s ship. Tap a neighboring space to move, gather every star, then reach the dock."+ (run.round?" A key opens a striped gate.":"");
    function draw(){
      cells.forEach((b,i)=>{
        const kind=flat[i];
        const icon=i===pos?"🚀":kind==="#"?"●":kind==="D"?"⚑":kind==="*"&&!collected.has(i)?"★":kind==="K"&&!key?"⚿":kind==="+"&&!key?"▥":"·";
        b.textContent=icon;b.classList.toggle("act-space-rock",kind==="#");b.classList.toggle("act-space-ship",i===pos);
        const meaning=i===pos?"Ship":icon==="★"?"Star":icon==="⚑"?"Dock":icon==="⚿"?"Key":icon==="▥"?"Gate":icon==="●"?"Asteroid":"Space";
        b.setAttribute("aria-label",meaning+", row "+(Math.floor(i/w)+1)+", column "+(i%w+1));
      });
      status.textContent="Stars "+collected.size+" of "+need+(flat.includes("K")?"   ·   Key "+(key?"on board":"needed"):"");
    }
    Array.from(flat).forEach((kind,i)=>cells.push(button(grid,"",()=>{
      if(i===pos){say("Tap a space touching the ship.");return;}
      if(!adjacent(pos,i)){say("The ship moves one square at a time.");return;}
      if(kind==="#"){say("That asteroid blocks the way. Fly around it.");return;}
      if(kind==="+"&&!key){say("This gate needs a key. Find the key symbol ⚿.");return;}
      pos=i;
      if(kind==="*"){collected.add(i);sound(440);}
      if(kind==="K")key=true;
      draw();if(kind==="D"&&collected.size===need)win();
      else say(kind==="D"?"The dock still needs star power.":kind==="K"?"Gate unlocked!":kind==="*"?"Star power aboard!":"");
    },"act-space-cell")));
    run.giveHint=()=>{
      const queue=[[pos]],seen=new Set([pos]);
      for(const path of queue){
        const last=path[path.length-1],kind=flat[last];
        if(path.length>1 && ((kind==="*"&&!collected.has(last))||(kind==="K"&&!key)||(kind==="D"&&collected.size===need))){
          const b=cells[path[1]];b.classList.add("act-space-hint");later(()=>b.classList.remove("act-space-hint"),1600);
          const diff=path[1]-pos;say("Fly one square "+(diff===1?"right":diff===-1?"left":diff===w?"down":"up")+".");return;
        }
        for(let i=0;i<flat.length;i++)if(!seen.has(i)&&adjacent(last,i)&&flat[i]!=="#"&&(flat[i]!=="+"||key)){
          seen.add(i);queue.push([...path,i]);
        }
      }
    };
    draw();
  }
  function music() {
    const length=3+run.round, notes=Array.from({length},()=>Math.floor(Math.random()*4));
    let index=0, playing=false;
    run.prompt.textContent="Watch the DJ pads light up. Tap the same beat back on Swaggy Waggy’s decks.";
    const decks=add(run.board,"div","act-decks");
    add(decks,"span","act-vinyl");add(decks,"span","act-mixer","▥");add(decks,"span","act-vinyl");
    const strip=add(run.board,"div","act-beats");
    const dots=notes.map(()=>add(strip,"span","act-beat","·"));
    const row=add(run.board,"div","act-options");
    const bells=noteNames.map((name,i)=>{
      const b=button(row,name,()=>{
        if(playing){return;}
        sound(tones[i]);
        if(i!==notes[index]){index=0;dots.forEach(d=>d.textContent="·");say("Try again from the first pad, or replay the tune.");return;}
        dots[index].textContent=noteNames[i];index++;
        if(index===notes.length)win();else say("Yes! Which pad comes next?");
      },"act-bell",name+" pad");
      b.style.setProperty("--bell",noteColors[i]);
      return b;
    });
    function play() {
      if(playing) return;
      playing=true; index=0;dots.forEach(d=>d.textContent="·");
      say("Watch and listen…");replay.disabled=true;bells.forEach(b=>b.disabled=true);
      notes.forEach((note,i)=>{
        later(()=>{sound(tones[note]);bells[note].classList.add("act-lit");decks.classList.add("act-mixing");dots[i].textContent=noteNames[note];},120+850*i);
        later(()=>{bells[note].classList.remove("act-lit");decks.classList.remove("act-mixing");dots[i].textContent="·";},740+850*i);
      });
      later(()=>{ playing=false;replay.disabled=false;bells.forEach(b=>b.disabled=false);say("Your turn. Tap the pads."); },850*notes.length+40);
    }
    const replay=button(run.board,"Replay tune",play,"act-link");
    run.giveHint=()=>say(playing?"Watch the bright pad and the note above it.":"Your next pad is "+noteNames[notes[index]]+".");
    play();
  }

  function stars() {
    const patterns=[
      {name:"kite",points:[1,6,9,4,1]},
      {name:"little bowl",points:[0,4,9,10,7,3]},
      {name:"puppy ears",points:[8,0,5,6,3,11,14,13,8]}
    ];
    const pattern=patterns[run.round], points=pattern.points;
    let index=0;
    const coord=i=>"ABCD"[i%4]+(1+Math.floor(i/4));
    run.prompt.textContent="Make DreamPup a "+pattern.name+" nightlight. Find each star by its column letter and row number.";
    const cue=add(run.board,"div","act-star-cue");
    const sky=add(run.board,"div","act-sky");
    const labels=add(sky,"div","act-sky-labels");
    ["","A","B","C","D"].forEach(v=>add(labels,"b","",v));
    const side=add(sky,"div","act-sky-side");
    [1,2,3,4].forEach(v=>add(side,"b","",String(v)));
    const field=add(sky,"div","act-field");
    const drawing=add(field,"canvas","act-lines");
    drawing.width=400;drawing.height=400;
    const ctx=drawing.getContext("2d");
    const buttons=Array.from({length:16},(_,i)=>button(field,"✦",()=>{
      if(i!==points[index]){say("Look for column "+coord(points[index])[0]+" and row "+coord(points[index])[1]+".");return;}
      sound(330+(index%4)*40);
      buttons[i].classList.add("act-star-on");
      if(index && ctx){
        const last=points[index-1];
        ctx.strokeStyle="#ffe59d";ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(50+last%4*100,50+Math.floor(last/4)*100);ctx.lineTo(50+i%4*100,50+Math.floor(i/4)*100);ctx.stroke();
      }
      if(++index===points.length){cue.textContent="Your "+pattern.name+" nightlight is glowing!";sky.classList.add("act-nightlight");win();}
      else{update();say("Connected! Find the next star.");}
    },"act-star",coord(i)));
    function update(){cue.textContent="Find "+coord(points[index])+"   ·   Star "+(index+1)+" of "+points.length;}
    run.giveHint=()=>{
      const pos=points[index];buttons[pos].classList.add("act-star-hint");later(()=>buttons[pos].classList.remove("act-star-hint"),1800);
      say("Count "+(pos%4+1)+" across from the left and "+(1+Math.floor(pos/4))+" down.");
    };
    update();
  }
  return {start,stop};
})();
