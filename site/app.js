const $ = id => document.getElementById(id);
const captions = {
  crossing:'Three crossing trips', 'same-drop':'One earlier drop', 'long-loop':'A five-crate loop',
  fan:'One lane too full', overflow:'Too many crates', tight:'A tight fit', turnaround:'Unload, then load'
};
const titles = {crossing:'Half full. Still blocked.', 'same-drop':'Same load. Clear doors.',
  'long-loop':'Five trips. One loop.', fan:'One lane runs out of room.',
  overflow:'Three crates. Two slots.', tight:'A fit down to the last slot.', turnaround:'One stop, four moves.'};
const tags = {summary:'Volume screen', access:'Rear access', crossing:'Crossing trips',depth:'Lane depth',replay:'Plan replay'};
const pad = i => String(i).padStart(2,'0');
function option(value,text) { return new Option(text,String(value)); }
const names = Object.keys(captions);
for (const [i,key] of names.entries()) $('examples').add(option(key,pad(i+1)+'  /  '+captions[key]));
let base, route, result, layouts, current, pos, selected, alternatives, limited=true;
function example(key) {
  base=key;
  load(structuredClone(archive.examples[key]));
}
function compareExample() {
  return names.find(key => JSON.stringify(archive.examples[key])===JSON.stringify(route));
}
function load(next) {
  route=next;
  result=solve(route);
  layouts=trials(route,result);
  if (layouts[0].ok!==result.ok) throw new Error('Solver disagreement. Check this case manually.');
  selected=compareExample();
  if (selected) {
    $('examples').value=selected;
  } else {
    $('examples').value=base;
  }
  $('title').textContent=titles[selected] || (result.ok?'The route works.':'The route is blocked.');
  $('subtitle').textContent=selected==='same-drop'
    ? 'PLATE and FILM now both leave at Elm. PLATE comes off first.'
    : 'Can each crate reach a rear door at its stop, without moving another one first?';
  drawDecision();
  drawChoices();
  choose(0);
  coverage();
}

function choose(index) {
  current=index;
  const events = layouts[index].events;
  // On success, start at the first peak. On failure, show exactly where it stops.
  pos=layouts[index].ok ? events.findIndex(s => s.lanes.flat().length===result.peak) : events.length-1;
  $('layout').textContent='Layout '+(current+1)+' / '+layouts.length+'  ·  '+(layouts[current].ok?'Completes':'Fails');
  const split = [0,1].map(n => (n?'B':'A')+'  '+(route.jobs
    .filter((_,i) => layouts[current].assignment[i]===n).map(j=>j.id).join(' + ')||'—'));
  $('placement').textContent=split.join('    /    ');
  $('rotate').disabled=layouts.length===1;
  $('first').hidden=index===0;
  createTrack();
  drawStep();
  manifest();
}

function createTrack(){
  const holder=$('track');
  holder.replaceChildren();
  holder.classList.toggle('long',route.stops.length>7);
  for(const [i,name] of route.stops.entries()){
    const step=layouts[current].events[i];
    const b=document.createElement('button');
    b.innerHTML='<i>'+(i+1)+'</i><span>'+name+'</span>';
    b.title=name+(step?'':' · unreachable in this layout');
    b.setAttribute('aria-label','Stop '+(i+1)+' '+b.title);
    b.disabled=!step;
    b.classList.toggle('problem',Boolean(step?.problem));
    b.onclick=()=>go(i);
    holder.append(b);
  }
}
function go(i) {
  if (!layouts[current].events[i]) return;
  pos=i;
  drawStep();
}
function drawStep() {
  const plan=layouts[current], step=plan.events[pos], p=step.problem;
  $('counter').textContent='Stop '+pad(pos+1)+' / '+pad(route.stops.length);
  $('stopname').textContent=route.stops[pos];
  $('prev').disabled=pos===0;
  $('next').disabled=pos===plan.events.length-1;
  $('van').innerHTML=drawVan(route,step);
  const ops=[];
  if(step.drop.length) ops.push('Unload '+step.drop.join(', ')+'.');
  if(step.pick.length) ops.push('Load '+step.pick.join(', ')+'.');
  let status='MOVE';
  if(p) {
    status='STOP';
    ops.push(p.kind==='full' ? 'No slot for '+p.id+' in lane '+(p.lane?'B':'A')+'.'
      : p.id+' is due. '+p.by+' is in the way until '+route.stops[route.jobs.find(j=>j.id===p.by).to]+'.');
  } else if(pos===route.stops.length-1) {
    status='DONE';
    ops.push('Both lanes are empty.');
  } else if(!ops.length) {
    status='PASS';
    ops.push('No pickup or delivery here.');
  }
  $('scene').innerHTML='<b>'+status+'</b><span>'+ops.join(' ')+'</span>';
  Array.from($('track').children).forEach((b,i)=>b.setAttribute('aria-current',String(i===pos)));
}

