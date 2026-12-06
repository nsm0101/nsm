/* Original cut-paper portraits, also used as room signs in the map and patch album. */
window.Cast = (() => {
  const friends = [
    ['BoxPup', 'Craft Corner', 'Cardboard creator', 'Help me turn these cardboard pieces into a puppet!', 'Folded-friend patch', 'box', '#eeb37e'],
    ['PixiePup', 'Puppy Patch', 'Garden keeper', 'My flowers have a song. Help Puggie plant the next flower in the song!', 'Singing leaf', 'leaf', '#93d3ac'],
    ['CreamPup', 'Sundae Kitchen', 'Sundae chef', 'Let’s build a sundae for each order, one scoop at a time!', 'Sundae swirl', 'sundae', '#f3b1bf'],
    ['Swaggy Waggy', 'Boogie Zone', 'Doghouse DJ', 'Grab a spot at my decks and echo my beat!', 'Golden record', 'record', '#bba9ee'],
    ['Crouton Breadington', 'Fix-It Workshop', 'Doghouse repair pup', 'Got your duct tape? Help me patch a lunchbox, a radio, and a rover.', 'Fix-it rosette', 'gear', '#efbe80'],
    ['DreamPup', 'Nightlight Nook', 'Bedtime storyteller', 'Let’s make a constellation to shine over the sleeping pups.', 'Nightlight star', 'star', '#d9afde'],
    ['Seaquin the SeaPup', 'Sea Style Studio', 'Undersea stylist', 'Help me put together a look for my underwater runway!', 'Pearl of style', 'shell', '#f3a8bd'],
    ['GamePup', 'Orbit Arcade', 'Arcade explorer', 'Ready, pilot? Guide us through my space maze!', 'Orbit pilot pin', 'pad', '#9acded'],
    ['Puggie Paws', 'Puggie Pouch', 'Your exploring buddy', '', '', '', '#aed597'],
    ['Doozie', 'The Doghouse Playday', 'Playday captain', '', '', '', '#f8bd80']
  ];
  const face=['#dc9450','#fff1c5','#ffdec9','#f1d7a8','#efd39a','#edb2d7','#f1a1bf','#c4e4ee','#b88056','#af7351'];
  const ear=['#b77749','#a8d5c7','#825343','#8278c6','#996142','#ae89cf','#cf70a0','#599cc4','#724a3a','#493642'];
  const details=[
    '<path fill="#508ac6" d="M15 26q2-20 18-16 10 1 13 15Z"/><path fill="#df665d" d="m28 21 24 3q1 5-11 5l-14-3Z"/><path d="m19 35 5-3" stroke="#eecd8b"/>',
    '<path fill="#a2d6c6" d="m12 34-9-9q-2 12 9 14m38-5 9-9q2 12-9 14"/><g fill="#ef94a7"><circle cx="22" cy="21" r="5"/><circle cx="28" cy="18" r="5"/><circle cx="31" cy="23" r="5"/></g><circle fill="#ffdf70" cx="27" cy="22" r="3"/>',
    '<path fill="#fff0d0" d="M16 26q0-8 8-8-1-5 6-6 6 0 7-7 10 10 2 14 7 1 8 9Z"/><path d="m24 19 14 1m-11-6 7 1" stroke="#e5abbd"/><circle fill="#e76b82" cx="39" cy="10" r="4"/>',
    '<path fill="#887abd" d="M15 25q0-16 16-16 15 0 17 15Z"/><path fill="#579eca" d="m28 21 23 3q-2 5-12 5Z"/><g fill="#524969"><circle cx="12" cy="36" r="7"/><circle cx="52" cy="36" r="7"/></g><g fill="#c197cc"><circle cx="12" cy="36" r="3"/><circle cx="52" cy="36" r="3"/></g>',
    '<path fill="#42414a" d="m23 22-2-15 18-2 2 15 7-1 1 4-31 3-1-4Z"/><path d="m23 17 17-2" stroke="#b39266" stroke-width="3"/>',
    '<path fill="#f7db8f" d="m27 22 7-17 4 18Z"/><path d="m22 23 6-3m7 1 6 1" stroke="#75bccb" stroke-width="5"/><g fill="none" stroke="#bc688f" stroke-width="2.5"><circle cx="24" cy="34" r="6"/><circle cx="40" cy="34" r="6"/><path d="M30 34h4"/></g>',
    '<path fill="#c873a5" d="m18 26 2-12 7 5 6-10 5 10 8-5 1 12Z"/><g fill="#f8dd9f"><circle cx="24" cy="21" r="2"/><circle cx="32" cy="17" r="2"/><circle cx="40" cy="21" r="2"/></g><path fill="#e69dc6" d="m9 31-6-5 1 12 7 4m43-11 7-6-2 13-6 3"/>',
    '<path d="m14 24 36-2" stroke="#d76161" stroke-width="6"/><g stroke="#55566d" stroke-width="3" fill="#7fc6db"><rect x="15" y="17" width="14" height="10" rx="4"/><rect x="34" y="16" width="14" height="10" rx="4"/></g><path d="m19 21 5-1m14 0 5-1" stroke="#fff3d3"/>',
    '<ellipse fill="#e9a6a2" cx="32" cy="42" rx="9" ry="6"/><g fill="#875254"><ellipse cx="28" cy="42" rx="1.7" ry="2"/><ellipse cx="36" cy="42" rx="1.7" ry="2"/></g><path fill="#83ad70" d="m16 49 16 5 16-6-5 9-13 2-11-4Z"/>'
  ];
  function portrait(i){
    const f=friends[i], bg=f[6];
    const head=i===0?'<rect x="13" y="20" width="38" height="31" rx="4"/>':'<ellipse cx="32" cy="34" rx="20" ry="18"/>';
    const pup='<g fill="'+ear[i]+'"><ellipse cx="13" cy="34" rx="7" ry="13" transform="rotate(15 13 34)"/><ellipse cx="51" cy="34" rx="7" ry="13" transform="rotate(-15 51 34)"/></g><g fill="'+face[i]+'">'+head+'</g><g fill="#393244"><circle cx="24" cy="34" r="2.4"/><circle cx="40" cy="34" r="2.4"/><path d="M28 40q4-3 8 0l-4 4Z"/></g><path d="M27 45q5 5 10-1" stroke="#795456" fill="none" stroke-linecap="round"/>'+details[i];
    const girl='<g fill="#42333b"><circle cx="32" cy="32" r="20"/><circle cx="13" cy="23" r="9"/><circle cx="51" cy="23" r="9"/></g><ellipse cx="32" cy="36" rx="15" ry="17" fill="#b87c58"/><path fill="#46343b" d="M16 30q0-21 17-19 14 1 16 20-11-1-17-10-6 8-16 9Z"/><path fill="none" stroke="#f29a62" stroke-width="4" d="M12 28q19-35 41 0"/><path fill="#e8a568" d="M13 25 7 11q9-3 14 9m22-1q7-12 14-7l-5 14Z"/><g fill="#3d313a"><circle cx="26" cy="35" r="2"/><circle cx="38" cy="35" r="2"/></g><path fill="none" stroke="#783e48" stroke-width="2" d="M27 43q5 5 10-1"/><path fill="#d57670" d="m20 52 11 4 13-5 6 9H14Z"/>';
    return '<svg class="portrait" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="31" fill="'+bg+'"/><circle cx="32" cy="31" r="26" fill="#fff" opacity=".23"/>'+(i===9?girl:pup)+'</svg>';
  }
  return {friends,portrait};
})();
