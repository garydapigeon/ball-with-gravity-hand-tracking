const scenes = new Map();
export function landscape(ctx, theme, now) {
  if (!scenes.has(theme)) {
    const image = new Image();
    image.src = new URL(theme + '.jpg', import.meta.url);
    scenes.set(theme, image);
  }
  const image = scenes.get(theme);
  ctx.fillStyle = '#273552';
  ctx.fillRect(0,0,1000,600);
  if (!image.naturalWidth || !image.complete) return;
  const scale = Math.max(1024/image.width,614/image.height);
  const w = image.width*scale, h = image.height*scale;
  const t = now*.0001;
  ctx.drawImage(image,(1000-w)/2+10*Math.sin(t),(600-h)/2+5*Math.sin(t*.7),w,h);
  // Low clouds travel independently of the distant cliffs.
  ctx.save();
  ctx.scale(1,.18);
  for(let i=0;i<3;i++){
    const x=150+i*350+175*Math.sin(t*1.6+i*3);
    const y=(theme==='desert'?440:350)+i*49;
    const fog=ctx.createRadialGradient(x,y/.18,0,x,y/.18,290);
    fog.addColorStop(0,theme==='night'?'#aacfff2b':theme==='desert'?'#ffd78844':'#fffaea57');
    fog.addColorStop(1,'#ffffff00');
    ctx.fillStyle=fog;
    ctx.fillRect(x-290,y/.18-290,580,580);
  }
  ctx.restore();
}
