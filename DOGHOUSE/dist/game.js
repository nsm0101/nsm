(() => {
'use strict';
const $ = id => document.getElementById(id);
const shapes={
paw:'<g fill="currentColor" stroke="none"><ellipse cx="4.8" cy="10" rx="2.5" ry="3.6" transform="rotate(-22 4.8 10)"/><ellipse cx="10" cy="6" rx="2.4" ry="3.4"/><ellipse cx="16" cy="6.4" rx="2.4" ry="3.4"/><ellipse cx="20.2" cy="11" rx="2.4" ry="3.3" transform="rotate(22 20.2 11)"/><path d="M5.6 18c0-2.8 2.8-3.8 4.1-6 1.4-2.3 4.3-2.2 5.7.1 1.6 2.2 4.1 3.6 4 6.1-.2 3.5-3.9 3.7-6.7 2.6-3.3 1-7.1.9-7.1-2.8Z"/></g>',
book:'<path d="M3 4q6-2 9 1 4-3 9-1v15q-6-2-9 1-4-3-9-1ZM12 5v15"/>',
map:'<path d="m2 5 7-3 6 3 7-3v16l-7 3-6-3-7 3ZM9 2v16m6-13v16"/>',
turn:'<path d="M4 10c2-5 13-6 16 0 4 8-11 10-16 5m0 4v-5h5"/>',
help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3m0 3h.01"/>',
close:'<path d="m6 6 12 12M18 6 6 18"/>',door:'<path d="m3 11 9-8 9 8M6 10v11h12V10M10 21v-7h4v7"/>',
lift:'<rect x="4" y="2" width="16" height="20" rx="3"/><path d="M9 15V8l-2 2m2-2 2 2m4 0v7l-2-2m2 2 2-2"/>',
box:'<path d="m3 7 9-4 9 4-9 4ZM3 7v11l9 4 9-4V7m-9 4v11"/>',
volume:'<path d="M3 9h4l5-5v16l-5-5H3Zm12-1q4 4 0 8m3-11q7 7 0 14"/>',
mute:'<path d="M3 9h4l5-5v16l-5-5H3Zm13 1 5 5m0-5-5 5"/>',
lock:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',check:'<path d="m4 12 5 5L20 6"/>',
leaf:'<path d="M4 20C1 8 8 3 21 3c0 13-5 17-14 15m-3 3 12-12"/>',note:'<path d="M9 18V6l11-3v12M9 10l11-3"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="16" rx="3" ry="2"/>',star:'<path d="m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z"/>',gear:'<path d="m10 2 4 0 1 3 3 .5 2 2-1 3 2 2-1 3-3 1-1 3-3 1-2-2-3 1-2-2 .2-3-3-1v-4l3-1 1-3 3 .2Z"/><circle cx="12" cy="12" r="3"/>',cookie:'<circle cx="12" cy="12" r="9"/><path d="M8 9h1m6-2h1m-4 6h1m3 2h1m-8 1h1"/>'
};
function icon(key){return '<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+shapes[key]+'</svg>'}
document.querySelectorAll('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon));
Object.assign(shapes,{
  sundae:'<path d="M4 11h16c-1 7-5 9-8 9s-7-2-8-9Zm8 9v2m-4 0h8M6 10c-1-3 2-4 3-5 2-1 3-2 3-4 4 2 4 4 3 5 3 0 4 2 3 4"/>',
  record:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M5 12a7 7 0 0 1 7-7m0 14a7 7 0 0 0 7-7"/>',
  shell:'<path d="M3 9c-1-3 2-5 4-4 1-3 4-3 5-1 2-2 5-2 6 1 3-1 5 2 3 5l-7 10h-4Zm3-2 5 10m1-12v12m6-10-5 10"/>',
  pad:'<path d="M6 6h12q3 0 4 10t-7 0H9q-8 10-7 0t4-10Z"/><path d="M7 9v5m-2.5-2.5h5m6-1h1m2 3h1"/>'
});
const hosts=Cast.friends.slice(0,8);
const total=hosts.length;
const rooms=hosts.map(h=>h[1]),dogs=hosts.map(h=>h[0]);
const badges=hosts.map(h=>h[4]),art=hosts.map(h=>h[5]),colors=hosts.map(h=>h[6]);
const floorNames=['Garden floor','Clubhouse floor','Moonbeam floor','Sky floor'];
function token(i){return '<svg class="token" aria-hidden="true" viewBox="0 0 68 68"><path fill="'+colors[i]+'" stroke="#39464a" stroke-width="2" d="m34 3 10 4 11 2 5 10 5 10-2 11-3 11-10 6-9 6-11-1-11-3-7-9-6-9 1-12 3-11 9-7Z"/><circle cx="34" cy="33" r="22" fill="#fff3cd" stroke="#39464a" stroke-dasharray="2 3"/><svg x="20" y="19" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#39464a" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">'+shapes[art[i]]+'</svg></svg>'}
const key='doozie-box-hunt-v2';
const save={done:0,ready:false,room:0,view:'front',sound:false,packed:false,party:false,rounds:Array(total).fill(0)};
try {
  const raw=localStorage.getItem(key);
  const s=JSON.parse(raw||localStorage.getItem('doozie-box-hunt-v1')||'null');
  if(s && Number.isInteger(s.done) && s.done>=0 && s.done<=(raw?total:6)){
    save.done=s.done;save.ready=s.done<total&&s.ready===true;
    save.sound=s.sound===true;save.packed=s.packed===true||!raw;
    save.room=Math.min(Number.isInteger(s.room)?Math.max(0,s.room):0,s.done,total-1);
    save.party=s.party===true && s.done===total;
    if(Array.isArray(s.rounds))save.rounds=save.rounds.map((_,i)=>[1,2].includes(s.rounds[i])?s.rounds[i]:0);
    if(['front','back','room'].includes(s.view))save.view=s.view;
  }
}catch{}
let dialog='',busy=false,timer,audio,opener,storageFailed=false;
function persist(){try{localStorage.setItem(key,JSON.stringify(save))}catch{if(!storageFailed){storageFailed=true;toast('Progress will last for this visit.')}}}
function toast(t){$('toast').textContent=t;$('toast').className='show';clearTimeout(timer);timer=setTimeout(()=>$('toast').className='',2600)}
window.playTone=(freq=520)=>{if(!save.sound||document.hidden)return;try{audio=audio||new (window.AudioContext||window.webkitAudioContext)();if(audio.state==='suspended')audio.resume();let o=audio.createOscillator(),g=audio.createGain();o.frequency.value=freq;o.type='sine';g.gain.setValueAtTime(.07,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.25);o.connect(g);g.connect(audio.destination);o.onended=()=>{o.disconnect();g.disconnect()};o.start();o.stop(audio.currentTime+.26)}catch{}};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&audio&&audio.state==='running')audio.suspend().catch(()=>{})});
function btn(id,ico,label){$(id).innerHTML=icon(ico)+'<span>'+label+'</span>'}
function update(){
  const {done,room,view,ready,party}=save,inside=view==='room',finished=done===total;
  $('count').textContent=done+'/'+total;
  $('level').textContent=inside?'Room '+(room+1)+' of '+total+' · '+floorNames[room>>1]:finished?'All eight boxes opened':'Doozie’s playday · Room '+(done+1)+' of '+total;
  $('questTitle').textContent=inside?rooms[room]:finished?(party?'Welcome back, Playday Captain!':'It’s time for the playday!'):done===0?'The Great Box Hunt':'Next stop · '+rooms[done];
  $('questHint').textContent=inside?(ready&&room===done?'Your box is ready. Open it and tuck the patch into Puggie’s pouch.':room<done?'Visit '+dogs[room]+' for another game, or choose an elevator stop.':hosts[room][3]):finished?(party?'Your friends are ready for another visit.':'Doozie needs your help setting up the party.'):'Explore with Puggie Paws. Fill his pouch with a patch from every friend.';
  $('viewLabel').textContent=inside?dogs[room]:view==='back'?'Back yard':'Front yard';
  $('companion').innerHTML=Cast.portrait(inside?room:9);
  btn('turn',inside?'door':'turn',inside?'Outside':view==='front'?'Back view':'Front view');
  $('secondary').hidden=!inside;btn('secondary','lift','Elevator');
  const label=inside?(ready&&room===done?'Open box':save.rounds[room]?'Continue round '+(save.rounds[room]+1):room<done?'Play again':'Play together'):finished?(party?'Choose a room':'Join Doozie'):done===0?'Enter doghouse':'Visit '+dogs[done];
  btn('primary',inside?(ready&&room===done?'box':'paw'):'door',label);
  $('sound').innerHTML=icon(save.sound?'volume':'mute');$('sound').setAttribute('aria-label',save.sound?'Mute sound':'Turn sound on');
}
function go(view,room=save.room){save.view=view;save.room=room;World.set(view,room);update();persist()}
function open(kind,title,tag,html){if(!dialog)opener=document.activeElement;if(dialog==='activity')Activities.stop();dialog=kind;$('dlgTitle').textContent=title;$('eyebrow').textContent=tag;$('body').innerHTML=html;$('shade').hidden=false;$('close').focus()}
function close(){if(dialog==='activity')Activities.stop();dialog='';$('shade').hidden=true;if(opener&&opener.isConnected)opener.focus()}
function travel(i){
  if(busy||i<0||i>=total||i>save.done)return;
  if(!save.packed){packPouch(()=>travel(i));return}
  close();
  const from=save.view==='room'?save.room>>1:0,to=i>>1;
  if(from===to){go('room',i);return}
  busy=true;document.body.classList.add('riding');toast('Going to the '+floorNames[to].toLowerCase()+'…');
  World.ride(from,to,()=>{busy=false;document.body.classList.remove('riding');go('room',i);playTone(630)});
}
function houseMap(lift=false){
  if(busy)return;
  const floors=floorNames.map((name,f)=>{
    const buttons=[f*2,f*2+1].map(i=>{
      const state=i>save.done?'Locked':i<save.done?'Patch collected':'Ready to play';
      return '<button class="floorBtn '+(i===save.done?'current':'')+'" data-room="'+i+'" '+(i>save.done?'disabled':'')+'>'+Cast.portrait(i)+'<span>'+rooms[i]+'<small>'+dogs[i]+' · '+state+'</small></span></button>';
    });
    return '<div class="floor"><strong>Floor '+(f+1)+' · '+name+'</strong><div>'+buttons.join('')+'</div></div>';
  });
  open('map',lift?'Choose your stop':'House map',lift?'Doghouse elevator':'Doozie’s neighborhood','<p>Choose a host to visit. Each purple box unlocks the next room.</p><div class="floors">'+floors.reverse().join('')+'</div>');
  $('body').querySelectorAll('[data-room]').forEach(b=>b.onclick=()=>travel(+b.dataset.room));
}
function album(){
  const slots=badges.map((s,i)=>'<div class="slot '+(i>=save.done?'lock':'')+'">'+token(i)+'<strong>'+s+'</strong><small>'+dogs[i]+'</small><small>'+(i<save.done?'Collected':'Room '+(i+1))+'</small></div>');
  open('album','Puggie’s patch collection',save.done+' of '+total+' patches','<p>'+(save.done===total?'Every room’s patch is tucked in the pouch.':'Open the purple box in each room to earn its patch.')+'</p><div class="shelf">'+slots.join('')+'</div>'+(save.done===total?'<button class="btn gold wide" id="party">'+(save.party?'Play Doozie’s finale again':'Join Doozie’s playday')+'</button>':''));
  if(save.done===total)$('party').onclick=party;
}
function collect(){
  const i=save.room;
  if(save.done!==i||!save.ready){if(i<save.done)album();else toast('Play with '+dogs[i]+' to open this box.');return}
  save.done++;save.ready=false;persist();update();playTone(780);
  const last=save.done===total;
  open('reward','You found the '+badges[i]+'!',dogs[i]+'’s purple box','<div class="reward"><div class="unboxing" aria-hidden="true"><div class="boxbase"><i></i></div><div class="boxlid"></div>'+token(i)+'</div><p>'+(last?'Puggie has every patch. Doozie is ready to set up the playday!':dogs[save.done]+' is waiting in the '+rooms[save.done]+'.')+'</p><button id="next" class="gold btn wide">'+(last?'Join Doozie':'Visit '+rooms[save.done])+'</button></div>');
  $('next').onclick=()=>last?party():travel(save.done);
}
function start(){
  const i=save.room;
  open('activity',rooms[i],dogs[i]+' · Room '+(i+1),'<div id="activity"></div>');
  Activities.start(i,$('activity'),()=>{
    if(dialog!=='activity')return;
    save.rounds[i]=0;
    if(i===save.done){
      save.ready=true;persist();update();
      open('won','Your purple box is ready!',dogs[i]+' · Activity complete','<div class="hostThank">'+Cast.portrait(i)+'<p>'+['That puppet deserves a curtain call!','Listen to that garden sing!','These sundaes are ready to serve!','You kept the whole room dancing!','These repairs are ready for the playday!','The night sky is ready for bedtime!','Your runway looks are ready!','Mission complete, pilot!'][i]+'</p></div><button id="winBox" class="gold wide btn">'+icon('box')+'Open purple box</button>');
      $('winBox').onclick=collect;
    }else{persist();update();close();toast('Well played! Your patch is in the pouch.')}
  },{round:save.rounds[i],onRound:r=>{save.rounds[i]=r;persist();update()}});
}
function primary(){
  if(busy)return;
  if(save.view!=='room'){if(save.done===total){if(save.party)houseMap();else party()}else travel(save.done);return}
  if(save.ready&&save.room===save.done)collect();else start();
}
function packPouch(arrive){
  open('pack','Pack Puggie’s pouch','Puggie Paws · Getting ready','<div class="hostThank">'+Cast.portrait(8)+'<p>BoxPup needs <b>cardboard</b> and <b>crayons</b> for the first craft. Can you pack both?</p></div><div class="packer"></div><p class="status" id="packing" role="status">Two supplies to find.</p>');
  const found=new Set(),supplies=[['Crayons','leaf'],['Beach ball','record'],['Cardboard','box']];
  const shelf=$('body').querySelector('.packer');
  for(const [name,shape] of supplies){
    const b=document.createElement('button');b.className='packItem';b.innerHTML=icon(shape)+name;shelf.append(b);
    b.onclick=()=>{if(name==='Beach ball'){$('packing').textContent='Save the ball for later. Look for a drawing tool or a box material.';return}
      found.add(name);b.disabled=true;b.innerHTML=icon('check')+name;playTone(found.size===1?420:630);$('packing').textContent=found.size===2?'All packed. Let’s meet BoxPup!':'One supply is in the pouch. Find one more.';
      if(found.size===2){save.packed=true;persist();const next=document.createElement('button');next.className='gold wide btn';next.textContent='Visit Craft Corner';next.onclick=arrive;$('body').append(next)}
    };
  }
}
function party(){
  if(save.done!==total)return;
  // A final cast recall game uses the specialties the player learned in all eight rooms.
  let station=0;
  const picks=[[3,0,4],[6,5,2],[7,1,0],[2,4,1]];
  const prompts=['Who should spin the dance music?','Who should design the runway outfits?','Who should set up the space arcade?','Who should serve the sundaes?'];
  function scene(){
    open('party','Doozie’s playday','Party station '+(station+1)+' of '+picks.length,'<div class="hostThank">'+Cast.portrait(9)+'<p>'+prompts[station]+'</p></div><div class="partyChoices">'+picks[station].slice(station%3).concat(picks[station].slice(0,station%3)).map(i=>'<button data-guest="'+i+'">'+Cast.portrait(i)+dogs[i]+'</button>').join('')+'</div><p class="status" id="partyNote" role="status">Choose a friend for this station.</p>');
    $('body').querySelectorAll('[data-guest]').forEach(b=>b.onclick=()=>{
      const i=+b.dataset.guest;
      if(i!==picks[station][0]){$('partyNote').textContent=dogs[i]+' is our '+hosts[i][2].toLowerCase()+'. Try another friend.';return}
      playTone(520+station*85);station++;
      if(station<picks.length){scene();return}
      save.party=true;persist();update();
      open('finale','You’re the Playday Captain!','Doozie & Puggie Paws','<div class="partyPhoto">'+[9,8,0,1,2,3,4,5,6,7].map(Cast.portrait).join('')+'</div><p>Eight rooms, eight patches, and a party for every friend. Puggie’s pouch is full!</p><button class="gold wide btn" id="again">Explore the doghouse</button>');
      $('again').onclick=()=>{close();go('front')};
    });
  }
  scene();
}
function guide(){
  open('guide','Doozie’s field guide','The Great Box Hunt','<div class="hostThank">'+Cast.portrait(9)+'<p>Come explore with Puggie! Our friends are getting ready for a playday, and each has a purple box for you.</p></div><ol class="guide"><li>Drag to look around. Tap the floor in a room to move Puggie.</li><li>Tap the host or Play together. Each activity has three rounds. Open its purple box to collect a patch.</li><li>Ride the elevator to the next host. Bring all eight patches back for Doozie’s playday.</li></ol><div class="drawings"><figure><img src="front.jpg" alt="Original crayon drawing of the front of the doghouse"><figcaption>Front drawing</figcaption></figure><figure><img src="back.jpg" alt="Original crayon drawing of the back of the doghouse"><figcaption>Back drawing</figcaption></figure></div><p style="margin-top:12px">Your patches and current round save on this browser when storage is available.</p>');
  if(location.protocol.startsWith('http')){const link=document.createElement('a');link.href='Doozies-Doghouse.html';link.download='Doozies-Doghouse.html';link.textContent='Download the offline game';$('body').append(link)}
}

$('primary').onclick=primary;$('secondary').onclick=()=>houseMap(true);$('turn').onclick=()=>{if(!busy)go(save.view==='front'?'back':'front')};$('map').onclick=()=>houseMap();$('help').onclick=guide;$('album').onclick=album;$('close').onclick=close;$('close').innerHTML=icon('close');$('sound').onclick=()=>{save.sound=!save.sound;persist();update();playTone()};$('shade').onclick=e=>{if(e.target===$('shade'))close()};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&dialog){close();return}if(dialog&&e.key==='Tab'){const a=[...$('shade').querySelectorAll('button:not(:disabled),[href]')];if(!a.length)return;if(e.shiftKey&&document.activeElement===a[0]){e.preventDefault();a.at(-1).focus()}else if(!e.shiftKey&&document.activeElement===a.at(-1)){e.preventDefault();a[0].focus()}return}if(!dialog&&!busy&&save.view==='room'){const d={ArrowLeft:[-.5,0],ArrowRight:[.5,0],ArrowUp:[0,-.5],ArrowDown:[0,.5]}[e.key];if(d){e.preventDefault();World.walk(...d)}}});
World.onPick(target=>{if(dialog||busy)return;if(target==='doozie'){if(save.done===total)party();else guide()}else if(target==='lift')houseMap(true);else if(/^room[0-7]$/.test(target)){let i=+target.slice(4);if(i<=save.done)travel(i);else toast('Open the box in '+rooms[i-1]+' first.')}else if(save.view==='room'){if(target==='box')collect();if(target==='dog')primary();if(target==='door')houseMap()}else if(target==='door'||target==='dog')primary();else if(target==='box')toast('Find a purple box in every room.')});
go(save.view,save.room);
})();
