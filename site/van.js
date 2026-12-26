// Original overhead diagram. Coordinates scale with the lane depth.
const colors = ['#7dded1','#ffd15c','#ff987e','#bdb4ff','#b7d975','#edb5d3','#a8ceff','#f0e3b5'];
function drawVan(route, step) {
  const {depth,jobs} = route;
  const {problem,lanes} = step;
  const shape = [];
  const push = s => shape.push(s);
  const text = (x,y,label,size=15,fill='#182f2d',extra='') =>
    push('<text x="'+x+'" y="'+y+'" fill="'+fill+'" font-size="'+size+'" '+extra+'>'+label+'</text>');
  function rect(x,y,w,h,r,fill,stroke='none',extra='') {
    push('<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+
      '" fill="'+fill+'" stroke="'+stroke+'" '+extra+'/>');
  }
  const path = (d,fill,stroke='none',extra='') =>
    push('<path d="'+d+'" fill="'+fill+'" stroke="'+stroke+'" '+extra+'/>');
  const names = lanes.map((l,n) => 'Lane '+(n?'B':'A')+', front to rear: '+(l.join(', ')||'empty')).join('. ');
  push('<svg viewBox="0 0 730 278" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+names+
    '" font-family="Consolas, monospace" text-anchor="middle" font-weight="bold">');
  push('<defs><pattern id="stripe" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="6" height="12" fill="#f7bf4e"/></pattern></defs>');
  rect(28,45,636,211,25,'#081d1966');
  for (const x of [69,532]) for (const y of [24,226]) {
    rect(x,y,77,29,9,'#0b201d','#071d1a','stroke-width="3"');
    for(let i=0;i<7;i++) rect(x+8+9*i,y+3,3,23,1,'#243c38');
  }
  path('M169 44H79 Q27 47 22 80V198Q27 231 79 234H169Z','#e3e9d8','#0c2923','stroke-width="4"');
  path('M70 59 Q30 59 31 104V174Q30 219 70 219L54 192V86Z','#cad5c5');
  path('M96 60 Q61 68 62 106V172Q61 210 96 218L119 201V77Z','#2a5049','#12342e','stroke-width="3"');
  path('M94 67Q67 73 68 107V166L85 128Z','#457067');
  for(const flip of [false,true]) {
    push('<g'+(flip?' transform="translate(0 278) scale(1 -1)"':'')+'>');
    path('M104 53H157V68H120Z','#2a5049','#15352f','stroke-width="2"');
    path('M112 46L116 29 125 25 131 26 121 47Z','#112d28');
    rect(112,14,26,15,6,'#dfe7d3','#112d28','stroke-width="3"');
    rect(23,71,11,29,4,'#ffe180','#173b34','stroke-width="2"');
    rect(150,79,5,25,2,'#9cb0a1');
    push('</g>');
  }
  rect(127,77,16,124,8,'#d2dcce');
  rect(164,32,502,214,7,'#e6ecda','#0d2822','stroke-width="4"');
  rect(174,42,480,194,3,'#33544c');
  rect(173,135,485,8,2,'#d7e1ce');
  for (const y of [45,147]) {
    rect(176,y,470,86,3,'#284b43');
    rect(648,y,9,86,1,'url(#stripe)');
    rect(661,y,7,18,2,'#f58366','#142f2a');
    rect(661,y+68,7,18,2,'#f58366','#142f2a');
    path('M679 '+(y+43)+'h33m-11 -11 11 11 -11 11','none','#bbd4c7','stroke-width="4" stroke-linecap="round" stroke-linejoin="round"');
  }
  text(691,21,'REAR',14,'#c2dbce','letter-spacing="2"');
  const width = 427 / depth;
  for(const [n, lane] of lanes.entries()){
    const y = n?151:49;
    text(195,y+46,n?'B':'A',20,'#d0e2d8');
    for(let ix=0;ix<depth;ix++){
      const x = 212+ix*width;
      const w = width-6;
      const mid = x+w/2;
      const id = lane[ix];
      if (!id) {
        rect(x,y,w,78,5,'none','#608277','stroke-width="2" stroke-dasharray="6 5"');
        text(mid,y+45,'+',21,'#6c9387');
        continue;
      }
      const j = jobs.findIndex(item => item.id===id);
      const due = problem && problem.kind==='blocked' && problem.id===id;
      const block = problem && problem.by===id;
      rect(x,y+3,w,77,6,'#0d2b29');
      rect(x,y,w,76,6,colors[j],due?'#fff8d8':'#183f38',due?'stroke-width="4"':'');
      rect(x+6,y+6,w-12,64,3,'none','#122e2a42','stroke-width="1.5"');
      for(const b of [x+12,x+w-16]) rect(b,y+2,4,72,0,'#16342c23');
      const label = block ? 'BLOCKS' : due ? 'DUE' : 'STOP '+(jobs[j].to+1);
      text(mid,y+36,id,Math.min(23,Math.floor((w-32)/(0.63*id.length))));
      text(mid,y+55,label,14,'#243932','letter-spacing="1"');
      if (due) {
        path('M'+(x+w-5)+' '+(y+39)+'h9','none','#ffffff','stroke-width="3"');
      }
      if (block) {
        push('<circle cx="'+(x+1)+'" cy="'+(y+39)+'" r="11" fill="#a03d26" stroke="#fff1d4" stroke-width="2"/>');
        text(x+1,y+46,'×',21,'#fff');
      }
    }
  }
  push('</svg>');
  return shape.join('');
}
