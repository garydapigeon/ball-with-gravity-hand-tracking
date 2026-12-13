import { landscape } from './scene.mjs?v=worlds';
import { HEIGHT, WIDTH, wallOffset } from './courses.mjs?v=worlds';

const lime = '#d9ff81';
const lilac = '#c4a9ff';
const mono = 'ui-monospace, monospace';

export function renderer(ctx) {
  function circle(x, y, radius, fill, stroke, width = 2) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }

  function line(a, b, color, width = 2) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  function label(text, x, y, color) {
    ctx.save();
    ctx.font = '700 25px ' + mono;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#101521';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  const tau=Math.PI*2;
  function shade(g,...colors) {
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
    return g;
  }
  function background(live, theme, now) {
    if (!live) return landscape(ctx,theme,now);
    ctx.clearRect(0,0,WIDTH,HEIGHT);
    ctx.fillStyle='#14193750';
    ctx.fillRect(0,0,WIDTH,HEIGHT);
  }

  const shards = new WeakMap();
  function forge(wall) {
    const [l,t,r,b]=wall.bounds;
    const tile=document.createElement('canvas');
    tile.width=(r-l+4)*3;
    tile.height=(b-t+4)*3;
    const c=tile.getContext('2d');
    c.scale(3,3);
    c.translate(2-l,2-t);
    c.lineJoin='round';
    function facet(points,fill,edge) {
      c.beginPath();
      for(const point of points) c.lineTo(point.x,point.y);
      c.closePath();
      c.fillStyle=fill;
      c.fill();
      if(edge){c.strokeStyle=edge;c.lineWidth=1.6;c.stroke();}
    }
    const vertical=wall.direction==='vertical';
    const spine=vertical?c.createLinearGradient(-7,0,7,0):c.createLinearGradient(0,-7,0,7);
    facet(wall.polys[0],shade(spine,'#220d23','#9e1230','#ff917b','#ff1835','#730824','#300f28'),'#30091a');
    for(const [i,poly] of wall.polys.entries()){
      if(!i) continue;
      const [a,tip,b]=poly;
      const cut={x:(a.x+b.x+tip.x)/3,y:(a.y+b.y+tip.y)/3};
      facet(poly,'#830422','#390820');
      facet([a,tip,cut],i%3?'#ff5347':'#ff7d5f');
      facet([b,tip,cut],'#ce0828');
      facet([a,b,cut],'#590727');
      facet([a,tip,{x:a.x*.7+cut.x*.3,y:a.y*.7+cut.y*.3}],'#ffce9f');
      const seam={x:(a.x+b.x)*(vertical ? .32 : .5),y:(a.y+b.y)*(vertical ? .5 : .32)};
      facet([a,b,seam],'#ee1e36');
    }
    return tile;
  }

  function drawSpikes(wall, time) {
    const { x, y } = wallOffset(wall, time);
    ctx.save();
    if (wall.motion) {
      ctx.setLineDash([7, 7]);
      line({ x: wall.x, y: wall.y - Math.abs(wall.motion.y) },
        { x: wall.x, y: wall.y + wall.length + Math.abs(wall.motion.y) }, '#ed92a85d', 2);
      ctx.setLineDash([]);
    }
    if(!shards.has(wall)) shards.set(wall,forge(wall));
    const tile=shards.get(wall);
    ctx.drawImage(tile,x+wall.bounds[0]-2,y+wall.bounds[1]-2,tile.width/3,tile.height/3);
    ctx.restore();
  }

  function drawWind(wind, now) {
    const { x, y, width, height } = wind;
    ctx.fillStyle = '#124e7199';
    ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = '#153b58';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 8]);
    ctx.strokeRect(x, y, width, height);
    ctx.setLineDash([]);
    const shift = now / 32 % 45;
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < Math.floor((height - 46) / 45); j++) {
        const cx = x + width * (i + 1) / 4;
        const cy = y + 30 + j * 45 + (45 - shift);
        line({ x: cx - 9, y: cy + 6 }, { x: cx + 8, y: cy - 7 }, '#bdffff', 2);
        line({ x: cx + 8, y: cy - 7 }, { x: cx + 8, y: cy + 1 }, '#bdffff', 2);
        line({ x: cx + 8, y: cy - 7 }, { x: cx, y: cy - 7 }, '#bdffff', 2);
      }
    }
  }

  function drawPad({ x, y, width }) {
    ctx.fillStyle = '#9d592d';
    ctx.fillRect(x, y, width, 11);
    line({ x, y }, { x: x + width, y }, '#ffbe69', 5);
    for (let i = x + 14; i <= x + width - 13; i += 24) {
      line({ x: i - 6, y: y - 8 }, { x: i, y: y - 15 }, '#ffbe69', 3);
      line({ x: i, y: y - 15 }, { x: i + 6, y: y - 8 }, '#ffbe69', 3);
    }
  }

  function drawPortal(ring, now, entry) {
    const { x, y, radius } = ring;
    const hue=entry?'#e798ff':'#65eeff';
    const deep=entry?'#6814ab':'#0946a3';
    const turn=now/1450*(entry?1:-1);
    ctx.save();
    ctx.translate(x,y);
    const rim=shade(ctx.createLinearGradient(-22,-28,24,32),'#fff6be','#ac633b','#ffecac','#46234a','#e6ae60');
    circle(0,0,radius+5,rim,'#16102e',2);
    circle(0,0,radius,shade(ctx.createRadialGradient(0,0,1,0,0,radius),'#080421','#240c46',deep,hue),'#220d39',2);
    for(let i=0;i<7;i++){
      ctx.rotate(tau/7);
      ctx.fillStyle=rim;
      ctx.beginPath();
      ctx.moveTo(-5,-radius-2);ctx.lineTo(0,-radius-10);ctx.lineTo(5,-radius-2);ctx.lineTo(0,4-radius);ctx.fill();
      ctx.save();
      ctx.rotate(turn);
      ctx.beginPath();ctx.moveTo(0,-radius+1);
      ctx.bezierCurveTo(radius*.82,-radius*.38,14,13,0,6);
      ctx.bezierCurveTo(12,8,18,-15,0,-radius+1);
      ctx.fillStyle=shade(ctx.createLinearGradient(0,-radius,0,8),'#fffefa',hue,deep+'00');
      ctx.fill();ctx.restore();
    }
    ctx.restore();
    label(entry?'IN':'OUT',x,y+radius+26,hue);
  }

  function drawGoal({x,y,radius}, now, locked, won) {
    const color=locked?'#ad9cc7':'#b9ff82';
    const gold=shade(ctx.createLinearGradient(x-30,y-40,x+24,y+42),'#fffed5','#af682a','#fff2a6','#7d4129','#ffd688');
    circle(x,y,radius+3,gold,'#231933',3);
    circle(x,y,radius-4,shade(ctx.createRadialGradient(x-12,y-15,1,x,y,radius),'#fffde7',color,locked?'#544675':'#159067'),'#392848',2);
    if(!locked){
      for(let i=0;i<4;i++){
        const a=i*tau/4+now/2800;
        circle(x+radius*Math.cos(a),y+radius*Math.sin(a),3,'#fffce1');
      }
    }
    ctx.save();
    ctx.translate(x-13,y-18);
    line({x:0,y:-2},{x:0,y:36},'#1c204b',4);
    for(let row=0;row<3;row++) for(let col=0;col<4;col++){
      ctx.fillStyle=(row+col)%2?'#fff9e8':'#1c204b';
      ctx.fillRect(col*8,row*8,8,8);
    }
    ctx.restore();
    label(locked?'LOCKED':won?'CLEAR!':'GOAL',x,y+radius+26,'#fffbe7');
  }

  function drawDeck(platform, dim) {
    const { left, right } = platform;
    const color = dim ? '#fff8e8' : '#ffe35a';
    line(left, right, '#131725', 7);
    line(left,right,'#ad5722',5);
    line(left,right,color,4);
    line({...left,y:left.y-2},{...right,y:right.y-2},'#fffefa',2);
    for (const point of [left, right]) {
      circle(point.x, point.y, 8, '#ffcd66', '#1c204b', 2);
      circle(point.x, point.y, 5, '#29204a', '#fff8b8', 2);
    }
  }

  function drawGuide(guide) {
    const { targets, hits, tolerance, progress, tips } = guide;
    ctx.setLineDash([9, 9]);
    line(targets.left, targets.right, '#c4a9ffb5', 2);
    ctx.setLineDash([]);
    for (const [side, point] of Object.entries(targets)) {
      const color = hits[side] ? lime : lilac;
      circle(point.x, point.y, tolerance, hits[side] ? '#1c204bcc' : '#1c204bcc', color, 2);
      line({ x: point.x - 8, y: point.y }, { x: point.x + 8, y: point.y }, color);
      line({ x: point.x, y: point.y - 8 }, { x: point.x, y: point.y + 8 }, color);
      if (progress) {
        ctx.beginPath();
        ctx.arc(point.x, point.y, tolerance - 5, -Math.PI / 2, -Math.PI / 2 + progress * 2 * Math.PI);
        ctx.strokeStyle = color;
        ctx.lineWidth = 4;
        ctx.stroke();
      }
    }
    for (const point of tips) circle(point.x, point.y, 8, '#fff', '#20232c', 3);
  }

  function drawOrb(ball, radius) {
    const {x,y} = ball;
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(radius,radius);
    const glass=shade(ctx.createRadialGradient(-.42,-.53,.03,0,0,1),'#fffdf4','#ffa4da','#fe3693','#a30c63','#420e4b','#fa7dcd');
    circle(0,0,.96,glass,'#1f1336',.1);
    ctx.save();
    ctx.rotate(x/radius);
    ctx.beginPath();
    ctx.ellipse(0,0,.86,.37,.6,0,tau);
    ctx.strokeStyle='#ffddac8a';ctx.lineWidth=.055;ctx.stroke();
    for(let i=0;i<10;i++)circle(.71*Math.sin(i*4),.53*Math.cos(i*7),.026,'#ffefbda1');
    ctx.restore();
    ctx.beginPath();
    ctx.ellipse(-.32,-.54,.32,.13,-.48,0,tau);
    ctx.fillStyle='#fff';ctx.fill();
    circle(.4,-.54,.081,'#fff5db');
    ctx.beginPath();ctx.arc(0,0,.79,.46,1.69);
    ctx.strokeStyle='#ffc4ab';ctx.lineWidth=.08;ctx.stroke();
    ctx.restore();
  }

  return ({ course, time, now, live, phase, ball, platform, guide, portalUsed, trail, effects, quiet, theme }) => {
    background(live, theme, quiet?0:now);
    for (const wind of course.winds) drawWind(wind, now);
    for (const pad of course.pads) drawPad(pad);
    for (const wall of course.walls) drawSpikes(wall, time);
    for (const portal of course.portals) {
      drawPortal(portal.entry, now, true);
      drawPortal(portal.exit, now, false);
    }
    drawGoal(course.goal, now, course.needsPortal && !portalUsed, phase === 'won');
    if (guide) drawGuide(guide);
    else if (platform) drawDeck(platform, phase === 'lost' || phase === 'idle');
    for (const point of trail) {
      const fade = Math.max(0, 1 - (now - point.time) / 185);
      if (fade) circle(point.x, point.y, course.radius * .64 * fade, 'rgba(195,167,255,' + fade * .4 + ')');
    }

    if (phase === 'idle') {
      const { left, right } = course.spawn;
      label('START', (left.x + right.x) / 2, left.y + 35, '#fff9e8');
    }
    for (const effect of effects) {
      const fade = Math.max(0, 1 - (now - effect.time) / 450);
      if (!fade) continue;
      ctx.save();
      ctx.globalAlpha = fade;
      for(let i=0;i<8;i++){
        const a=tau*i/8;
        const ray=r=>({x:effect.x+Math.cos(a)*r,y:effect.y+Math.sin(a)*r});
        line(ray(26+(1-fade)*47),ray(42+(1-fade)*43),effect.color,3);
      }
      ctx.restore();
    }
    if(platform && phase==='lost'){
      line(platform.left,platform.right,'#ff5773',4);
    }
    if(ball){
      drawOrb(ball,course.radius);
    }
  };
}
