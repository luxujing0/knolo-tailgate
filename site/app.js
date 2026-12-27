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
let base, route, result, layouts, current, pos, selected, alternatives, imported;
const image = Uint8Array.from(atob(archive.image),x=>x.charCodeAt(0));
let mode = location.hash==='#recover'?'shuffle':location.hash==='#audit'?'swap':'volume';
let report, packet, prior;
const modes = {only:'volume',all:'all',swap:'swap',shuffle:'shuffle',duplicate:'duplicate',openpacket:'import'};
function preset(value){
  if(value==='shuffle') return {summary:'access',access:'crossing',crossing:'depth',depth:'replay',replay:'summary'};
  if(value==='duplicate') return {...assignments('all'),depth:'crossing'};
  return assignments(value);
}
let changed = 0;
function originalRoute(){
  return base==='custom' ? imported : archive.examples[base];
}
function example(key) {
  base=key;
  $('openstatus').textContent='';
  load(structuredClone(originalRoute()));
}
function compareExample() {
  return names.find(key => JSON.stringify(archive.examples[key])===JSON.stringify(route));
}
function load(next) {
  const solved=solve(next);
  route=next;
  result=solved;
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
    const marker=document.createElement('i');
    marker.textContent=i+1;
    const caption=document.createElement('span');
    caption.textContent=name;
    b.append(marker,caption);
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
  $('scene').replaceChildren(textNode('b',status),textNode('span',ops.join(' ')));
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
  const original=JSON.stringify(route)===JSON.stringify(originalRoute());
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
  $('apply').textContent=alternatives.length?'Test this change →':selected==='same-drop' && base!=='custom'?'Compare with Forge ↩':
    !original?'Restore original route ↩':'Next route →';
  $('hint').textContent=alternatives.length?'Each option works in at least one layout. These are hypothetical changes only.'
    : result.ok?'Use the stop numbers to replay the trip.':'No single change of delivery stop works. Try changing the manifest below.';
  $('apply').onclick=()=>{
    if(alternatives.length) load(alternatives[Number(pick.value)].route);
    else if(selected==='same-drop' && base!=='custom') example('crossing');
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
    const label=textNode('b',job.id);
    const swatch=document.createElement('i');
    swatch.style.background=colors[i];
    label.prepend(swatch);
    line.append(label);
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
function textNode(tag,content) {
  const node=document.createElement(tag);
  node.textContent=content;
  return node;
}
function coverage(){
  changed++;
  $('comparison').textContent='';
  const stock=mode!=='import' && mode!=='fixed';
  if(stock) packet=makeTransfer(archive,preset(mode));
  const plan=inspectTransfer(archive,image,core,packet);
  const checked=stock?inspectReceipts(archive,image,core,preset(mode)):plan.rows;
  report=handoff(route,archive.pin,checked);
  const a=report.decision;
  for(const [key,name] of Object.entries(modes)){
    $(key).setAttribute('aria-pressed',String(mode===name));
  }
  $('verified').textContent=checked.filter(x=>x.valid).length+' / '+checked.length;
  $('matched').textContent=checked.filter(x=>x.matched).length+' / '+checked.length;
  let heading,explanation;
  if(a.verdict==='withheld'){
    heading='Clearance withheld';
    explanation=mode==='volume' && 'peak' in a ?
      'Peak '+a.peak+' fits in '+a.capacity+' slots. Volume alone says nothing about blocked doors.' :
      'Missing evidence for '+new Intl.ListFormat('en').format(a.missing.map(r=>tags[r].toLowerCase()))+'. '+
      (plan.moves.length?'Reassign the verified answers below.':'See the recovery plan below.');
  } else if(a.verdict==='blocked'){
    heading='Route blocked';
    explanation=a.reason==='capacity'?'Volume alone rules this out at '+route.stops[a.stop]+'.':
      'The rule set supports a full check. No layout works. See the failing stop in each layout above.';
  } else {
    heading='Feasible under these rules';
    explanation='The solver found a complete replay for this route. The receipt checks cover all four required rules.';
  }
  $('coverage').dataset.verdict=a.verdict;
  $('coverage').replaceChildren(textNode('b',heading),document.createTextNode(explanation));
  $('routecontext').textContent=(selected?captions[selected]:'Custom route')+' · '+
    layouts.filter(x=>x.ok).length+' / '+layouts.length+' valid layouts in the simulator';
  const manifest=selected?'cases/'+selected+'.json':'manifest.json';
  const flag=mode==='volume'?' --volume-only':mode==='swap'?' --swap':'';
  const input=mode==='duplicate'||mode==='shuffle'?'--demo '+mode:'packet.json';
  const cli=['volume','all','swap'].includes(mode)?'node scripts/replay.mjs '+manifest+flag:
    'node scripts/handoff.mjs '+input+' --manifest '+manifest+' --report';
  $('replaycmd').textContent=cli+' > cli-result.json';
  $('refillcmd').textContent='node scripts/handoff.mjs packet.json --manifest '+manifest+' --repair';
  recovery(plan);
  receipts(checked);
}
function recovery(plan){
  const need=plan.missing.length, moves=plan.moves.length;
  $('reusable').textContent=(required.length-need)+' / '+required.length;
  $('searches').textContent=String(need);
  $('repair').hidden=!moves&&!plan.duplicates.length&&!plan.invalid.length;
  $('repair').textContent=moves?'Reassign & verify':'Remove extras & verify';
  $('undo').hidden=!prior;
  const info=[];
  if(plan.invalid.length) info.push('Failed checks in '+plan.invalid.map(key=>tags[key]).join(', ')+'.');
  for(const slot of plan.duplicates){
    const copy=plan.rows.find(r=>r.role===slot);
    info.push(tags[slot]+' received another copy of '+tags[copy.received]+'.');
  }
  if(moves) info.push(moves+' answer'+(moves===1?' is':'s are')+' in the wrong slot. Reuse the original bytes and check them again.');
  if(need) info.push('Use local MCP below to fetch '+new Intl.ListFormat('en').format(plan.missing.map(key=>tags[key]))+'.');
  if(plan.optionalMissing) info.push('The optional volume screen is absent.');
  if(prior) info.unshift('Checked again on this device without running a search.');
  if(!info.length) info.push('Each answer matches its question. Choose Duplicate one to remove a required rule while keeping five valid receipts.');
  $('repairtitle').textContent=need?(need===1?'One rule needs a new search.':need+' rules need a new search.'):
    moves?'Every required rule is already here.':prior?'Recovered without a new search.':'All required rules accounted for.';
  $('repairwhy').textContent=info.join(' ');
}
function receipts(checked){
  const open = new Set([...$('proof').querySelectorAll('details[open]')].map(el=>el.id));
  $('proof').replaceChildren();
  for(const [role,label] of Object.entries(tags)){
    const ref=archive.proof[role];
    const row=checked.find(r=>r.role===role);
    const item=document.createElement('details');
    item.id='rule-'+role;
    item.open=open.has(item.id);
    const empty=!row||row.empty;
    item.className=empty?'idle':row.matched?'paired':'wrong';
    const summary=textNode('summary',label);
    const status=empty?(row?'Empty':'Unused'):!row.valid?(row.failure==='rule'?'Rule mismatch':'Failed check'):
      row.matched?'✓ Matched':'↔ '+tags[row.received];
    summary.append(textNode('span',status));
    item.append(summary);
    const content=document.createElement('article');
    if (row && !empty && !row.matched) {
      const reason=row.valid?'Valid receipt, wrong slot. Expected “'+ref.query+'”. Received “'+
        archive.proof[row.received].query+'”. This role is left out.':row.problem;
      content.append(textNode('p',reason));
    }
    content.append(textNode('code','Expected query · '+ref.query),textNode('p',ref.text),
      textNode('h3','Expected object'),textNode('code',ref.objectId));
    if(row?.valid) {
      const received=archive.proof[row.received];
      content.append(textNode('h3','Received object'),textNode('code',received.objectId),
        textNode('h3','Browser check · '+tags[row.received]),
        textNode('pre',JSON.stringify(row.check,null,2)),
        textNode('h3','Received bundle digest'),textNode('code',row.source.bundleSha256));
    } else if(row && empty) {
      content.append(textNode('p',row.problem));
    }
    const source=row?.valid?archive.proof[row.received]:ref;
    if(row?.valid && row.source.bundleSha256!==source.cite.bundleSha256){
      content.append(textNode('p','This is a different verified bundle. The release examples below refer only to the original file.'));
    }
    for(const action of ['verify','cite']){
      content.append(textNode('h3','Release CLI · '+tags[row?.valid?row.received:role]+' · '+action),
        textNode('pre',JSON.stringify(source[action],null,2)));
    }
    item.append(content);
    $('proof').append(item);
  }
}
function download(name, data) {
  const file=new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'});
  const a=document.createElement('a');
  a.download=name;
  a.href=URL.createObjectURL(file);
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1500);
}
function selectFile(button,input,status,limit,apply) {
  let request=0;
  $(button).onclick=()=>$(input).click();
  $(input).onchange=async e=>{
    const file=e.target.files[0];
    e.target.value='';
    if(!file) return;
    const ticket=++request, currentRoute=changed;
    $(status).textContent='';
    try {
      if(file.size>limit) throw Error('File exceeds '+limit/1024+' KiB.');
      const data=decodeInput(await file.arrayBuffer());
      if(ticket!==request || currentRoute!==changed) return;
      $(status).textContent=apply(data);
    } catch(error) {
      if(ticket!==request || currentRoute!==changed) return;
      $(status).textContent=error instanceof SyntaxError?'Choose a valid JSON file.':error.message;
    }
  };
}
selectFile('open','openfile','openstatus',16384,data=>{
  validate(data);
  if(!imported) $('examples').add(option('custom','Imported manifest'));
  imported=data;
  example('custom');
  return 'Loaded '+data.jobs.length+' crates and '+data.stops.length+' stops. Reset restores this file.';
});
selectFile('compare','reportfile','comparison',131072,data=>{
  const mismatch=compareReport(report,data);
  $('comparison').className=mismatch?'mismatch':'agree';
  return mismatch?'Difference in '+mismatch+'. Check the case, evidence mode and CLI output.':
    'All five fields agree. The route, release pin, matched sources, volume screen and decision are identical.';
});
$('examples').onchange=e=>example(e.target.value);
$('prev').onclick=()=>go(pos-1);
$('next').onclick=()=>go(pos+1);
$('rotate').onclick=()=>choose((current+1)%layouts.length);
$('first').onclick=()=>choose(0);
function showPacket(next,data){
  prior=null;
  mode=next;
  packet=data;
  $('packetstatus').textContent='';
  coverage();
}
for(const [key,name] of Object.entries(modes)){
  if(name!=='import') $(key).onclick=()=>showPacket(name);
}
selectFile('openpacket','packetfile','packetstatus',131072,data=>{
  try{ inspectTransfer(archive,image,core,data); }
  catch { throw Error('Unrecognized packet. Previous evidence retained.'); }
  showPacket('import',data);
  return 'Packet loaded for the current route. Nothing was uploaded.';
});
$('repair').onclick=()=>{
  const next=repairTransfer(archive,image,core,packet);
  prior={mode,packet,status:$('packetstatus').textContent};
  mode='fixed';
  packet=next;
  $('packetstatus').textContent='';
  coverage();
  $('undo').focus({preventScroll:true});
};
$('undo').onclick=()=>{
  const original=prior;
  showPacket(original.mode,original.packet);
  $('packetstatus').textContent=original.status;
  $('repair').focus({preventScroll:true});
};
$('savepacket').onclick=()=>download('packet.json',packet);
$('depth').onchange=e=>load({...route,depth:Number(e.target.value)});
$('reset').onclick=()=>example(base);
$('save').onclick=()=>download('manifest.json',route);
$('report').onclick=()=>download('browser-result.json',report);
example(['#audit','#recover'].includes(location.hash)?'same-drop':'crossing');