function drawDecision(){
  const n=layouts.filter(row=>row.ok).length;
  $('volume').innerHTML=result.peak+' <em>/ '+result.capacity+'</em>';
  $('valid').innerHTML=n+' <em>/ '+layouts.length+'</em>';
  $('meter').replaceChildren();
  $('meter').classList.toggle('over',result.peak>result.capacity);
  for(let i=0;i<result.capacity;i++){
    const bar=document.createElement('i');
    if(i<result.peak) bar.className='on';
    $('meter').append(bar);
  }
  const labels={'odd-cycle':'Door conflict','lane-depth':'Lane overload',capacity:'Over capacity'};
  $('verdict').className=result.ok?'ok':'';
  $('verdict').textContent=result.ok?'✓  Route feasible':'×  '+labels[result.reason];
  let why,role;
  if(result.ok){
    role='replay';
    why=selected==='same-drop'?'In layout 1, INK rides alone. FILM goes in first in lane B. At Elm, PLATE comes out before FILM. Both are due there.'
      : selected==='turnaround'?'Unload EAST and WEST at Canal. Both slots are free for NORTH and SOUTH before the van moves again.'
      : 'At least one layout clears every delivery in order. Layout 1 shows a complete trip. Step through it to see each move.';
  } else if(result.reason==='odd-cycle'){
    role='crossing';
    why=selected==='crossing'?'Every pair needs separate lanes. Put PLATE with FILM and it blocks FILM at Elm. Put it with INK and it blocks INK at Dune.'
      : 'Each neighbor in this loop needs a different lane: '+[...result.cycle,result.cycle[0]].join(' → ')+'. An odd loop cannot alternate between two lanes.';
  } else if(result.reason==='capacity'){
    role='summary';
    why='At '+route.stops[result.stop]+', '+result.onboard.join(', ')+' must all be on board. The two lanes hold only '+result.capacity+' crates in total.';
  } else {
    role='depth';
    const fail=result.failures[0];
    why='Every layout that separates crossing trips runs out of space in one lane. At '+route.stops[fail.stop]+', a lane needs '+fail.blockedBy.join(', ')+' but holds only '+route.depth+'.';
  }
  $('why').textContent=why;
  $('rulelink').textContent='Read the rule · '+tags[role]+' ↘';
  $('rulelink').href='#rule-'+role;
  $('rulelink').onclick=()=>{ $('rule-'+role).open=true; };
}

