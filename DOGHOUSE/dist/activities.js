/* Room activities. The host owns the dialog, character introductions and save data. */
window.Activities = (() => {
  let run;
  const titles = ["Special deliveries", "Garden stepping stones", "Biscuit bakery", "The doorbell band", "Light up the loft", "A pocket of stars"];
  const colors = ["#8655a3", "#34805e", "#ad5529", "#935089", "#386a94", "#545da2"];
  const shapes = ["●", "▲", "★", "◆"];
  const words = ["circle", "triangle", "star", "diamond"];
  const noteNames = ["Do", "Re", "Mi", "Sol"];
  const noteColors = ["#b85239", "#9c661a", "#237568", "#7058a1"];
  const tones = [262, 294, 330, 392];
  const gameFns = [parcel, garden, kitchen, music, tinker, stars];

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
    const id = setTimeout(() => { owner.timers.delete(id); if (run === owner) fn(); }, delay);
    owner.timers.add(id);
  }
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
  function start(index, container, notify) {
    stop();
    container.replaceChildren();
    const root = add(container, "section", "dd-activity");
    root.style.setProperty("--act-color", colors[index]);
    run = {index, root, notify, round:0, timers:new Set()};
    show();
  }
  function stop() {
    if (!run) return;
    run.timers.forEach(clearTimeout);
    run.root.remove();
    run = null;
  }

  function parcel() {
    const count = run.round + 2;
    let delivered = 0;
    const pairs = shuffle(Array.from({length: 12}, (_,i) => ({shape:i%4, number:1+Math.floor(i/4)})));
    run.prompt.textContent = "Read the parcel tag. Tap the cubby with the same stamp and number.";
    const counter = add(run.board, "small", "act-counter");
    const tag = add(run.board, "div", "act-parcel");
    const label = add(tag, "strong", "act-tag");
    const row = add(run.board, "div", "act-cubbies");
    function prepare() {
      counter.textContent = "Parcel " + (delivered+1) + " of " + count;
      const target = pairs[delivered];
      label.textContent = shapes[target.shape] + "   " + target.number;
      const choices = [{...target}, {shape:target.shape,number:target.number%3+1}, {shape:(target.shape+1)%4,number:target.number}];
      if (run.round > 0) choices.push({shape:(target.shape+2)%4,number:target.number%3+1});
      row.replaceChildren();
      shuffle(choices).forEach(p => button(row, shapes[p.shape] + "  " + p.number, () => {
        if (p.shape !== target.shape || p.number !== target.number) {
          say(p.shape === target.shape ? "That stamp matches! Check the number too." : "Look at the shape on the parcel tag.");
          return;
        }
        sound(392);
        if (++delivered === count) win();
        else { say("Delivered! Here comes another box."); prepare(); }
      }, "act-cubby", words[p.shape]+" "+p.number));
      run.giveHint = () => say("Find a " + words[target.shape] + " next to the number " + target.number + ".");
    }
    prepare();
  }

  function garden() {
    const maps = [
      ["S..#", "##.#", "##.G"],
      ["S###", "...#", "##..", "###G"],
      ["S.###", "#.#G#", "#.#..", "#...#"]
    ];
    const map = maps[run.round], width = map[0].length;
    run.prompt.textContent = "Carry the seed to the flowerpot. Tap a touching stone to walk up, down, left or right.";
    const grid = add(run.board, "div", "act-garden");
    grid.style.setProperty("--cols", width);
    const cells=[], flat = map.join("");
    let current=flat.indexOf("S");
    const goal=flat.indexOf("G");
    function adjacent(a,b) {return Math.abs(a%width-b%width)+Math.abs(Math.floor(a/width)-Math.floor(b/width))===1;}
    function draw() {
      cells.forEach((b,i) => {
        if (flat[i]==="#") return;
        b.textContent = i===current ? "🌱" : i===goal ? "🪴" : "•";
        b.classList.toggle("act-here",i===current);
      });
    }
    Array.from(flat).forEach((kind,i) => {
      if (kind==="#") { cells.push(add(grid, "div", "act-pond", "≈")); return; }
      cells.push(button(grid,"",() => {
        if (!adjacent(current,i)) {say("Take one step at a time along the stones."); return;}
        current=i; draw();
        if(i===goal) win(); else say("Keep following the stones to the pot.");
      }, "act-stone", (i===goal?"Flowerpot":"Stone")+", row "+(1+Math.floor(i/width))+", column "+(1+i%width)));
    });
    run.giveHint=()=>{
      const queue=[[current]], seen=new Set([current]);
      for(const path of queue){
        const last=path[path.length-1];
        if(last===goal) {
          const step=path[1]-current;
          say("Move one stone "+(step===1?"right":step===-1?"left":step===width?"down":"up")+".");return;
        }
        for(let j=0;j<flat.length;j++) if(flat[j]!=="#" && !seen.has(j) && adjacent(last,j)) {
          seen.add(j);queue.push([...path,j]);
        }
      }
    };
    draw();
  }

  function kitchen() {
    const sizes=[1,2,3], target=[4,7,10][run.round], max=[2,3,4][run.round];
    const used=[];
    run.prompt.textContent="Make "+target+" spoonfuls of biscuit dough using exactly "+max+" scoops.";
    const bowl=add(run.board,"div","act-bowl"), counter=add(run.board,"div","act-counter");
    const row=add(run.board,"div","act-options");
    const total=()=>used.reduce((a,b)=>a+b,0);
    function update(){
      bowl.textContent=used.length?used.map(n=>"●".repeat(n)).join("  +  "):"Empty bowl";
      counter.textContent=total()+" of "+target+" spoonfuls   ·   "+used.length+" of "+max+" scoops";
    }
    sizes.forEach(n=>button(row,"+"+n,()=>{
      if(used.length===max){say("The bowl is full. Take out a scoop and try a different size.");return;}
      used.push(n);update();
      if(used.length===max && total()===target)win();
      else if(used.length===max || total()>=target)say("Check your total. You can take out the last scoop.");
      else say("Choose your next scoop.");
    },"act-scoop",n+" spoonful"+(n===1?"":"s")));
    button(run.board,"Take out last scoop",()=>{ used.pop();update();say("Choose a scoop."); },"act-link");
    run.giveHint=()=>{
      const slots=max-used.length, remaining=target-total();
      const n=sizes.find(n=>remaining-n>=slots-1 && remaining-n<=3*(slots-1));
      say(slots>0 && n ? "Try a scoop of "+n+". You need "+remaining+" more spoonfuls in "+slots+" scoop"+(slots===1?".":"s.") : "Take out your last scoop. The remaining sizes need to add up to "+target+".");
    };
    update();
  }

  function music() {
    const length=3+run.round, notes=Array.from({length},()=>Math.floor(Math.random()*4));
    let index=0, playing=false;
    run.prompt.textContent="Watch the bells light up, then play them back in the same order.";
    const strip=add(run.board,"div","act-beats");
    const dots=notes.map(()=>add(strip,"span","act-beat","·"));
    const row=add(run.board,"div","act-options");
    const bells=noteNames.map((name,i)=>{
      const b=button(row,name,()=>{
        if(playing){return;}
        sound(tones[i]);
        if(i!==notes[index]){index=0;dots.forEach(d=>d.textContent="·");say("Try again from the first bell, or replay the tune.");return;}
        dots[index].textContent=noteNames[i];index++;
        if(index===notes.length)win();else say("Yes! Which bell comes next?");
      },"act-bell",name+" bell");
      b.style.setProperty("--bell",noteColors[i]);
      return b;
    });
    function play() {
      if(playing) return;
      playing=true; index=0;dots.forEach(d=>d.textContent="·");
      say("Watch and listen…");replay.disabled=true;bells.forEach(b=>b.disabled=true);
      notes.forEach((note,i)=>{
        later(()=>{sound(tones[note]);bells[note].classList.add("act-lit");dots[i].textContent=noteNames[note];},120+850*i);
        later(()=>{bells[note].classList.remove("act-lit");dots[i].textContent="·";},740+850*i);
      });
      later(()=>{ playing=false;replay.disabled=false;bells.forEach(b=>b.disabled=false);say("Your turn. Tap the bells."); },850*notes.length+40);
    }
    const replay=button(run.board,"Replay tune",play,"act-link");
    run.giveHint=()=>say(playing?"Watch the bright bell and the note above it.":"Your next bell is "+noteNames[notes[index]]+".");
    play();
  }

  function tinker() {
    // Each path lists the working ports (north, east, south, west) for each wire tile.
    const paths=[
      [[0,0],[1,0],[2,0]],
      [[0,0],[1,0],[1,1],[2,1]],
      [[0,1],[0,0],[1,0],[1,1],[2,1],[2,0]]
    ];
    const path=paths[run.round];
    const dir=(a,b)=>b[0]>a[0]?1:b[0]<a[0]?3:b[1]>a[1]?2:0;
    const ports=path.map((p,i)=>[i?dir(p,path[i-1]):3,i===path.length-1?1:dir(p,path[i+1])]);
    const turns=ports.map((_,i)=>(i+run.round)%3+1);
    const tiles=[];
    const width=3,height=run.round===0?1:2;
    run.prompt.textContent="Tap wire tiles to rotate them. Connect the battery on the left to the bulb on the right.";
    const grid=add(run.board,"div","act-circuit");
    grid.style.setProperty("--cols",width+2);
    function wiring(i) {return ports[i].map(d=>(d+turns[i])%4);}
    function correct(i){return ports[i].every(d=>wiring(i).includes(d));}
    function draw(){
      let live=true;
      path.forEach((p,i)=>{
        const b=tiles[i];b.replaceChildren();
        wiring(i).forEach(d=> add(b,"i","act-wire aw"+d));
        add(b,"i","act-pin");
        live=live && correct(i);b.classList.toggle("act-powered",live);
        const compass=["up","right","down","left"];
        b.setAttribute("aria-label","Row "+(p[1]+1)+", column "+(p[0]+1)+". Wire leads "+wiring(i).map(d=>compass[d]).join(" and ")+". Tap to turn.");
      });
    }
    for(let y=0;y<height;y++)for(let x=-1;x<=width;x++){
      const i=path.findIndex(p=>p[0]===x && p[1]===y);
      if(i>=0){
        tiles[i]=button(grid,"",()=>{
          turns[i]=(turns[i]+1)%4;draw();
          if(ports.every((_,j)=>correct(j)))win();else say("Follow the wire from the battery.");
        },"act-tile");
      }else if(x===-1 && y===path[0][1])add(grid,"span","act-terminal","🔋");
      else if(x===width && y===path[path.length-1][1])add(grid,"span","act-terminal","💡");
      else add(grid,"span","act-blank");
    }
    run.giveHint=()=>{
      const i=ports.findIndex((_,j)=>!correct(j));
      if(i<0)return;
      const tile=tiles[i];tile.classList.add("act-clue");later(()=>tile.classList.remove("act-clue"),1700);
      say("Turn the glowing tile in row "+(path[i][1]+1)+", column "+(path[i][0]+1)+" to join the next wire.");
    };
    draw();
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
    run.prompt.textContent="Connect a "+pattern.name+" constellation. Use the letter at the top and the number on the side to find each star.";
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
      if(++index===points.length){cue.textContent="The "+pattern.name+" constellation!";win();}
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