function drawChoices() {
  const original=JSON.stringify(route)===JSON.stringify(archive.examples[base]);
  const pick=$('changes');
  alternatives=result.ok?[]:singleChanges(route);
  if(selected==='crossing'){
    const best=alternatives.findIndex(h=>h.id==='PLATE' && h.to===4);
    if(best>0) alternatives.unshift(...alternatives.splice(best,1));
  }
  pick.replaceChildren();
  for(const [i,h] of alternatives.entries()){
    pick.add(option(i,h.id+'  ·  '+route.stops[h.from]+' → '+route.stops[h.to]));
  }
  pick.hidden=alternatives.length===0;
  $('proposaltext').hidden=pick.hidden;
  $('apply').textContent=alternatives.length?'Test this change →':selected==='same-drop'?'Compare with Forge ↩':
    !original?'Restore original route ↩':'Next route →';
  $('hint').textContent=alternatives.length?'Each option works in at least one layout. These are hypothetical changes only.'
    : result.ok?'Use the stop numbers to replay the trip.':'No single change of delivery stop works. Try changing the manifest below.';
  $('apply').onclick=()=>{
    if(alternatives.length) load(alternatives[Number(pick.value)].route);
    else if(selected==='same-drop') example('crossing');
    else if(!original) example(base);
    else example(names[(names.indexOf(base)+1)%names.length]);
    if (matchMedia('(max-width:900px)').matches) document.querySelector('.intro').scrollIntoView();
  };
}
function manifest(){
  $('depth').value=route.depth;
  const rows=$('rows');
  rows.replaceChildren();
  route.jobs.forEach((job,i)=>{
    const line=document.createElement('div');
    line.className='row';
    line.innerHTML='<b><i style="background:'+colors[i]+'"></i>'+job.id+'</b>';
    for(const key of ['from','to']){
      const select=document.createElement('select');
      select.id=job.id+'-'+key;
      select.setAttribute('aria-label',job.id+(key==='from'?' pickup':' delivery'));
      for(const [j,name] of route.stops.entries()){
        if(key==='from'?j<job.to:j>job.from) select.add(option(j,name));
      }
      select.value=job[key];
      select.onchange=()=>{
        const changed=structuredClone(route);
        changed.jobs[i][key]=Number(select.value);
        load(changed);
        $(select.id).focus({preventScroll:true});
      };
      line.append(select);
    }
    const lane=document.createElement('span');
    lane.textContent=layouts[current].assignment[i]?'B':'A';
    line.append(lane);
    rows.append(line);
  });
}
function coverage(){
  const verified=Object.entries(archive.proof).filter(([,v])=>v.verify.ok===true).map(([k])=>k);
  const a=answer(route,limited?verified.filter(k=>k==='summary'):verified);
  $('only').setAttribute('aria-pressed',String(limited));
  $('all').setAttribute('aria-pressed',String(!limited));
  let heading,explanation;
  if(a.verdict==='withheld'){
    heading='Clearance withheld';
    explanation='Peak '+a.peak+' fits in '+a.capacity+' slots. The volume receipt says nothing about blocked doors.';
  } else if(a.verdict==='blocked'){
    heading='Route blocked';
    explanation=a.reason==='capacity'?'Volume alone rules this out at '+route.stops[a.stop]+'.':
      'The rule set supports a full check. No layout works. See the failing stop in each layout above.';
  } else {
    heading='Feasible under these rules';
    explanation='The solver also found a complete replay. The five receipts on their own cannot show this.';
  }
  $('coverage').innerHTML='<b>'+heading+'</b>'+explanation;
  $('replaycmd').textContent='node scripts/replay.mjs '+(selected?'cases/'+selected+'.json':'manifest.json')+(limited?' --volume-only':'');
}
function receipts(){
  for(const [role,label] of Object.entries(tags)){
    const ref=archive.proof[role];
    const item=document.createElement('details');
    item.id='rule-'+role;
    item.innerHTML='<summary>'+label+'<span>CLI '+(ref.verify.ok?'✓':'×')+'</span></summary>';
    const content=document.createElement('article');
    for(const [tag,body] of [['code','Query · '+ref.query],['p',ref.text],['h3','knolo receipt verify'],
      ['pre',JSON.stringify(ref.verify,null,2)],['h3','knolo receipt cite'],['pre',JSON.stringify(ref.cite,null,2)]]){
      const node=document.createElement(tag);
      node.textContent=body;
      content.append(node);
    }
    item.append(content);
    $('proof').append(item);
  }
}
$('examples').onchange=e=>example(e.target.value);
$('prev').onclick=()=>go(pos-1);
$('next').onclick=()=>go(pos+1);
$('rotate').onclick=()=>choose((current+1)%layouts.length);
$('first').onclick=()=>choose(0);
$('only').onclick=()=>{limited=true;coverage();};
$('all').onclick=()=>{limited=false;coverage();};
$('depth').onchange=e=>load({...route,depth:Number(e.target.value)});
$('reset').onclick=()=>example(base);
$('save').onclick=()=>{
  const file=new Blob([JSON.stringify(route,null,2)+'\n'],{type:'application/json'});
  const a=document.createElement('a');
  a.download='manifest.json';
  a.href=URL.createObjectURL(file);
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1500);
};
receipts();
example('crossing');
